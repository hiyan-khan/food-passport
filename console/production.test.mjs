import test from 'node:test';
import assert from 'node:assert/strict';
import {productionAdmin} from './production.mjs';

test('production console requires canonical HTTPS and explicit configuration',async()=>{
  for(const url of ['https://other.example/admin/','http://culipassia.com/admin/','https://culipassia.com/admin/']){
    const r=await productionAdmin(new Request(url),{});
    assert.equal(r.status,503);assert.match(r.headers.get('cache-control'),/no-store/);
  }
});

test('password-only session protects every console API without Access',async()=>{
  const env={ADMIN_ENABLED:'true',ADMIN_PASSWORD:crypto.randomUUID(),ADMIN_SECRET:crypto.randomUUID()+crypto.randomUUID(),
    ADMIN_DEV_PUBLIC_KEY:'sb_publishable_test',ASSETS:{fetch:async()=>new Response('login')}};
  const original=globalThis.fetch;
  let state={invites:[],drafts:[],audit:[],limits:{}},version=0;
  globalThis.fetch=async(url,options)=>{
    const name=new URL(url).pathname.split('/').at(-1),input=JSON.parse(options.body);
    assert.equal(typeof input.p_token,'string');
    if(name==='culi_console_read_v1')return Response.json({version,state});
    if(name==='culi_console_write_v1'){
      if(input.p_version!==version)return Response.json(false);
      state=input.p_state;version++;return Response.json(true);
    }
    throw Error('unexpected upstream');
  };
  try{
    const origin='https://culipassia.com';
    const call=(path,body,cookie='',csrf='',originHeader=origin)=>productionAdmin(new Request(origin+path,{
      method:body?'POST':'GET',headers:{Origin:originHeader,Cookie:cookie,'Content-Type':'application/json','X-CSRF-Token':csrf},
      ...(body?{body:JSON.stringify(body)}:{})}),env);
    assert.equal((await call('/admin/')).status,200);
    for(const path of ['/admin/api/session','/admin/api/bootstrap','/admin/api/drafts'])assert.equal((await call(path)).status,401);
    assert.equal((await call('/admin/api/login',{password:env.ADMIN_PASSWORD},'','','https://evil.example')).status,403);
    const login=await call('/admin/api/login',{password:env.ADMIN_PASSWORD});
    assert.equal(login.status,200);
    const set=login.headers.get('set-cookie');assert.match(set,/Secure/);assert.match(set,/HttpOnly/);assert.match(set,/SameSite=Strict/);
    const cookie=set.split(';')[0],session=await call('/admin/api/session',undefined,cookie);
    const {csrf}=await session.json();
    assert.equal((await call('/admin/api/logout',{},cookie,'wrong')).status,403);
    assert.equal((await call('/admin/api/logout',{},cookie,csrf)).status,200);
    assert.equal((await call('/admin/api/session',undefined,cookie)).status,401);
    for(let i=0;i<4;i++)assert.equal((await call('/admin/api/login',{password:'wrong'})).status,401);
    assert.equal((await call('/admin/api/login',{password:'wrong'})).status,429);
  }finally{globalThis.fetch=original;}
});
