// Official hostname-scoped GraphQL dataset. HTTP counts are never labeled PV/UV.
export async function readTraffic(env,range='month',fetcher=fetch,now=Date.now()){
 const unavailable=reason=>({state:'unavailable',value:null,reason});
 if(!env.ADMIN_CF_ANALYTICS_TOKEN||!/^[a-f0-9]{32}$/.test(env.ADMIN_CF_ZONE_ID||''))return {...unavailable('cloudflare_analytics_permission'),state:'not_connected'};
 if(range==='all')return unavailable('analytics_retention');
 const day=86400000,start=Math.floor((now+32400000)/day)*day-32400000;
 const from=range==='today'?start:range==='yesterday'?start-day:range==='week'?start-6*day:start-29*day;
 const to=range==='yesterday'?start:now;
 const filter={datetime_geq:new Date(from).toISOString(),datetime_lt:new Date(to).toISOString(),clientRequestHTTPHost:'culipassia.com',requestSource:'eyeball'};
 const query=`query Operations($zoneTag: string,$filter: ZoneHttpRequestsAdaptiveGroupsFilter_InputObject!){viewer{zones(filter:{zoneTag:$zoneTag}){
 totals:httpRequestsAdaptiveGroups(limit:1,filter:$filter){count sum{edgeResponseBytes}}
 series:httpRequestsAdaptiveGroups(limit:1000,filter:$filter,orderBy:[datetimeHour_ASC]){count dimensions{datetimeHour}}
 statuses:httpRequestsAdaptiveGroups(limit:1000,filter:$filter){count dimensions{edgeResponseStatus}}
 countries:httpRequestsAdaptiveGroups(limit:250,filter:$filter,orderBy:[count_DESC]){count dimensions{clientCountryName}}
 paths:httpRequestsAdaptiveGroups(limit:20,filter:$filter,orderBy:[count_DESC]){count dimensions{clientRequestPath}}
 }}}`;
 try{
 const r=await fetcher('https://api.cloudflare.com/client/v4/graphql',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),
 headers:{Authorization:'Bearer '+env.ADMIN_CF_ANALYTICS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({query,variables:{zoneTag:env.ADMIN_CF_ZONE_ID,filter}})});
 if(!r.ok)return unavailable('http_'+r.status);
 const data=await r.json(),v=data.data?.viewer?.zones?.[0];if(data.errors?.length||!v)return unavailable('analytics_dataset_permission');
 if(v.series.length>=1000||v.statuses.length>=1000)return unavailable('analytics_result_limit');
 const requests=v.totals[0]?.count||0,errors=v.statuses.reduce((n,x)=>n+(x.dimensions.edgeResponseStatus>=500?x.count:0),0);
 return {state:'normal',source:'Cloudflare httpRequestsAdaptiveGroups · sampled estimates',checkedAt:new Date(now).toISOString(),
 value:{requests,bytes:v.totals[0]?.sum.edgeResponseBytes||0,errorRate:requests?errors/requests*100:null,series:v.series,statuses:v.statuses,countries:v.countries,paths:v.paths,from:new Date(from).toISOString(),to:new Date(to).toISOString()},reason:'http_not_pageviews'};
 }catch{return unavailable('upstream_failed');}
}
