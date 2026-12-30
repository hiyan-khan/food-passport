import {isPublicRestaurant} from '../app/catalog/eligibility.mjs';
import {readTraffic} from './traffic.mjs';
import {readWebAnalytics,readFunctions} from './analytics.mjs';
import {explorationCatalog} from '../app/catalog/queries.mjs';
import {DIETARY_KEYS,verifiedDiet,verifiedMethods} from '../app/catalog/attributes.mjs';
import geography from '../data/global/geography.json' with {type:'json'};
import cuisines from '../data/global/cuisines.json' with {type:'json'};
const cache=new Map();
const ttl=300000;
export const unavailable=(reason,state='unavailable')=>({state,value:null,reason});
const ok=value=>({state:'normal',value});
async function cached(key,fn){
 const entry=cache.get(key);if(entry&&entry.until>Date.now())return entry.promise;
 const promise=fn().then(value=>{if(!Array.isArray(value))value.checkedAt=new Date().toISOString();return value;}).catch(()=>({...unavailable('upstream_failed'),checkedAt:new Date().toISOString()}));
 cache.set(key,{until:Date.now()+ttl,promise});return promise;
}
async function json(url,headers={},options={}){
 let r;const start=Date.now();try{r=await fetch(url,{headers,redirect:'manual',signal:AbortSignal.timeout(10000),...options});}catch{return unavailable('upstream_failed','error');}
 if(!r.ok)return unavailable(r.status===401?'upstream_credentials':r.status===403&&url.includes('github.com')?'github_permission_or_rate_limit':'http_'+r.status,r.status>=500?'error':'unavailable');
 return {state:'normal',value:await r.json(),latency:Date.now()-start};
}
export function catalogStats(records){
 const exploration=explorationCatalog(records.map(r=>({country_id:r.country_id,restaurants:[{...r,city_id:'tokyo'}]})),{...geography,cuisineRegions:cuisines.cuisineRegions},'tokyo');
 const distribution=(nodes,kind)=>nodes.map(x=>({name:x.id,count:exploration.rowsFor(kind,x.id).length})).filter(x=>x.count).sort((a,b)=>b.count-a.count);
 const group=fn=>Object.entries(records.reduce((a,r)=>{for(const v of fn(r))if(v)a[v]=(a[v]||0)+1;return a;},{})).map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count);
 const missing=records.map(r=>({id:r.id,name:r.name,fields:[
 ...(!Number.isFinite(r.lat)||!Number.isFinite(r.lon)?['coordinates']:[]),...(!r.address?['address']:[]),
 ...(!r.image&&!r.image_url&&!r.photos?.length?['image']:[]),...(!r.country_id||!r.cuisine_region_ids?.length?['cuisine']:[])
 ]})).filter(r=>r.fields.length);
 const keys=new Map(),duplicates=[];
 for(const r of records){const key=[r.name,r.address].map(v=>String(v||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'')).join('|');
 if(keys.has(key))duplicates.push({id:r.id,other:keys.get(key),name:r.name});else keys.set(key,r.id);}
 return {total:records.length,searchable:records.filter(isPublicRestaurant).length,states:group(r=>[r.release_status||'unknown']),
 countries:distribution(geography.countries,'country'),regions:distribution(geography.geographicRegions,'region'),cuisines:distribution(cuisines.cuisineRegions,'local'),
 dietary:group(r=>DIETARY_KEYS.filter(k=>verifiedDiet(r,k))),methods:group(r=>[...new Set(verifiedMethods(r).map(x=>x.method))]),
 brands:group(r=>[r.brand_id]),missing,duplicates,complete:records.length-missing.length};
}
export async function readOperations(env,records,fetchAssets,range='month'){
 const checkedAt=new Date().toISOString();
 const accountKey=env.SUPABASE_SERVICE_ROLE_KEY;
 const account=await cached('account:'+env.SUPABASE_URL,async()=>{
 if(env.SUPABASE_URL!=='https://ntlovpzuiurbhfnxgbql.supabase.co'||!accountKey)return unavailable('account_configuration','not_connected');
 const headers={apikey:accountKey,'Content-Type':'application/json'};
 if(accountKey.startsWith('eyJ'))headers.Authorization='Bearer '+accountKey;
 return json(env.SUPABASE_URL+'/rest/v1/rpc/culi_admin_operations_v2',headers,{method:'POST',body:'{}'});
 });
 const cf=await cached('cloudflare',async()=>{
 const token=env.ADMIN_CF_READ_TOKEN||env.ADMIN_CF_ANALYTICS_TOKEN;
 const fallback=async()=>{
 const r=await json('https://raw.githubusercontent.com/hiyan-khan/food-passport/main/release/releases.json');
 if(r.state!=='normal')return unavailable('cloudflare_read_token','not_connected');
 return {...ok(Object.entries(r.value.releases||{}).filter(([,x])=>x.deployment).map(([name,x])=>({name,id:x.deployment,createdAt:x.releasedAt||x.releasedOn,status:'release_record',commit:x.commit})).slice(0,8)),source:'GitHub release registry',live:false};
 };
 if(!token||!env.ADMIN_CF_ACCOUNT_ID)return fallback();
 const r=await json(`https://api.cloudflare.com/client/v4/accounts/${env.ADMIN_CF_ACCOUNT_ID}/pages/projects/food-passport/deployments?per_page=5`,{Authorization:'Bearer '+token});
 if(r.state!=='normal'||!r.value.success)return fallback();
 return ok(r.value.result.filter(x=>x.environment==='production').map(x=>({id:x.id,createdAt:x.created_on,status:x.latest_stage?.status,commit:x.deployment_trigger?.metadata?.commit_hash})));
 });
 const repositories=await cached('github',async()=>{
 const names=['hiyan-khan/food-passport',env.ADMIN_ANDROID_REPO||'hiyan-khan/culipassia-android',env.ADMIN_BRAND_REPO||'hiyan-khan/culipassia-assets'];
 return Promise.all(names.map(async name=>{
 if(!name||!/^[-\w]+\/[-.\w]+$/.test(name))return {name:null,...unavailable('repository_configuration','not_connected')};
 const headers={'User-Agent':'Culipassia-Admin','Accept':'application/vnd.github+json',...(env.ADMIN_GITHUB_TOKEN?{Authorization:'Bearer '+env.ADMIN_GITHUB_TOKEN}:{})};
 const r=await json('https://api.github.com/repos/'+name,headers);
 if(r.state!=='normal'){
  if(name==='hiyan-khan/food-passport'&&!env.ADMIN_GITHUB_TOKEN){
   const fallback=await json('https://raw.githubusercontent.com/hiyan-khan/food-passport/main/release/releases.json');
   if(fallback.state==='normal'){
    const last=Object.entries(fallback.value.releases||{}).find(([,v])=>v.deployment);
    if(last)return {name,state:'normal',source:'release_registry_only',live:false,commit:last[1].commit,release:last[0],reason:r.reason};
   }
  }
  return {name,...r};
 }
 const [commits,runs,release,prs]=await Promise.all(['/commits?per_page=1','/actions/runs?per_page=1','/releases/latest','/pulls?state=open&per_page=100'].map(p=>json('https://api.github.com/repos/'+name+p,headers)));
 return {name,state:'normal',url:r.value.html_url,updatedAt:r.value.pushed_at,openItems:r.value.open_issues_count,
 commit:commits.value?.[0]?.sha||null,build:runs.value?.workflow_runs?.[0]?.conclusion||runs.value?.workflow_runs?.[0]?.status||null,
 release:release.value?.tag_name||null,pullRequests:prs.state==='normal'?prs.value.length:null,pullRequestsTruncated:prs.value?.length===100};
 }));
 });
 const mail=await cached('resend',async()=>{
 if(!env.ADMIN_RESEND_READ_KEY)return unavailable('resend_read_permission','not_connected');
 const r=await json('https://api.resend.com/emails?limit=100',{Authorization:'Bearer '+(env.ADMIN_RESEND_READ_KEY)});
 if(r.state!=='normal')return r;
 const counts={};for(const e of r.value.data||[])counts[e.last_event]=(counts[e.last_event]||0)+1;
 return ok({sample:(r.value.data||[]).length,hasMore:!!r.value.has_more,states:counts});
 });
 const mailUsage=await cached('resend-usage',async()=>{
 if(!env.ADMIN_RESEND_READ_KEY)return unavailable('resend_read_permission','not_connected');
 const r=await json('https://api.resend.com/usage',{Authorization:'Bearer '+(env.ADMIN_RESEND_READ_KEY)});
 if(r.state!=='normal')return r;
 const safe={};for(const period of ['daily','monthly']){const v=r.value.emails?.[period];if(v)safe[period]={used:v.used,limit:v.limit,sent:v.sent,received:v.received,resetsAt:v.resets_at};}
 return ok(safe);
 });
 let version=null;try{version=await (await fetchAssets()).json();}catch{}
 return {checkedAt,cacheSeconds:300,timezone:'Asia/Tokyo',account,cloudflare:cf,repositories,mail,mailUsage,
 catalog:catalogStats(records),version,
 traffic:await cached('traffic:'+range,()=>readTraffic(env,range)),
 webAnalytics:await cached('web:'+range,()=>readWebAnalytics(env,range)),
 functions:await cached('functions:'+range,()=>readFunctions(env,range)),
 activity:unavailable('no_activity_event_history'),search:unavailable('no_search_event_history'),
 storage:unavailable('supabase_management_permission','not_connected'),billing:unavailable('billing_api_permission','not_connected')};
}
