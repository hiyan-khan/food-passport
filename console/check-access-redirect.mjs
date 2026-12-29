import {readFile,writeFile} from 'node:fs/promises';import {homedir} from 'node:os';import {join} from 'node:path';
const cfg=Object.fromEntries((await readFile(join(homedir(),'.food-passport/cloudflare.env'),'utf8')).split(/\r?\n/).filter(l=>l.includes('=')&&!l.startsWith('#')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i).trim(),l.slice(i+1).trim().replace(/^(['"])(.*)\1$/,'$2')]}));
const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+cfg.CLOUDFLARE_ACCOUNT_ID+'/pages/projects/food-passport-preview',{headers:{Authorization:'Bearer '+cfg.CLOUDFLARE_API_TOKEN}});
const vars=(await r.json()).result.deployment_configs.preview.env_vars;
const aud=vars.ACCESS_AUD?.value,issuer=vars.ACCESS_ISSUER?.value;
const hosts=['development-admin-console-v1.food-passport-preview.pages.dev','food-passport-preview.pages.dev','fix-rc6-26-1-globe-ownership.food-passport-preview.pages.dev','bca12071.food-passport-preview.pages.dev'];
const checks=[];
for(const host of hosts)for(const path of ['/admin','/admin/','/admin/api/bootstrap','/admin/api/login','/admin/api/unknown','/']){
 try{
 const res=await fetch('https://'+host+path,{redirect:'manual',method:path.endsWith('login')?'POST':'GET',...(path.endsWith('login')?{headers:{'Content-Type':'application/json'},body:'{}'}:{})});
 const location=res.headers.get('location');let u;try{u=location?new URL(location,'https://'+host):null}catch{}
 checks.push({host,path,status:res.status,accessIssuerMatches:u?.origin===issuer,audMatches:!!aud&&u?.searchParams.get('kid')===aud,
  kidPresent:!!u?.searchParams.get('kid')});
 }catch{checks.push({host,path,status:'transport_error'});}
}
const report={checkedAt:new Date().toISOString(),checks,warning:'Redirect query is unauthenticated context only; it does not prove the Access policy or a valid JWT.'};
await writeFile(new URL('../docs/ADMIN-V12-ACCESS-REDIRECT-CHECK.json',import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify({checks:checks.map(({host,path,status,accessIssuerMatches,audMatches,kidPresent})=>({host,path,status,accessIssuerMatches,audMatches,kidPresent}))}));
