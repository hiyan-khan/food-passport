import { createConsole, emptyState } from './server.mjs';
import geography from '../data/global/geography.json' with {type:'json'};
import cuisines from '../data/global/cuisines.json' with {type:'json'};

// This worker is deployed separately from the public site. Only an isolated
// Supabase project may be configured. The production project is denied explicitly.
function storage(env) {
  const url=env.CONSOLE_STORE_URL?.replace(/\/$/,'');
  if(env.CONSOLE_ISOLATED!=='true' || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url||'') ||
    url.includes('ntlovpzuiurbhfnxgbql') || !env.CONSOLE_STORE_KEY) return null;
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
    const url=new URL(request.url);
    const secureHeaders={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff',
      'X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
    if(!url.protocol.startsWith('https')) return new Response('HTTPS required',{status:403,headers:secureHeaders});
    // Assets receive the same identity check as APIs, including alternate asset URLs.
    const {accessIdentity}=await import('./server.mjs');
    if(!await accessIdentity(request,env)) return new Response('Access required',{status:401,headers:secureHeaders});
    const store=storage(env); if(!store) return new Response('Isolated storage required',{status:503,headers:secureHeaders});
    if(url.pathname.startsWith('/api/')) {
      const sendMail=env.RESEND_API_KEY && env.CONSOLE_MAIL_FROM && env.CONSOLE_TEST_RECIPIENTS ? async (row,mail)=>{
        const allowed=env.CONSOLE_TEST_RECIPIENTS.split(',').map(s=>s.trim().toLowerCase());
        if(!allowed.includes(row.email)) return 'failed';
        const res=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'error',headers:{
          Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'console-'+row.id},
          body:JSON.stringify({from:env.CONSOLE_MAIL_FROM,to:[row.email],subject:mail.subject,html:mail.html,text:mail.text})});
        return res.ok?'accepted':res.status>=500?'unknown':'failed';
      } : null;
      // References are isolated fixtures until an approved catalog snapshot is supplied.
      const refs={geography,cuisines,records:[]};
      return createConsole({store,refs,sendMail})(request,env);
    }
    if(!['GET','HEAD'].includes(request.method) || !['/','/index.html','/ui.mjs','/ui.css','/logo.svg'].includes(url.pathname))
      return new Response('Not found',{status:404,headers:secureHeaders});
    const asset=await env.ASSETS.fetch(request); const headers=new Headers(asset.headers);
    for(const [k,v] of Object.entries(secureHeaders)) headers.set(k,v);
    return new Response(asset.body,{status:asset.status,headers});
  }
};
