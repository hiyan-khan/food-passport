import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminStore} from './admin-store.mjs';
import {previewAdmin,PREVIEW_HOST} from './preview.mjs';
import previewPages from '../server/admin-preview-pages.mjs';
test('opaque secret uses apikey only and targets the isolated project',async()=>{
 const key='sb_secret_'+crypto.randomUUID(), calls=[];
 const store=createAdminStore({ADMIN_STORE_ENABLED:'true',ADMIN_STORE_KEY:key},async(url,options)=>{
   calls.push({url,options});return Response.json([{version:1,state:{}}]);});
 assert.ok(store);assert.equal((await store.read()).version,1);assert.equal(await store.write(1,{}),true);
 for(const {url,options} of calls){assert.equal(new URL(url).hostname,'cvamoknezejnuqloxpat.supabase.co');
   assert.equal(options.headers.apikey,key);assert.equal(options.headers.Authorization,undefined);assert.equal(options.redirect,'error');}
 assert.equal(createAdminStore({ADMIN_STORE_ENABLED:'true',ADMIN_STORE_KEY:'sb_publishable_invalid'}),null);
 assert.equal(createAdminStore({ADMIN_STORE_ENABLED:'false',ADMIN_STORE_KEY:key}),null);
});
test('preview enforces host, signed Access identity, password, CSRF and disabled writes',async()=>{
 const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const jwk=await crypto.subtle.exportKey('jwk',pair.publicKey);jwk.kid='fixture';
 const env={ADMIN_ENABLED:'true',ADMIN_STORE_ENABLED:'true',ADMIN_STORE_KEY:'sb_secret_'+crypto.randomUUID(),
  ADMIN_PASSWORD:crypto.randomUUID(),ADMIN_SECRET:crypto.randomUUID()+crypto.randomUUID(),
  ACCESS_ISSUER:'https://test.cloudflareaccess.com',ACCESS_AUD:'test-audience',ADMIN_EMAILS:'admin@gmail.com'};
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 async function jwt(email='admin@gmail.com',exp=Math.floor(Date.now()/1000)+60){
  const msg=enc({alg:'RS256',kid:'fixture'})+'.'+enc({iss:env.ACCESS_ISSUER,aud:[env.ACCESS_AUD],email,exp});
  return msg+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,Buffer.from(msg))).toString('base64url');
 }
 let version=0,state={invites:[],drafts:[],audit:[],limits:{}};
 const original=globalThis.fetch;
 globalThis.fetch=async(url,opt={})=>{
  if(String(url).endsWith('/cdn-cgi/access/certs'))return Response.json({keys:[jwk]});
  if(String(url).includes('/fp_catalog_heads'))return Response.json([]);
  if(String(url).includes('/culi_console_state')){
   if(opt.method==='PATCH'){const next=JSON.parse(opt.body);version=next.version;state=next.state;return Response.json([{version}]);}
   return Response.json([{version,state:structuredClone(state)}]);
  }
  throw Error('unexpected_network');
 };
 try{
 const base='https://'+PREVIEW_HOST,token=await jwt();
 const call=(path,{host=base,assertion=token,body,cookie='',csrf=''}={})=>previewAdmin(new Request(host+path,{
   method:body?'POST':'GET',headers:{'Cf-Access-Jwt-Assertion':assertion,Origin:host,Cookie:cookie,'X-CSRF-Token':csrf,'Content-Type':'application/json'},
   ...(body?{body:JSON.stringify(body)}:{})}),env);
 assert.equal((await call('/admin/',{host:'https://other.food-passport-preview.pages.dev'})).status,503);
 const edge=(host,path,assertion='')=>previewPages.fetch(new Request('https://'+host+path,{
   headers:{'Cf-Access-Jwt-Assertion':assertion}}),env,{});
 for(const path of ['/','/admin/','/admin/ui.mjs','/admin/api/bootstrap','/unknown'])
   assert.equal((await edge(PREVIEW_HOST,path)).status,401);
 for(const host of ['abc123.culipassia-admin-preview.pages.dev','other.culipassia-admin-preview.pages.dev','culipassia.com'])
   assert.equal((await edge(host,'/admin/api/bootstrap',token)).status,404);
 assert.equal((await edge(PREVIEW_HOST,'/api/account/status',token)).status,403);
 assert.equal((await edge(PREVIEW_HOST,'/api/admin/invites',token)).status,403);
 assert.equal((await edge(PREVIEW_HOST,'/unknown',token)).status,404);
 assert.equal((await edge(PREVIEW_HOST,'/',token)).status,308);
 assert.equal((await previewPages.fetch(new Request(base+'/admin/',{headers:{'Cf-Access-Jwt-Assertion':token}}),
   {...env,ADMIN_ENABLED:'false'},{})).status,503);
 assert.equal((await call('/admin/api/bootstrap',{assertion:''})).status,401);
 assert.equal((await call('/admin/api/bootstrap',{assertion:await jwt('other@gmail.com')})).status,401);
 assert.equal((await call('/admin/api/bootstrap',{assertion:await jwt('admin@gmail.com',1)})).status,401);
 assert.equal((await call('/admin/api/session')).status,401);
 for(let i=0;i<4;i++)assert.equal((await call('/admin/api/login',{body:{password:'wrong'}})).status,401);
 assert.equal((await call('/admin/api/login',{body:{password:'wrong'}})).status,429);
 assert.equal((await call('/admin/api/login',{body:{password:env.ADMIN_PASSWORD}})).status,429);
 state.passwordAttempts={};
 const login=await call('/admin/api/login',{body:{password:env.ADMIN_PASSWORD}});assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie').split(';')[0];assert.match(login.headers.get('set-cookie'),/Secure;?$/);
 const session=await call('/admin/api/session',{cookie});const {csrf}=await session.json();
 assert.equal((await call('/admin/api/drafts',{cookie,body:{record:{id:'fixture'}},csrf:'bad'})).status,403);
 assert.equal((await call('/admin/api/business/invites/send',{cookie,csrf,body:{email:'a@example.invalid'}})).status,403);
 const bootstrap=await call('/admin/api/bootstrap',{cookie});assert.equal(bootstrap.status,200);assert.equal((await bootstrap.json()).mode,'preview');
 assert.equal((await call('/admin/api/logout',{cookie,csrf,body:{}})).status,200);
 assert.equal((await call('/admin/api/session',{cookie})).status,401);
 assert.ok(state.audit.some(a=>a.action==='session.password_failed'));
 }finally{globalThis.fetch=original;}
});
