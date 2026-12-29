import {expect,it} from 'vitest';
import {createAdminStore} from '../console/admin-store.mjs';
import {createConsole} from '../console/server.mjs';
import {readRemoteBusiness} from '../console/business-reader.mjs';

it('supports password login on the production compatibility date without following redirects',async()=>{
  const env={ADMIN_SECRET:'test-secret-'.repeat(5),ADMIN_PASSWORD:'test-password-123',ADMIN_DEV_PUBLIC_KEY:'sb_publishable_test'};
  let version=0,state={invites:[],drafts:[],audit:[],limits:{}};
  const store=await createAdminStore(env,async(url,options)=>{
    // Construct a runtime Request to catch unsupported redirect modes.
    const req=new Request(url,options),input=await req.json();
    expect(req.redirect).toBe('manual');
    if(url.endsWith('culi_console_read_v1'))return Response.json({version,state});
    if(input.p_version!==version)return Response.json(false);
    state=input.p_state;version++;return Response.json(true);
  });
  const handler=createConsole({store,refs:{geography:{},cuisines:{},records:[]}});
  const login=password=>handler(new Request('https://culipassia.com/api/login',{method:'POST',
    headers:{Origin:'https://culipassia.com','Content-Type':'application/json'},body:JSON.stringify({password})}),env);
  expect((await login('wrong')).status).toBe(401);
  const success=await login(env.ADMIN_PASSWORD);
  expect(success.status).toBe(200);
  expect(success.headers.get('Set-Cookie')).toContain('HttpOnly');
  expect(state.audit[0].action).toBe('session.login');
});

it('rejects upstream redirects without forwarding credentials',async()=>{
  const store=await createAdminStore({ADMIN_SECRET:'test-secret-'.repeat(5),ADMIN_DEV_PUBLIC_KEY:'sb_publishable_test'},
    async(url,options)=>{expect(options.redirect).toBe('manual');return new Response(null,{status:302,headers:{Location:'https://example.invalid'}});});
  await expect(store.read()).rejects.toThrow('store_unavailable');
  await expect(readRemoteBusiness({BUSINESS_READ_ENABLED:'true',ACCOUNT_SUPABASE_URL:'https://ntlovpzuiurbhfnxgbql.supabase.co',
    DEV_SUPABASE_URL:'https://cvamoknezejnuqloxpat.supabase.co',ACCOUNT_READ_KEY:'test',DEV_READ_KEY:'test'},
    async(url,options)=>{expect(options.redirect).toBe('manual');return new Response(null,{status:302});})).rejects.toThrow('business_read_failed');
});
