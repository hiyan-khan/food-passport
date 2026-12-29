export const ADMIN_BRANCH='development/admin-console-v1';
export const ADMIN_PROJECT_HOST='culipassia-admin-preview.pages.dev';
export function assertAdminPreviewBuild(env){
  if(env.CF_PAGES_BRANCH!==ADMIN_BRANCH)
    throw new Error('Admin preview requires CF_PAGES_BRANCH='+ADMIN_BRANCH);
  if(env.CF_PAGES==='1' || env.CF_PAGES_URL){
    let url;try{url=new URL(env.CF_PAGES_URL);}catch{throw new Error('Admin preview requires a valid CF_PAGES_URL');}
    if(url.protocol!=='https:' || (url.hostname!==ADMIN_PROJECT_HOST &&
      !/^[a-z0-9-]+\.culipassia-admin-preview\.pages\.dev$/.test(url.hostname)))
      throw new Error('Admin preview requires the dedicated Pages project');
  }
}
export function isAdminProjectUrl(value){
  try{const host=new URL(value).hostname;return host===ADMIN_PROJECT_HOST ||
    /^[a-z0-9-]+\.culipassia-admin-preview\.pages\.dev$/.test(host);}catch{return false;}
}
