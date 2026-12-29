import {readFile,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
const cfg=Object.fromEntries((await readFile(join(homedir(),'.food-passport/cloudflare.env'),'utf8')).split(/\r?\n/).filter(l=>l.includes('=')&&!l.startsWith('#')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i).trim(),l.slice(i+1).trim().replace(/^(['"])(.*)\1$/,'$2')]}));
const root='https://api.cloudflare.com/client/v4',a=cfg.CLOUDFLARE_ACCOUNT_ID;
async function get(path){try{const r=await fetch(root+path,{headers:{Authorization:'Bearer '+cfg.CLOUDFLARE_API_TOKEN},redirect:'error'});const j=await r.json();return {status:r.status,ok:r.ok&&j.success,data:j.result,info:j.result_info};}catch{return {status:'transport',ok:false};}}
const p=await get('/accounts/'+a+'/pages/projects/food-passport-preview'),v=p.data?.deployment_configs?.preview?.env_vars||{};
const plain=k=>v[k]?.type==='plain_text'?v[k].value:undefined;
const apps=await get('/accounts/'+a+'/access/apps?per_page=100');
const org=await get('/accounts/'+a+'/access/organizations');
const branches=p.data?.source?.config||{};
const result={checkedAt:new Date().toISOString(),accessApps:{status:apps.status,count:Array.isArray(apps.data)?apps.data.length:null,
 total:apps.info?.total_count??null},organization:{status:org.status,domainMatches:!!org.data?.auth_domain&&('https://'+org.data.auth_domain===plain('ACCESS_ISSUER'))},
 branchControls:{previewDeploymentSetting:branches.preview_deployment_setting||null,previewIncludes:branches.preview_branch_includes||[],previewExcludes:branches.preview_branch_excludes||[]},
 previewAccountUrlHost:(()=>{try{return new URL(plain('SUPABASE_URL')).hostname}catch{return null}})(),
 previewAdminEnabledValue:plain('ADMIN_ENABLED')==='true'?'true':plain('ADMIN_ENABLED')==='false'?'false':'other',
 secretScope:'Pages preview environment shared across preview deployments; branch build controls restrict automatic builds only.'};
await writeFile(new URL('../docs/ADMIN-V12-PREVIEW-SCOPE.json',import.meta.url),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
