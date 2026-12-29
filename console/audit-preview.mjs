import {readFile,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
const text=await readFile(join(homedir(),'.food-passport/cloudflare.env'),'utf8');
const config=Object.fromEntries(text.split(/\r?\n/).filter(l=>l.includes('=')&&!l.startsWith('#')).map(l=>{
  const i=l.indexOf('=');return [l.slice(0,i).trim(),l.slice(i+1).trim().replace(/^(['"])(.*)\1$/,'$2')];}));
const root='https://api.cloudflare.com/client/v4',account=config.CLOUDFLARE_ACCOUNT_ID;
async function get(path){
  try{const r=await fetch(root+path,{headers:{Authorization:'Bearer '+config.CLOUDFLARE_API_TOKEN},redirect:'error'});
    const j=await r.json();return r.ok&&j.success?{ok:true,data:j.result}:{ok:false,status:r.status};}
  catch{return {ok:false,status:'transport_error'};}
}
const p=await get('/accounts/'+account+'/pages/projects/food-passport-preview');
const a=await get('/accounts/'+account+'/access/apps?per_page=100');
const zones=await get('/zones?name=culipassia.com');
const project=p.data;
const names=vars=>Object.fromEntries(Object.entries(vars||{}).map(([k,v])=>[k,v.type||'unknown']));
const result={checkedAt:new Date().toISOString(),project:p.ok?{
  name:project.name,productionBranch:project.production_branch,domains:project.domains,
  previewVariables:names(project.deployment_configs?.preview?.env_vars),
  productionVariables:names(project.deployment_configs?.production?.env_vars),
  latestDeployment:project.latest_deployment&&{id:project.latest_deployment.id,url:project.latest_deployment.url,
    environment:project.latest_deployment.environment,branch:project.latest_deployment.deployment_trigger?.metadata?.branch},
  previewUrls:project.latest_deployment?.aliases||[]
}:p,access:a.ok?{readable:true,apps:a.data.filter(x=>JSON.stringify([x.domain,x.destinations]).includes('food-passport-preview'))
  .map(x=>({id:x.id,name:x.name,domain:x.domain,type:x.type,audPresent:!!x.aud,
    destinations:(x.destinations||[]).map(d=>d.uri),policies:undefined}))}:{readable:false,status:a.status},
  zonesReadable:zones.ok};
if(a.ok)for(const app of result.access.apps){
  const policies=await get('/accounts/'+account+'/access/apps/'+app.id+'/policies?per_page=100');
  app.policyRead=policies.ok?{count:policies.data.length,decisions:policies.data.map(x=>x.decision),
    exactEmailAllowOnly:policies.data.length===1&&policies.data[0].decision==='allow'&&
      (policies.data[0].include||[]).length>0&&(policies.data[0].include||[]).every(i=>!!i.email)&&
      !(policies.data[0].exclude||[]).length&&!(policies.data[0].require||[]).length}:{status:policies.status};
}
await writeFile(new URL('../docs/ADMIN-V12-PREVIEW-CLOUDFLARE-AUDIT.json',import.meta.url),JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
