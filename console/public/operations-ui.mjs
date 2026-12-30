import {t,date,locale} from './i18n.mjs';
let range='month';
export const selectedRange=()=>range;
const e=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const value=(n)=>n==null?'—':Number(n).toLocaleString(locale);
export function period(key,now=new Date()){
 const day=86400000,start=Math.floor((now.getTime()+9*3600000)/day)*day-9*3600000;
 const from=key==='all'?0:key==='yesterday'?start-day:key==='week'?start-6*day:key==='month'?start-29*day:start;
 return {from,to:key==='yesterday'?start:now.getTime(),days:key==='all'?null:key==='week'?7:key==='month'?30:1};
}
export function renderOperations({root,page,ops,data,refresh}){
 const p=period(range),account=ops.account,users=account.value?.users||[],catalog=ops.catalog;
 const web=ops.webAnalytics?.value,fn=ops.functions?.value;
 root.append(e('div','CULIPASSIA / OPERATIONS · V2.0','eyebrow'),e('h1',t(page)));
 const tools=e('div',null,'toolbar'),select=e('select');select.setAttribute('aria-label',t('date'));
 for(const key of ['today','yesterday','week','month','all']){const o=e('option',t(key));o.value=key;o.selected=range===key;select.append(o);}
 select.onchange=()=>{range=select.value;refresh();};
 const reload=e('button',t('refresh'),'outline');reload.onclick=refresh;tools.append(select,reload,e('span',`${t('checked')} ${date(ops.checkedAt)} · JST · 5 min`,'muted'));root.append(tools);
 function card(title){const c=e('section',null,'card');c.append(e('h2',t(title)));root.append(c);return c;}
 function table(parent,heads,rows){if(!rows.length){parent.append(e('p',t('empty'),'muted'));return;}
 const wrap=e('div',null,'tablewrap'),tab=e('table'),head=e('tr');heads.forEach(x=>head.append(e('th',t(x))));tab.append(head);
 for(const row of rows){const tr=e('tr');for(const v of row){const td=e('td');if(v instanceof Node)td.append(v);else td.textContent=v??'—';tr.append(td);}tab.append(tr);}wrap.append(tab);parent.append(wrap);}
 function warning(parent,result){const box=e('div',null,'availability');box.append(e('strong',t(result.state)),e('p',t(result.reason||'upstream_failed')));parent.append(box);}
 function metrics(entries){const grid=e('div',null,'grid metrics');root.append(grid);for(const [label,n,source]of entries){const c=e('section',null,'card');c.append(e('div',t(label),'caption'),e('div',value(n),'metric'),e('small',source||t('current'),'muted'));grid.append(c);}}
 function trafficTrend(parent){
 const points=(web?.series||[]).map(x=>({time:x.dimensions?.datetimeHour,n:Number(x.count)})).filter(x=>Number.isFinite(x.n)&&x.time).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));
 if(!points.length)return;
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),line=document.createElementNS(ns,'polyline');
 svg.setAttribute('viewBox','0 0 760 170');svg.setAttribute('role','img');svg.setAttribute('aria-label',t('pv')+' · '+t('trend'));svg.classList.add('trend');
 const max=Math.max(1,...points.map(x=>x.n));
 line.setAttribute('points',points.map((x,i)=>`${20+i*720/Math.max(1,points.length-1)},${150-x.n*130/max}`).join(' '));
 line.setAttribute('fill','none');line.setAttribute('stroke','#168b73');line.setAttribute('stroke-width','3');svg.append(line);
 parent.append(svg,e('p',`● ${t('pv')} · ${date(points[0].time)} → ${date(points.at(-1).time)} · Cloudflare`,'hint'));
 }
 const sum=key=>account.state==='normal'?users.reduce((s,u)=>s+(u[key]||0),0):null;
 const newUsers=(from,to)=>account.state==='normal'?users.filter(u=>{const n=Date.parse(u.registeredAt);return n>=from&&n<to;}).length:null;
 function trend(){const c=card('trend');if(account.state!=='normal'){warning(c,account);return;}
 const byDay=new Map();for(const u of users){const key=new Date(Date.parse(u.registeredAt)+9*3600000).toISOString().slice(0,10);byDay.set(key,(byDay.get(key)||0)+1);}
 const visits=new Map((account.value.visitsByDay||[]).map(x=>[x.day,x.count]));
 let start=p.from||Math.min(...[...byDay.keys(),...visits.keys()].map(x=>Date.parse(x+'T00:00:00+09:00')),Date.now());
 const length=Math.ceil((p.to-start)/86400000),step=Math.max(1,Math.ceil(length/366)),rows=[];
 for(let time=start;time<p.to;time+=step*86400000){let a=0,b=0;for(let d=0;d<step;d++){const key=new Date(time+d*86400000+9*3600000).toISOString().slice(0,10);a+=byDay.get(key)||0;b+=visits.get(key)||0;}
 rows.push([new Date(time+9*3600000).toISOString().slice(0,10),a,b]);}
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 760 170');svg.setAttribute('role','img');svg.setAttribute('aria-label',t('newUsers')+' / '+t('visits'));svg.classList.add('trend');
 const max=Math.max(1,...rows.flatMap(x=>x.slice(1)));for(const [col,color]of [[1,'#168b73'],[2,'#cd8c37']]){const line=document.createElementNS(ns,'polyline');line.setAttribute('points',rows.map((x,i)=>`${20+i*720/Math.max(1,rows.length-1)},${150-x[col]*130/max}`).join(' '));line.setAttribute('fill','none');line.setAttribute('stroke',color);line.setAttribute('stroke-width','3');svg.append(line);}
 c.append(svg,e('p',`● ${t('newUsers')} / ● ${t('visits')} · ${rows[0]?.[0]||'—'} → ${rows.at(-1)?.[0]||'—'}`,'hint'));
 const details=e('details');details.append(e('summary',t('date')));table(details,['date','newUsers','visits'],rows);c.append(details);
 if(p.days){const duration=p.to-p.from;table(c,['newUsers','previous'],[[newUsers(p.from,p.to),newUsers(p.from-p.days*86400000,p.from-p.days*86400000+duration)]]);}}
 if(page==='overview'){
 metrics([['pv',web?.pv??null,'Cloudflare Web Analytics'],['uv',null,t('unavailable')],['newUsers',newUsers(p.from,p.to),'Supabase · JST'],['registered',account.state==='normal'?users.length:null,'Supabase Auth'],['dau',null,t('unavailable')],['mau',null,t('unavailable')],['total',catalog.total,'RC6.26 · catalog'],['searchable',catalog.searchable,t('catalogSource')],['visits',sum('visits')],['awards',sum('awards')],['volumes',sum('passports')],['favorites',sum('favorites')],['drafts',data.drafts.filter(x=>x.status==='draft').length],['pending',data.drafts.filter(x=>x.status==='pending').length],['activeInvites',data.invites.filter(x=>x.status==='active').length],['errors',fn?.errorRate??null,'Functions · %']]);
 root.append(e('p',t('snapshotNote'),'hint'));if(web)trafficTrend(card('traffic'));trend();const c=card('infrastructure');table(c,['source','state','reason'],[['Supabase',t(account.state),account.reason?t(account.reason):date(account.value?.checkedAt)],['Cloudflare',t(ops.cloudflare.live===false?'unavailable':ops.cloudflare.state),t(ops.cloudflare.live===false?'release_registry_only':ops.cloudflare.reason||'normal')],['Resend',t(ops.mail.state),t(ops.mail.reason||'normal')]]);warning(c,ops.activity);warning(c,ops.traffic);
 const a=card('audit');table(a,['date','name','reason'],data.audit.slice(0,8).map(x=>[date(x.at),x.action,x.target]));
 }
 if(page==='traffic'){root.append(e('p',t('trafficNote'),'hint'));
 metrics([['pv',web?.pv??null,'Cloudflare Web Analytics'],['uv',null,t('unavailable')],['functionsRequests',fn?.requests??null,'Cloudflare Pages'],['errors',fn?.errorRate??null,'Functions · %']]);
 if(web){trafficTrend(card('trend'));for(const [key,rows,dimension] of [['country',web.countries,'countryName'],['pages',web.paths,'requestPath'],['referrers',web.referrers,'refererHost'],['devices',web.devices,'deviceType'],['browsers',web.browsers,'userAgentBrowser'],['os',web.os,'userAgentOs']])table(card(key),['name','pv'],rows.map(x=>[x.dimensions[dimension]||'—',x.count]));}
 else if(ops.webAnalytics)warning(card('pv'),ops.webAnalytics);
 if(!fn&&ops.functions)warning(card('functionsRequests'),ops.functions);
 if(ops.traffic.state==='normal'){
 const v=ops.traffic.value;root.append(e('p',ops.traffic.source,'hint'));metrics([['requests',v.requests],['bandwidth',v.bytes,'bytes'],['errors',v.errorRate,'5xx %']]);
 for(const [key,rows,dimension]of [['trend',v.series,'datetimeHour'],['country',v.countries,'clientCountryName'],['http',v.statuses,'edgeResponseStatus'],['pages',v.paths,'clientRequestPath']])table(card(key),['name','requests'],rows.map(x=>[dimension==='datetimeHour'?date(x.dimensions[dimension]):x.dimensions[dimension],x.count]));
 }else warning(card('traffic'),ops.traffic);
 table(card('source'),['name','state','reason'],['performance','api'].map(k=>[t(k),t('unavailable'),t('web_analytics_permission')]));}
 if(page==='users'){
 metrics([['registered',account.state==='normal'?users.length:null],['newUsers',newUsers(p.from,p.to)],['dau',null,t('unavailable')],['mau',null,t('unavailable')]]);warning(card('source'),ops.activity);trend();
 const c=card('users');if(account.state!=='normal'){warning(c,account);return;}
 const bar=e('div',null,'toolbar'),search=e('input'),sort=e('select'),filter=e('select');search.placeholder=t('search');
 for(const key of ['registeredAt','nickname','visits','favorites','awards','passports']){const o=e('option',t(key));o.value=key;sort.append(o);}
 for(const key of ['all','complete','pending','password_set','legacy','banned']){const o=e('option',t(key));o.value=key;filter.append(o);}bar.append(search,sort,filter);c.append(bar);const result=e('div');c.append(result);
 const draw=()=>{result.replaceChildren();const rows=users.filter(u=>(filter.value==='all'||(filter.value==='banned'?u.banned:u.registration===filter.value))&&[u.uid,u.nickname].some(v=>String(v||'').toLowerCase().includes(search.value.toLowerCase()))).sort((a,b)=>typeof a[sort.value]==='number'?b[sort.value]-a[sort.value]:String(b[sort.value]||'').localeCompare(String(a[sort.value]||'')));
 table(result,['UID','nickname','state','registeredAt','lastSignInAt','lastSyncAt','visits','favorites','awards','volumes'],rows.map(u=>[u.uid,u.nickname,u.banned?'banned':u.registration,date(u.registeredAt),date(u.lastSignInAt),date(u.lastSyncAt),u.visits,u.favorites,u.awards,u.passports]));};search.oninput=draw;sort.onchange=draw;filter.onchange=draw;draw();
 }
 if(page==='catalog'){
 metrics([['total',catalog.total],['searchable',catalog.searchable],['complete',catalog.complete],['brands',catalog.brands.length]]);
 root.append(e('p',t('distributionScope'),'hint'));
 for(const key of ['states','countries','regions','cuisines','brands','dietary','methods'])table(card(({states:'state',countries:'country'})[key]||key),['name','count'],catalog[key].map(x=>[x.name,x.count]));
 table(card('missing'),['ID','name','missing'],catalog.missing.map(x=>[x.id,x.name,x.fields.map(t).join(' · ')]));table(card('duplicates'),['ID','name','ID'],catalog.duplicates.map(x=>[x.id,x.name,x.other]));
 if(account.state==='normal')table(card('popularity'),['ID','visits','favorites'],account.value.popularity.map(x=>[x.restaurant_id,x.visits,x.favorites]));warning(card('search'),ops.search);
 }
 if(page==='passports'){
 root.append(e('p',t('snapshotNote'),'hint'));metrics([['volumes',sum('passports')],['awards',sum('awards')],['placements',sum('placements')],['reprints',sum('reprints')]]);if(account.state!=='normal'){warning(card('source'),account);return;}
 table(card('volumes'),['name','count','%'],['asia','europe','africa','north-america','south-america','oceania','antarctica'].map(k=>{const n=account.value.continents.find(x=>x.continent===k)?.count||0;return[k,n,users.length?(100*n/users.length).toFixed(1)+'%':'—'];}));
 table(card('awards'),['name','regions','count'],account.value.awards.map(x=>[x.type,x.subject,x.count]));trend();
 }
 if(page==='infrastructure'){
 if(account.state==='normal')metrics([['Database · MiB',Math.round(account.value.databaseBytes/1048576*100)/100,'pg_database_size'],['Storage · bytes',account.value.storageBytes,'storage.objects metadata'],['Storage · objects',account.value.storageObjects,'Supabase']]);
 table(card('source'),['name','state','checked','reason'],[['Supabase Auth / API',t(account.state),date(account.value?.checkedAt||ops.checkedAt),account.state==='normal'?account.latency+' ms':t(account.reason)],['Cloudflare Pages',t(ops.cloudflare.live===false?'unavailable':ops.cloudflare.state),date(ops.cloudflare.checkedAt),t(ops.cloudflare.live===false?'release_registry_only':ops.cloudflare.reason||'normal')],['Supabase capacity / Storage',t(ops.storage.state),date(ops.checkedAt),t(ops.storage.reason)],['Resend',t(ops.mail.state),date(ops.checkedAt),t(ops.mail.reason||'normal')]]);
 if(ops.mail.state==='normal'){const c=card('Resend');c.append(e('p',t('mailNote'),'hint'));table(c,['state','count'],Object.entries(ops.mail.value.states));}
 const c=card('GitHub');table(c,['name','state','reason'],Array.isArray(ops.repositories)?ops.repositories.map(x=>[x.name||'—',t(x.state),x.live===false?`${x.release||'—'} · ${t('release_registry_only')}`:x.reason?t(x.reason):`${x.commit?.slice(0,8)||'—'} · ${x.build||'—'} · Issues + PR: ${x.openItems} · PR: ${x.pullRequests??'—'}`]):[]);
 table(card('source'),['name','state','reason'],[
 ['Cloudflare Web Analytics',t(ops.webAnalytics?.state||'unavailable'),[ops.webAnalytics?.reason?t(ops.webAnalytics.reason):'',ops.webAnalytics?.detail].filter(Boolean).join(' · ')||'—'],
 ['Pages Functions',t(ops.functions?.state||'unavailable'),fn?`${value(fn.requests)} · ${fn.errorRate==null?'—':fn.errorRate.toFixed(2)+'%'}`:[t(ops.functions?.reason||'unavailable'),ops.functions?.detail].filter(Boolean).join(' · ')],
 ['HTTP',t(ops.traffic.state),ops.traffic.value?`${value(ops.traffic.value.requests)} · ${value(ops.traffic.value.bytes)} bytes`:t(ops.traffic.reason||'unavailable')],
 ['DNS / HTTPS / Plan limits',t('unavailable'),t('cloudflare_analytics_permission')]
 ]);root.append(e('p',t('ios'),'hint'));
 }
 if(page==='costs'){
 if(ops.mailUsage?.state==='normal')table(card('Resend · UTC'),['name','usage','remaining','%'],Object.entries(ops.mailUsage.value).map(([k,x])=>[k,x.used,x.limit==null?'—':Math.max(0,x.limit-x.used),x.limit?Math.round(x.used/x.limit*100)+'%':'—']));else if(ops.mailUsage)warning(card('Resend'),ops.mailUsage);
 const c=card('costs');warning(c,ops.billing);table(c,['name','plan','usage','remaining','cost','console'],[['Cloudflare','https://dash.cloudflare.com/'],['Supabase','https://supabase.com/dashboard'],['Resend','https://resend.com/overview'],['GitHub','https://github.com/settings/billing']].map(([name,url])=>{const a=e('a',t('console'));a.href=url;a.target='_blank';a.rel='noopener noreferrer';return[name,'—','—','—','—',a];}));
 }
 if(page==='versions'){
 const c=card('production');table(c,['name','state','reason'],[['Web · RC6.26 / Admin V2.0',t('production'),JSON.stringify(ops.version)],...(Array.isArray(ops.repositories)?ops.repositories.slice(1).map(x=>[x.name||'—',t('development'),x.release||t(x.reason||'unavailable')]):[]),[t('ios'),t('not_connected'),'—']]);
 if(ops.cloudflare.state==='normal'){const cf=card('Cloudflare Pages');cf.append(e('p',(ops.cloudflare.source||'Cloudflare API')+' · '+date(ops.cloudflare.checkedAt),'hint'));table(cf,['ID','date','state','Commit'],ops.cloudflare.value.map(x=>[x.id,date(x.createdAt),x.status,x.commit]));}else warning(card('Cloudflare Pages'),ops.cloudflare);
 table(card('audit'),['date','name','reason'],data.audit.map(x=>[date(x.at),x.action,x.target]));const errors=data.audit.filter(x=>/failed|error|unknown/.test(x.action));table(card('error'),['date','name','reason'],errors.map(x=>[date(x.at),x.action,x.target]));
 }
}
