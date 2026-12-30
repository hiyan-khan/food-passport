import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogStats,unavailable} from '../console/operations.mjs';
import {createConsole,emptyState} from '../console/server.mjs';
import catalog from '../data/cities/tokyo/restaurants.json' with {type:'json'};
import {isPublicRestaurant} from '../app/catalog/eligibility.mjs';
import {readTraffic} from '../console/traffic.mjs';
test('HTTP analytics are hostname-scoped and never misrepresented as PV or UV',async()=>{
 let body;
 const result=await readTraffic({ADMIN_CF_ANALYTICS_TOKEN:'test-only',ADMIN_CF_ZONE_ID:'a'.repeat(32)},'today',async(url,options)=>{
 body=JSON.parse(options.body);assert.equal(options.redirect,'manual');
 return Response.json({data:{viewer:{zones:[{totals:[{count:100,sum:{edgeResponseBytes:5000}}],series:[],statuses:[{count:2,dimensions:{edgeResponseStatus:500}}],countries:[],paths:[]}]}}});
 },Date.parse('2026-12-29T16:00:00Z'));
 assert.equal(body.variables.filter.clientRequestHTTPHost,'culipassia.com');assert.equal(body.variables.filter.datetime_geq,'2026-12-29T15:00:00.000Z');
 assert.equal(result.value.errorRate,2);assert.equal(result.value.pv,undefined);assert.equal(result.value.uv,undefined);
 assert.equal((await readTraffic({},'all')).value,null);
});
test('catalog metrics preserve the production eligibility rule and stable IDs',()=>{
 const before=JSON.stringify(catalog),s=catalogStats(catalog.restaurants);
 assert.equal(s.total,catalog.restaurants.length);assert.equal(s.searchable,catalog.restaurants.filter(isPublicRestaurant).length);
 assert.equal(s.complete+s.missing.length,s.total);assert.equal(JSON.stringify(catalog),before);
 assert.ok(s.regions.length>0);assert.ok(s.regions.every(x=>x.count>0&&x.count<=s.searchable));
 assert.deepEqual(unavailable('no_data'),{state:'unavailable',value:null,reason:'no_data'});
});
test('operations are session protected and logout invalidates access',async()=>{
 let state=emptyState(),version=0,calls=0;
 const store={read:async()=>({version,state:structuredClone(state)}),write:async(v,s)=>{if(v!==version)return false;version++;state=s;return true;}};
 const env={ADMIN_SECRET:'test-secret-'.repeat(5),ADMIN_PASSWORD:'test-password'};
 const handler=createConsole({store,refs:{records:[],geography:{},cuisines:{}},operations:async()=>{calls++;return {source:'test-only'};}});
 const req=(path,options={})=>handler(new Request('https://culipassia.com/api/'+path,options),env);
 assert.equal((await req('operations')).status,401);assert.equal(calls,0);
 const login=await req('login',{method:'POST',headers:{Origin:'https://culipassia.com','Content-Type':'application/json'},body:JSON.stringify({password:env.ADMIN_PASSWORD})});
 const Cookie=login.headers.get('Set-Cookie').split(';')[0];
 const session=await(await req('session',{headers:{Cookie}})).json();
 const r=await req('operations',{headers:{Cookie}});assert.equal(r.status,200);assert.equal(calls,1);assert.match(r.headers.get('Cache-Control'),/no-store/);
 assert.equal((await req('operations',{method:'POST',headers:{Cookie,Origin:'https://culipassia.com','Content-Type':'application/json'},body:'{}'})).status,403);
 await req('logout',{method:'POST',headers:{Cookie,Origin:'https://culipassia.com','Content-Type':'application/json','X-CSRF-Token':session.csrf},body:'{}'});
 assert.equal((await req('operations',{headers:{Cookie}})).status,401);assert.equal(calls,1);
});
