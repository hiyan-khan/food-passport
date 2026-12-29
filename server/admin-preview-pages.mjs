import site from './restricted-pages.mjs';
import {previewAdmin} from '../console/preview.mjs';
export default {async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(path==='/admin'||path.startsWith('/admin/'))return previewAdmin(request,env);
  // The preview never exposes account or legacy administration APIs.
  if(/^\/api\/(account|admin)(?:\/|$)/i.test(path))
    return Response.json({error:'disabled_in_admin_preview'},{status:403,headers:{'Cache-Control':'no-store'}});
  return site.fetch(request,env,ctx);
}};
