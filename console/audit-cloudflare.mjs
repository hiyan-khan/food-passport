import {readFile,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
const text=await readFile(join(homedir(),'.food-passport/cloudflare.env'),'utf8');
const config=Object.fromEntries(text.split(/\r?\n/).filter(l=>l.includes('=')&&!l.startsWith('#')).map(l=>{
  const i=l.indexOf('=');return [l.slice(0,i).trim(),l.slice(i+1).trim().replace(/^(['"])(.*)\1$/,'$2')];}));
const base='https://api.cloudflare.com/client/v4/accounts/'+config.CLOUDFLARE_ACCOUNT_ID;
async function get(path){
  try{const r=await fetch(base+path,{headers:{Authorization:'Bearer '+config.CLOUDFLARE_API_TOKEN},redirect:'error'});
    const j=await r.json();return r.ok&&j.success?{ok:true,data:j.result}:{ok:false,status:r.status};
  }catch{return {ok:false,status:'transport_error'};}
}
const project=await get('/pages/projects/food-passport');
const apps=await get('/access/apps?per_page=100');
const workers=await get('/workers/scripts');
const p=project.data;
const relevant=apps.ok?apps.data.filter(a=>String(a.domain||'').includes('culipassia.com')||
  (a.destinations||[]).some(d=>String(d.uri||'').includes('culipassia.com'))):[];
const zoneResponse=await fetch('https://api.cloudflare.com/client/v4/zones?name=culipassia.com',{
  headers:{Authorization:'Bearer '+config.CLOUDFLARE_API_TOKEN},redirect:'error'}).then(r=>r.json()).catch(()=>null);
const zone=zoneResponse?.result?.[0];
let zoneApps=null;
if(zone) {
  const r=await fetch('https://api.cloudflare.com/client/v4/zones/'+zone.id+'/access/apps?per_page=100',{
    headers:{Authorization:'Bearer '+config.CLOUDFLARE_API_TOKEN},redirect:'error'}).catch(()=>null);
  const j=await r?.json().catch(()=>null);
  zoneApps=j?.success?{count:j.result.length,domains:j.result.map(a=>a.domain)}:{status:r?.status||'transport_error'};
}
const result={checkedAt:new Date().toISOString(),
  pages:project.ok?{name:p.name,domains:p.domains,productionBranch:p.production_branch,
    deploymentId:p.canonical_deployment?.id,buildCommit:p.canonical_deployment?.deployment_trigger?.metadata?.commit_hash,
    productionSecretNames:Object.keys(p.deployment_configs?.production?.env_vars||{}).sort()}:project,
  access:apps.ok?{readable:true,appCount:apps.data.length,domains:apps.data.map(a=>a.domain),zoneFound:!!zone,zoneApps,matchingApps:relevant.map(a=>({name:a.name,domain:a.domain,type:a.type,audPresent:!!a.aud}))}:{readable:false,status:apps.status},
  workers:workers.ok?{readable:true,names:workers.data.map(w=>w.id).filter(n=>/culipassia|admin|food-passport/i.test(n))}:{readable:false,status:workers.status}};
await writeFile(new URL('../docs/ADMIN-V12-CLOUDFLARE-AUDIT.json',import.meta.url),JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
