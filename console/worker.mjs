import { createConsole, emptyState } from './server.mjs';
import geography from '../data/global/geography.json' with {type:'json'};
import cuisines from '../data/global/cuisines.json' with {type:'json'};
import catalog from '../data/cities/tokyo/restaurants.json' with {type:'json'};
import {readRemoteBusiness} from './business-reader.mjs';

// This worker is deployed separately from the public site. Only an isolated
// Supabase project may be configured. The production project is denied explicitly.
function storage(env) {
  const url=env.CONSOLE_STORE_URL?.replace(/\/$/,'');
  if(env.CONSOLE_ISOLATED!=='true' || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url||'') ||
    (url.includes('ntlovpzuiurbhfnxgbql') || url.includes('cvamoknezejnuqloxpat')) || !env.CONSOLE_STORE_KEY) return null;
  const key=env.CONSOLE_STORE_KEY;
  const headers={apikey:key,'Content-Type':'application/json',Prefer:'return=representation'};
  if(key.startsWith('eyJ')) headers.Authorization='Bearer '+key;
  const endpoint=url+'/rest/v1/culi_console_state';
  return {
    async read() {
      const res=await fetch(endpoint+'?id=eq.console&select=version,state',{headers,redirect:'error'});
      if(!res.ok) throw new Error('store_unavailable');
      const rows=await res.json(); if(rows.length!==1) throw new Error('store_uninitialized');
      return rows[0];
    },
    async write(version,state) {
      const res=await fetch(endpoint+'?id=eq.console&version=eq.'+encodeURIComponent(version),{
        method:'PATCH',headers,redirect:'error',body:JSON.stringify({version:version+1,state})});
      if(!res.ok) throw new Error('store_unavailable');
      return (await res.json()).length===1;
    }
  };
}
export default {
  async fetch(request,env) {
    const original=new URL(request.url),url=new URL(request.url);
    if(url.pathname==='/admin')return Response.redirect(url.origin+'/admin/',308);
    if(url.pathname.startsWith('/admin/')){
      url.pathname=url.pathname.slice('/admin'.length);
      request=new Request(url,request);
    }
    const secureHeaders={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff',
      'X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
    if(!url.protocol.startsWith('https')) return new Response('HTTPS required',{status:403,headers:secureHeaders});
    // Assets receive the same identity check as APIs, including alternate asset URLs.
    const {accessIdentity}=await import('./server.mjs');
    if(!await accessIdentity(request,env)) return new Response('Access required',{status:401,headers:secureHeaders});
    const store=storage(env); if(!store) return new Response('Isolated storage required',{status:503,headers:secureHeaders});
    if(url.pathname.startsWith('/api/')) {
      // Phase one permits local draft storage and read-only business access.
      // No account mutations, mail sends or publication routes are exposed.
      if(request.method!=='GET' && !['/api/drafts','/api/logout'].includes(url.pathname) && !/^\/api\/drafts\/[\w-]+\/(import|verify|submit|decide)$/.test(url.pathname))
        return Response.json({error:'business_writes_disabled'},{status:403,headers:secureHeaders});
      const refs={geography,cuisines,records:catalog.restaurants};
      const result=await createConsole({store,refs})(request,env);
      if(url.pathname==='/api/bootstrap' && result.ok) {
        try{
          const data=await result.json(),business=await readRemoteBusiness(env);
          data.mode='live-readonly';data.version=catalog.dataVersion;data.dev={heads:business.dev.heads};
          data.users=business.users;data.invites=business.invites.map(i=>({...i,
            registration:i.status==='revoked'?'revoked':i.registered?'registered':'pending',
            status:i.status==='revoked'?'revoked':'active',mail:i.emailStatus}));
          data.audit=[...data.audit,...business.audit.slice(0,100).map(a=>({at:a.at,action:'account.'+a.action,actor:'账户系统',target:a.result}))];
          return Response.json(data,{headers:secureHeaders});
        }catch{return Response.json({error:'business_read_failed'},{status:502,headers:secureHeaders});}
      }
      return result;
    }
    if(!['GET','HEAD'].includes(request.method) || !['/','/index.html','/ui.mjs','/ui.css','/logo.svg'].includes(url.pathname))
      return new Response('Not found',{status:404,headers:secureHeaders});
    const assetUrl=new URL(request.url);if(assetUrl.pathname==='/')assetUrl.pathname='/index.html';
    const asset=await env.ASSETS.fetch(new Request(assetUrl,request)); const headers=new Headers(asset.headers);
    for(const [k,v] of Object.entries(secureHeaders)) headers.set(k,v);
    return new Response(asset.body,{status:asset.status,headers});
  }
};
