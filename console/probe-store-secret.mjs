import {readFile} from 'node:fs/promises';import {homedir} from 'node:os';import {join} from 'node:path';
const cfg=Object.fromEntries((await readFile(join(homedir(),'.food-passport/cloudflare.env'),'utf8')).split(/\r?\n/).filter(l=>l.includes('=')&&!l.startsWith('#')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i).trim(),l.slice(i+1).trim().replace(/^(['"])(.*)\1$/,'$2')]}));
const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+cfg.CLOUDFLARE_ACCOUNT_ID+'/pages/projects/food-passport-preview',{headers:{Authorization:'Bearer '+cfg.CLOUDFLARE_API_TOKEN}});
const j=await r.json(),v=j.result?.deployment_configs?.preview?.env_vars||{};
const key=v.ADMIN_STORE_KEY?.value;
let test={possible:false};
if(typeof key==='string'&&/^(sb_secret_|eyJ)/.test(key)){
 try{const res=await fetch('https://cvamoknezejnuqloxpat.supabase.co/rest/v1/culi_console_state?select=version&id=eq.console',{headers:{apikey:key,...(key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})},redirect:'error'});
 const rows=res.ok?await res.json():null;test={possible:true,status:res.status,oneRow:Array.isArray(rows)&&rows.length===1};
 }catch{test={possible:true,transportError:true};}
}
console.log(JSON.stringify({projectRead:r.ok,storeSecretValueReturned:typeof key==='string'&&!!key,storeSecretRecognized:typeof key==='string'&&/^(sb_secret_|eyJ)/.test(key),readOnlyTest:test}));
