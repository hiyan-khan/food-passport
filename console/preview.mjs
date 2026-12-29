import {createConsole,accessIdentity} from './server.mjs';
import {createAdminStore} from './admin-store.mjs';
import geography from '../data/global/geography.json' with {type:'json'};
import cuisines from '../data/global/cuisines.json' with {type:'json'};
import catalog from '../data/cities/tokyo/restaurants.json' with {type:'json'};
export const PREVIEW_HOST='development-admin-console-v1.food-passport-preview.pages.dev';
const headers={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow, noarchive',
  'Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
const deny=(status,error)=>Response.json({error},{status,headers});
export async function previewAdmin(request,env){
  const url=new URL(request.url);
  if(url.hostname!==PREVIEW_HOST || env.ADMIN_ENABLED!=='true' ||
    typeof env.ADMIN_PASSWORD!=='string' || env.ADMIN_PASSWORD.length<12 || env.ADMIN_PASSWORD.length>256 ||
    typeof env.ADMIN_SECRET!=='string' || env.ADMIN_SECRET.length<32 || env.ADMIN_SECRET===env.ADMIN_PASSWORD)
    return deny(503,'preview_not_configured');
  const actor=await accessIdentity(request,env);
  if(!actor || !/^[^@\s]+@gmail\.com$/i.test(actor))return deny(401,'access_required');
  const store=createAdminStore(env);if(!store)return deny(503,'store_not_configured');
  if(url.pathname==='/admin')return new Response(null,{status:308,headers:{...headers,Location:'/admin/'}});
  if(url.pathname.startsWith('/admin/api/')){
    url.pathname=url.pathname.slice('/admin'.length);
    const result=await createConsole({store,refs:{geography,cuisines,records:catalog.restaurants},
      identity:async()=>actor,isolatedInvites:false})(new Request(url,request),env);
    if(url.pathname==='/api/bootstrap' && result.ok){
      try{
        const key=env.ADMIN_STORE_KEY;
        const r=await fetch('https://cvamoknezejnuqloxpat.supabase.co/rest/v1/fp_catalog_heads?select=city_id,version,updated_at&order=city_id',{
          headers:{apikey:key,'User-Agent':'Culipassia-Admin-Console/1.2',
            ...(key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})},redirect:'error'});
        if(!r.ok)return deny(502,'dev_read_failed');
        const data=await result.json();data.mode='preview';data.version=catalog.dataVersion;
        data.dev={heads:await r.json()};data.users=[];data.invites=[];
        data.capabilities={inviteWrites:false,mail:false,revoke:false};
        return Response.json(data,{headers});
      }catch{return deny(502,'dev_read_failed');}
    }
    return result;
  }
  const name=url.pathname.slice('/admin/'.length)||'index.html';
  if(!['GET','HEAD'].includes(request.method)||!['index.html','ui.mjs','ui.css','logo.svg'].includes(name))return deny(404,'not_found');
  url.pathname='/admin/'+name;
  const asset=await env.ASSETS.fetch(new Request(url,{method:request.method}));
  const h=new Headers(asset.headers);for(const [k,v] of Object.entries(headers))h.set(k,v);
  return new Response(asset.body,{status:asset.status,headers:h});
}
