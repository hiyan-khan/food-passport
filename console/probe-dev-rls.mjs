import {readFile} from 'node:fs/promises';import {homedir} from 'node:os';import {join} from 'node:path';
const cfg=Object.fromEntries((await readFile(join(homedir(),'.food-passport/cloudflare.env'),'utf8')).split(/\r?\n/).filter(l=>l.includes('=')&&!l.startsWith('#')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i).trim(),l.slice(i+1).trim().replace(/^(['"])(.*)\1$/,'$2')]}));
const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+cfg.CLOUDFLARE_ACCOUNT_ID+'/pages/projects/food-passport-preview',{headers:{Authorization:'Bearer '+cfg.CLOUDFLARE_API_TOKEN}});
const vars=(await r.json()).result.deployment_configs.preview.env_vars;
const key=vars.FOOD_PASSPORT_DEV_PUBLISHABLE_KEY?.value;
const result={publishablePresent:typeof key==='string'&&!!key};
if(result.publishablePresent)try{
 const response=await fetch('https://cvamoknezejnuqloxpat.supabase.co/rest/v1/culi_console_state?select=version&id=eq.console',{headers:{apikey:key},redirect:'error'});
 let rows=null;if(response.ok)rows=await response.json();
 result.anonymousReadStatus=response.status;result.exposedRows=Array.isArray(rows)?rows.length:0;
}catch{result.transportError=true}
console.log(JSON.stringify(result));
