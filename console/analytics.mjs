const unavailable=reason=>({state:'unavailable',value:null,reason});
const missing=()=>({...unavailable('cloudflare_account_analytics_permission'),state:'not_connected'});
export function analyticsErrorReason(errors){
 const message=(errors||[]).map(e=>String(e?.message||'')).join(' ').toLowerCase();
 if(/not authorized|authorization denied|permission|forbidden|access denied/.test(message))return 'cloudflare_account_permission_denied';
 if(/rate limit|too many requests/.test(message))return 'analytics_rate_limit';
 if(/limit|retention|older than|time range|maximum duration/.test(message))return 'analytics_range_limit';
 if(/cannot query field|unknown|invalid|parse|variable|validation|not defined/.test(message))return 'analytics_query_invalid';
 return 'analytics_dataset_permission';
}
function windowFor(range,now){
 const day=86400000,start=Math.floor((now+32400000)/day)*day-32400000;
 return {from:range==='today'?start:range==='yesterday'?start-day:range==='week'?start-6*day:start-29*day,to:range==='yesterday'?start:now};
}
async function accountQuery(env,query,variables,fetcher){
 const r=await fetcher('https://api.cloudflare.com/client/v4/graphql',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+env.ADMIN_CF_ANALYTICS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({query,variables:{account:env.ADMIN_CF_ACCOUNT_ID,...variables}})});
 if(!r.ok)return unavailable('http_'+r.status);
 const data=await r.json();
 if(data.errors?.length){
  const reason=analyticsErrorReason(data.errors);
  let detail=String(data.errors[0]?.message||'').slice(0,500);
  for(const value of [env.ADMIN_CF_ANALYTICS_TOKEN,env.ADMIN_CF_ACCOUNT_ID])if(value)detail=detail.split(value).join('[redacted]');
  detail=detail.replace(/Bearer\s+\S+/gi,'Bearer [redacted]').replace(/\b[a-f0-9]{32,}\b/gi,'[redacted]').slice(0,240);
  return {...unavailable(reason),detail};
 }
 if(!data.data?.viewer?.accounts?.[0])return unavailable('analytics_account_unavailable');
 return {state:'normal',value:data.data.viewer.accounts[0]};
}
export async function readWebAnalytics(env,range='month',fetcher=fetch,now=Date.now()){
 if(!env.ADMIN_CF_ANALYTICS_TOKEN||!/^[a-f0-9]{32}$/.test(env.ADMIN_CF_ACCOUNT_ID||''))return missing();
 if(range==='all')return unavailable('analytics_retention');
 const {from,to}=windowFor(range,now);
 const filter={datetime_geq:new Date(from).toISOString(),datetime_lt:new Date(to).toISOString(),requestHost:'culipassia.com'};
 const query=`query($account:string,$filter:AccountRumPageloadEventsAdaptiveGroupsFilter_InputObject!){
 viewer{accounts(filter:{accountTag:$account}){
 totals:rumPageloadEventsAdaptiveGroups(limit:1,filter:$filter){count}
 series:rumPageloadEventsAdaptiveGroups(limit:1000,filter:$filter,orderBy:[datetimeHour_ASC]){count dimensions{datetimeHour}}
 countries:rumPageloadEventsAdaptiveGroups(limit:100,filter:$filter,orderBy:[count_DESC]){count dimensions{countryName}}
 pages:rumPageloadEventsAdaptiveGroups(limit:20,filter:$filter,orderBy:[count_DESC]){count dimensions{requestPath}}
 referrers:rumPageloadEventsAdaptiveGroups(limit:20,filter:$filter,orderBy:[count_DESC]){count dimensions{refererHost}}
 devices:rumPageloadEventsAdaptiveGroups(limit:20,filter:$filter,orderBy:[count_DESC]){count dimensions{deviceType}}
 browsers:rumPageloadEventsAdaptiveGroups(limit:20,filter:$filter,orderBy:[count_DESC]){count dimensions{userAgentBrowser}}
 os:rumPageloadEventsAdaptiveGroups(limit:20,filter:$filter,orderBy:[count_DESC]){count dimensions{userAgentOs}}
 }}}`;
 try{
 const r=await accountQuery(env,query,{filter},fetcher);if(r.state!=='normal')return r;
 const v=r.value;if(!v.totals?.length)return unavailable('analytics_no_data');
 if(v.series.length>=1000)return unavailable('analytics_result_limit');
 return {state:'normal',source:'Cloudflare Web Analytics · sampled',value:{pv:v.totals[0].count,uv:null,series:v.series,countries:v.countries,paths:v.pages,referrers:v.referrers,devices:v.devices,browsers:v.browsers,os:v.os,from:new Date(from).toISOString(),to:new Date(to).toISOString()},reason:'unique_visitors_unavailable'};
 }catch{return unavailable('upstream_failed');}
}
export async function readFunctions(env,range='month',fetcher=fetch,now=Date.now()){
 if(!env.ADMIN_CF_ANALYTICS_TOKEN||!/^[a-f0-9]{32}$/.test(env.ADMIN_CF_ACCOUNT_ID||''))return missing();
 if(range==='all')return unavailable('analytics_retention');
 const {from,to}=windowFor(range,now);
 const filter={datetime_geq:new Date(from).toISOString(),datetime_lt:new Date(to).toISOString(),scriptName:env.ADMIN_CF_FUNCTION_SCRIPT||'food-passport'};
 const query=`query($account:string,$filter:AccountPagesFunctionsInvocationsAdaptiveGroupsFilter_InputObject!){
 viewer{accounts(filter:{accountTag:$account}){
 totals:pagesFunctionsInvocationsAdaptiveGroups(limit:1,filter:$filter){sum{requests errors}}
 series:pagesFunctionsInvocationsAdaptiveGroups(limit:1000,filter:$filter,orderBy:[datetimeHour_ASC]){sum{requests errors} dimensions{datetimeHour}}
 }}}`;
 try{
 const r=await accountQuery(env,query,{filter},fetcher);if(r.state!=='normal')return r;
 if(!r.value.totals?.length)return unavailable('analytics_no_data');
 if(r.value.series.length>=1000)return unavailable('analytics_result_limit');
 const {requests,errors}=r.value.totals[0].sum;
 return {state:'normal',source:'Cloudflare Pages Functions · sampled',value:{requests,errors,errorRate:requests?errors/requests*100:null,series:r.value.series}};
 }catch{return unavailable('upstream_failed');}
}
