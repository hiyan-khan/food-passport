import {createConsole,accessIdentity} from './server.mjs';
import {readRemoteBusiness} from './business-reader.mjs';
import {consoleInviteAction} from '../server/invites.mjs';
import geography from '../data/global/geography.json' with {type:'json'};
import cuisines from '../data/global/cuisines.json' with {type:'json'};
import catalog from '../data/cities/tokyo/restaurants.json' with {type:'json'};

const headers={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow, noarchive',
  'Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
const deny=(status,code)=>Response.json({error:code},{status,headers});
function storage(env){
  if(env.ADMIN_STORE_ENABLED!=='true' || !env.ADMIN_STORE_KEY)return null;
  const key=env.ADMIN_STORE_KEY, h={apikey:key,'Content-Type':'application/json',Prefer:'return=representation'};
  if(key.startsWith('eyJ'))h.Authorization='Bearer '+key;
  const endpoint='https://cvamoknezejnuqloxpat.supabase.co/rest/v1/culi_console_state';
  return {async read(){
    const r=await fetch(endpoint+'?id=eq.console&select=version,state',{headers:h,redirect:'error'});
    if(!r.ok)throw new Error('store_unavailable');const rows=await r.json();
    if(rows.length!==1)throw new Error('store_uninitialized');return rows[0];
  },async write(version,state){
    const r=await fetch(endpoint+'?id=eq.console&version=eq.'+encodeURIComponent(version),{
      method:'PATCH',headers:h,redirect:'error',body:JSON.stringify({version:version+1,state})});
    if(!r.ok)throw new Error('store_unavailable');return (await r.json()).length===1;
  }};
}
export async function productionAdmin(request,env,ctx){
  const url=new URL(request.url);
  if(env.ADMIN_ENABLED!=='true' || typeof env.ADMIN_PASSWORD!=='string' || env.ADMIN_PASSWORD.length<12 ||
    typeof env.ADMIN_SECRET!=='string' || env.ADMIN_SECRET.length<32 || env.ADMIN_SECRET===env.ADMIN_PASSWORD)
    return deny(503,'admin_not_configured');
  const actor=await accessIdentity(request,env);
  if(!actor || !/^[^@\s]+@gmail\.com$/i.test(actor))return deny(401,'access_required');
  const store=storage(env);if(!store)return deny(503,'store_not_configured');
  if(url.pathname==='/admin')return new Response(null,{status:308,headers:{...headers,Location:'/admin/'}});
  if(url.pathname.startsWith('/admin/api/')){
    url.pathname=url.pathname.slice('/admin'.length);
    const inner=new Request(url,request);
    const businessAction=env.ADMIN_INVITE_WRITES_ENABLED==='true'
      ? (action,input,who)=>consoleInviteAction(env,action,input,who,fetch,ctx) : undefined;
    const result=await createConsole({store,refs:{geography,cuisines,records:catalog.restaurants},
      identity:async()=>actor,businessAction,isolatedInvites:false})(inner,env);
    if(url.pathname==='/api/bootstrap' && result.ok){
      try{
        const data=await result.json();
        const business=await readRemoteBusiness({...env,BUSINESS_READ_ENABLED:'true',
          ACCOUNT_SUPABASE_URL:env.SUPABASE_URL,ACCOUNT_READ_KEY:env.SUPABASE_SERVICE_ROLE_KEY,
          DEV_SUPABASE_URL:'https://cvamoknezejnuqloxpat.supabase.co',DEV_READ_KEY:env.ADMIN_STORE_KEY});
        data.mode='production';data.version=catalog.dataVersion;data.dev={heads:business.dev.heads};
        data.capabilities={inviteWrites:env.ADMIN_INVITE_WRITES_ENABLED==='true',mail:env.ADMIN_MAIL_ENABLED==='true',revoke:env.INVITE_REVOKE_ENABLED==='true'};
        data.users=business.users;data.invites=business.invites.map(i=>({...i,
          registration:i.status==='revoked'?'revoked':i.registered?'registered':'pending',
          status:i.status==='revoked'?'revoked':'active',mail:i.emailStatus}));
        data.audit=[...data.audit,...business.audit.slice(0,100).map(a=>({at:a.at,action:'account.'+a.action,actor:'账户系统',target:a.result}))]
          .sort((a,b)=>new Date(b.at)-new Date(a.at));
        return Response.json(data,{headers});
      }catch{return deny(502,'business_read_failed');}
    }
    return result;
  }
  const name=url.pathname.slice('/admin/'.length)||'index.html';
  if(!['GET','HEAD'].includes(request.method)||!['index.html','ui.mjs','ui.css','logo.svg'].includes(name))return deny(404,'not_found');
  url.pathname='/admin/'+name;
  const clean=new Headers(request.headers);clean.delete('Cookie');clean.delete('Authorization');clean.delete('Cf-Access-Jwt-Assertion');
  const asset=await env.ASSETS.fetch(new Request(url,{method:request.method,headers:clean}));
  const h=new Headers(asset.headers);for(const [k,v] of Object.entries(headers))h.set(k,v);
  return new Response(asset.body,{status:asset.status,headers:h});
}
