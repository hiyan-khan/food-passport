import {readFile,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const cfg=Object.fromEntries((await readFile(join(homedir(),'.food-passport/cloudflare.env'),'utf8')).split(/\r?\n/).filter(l=>l.includes('=')&&!l.startsWith('#')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i).trim(),l.slice(i+1).trim().replace(/^(['"])(.*)\1$/,'$2')]}));
const root='https://api.cloudflare.com/client/v4',account=cfg.CLOUDFLARE_ACCOUNT_ID;
async function get(path){try{const r=await fetch(root+path,{headers:{Authorization:'Bearer '+cfg.CLOUDFLARE_API_TOKEN},redirect:'error'});const j=await r.json();return {status:r.status,ok:r.ok&&j.success,data:j.result};}catch{return {ok:false,status:'transport'};}}
const p=await get('/accounts/'+account+'/pages/projects/food-passport-preview');
const v=p.data?.deployment_configs?.preview?.env_vars||{};
const val=k=>v[k]?.type==='plain_text'?v[k].value:undefined;
const issuer=val('ACCESS_ISSUER'),aud=val('ACCESS_AUD'),emails=val('ADMIN_EMAILS');
const flag=k=>({present:!!v[k],type:v[k]?.type||null,enabled:val(k)==='true'});
const required=['ACCESS_AUD','ACCESS_ISSUER','ADMIN_EMAILS','ADMIN_ENABLED','ADMIN_PASSWORD','ADMIN_SECRET','ADMIN_STORE_ENABLED','ADMIN_STORE_KEY','SUPABASE_URL'];
const domains=['https://food-passport-preview.pages.dev','https://fix-rc6-26-1-globe-ownership.food-passport-preview.pages.dev','https://bca12071.food-passport-preview.pages.dev'];
const probes=[];
for(const domain of domains)for(const path of ['/admin','/admin/','/admin/api/bootstrap','/admin/api/login']){
 try{const r=await fetch(domain+path,{redirect:'manual',method:path.endsWith('/login')?'POST':'GET',...(path.endsWith('/login')?{headers:{'Content-Type':'application/json'},body:'{}'}:{})});
 const loc=r.headers.get('location');let dest=null;try{dest=loc?new URL(loc,domain).hostname:null;}catch{}
 probes.push({host:new URL(domain).hostname,path,status:r.status,redirectHost:dest,cache:r.headers.get('cache-control')});
 }catch{probes.push({host:new URL(domain).hostname,path,status:'transport_error'});}
}
const out={checkedAt:new Date().toISOString(),required:Object.fromEntries(required.map(k=>[k,{present:!!v[k],type:v[k]?.type||null}])),
 issuerValid:/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer||''),issuerHost:issuer?(()=>{try{return new URL(issuer).hostname}catch{return null}})():null,
 audPresent:!!aud,audFingerprint:aud?createHash('sha256').update(aud).digest('hex').slice(0,12):null,
 gmailAllowlistCount:typeof emails==='string'?emails.split(',').filter(x=>/^[^@\s]+@gmail\.com$/i.test(x.trim())).length:0,
 flags:Object.fromEntries(['ADMIN_ENABLED','ADMIN_STORE_ENABLED','ADMIN_INVITE_WRITES_ENABLED','ADMIN_MAIL_ENABLED','INVITE_REVOKE_ENABLED','ACCOUNT_ENABLED','ACCOUNT_NATIVE_ENABLED','ACCOUNT_GOOGLE_ENABLED','ACCOUNT_TEST_MODE'].map(k=>[k,flag(k)])),
 probes};
await writeFile(new URL('./../docs/ADMIN-V12-PREVIEW-PROBES.json',import.meta.url),JSON.stringify(out,null,2));console.log(JSON.stringify(out));
