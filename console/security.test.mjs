import test from 'node:test';
import assert from 'node:assert/strict';
import {createConsole,emptyState,accessIdentity} from './server.mjs';
import {readFile} from 'node:fs/promises';
const geography=JSON.parse(await readFile(new URL('../data/global/geography.json',import.meta.url)));
const cuisines=JSON.parse(await readFile(new URL('../data/global/cuisines.json',import.meta.url)));
function setup(){
  let version=0,state=emptyState();
  const store={async read(){return {version,state:structuredClone(state)};},async write(v,s){if(v!==version)return false;state=s;version++;return true;}};
  const handler=createConsole({store,refs:{geography,cuisines,records:[]},identity:async req=>req.headers.get('X-Test-Identity'),
    sendMail:async()=> 'accepted'});
  const env={ADMIN_SECRET:'a'.repeat(64)};
  let cookie='',csrf='';
  const call=(path,{method='GET',body={},origin='https://admin.example',identity='tester@example.com',token=csrf}={})=>
    handler(new Request('https://admin.example'+path,{method,headers:{...(identity?{'X-Test-Identity':identity}:{}),
      ...(cookie?{Cookie:cookie}:{}),'Origin':origin,'X-CSRF-Token':token,'Content-Type':'application/json'},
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
  assert.equal((await t.store.read()).state.audit.length,4);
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
  r=await post('/api/drafts/fixture-123/submit',{revision:draft.revision});assert.equal(r.status,200);draft=await r.json();
  assert.equal((await post('/api/drafts/fixture-123/decide',{revision:draft.revision,decision:'accepted',note:''})).status,400);
  r=await post('/api/drafts/fixture-123/decide',{revision:draft.revision,decision:'accepted',note:'Test evidence'});
  assert.equal(r.status,200);
  assert.equal((await post('/api/drafts',{record,revision:99})).status,409);
  assert.equal((await t.call('/api/drafts/fixture-123/export')).status,200);
});
test('invalid Access assertions fail closed',async()=>{
  assert.equal(await accessIdentity(new Request('https://admin.example'),{}),null);
  assert.equal(await accessIdentity(new Request('https://admin.example',{headers:{'Cf-Access-Jwt-Assertion':'a.b.c'}}),
    {ACCESS_ISSUER:'https://team.cloudflareaccess.com',ACCESS_AUD:'aud',ADMIN_EMAILS:'test@example.com'}),null);
});
test('rate limit fails closed',async()=>{
  const t=setup();await t.login();
  for(let i=0;i<120;i++)assert.equal((await t.call('/api/bootstrap')).status,200);
  assert.equal((await t.call('/api/bootstrap')).status,429);
});
