import test from 'node:test';
import assert from 'node:assert/strict';
import {createConsole,emptyState,accessIdentity} from './server.mjs';
import {readFile} from 'node:fs/promises';
import {createHmac} from 'node:crypto';
const geography=JSON.parse(await readFile(new URL('../data/global/geography.json',import.meta.url)));
const cuisines=JSON.parse(await readFile(new URL('../data/global/cuisines.json',import.meta.url)));
function setup(records=[]){
  let version=0,state=emptyState();
  const store={async read(){return {version,state:structuredClone(state)};},async write(v,s){if(v!==version)return false;state=s;version++;return true;}};
  const handler=createConsole({store,refs:{geography,cuisines,records},passwordRequired:false,identity:async req=>req.headers.get('X-Test-Identity'),
    sendMail:async()=> 'accepted'});
  const env={ADMIN_SECRET:'a'.repeat(64)};
  let cookie='',csrf='';
  const call=(path,{method='GET',body={},origin='https://admin.example',identity='tester@example.com',token=csrf,overrideCookie}={})=>
    handler(new Request('https://admin.example'+path,{method,headers:{...(identity?{'X-Test-Identity':identity}:{}),
      ...((overrideCookie||cookie)?{Cookie:overrideCookie||cookie}:{}),'Origin':origin,'X-CSRF-Token':token,'Content-Type':'application/json'},
      ...(method==='GET'?{}:{body:JSON.stringify(body)})}),env);
  const login=async()=>{const res=await call('/api/session');cookie=res.headers.get('Set-Cookie').split(';')[0];csrf=(await res.json()).csrf;};
  return {call,login,store};
}
test('all APIs require identity and session; origin and CSRF enforced',async()=>{
  const t=setup();
  for(const path of ['/api/session','/api/bootstrap','/api/invites','/api/drafts','/api/unknown'])
    assert.equal((await t.call(path,{identity:''})).status,401);
  assert.equal((await t.call('/api/bootstrap')).status,401);
  await t.login();
  assert.equal((await t.call('/api/invites',{method:'POST',body:{text:'x@example.com'},origin:'https://evil.example'})).status,403);
  assert.equal((await t.call('/api/invites',{method:'POST',body:{text:'x@example.com'},token:'bad'})).status,403);
  assert.equal((await t.call('/api/bootstrap',{identity:'other@example.com'})).status,401);
});
test('invite lifecycle and audit, no duplicate active invites',async()=>{
  const t=setup();await t.login();
  const post=async(p,b)=>{const r=await t.call(p,{method:'POST',body:b});assert.equal(r.status,200);return r.json();};
  const [item]=await post('/api/invites',{text:'Test@example.com',locale:'en-US'});
  assert.equal((await post('/api/invites',{text:'test@example.com'}))[0].result,'exists');
  assert.equal((await post('/api/invites/'+item.id+'/send',{})).mail,'accepted');
  assert.equal((await post('/api/invites/'+item.id+'/revoke',{})).status,'revoked');
  assert.equal((await t.call('/api/invites/'+item.id+'/send',{method:'POST'})).status,409);
  assert.equal((await t.store.read()).state.audit.length,5);
});
test('review gate, stable ID, revision conflicts and export',async()=>{
  const t=setup();await t.login();
  const post=(p,b)=>t.call(p,{method:'POST',body:b});
  const record={id:'fixture-123',name:'Test venue',country_id:'jp',cuisine_region_ids:[],operating_status:'unknown',
    description_localized:{'zh-CN':'测试','ja-JP':'テスト','en-US':'Test'}};
  const proof={status:'verified',sources:['https://example.com/venue'],checked_on:'2026-12-29',confidence:'medium'};
  record.candidate_provenance={name:proof,description_localized:proof};
  let r=await post('/api/drafts',{record});assert.equal(r.status,200);let draft=await r.json();
  assert.equal((await t.call('/api/drafts/fixture-123/export')).status,409);
  assert.equal((await post('/api/drafts',{record,revision:0})).status,409);
  assert.equal((await post('/api/drafts/fixture-123/submit',{revision:draft.revision})).status,409);
  r=await post('/api/drafts/fixture-123/verify',{revision:draft.revision});assert.equal(r.status,200);draft=await r.json();
  r=await post('/api/drafts/fixture-123/submit',{revision:draft.revision});assert.equal(r.status,200);draft=await r.json();
  assert.equal((await post('/api/drafts/fixture-123/decide',{revision:draft.revision,decision:'accepted',note:''})).status,400);
  r=await post('/api/drafts/fixture-123/decide',{revision:draft.revision,decision:'accepted',note:'Test evidence'});
  assert.equal(r.status,200);
  assert.equal((await post('/api/drafts',{record,revision:99})).status,409);
  assert.equal((await t.call('/api/drafts/fixture-123/export')).status,200);
  const preview=await (await t.call('/api/drafts/fixture-123/release-preview')).json();
  assert.equal(preview.publicationEnabled,false);assert.ok(preview.digest);
});
test('invalid Access assertions fail closed',async()=>{
  assert.equal(await accessIdentity(new Request('https://admin.example'),{}),null);
  assert.equal(await accessIdentity(new Request('https://admin.example',{headers:{'Cf-Access-Jwt-Assertion':'a.b.c'}}),
    {ACCESS_ISSUER:'https://team.cloudflareaccess.com',ACCESS_AUD:'aud',ADMIN_EMAILS:'test@example.com'}),null);
});
test('Access JWT signature, audience, expiry and allowlist',async()=>{
  const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,
    publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey);jwk.kid='test';
  const env={ACCESS_ISSUER:'https://team.cloudflareaccess.com',ACCESS_AUD:'aud',ADMIN_EMAILS:'admin@example.com'};
  const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  async function token(claims){
    const content=enc({alg:'RS256',kid:'test'})+'.'+enc(claims);
    const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(content));
    return content+'.'+Buffer.from(sig).toString('base64url');
  }
  const claims={iss:env.ACCESS_ISSUER,aud:['aud'],email:'admin@example.com',exp:Math.floor(Date.now()/1000)+60};
  const check=async c=>accessIdentity(new Request('https://example.com',{headers:{'Cf-Access-Jwt-Assertion':await token(c)}}),
    env,async()=>Response.json({keys:[jwk]}));
  assert.equal(await check(claims),'admin@example.com');
  assert.equal(await check({...claims,aud:'wrong'}),null);
  assert.equal(await check({...claims,exp:1}),null);
  assert.equal(await check({...claims,email:'other@example.com'}),null);
});
test('remote business reader rejects unconfigured environments before network access',async()=>{
  const {readRemoteBusiness}=await import('./business-reader.mjs');
  let calls=0;
  await assert.rejects(readRemoteBusiness({},async()=>{calls++;}));
  assert.equal(calls,0);
});
test('real catalog import retains identity and blocks protected mapping changes',async()=>{
  const catalog=JSON.parse(await readFile(new URL('../data/cities/tokyo/restaurants.json',import.meta.url)));
  const row=catalog.restaurants.find(r=>r.release_status==='verified');
  const t=setup(catalog.restaurants);await t.login();
  let r=await t.call('/api/drafts/'+row.id+'/import',{method:'POST'});assert.equal(r.status,200);
  let d=await r.json();const record={...d.record,country_id:row.country_id==='jp'?'cn':'jp'};
  r=await t.call('/api/drafts',{method:'POST',body:{record,revision:d.revision}});assert.equal(r.status,200);d=await r.json();
  r=await t.call('/api/drafts/'+row.id+'/verify',{method:'POST',body:{revision:d.revision}});
  assert.equal(r.status,422);assert.match(JSON.stringify(await r.json()),/protected_field/);
});
test('logout clears session and requires CSRF',async()=>{
  const t=setup();await t.login();
  assert.equal((await t.call('/api/logout',{method:'POST',token:'invalid'})).status,403);
  const r=await t.call('/api/logout',{method:'POST'});
  assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/Max-Age=0/);
  assert.equal((await t.call('/api/bootstrap')).status,401);
});
test('expired signed sessions are rejected',async()=>{
  const t=setup();
  const payload=Buffer.from(JSON.stringify({actor:'tester@example.com',nonce:'expired',exp:1})).toString('base64url');
  const sig=createHmac('sha256','a'.repeat(64)).update('session:'+payload).digest('base64url');
  const r=await t.call('/api/bootstrap',{overrideCookie:'__Host-culi_admin='+payload+'.'+sig});
  assert.equal(r.status,401);
});
test('rate limit fails closed',async()=>{
  const t=setup();await t.login();
  for(let i=0;i<120;i++)assert.equal((await t.call('/api/bootstrap')).status,200);
  assert.equal((await t.call('/api/bootstrap')).status,429);
});
test('password gate, lockout, secure cookies and revocation',async()=>{
  const password=crypto.randomUUID()+crypto.randomUUID(), secret=crypto.randomUUID()+crypto.randomUUID();
  let version=0,state=emptyState();
  const store={async read(){return {version,state:structuredClone(state)};},async write(v,s){if(v!==version)return false;state=s;version++;return true;}};
  const handler=createConsole({store,refs:{geography,cuisines,records:[]},identity:async()=> 'admin@gmail.com'});
  const call=(path,env={ADMIN_PASSWORD:password,ADMIN_SECRET:secret},body, cookie='',csrf='')=>handler(new Request('https://admin.example'+path,{
    method:body?'POST':'GET',headers:{Origin:'https://admin.example','Content-Type':'application/json',Cookie:cookie,'X-CSRF-Token':csrf},
    ...(body?{body:JSON.stringify(body)}:{})}),env);
  assert.equal((await call('/api/session',{})).status,503);
  assert.equal((await call('/api/session')).status,401);
  let r=await call('/api/login',undefined,{password});assert.equal(r.status,200);
  const set=r.headers.get('set-cookie');assert.match(set,/Secure/);assert.match(set,/HttpOnly/);assert.match(set,/SameSite=Strict/);
  const cookie=set.split(';')[0];
  r=await call('/api/session',undefined,undefined,cookie);assert.equal(r.status,200);const {csrf}=await r.json();
  assert.equal((await call('/api/logout',undefined,{},cookie,'wrong')).status,403);
  assert.equal((await call('/api/logout',undefined,{},cookie,csrf)).status,200);
  assert.equal((await call('/api/session',undefined,undefined,cookie)).status,401);
  for(let i=0;i<4;i++)assert.equal((await call('/api/login',undefined,{password:'incorrect'})).status,401);
  assert.equal((await call('/api/login',undefined,{password:'incorrect'})).status,429);
  assert.equal((await call('/api/login',undefined,{password})).status,429);
  const lock=Object.values(state.passwordAttempts)[0];assert.ok(lock.until>Date.now()+890000);
});

test('real invitation actions require explicit confirmation and audit',async()=>{
  let version=0,state=emptyState(),calls=[];
  const store={async read(){return {version,state:structuredClone(state)};},async write(v,s){if(v!==version)return false;state=s;version++;return true;}};
  const handler=createConsole({store,refs:{geography,cuisines,records:[]},passwordRequired:false,
    identity:async()=> 'admin@gmail.com',businessAction:async(a,b)=>{calls.push([a,b.email]);return {ok:true};}});
  const env={ADMIN_SECRET:crypto.randomUUID()+crypto.randomUUID()};
  const base='https://admin.example';
  let r=await handler(new Request(base+'/api/session'),env);
  const cookie=r.headers.get('set-cookie').split(';')[0],{csrf}=await r.json();
  const post=body=>handler(new Request(base+'/api/business/invites/revoke',{method:'POST',headers:{Origin:base,Cookie:cookie,'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)}),env);
  const input={email:'test@example.com',requestId:crypto.randomUUID()};
  assert.equal((await post(input)).status,400);assert.equal(calls.length,0);
  assert.equal((await post({...input,confirm:input.email})).status,200);assert.equal(calls.length,1);
  assert.ok(state.audit.some(a=>a.action==='invite.revoke.completed'));
});
