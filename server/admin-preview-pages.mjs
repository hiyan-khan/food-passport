import {previewAdmin,PREVIEW_HOST} from '../console/preview.mjs';
import {accessIdentity} from '../console/server.mjs';
const headers={'Cache-Control':'no-store, private','X-Robots-Tag':'noindex, nofollow, noarchive',
  'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
const deny=(status,error)=>Response.json({error},{status,headers});
export default {async fetch(request,env,ctx){
  const url=new URL(request.url),path=url.pathname;
  // Pages deployment hashes and branch aliases must never serve this console.
  if(url.protocol!=='https:' || url.hostname!==PREVIEW_HOST)return deny(404,'not_found');
  // Protect the entire origin, including HTML, assets and unknown routes.
  const actor=await accessIdentity(request,env);
  if(!actor || !/^[^@\s]+@gmail\.com$/i.test(actor))return deny(401,'access_required');
  if(path==='/admin'||path.startsWith('/admin/'))return previewAdmin(request,env);
  if(path==='/' && ['GET','HEAD'].includes(request.method))return new Response(null,{status:308,headers:{...headers,Location:'/admin/'}});
  if(/^\/api\/(account|admin)(?:\/|$)/i.test(path))
    return deny(403,'disabled_in_admin_preview');
  // No public site, account APIs, or fallback static asset route in this project.
  return deny(404,'not_found');
}};
