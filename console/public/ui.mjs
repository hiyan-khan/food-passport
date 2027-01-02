import {t,tr,setLocale,locale} from './i18n.mjs';
import {renderOperations,selectedRange} from './operations-ui.mjs';
import {renderPostcardsAdmin} from './postcards-ui.mjs';
const $=s=>document.querySelector(s);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
let csrf='',data=null,page='overview',editing=null,noticeTimer,ops=null;
const base=location.pathname.startsWith('/admin/')?'/admin':'';
const real=()=>['live-readonly','production','preview'].includes(data?.mode);
const root=$('#content');
function notice(msg){$('#notice').textContent=msg;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('#notice').textContent='',4500);}
async function api(path,body){
  const res=await fetch(base+path,{method:body===undefined?'GET':'POST',cache:'no-store',credentials:'same-origin',
    headers:body===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:body===undefined?undefined:JSON.stringify(body)});
  const value=await res.json();
  if(!res.ok){const e=new Error(value.error+(value.errors?' · '+value.errors.join(' / '):''));e.status=res.status;throw e;}
  return value;
}
async function refresh(){data=await api('/api/bootstrap');}
function action(label,fn,secondary=false){
  const b=el('button',label,secondary?'outline':'');b.type='button';
  b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){notice(e.message);}finally{b.disabled=false;}};return b;
}
function intro(title,description){const box=el('div',undefined,'intro');box.append(el('h1',title),el('p',description,'muted'));root.append(box);}
function card(title){const c=el('section',undefined,'card');if(title)c.append(el('h2',title));root.append(c);return c;}
function table(parent,heads,rows){
  if(!rows.length){parent.append(el('p',tr('暂无记录'),'empty'));return;}
  const wrap=el('div',undefined,'tablewrap'),t=el('table'),head=el('thead'),tr=el('tr');
  heads.forEach(h=>tr.append(el('th',h)));head.append(tr);t.append(head);const body=el('tbody');
  rows.forEach(row=>{const r=el('tr');row.forEach(v=>{const c=el('td');if(v instanceof Node)c.append(v);else c.textContent=v??'—';r.append(c);});body.append(r);});
  t.append(body);wrap.append(t);parent.append(wrap);
}
function buttonRow(...buttons){const row=el('div',undefined,'actions');row.append(...buttons);return row;}
function field(parent,label,value,kind='input',options=[]){
  const l=el('label',label),n=el(kind);if(kind==='select'){options.forEach(([v,t])=>{const o=el('option',t);o.value=v;n.append(o);});}
  n.value=value??'';l.append(n);parent.append(l);return n;
}
function go(p){page=p;document.body.classList.remove('nav-open');document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===p));render();}
function render(){
  root.replaceChildren();if(!data)return;
  if(real())$('.pill').textContent='● '+t('verified');
  if(page==='postcards'){
    void renderPostcardsAdmin({root,api,notice});return;
  }
  if(['overview','traffic','users','catalog','passports','infrastructure','costs','versions'].includes(page)){
    if(!ops){root.append(el('p','…','muted'));return;}
    renderOperations({root,page,ops,data,refresh:async()=>{try{ops=await api('/api/operations?range='+selectedRange());await refresh();render();}catch(e){notice(e.message);}}});return;
  }
  if(page==='invites') invites();
  if(page==='restaurants') restaurants();
  if(page==='review') review();
  if(page==='audit') audit();
}
function invites(){
  intro(tr('内测用户'),tr('邀请资格与邮件发送状态分别跟踪。隔离环境不会创建原生账户。'));
  if(real()){
    const list=card(tr('现有邀请名单')),search=el('input');search.placeholder=tr('搜索邮箱、昵称或 UID');list.append(search);
    const filter=el('select');for(const [v,t] of [['all',tr('全部状态')],['registered',tr('已注册')],['pending',tr('未注册')],['revoked',tr('已撤销')]]){
      const o=el('option',t);o.value=v;filter.append(o);}list.append(filter);
    const results=el('div');list.append(results);
    const draw=()=>{results.replaceChildren();table(results,[tr('邮箱'),tr('昵称 / UID'),tr('状态'),tr('注册日期'),tr('邮件状态'),tr('操作')],
      data.invites.filter(x=>(filter.value==='all'||x.registration===filter.value)&&[x.email,x.nickname,x.uid].some(v=>String(v||'').toLowerCase().includes(search.value.toLowerCase())))
      .map(x=>[x.email,[x.nickname,x.uid].filter(Boolean).join(' / '),({registered:tr('已注册'),pending:tr('未注册'),revoked:tr('已撤销')})[x.registration],
        x.registeredAt?new Date(x.registeredAt).toLocaleDateString(locale,{timeZone:'Asia/Tokyo'}):'—',x.mail||'—',inviteActions(x)]));};
    search.oninput=draw;filter.onchange=draw;draw();
    const users=card(tr('已注册用户'));table(users,[tr('昵称'),'UID',tr('注册日期')],data.users.map(x=>[x.nickname,x.uid,x.registeredAt?new Date(x.registeredAt).toLocaleDateString(locale,{timeZone:'Asia/Tokyo'}):'—']));
    if(data.mode==='production' && data.capabilities?.inviteWrites){
      const add=card(tr('新增或重新邀请')),email=field(add,tr('邮箱'),'');email.type='email';
      add.append(buttonRow(action(tr('确认新增邀请'),async()=>{
        const value=email.value.trim().toLowerCase();if(!email.reportValidity()||!confirm(tr('确认添加邀请资格？邮件需单独发送。')))return;
        await businessInvite('add',value);await refresh();render();
      })));
    } else card(tr('写入保护')).append(el('p',tr('当前仅允许读取。'),'hint'));
    return;
  }
  const c=card(tr('新增邀请')),fields=el('div',undefined,'fields');c.append(fields);
  const input=field(fields,tr('邮箱列表，每行一个或使用逗号分隔'),'','textarea');input.parentElement.className='full';
  const locale=field(fields,tr('邮件语言'),'zh-CN','select',[['zh-CN',tr('简体中文')],['ja-JP',tr('日本語')],['en-US','English']]);
  const preview=el('p','','hint');c.append(preview);
  c.append(buttonRow(action(tr('解析预览'),async()=>{const p=await api('/api/invites/preview',{text:input.value,locale:locale.value});preview.textContent=tr('有效 ')+p.items.length+tr(' · 重复 ')+p.duplicates.length+tr(' · 无效 ')+p.invalid.length+' · '+p.valid.join(', ');},true),
    action(tr('确认邀请'),async()=>{const r=await api('/api/invites',{text:input.value,locale:locale.value});await refresh();render();notice(tr('已处理 ')+r.length+tr(' 条邀请'));})));
  const list=card(tr('邀请记录')),bar=el('div',undefined,'toolbar');list.append(bar);
  const search=el('input');search.placeholder=tr('搜索邮箱');search.type='search';bar.append(search);
  const filter=el('select');[['all',tr('全部状态')],['active',tr('有效')],['revoked',tr('已撤销')]].forEach(([v,t])=>{const o=el('option',t);o.value=v;filter.append(o);});bar.append(filter);
  const results=el('div');list.append(results);
  const draw=()=>{results.replaceChildren();const rows=data.invites.filter(x=>x.email.includes(search.value.toLowerCase())&&(filter.value==='all'||x.status===filter.value));
    table(results,[tr('邮箱'),tr('资格'),tr('邮件状态'),tr('操作')],rows.map(x=>{const actions=el('div');
      if(x.status==='active'){
        if(['queued','failed'].includes(x.mail))actions.append(action(tr('发送邮件'),async()=>{await api('/api/invites/'+x.id+'/send',{});await refresh();render();},true));
        actions.append(action(tr('撤销'),async()=>{if(!confirm(tr('确认撤销此邀请资格？')))return;await api('/api/invites/'+x.id+'/revoke',{});await refresh();render();},true));
      }
      return [x.email,x.status==='active'?tr('有效'):tr('已撤销'),({queued:tr('排队中'),accepted:tr('服务商已受理'),failed:tr('失败'),unknown:tr('待核实'),sending:tr('发送中'),cancelled:tr('已取消')})[x.mail]||x.mail,actions];
    }));
  };search.oninput=draw;filter.onchange=draw;draw();
  const info=card(tr('Google OAuth 测试用户'));info.append(el('p',tr('Google Auth Platform 的测试用户名单需在控制台维护。当前未接入未经验证的管理接口。邀请记录不会自动变更 Google 名单。'),'hint'));
}
async function businessInvite(actionName,email){
  let confirmation='';
  if(actionName!=='add'){
    if(!confirm(actionName==='send'?tr('确认向此邮箱发送邀请邮件？'):tr('确认撤销此邮箱的邀请资格？')))return;
    confirmation=prompt(tr('请再次输入完整邮箱以确认'))?.trim().toLowerCase()||'';
    if(confirmation!==email){notice(tr('邮箱确认不一致'));return;}
  }
  await api('/api/business/invites/'+actionName,{email,confirm:confirmation,requestId:crypto.randomUUID(),locale:'zh-CN'});
  notice(tr('操作已记录'));
}
function inviteActions(x){
  const box=el('div');
  if(data.mode!=='production'||!data.capabilities?.inviteWrites)return box;
  if(x.registration==='revoked')box.append(action(tr('重新邀请'),async()=>{if(confirm(tr('确认恢复邀请资格？'))){await businessInvite('add',x.email);await refresh();render();}},true));
  else {
    if(data.capabilities.mail)box.append(action(tr('发送邮件'),async()=>{await businessInvite('send',x.email);await refresh();render();},true));
    if(x.registration==='pending' && data.capabilities.revoke)box.append(action(tr('撤销资格'),async()=>{await businessInvite('revoke',x.email);await refresh();render();},true));
  }
  return box;
}
const statuses={draft:tr('草稿'),verified:tr('资料已核验'),pending:tr('待审核'),accepted:tr('已通过'),rejected:tr('已拒绝')};
function restaurants(){
  intro(tr('餐厅资料'),tr('维护隔离草稿、核对重复门店并提交审核。稳定 ID 创建后不可修改。'));
  const c=card(tr('资料草稿'));c.append(buttonRow(action(tr('新增餐厅'),()=>{editing=null;editor();})));
  table(c,[tr('餐厅'),tr('稳定 ID'),tr('状态'),tr('操作')],data.drafts.map(d=>[d.record.name||tr('未命名'),d.id,tr(statuses[d.status]),
    d.status==='accepted'?tr('已锁定'):action(tr('编辑'),()=>{editing=d;editor();},true)]));
  const ref=card(real()?tr('正式目录 · ')+data.version:tr('隔离参考目录'));
  const search=el('input');search.placeholder=tr('搜索名称、ID、地址或料理');ref.append(search);
  const filter=el('select');for(const [v,t] of [['all',tr('全部状态')],['verified',tr('正式收录')],['memorial',tr('纪念条目')],['held',tr('暂缓收录')]]){
    const o=el('option',t);o.value=v;filter.append(o);}ref.append(filter);
  const results=el('div');ref.append(results);
  const draw=()=>{results.replaceChildren();const rows=data.records.filter(r=>(filter.value==='all'||r.release_status===filter.value)&&[r.name,r.id,r.address,r.country_id,r.brand_id,...(r.cuisine_region_ids||[])].some(v=>String(v||'').toLowerCase().includes(search.value.toLowerCase())));
    const groups=new Map();for(const r of rows){const key=r.brand_id||'';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
    for(const [brand,items] of groups){const parent=brand&&items.length>1?el('details'):results;
      if(parent!==results){parent.append(el('summary',brand+' · '+items.length+tr(' 家门店')));results.append(parent);}
      table(parent,[tr('餐厅'),'ID',tr('地址'),tr('操作')],items.map(r=>[r.name,r.id,r.address,
        action(tr('导入草稿'),async()=>{await api('/api/drafts/'+r.id+'/import',{});await refresh();editing=data.drafts.find(d=>d.id===r.id);editor();},true)]));}
  };search.oninput=draw;filter.onchange=draw;draw();
}
function editor(){
  root.replaceChildren();intro(editing?tr('编辑餐厅资料'):tr('新增餐厅资料'),tr('资料保存在隔离草稿中。展开完整字段可维护证据、营业历史及其他目录字段。'));
  let record=structuredClone(editing?.record||{id:'venue-'+crypto.randomUUID(),name:'',country_id:'',cuisine_region_ids:[],
    geographic_region_ids:[],address:'',operating_status:'unknown',description_localized:{'zh-CN':'','ja-JP':'','en-US':''}});
  const c=card(tr('门店信息')),fields=el('div',undefined,'fields');c.append(fields);
  const id=field(fields,tr('稳定 ID'),record.id);id.disabled=true;
  const name=field(fields,tr('展示名称'),record.name);
  const original=field(fields,tr('原文名称'),record.name_original);
  const branch=field(fields,tr('分店名称'),record.branch_name);
  const brand=field(fields,tr('品牌 ID'),record.brand_id);
  const country=field(fields,tr('料理国家 / 区域'),record.country_id,'select',[['',tr('请选择')],...data.geography.countries.map(x=>[x.id,x.names?.[locale]||x.names?.['en-US']||x.name||x.id])]);
  const cuisine=field(fields,tr('料理分区'),'','select');
  const region=field(fields,tr('地理分区'),'','select');
  cuisine.multiple=true;region.multiple=true;cuisine.size=4;region.size=4;
  function selectOptions(node,items,selected){node.replaceChildren();for(const [v,t] of items){const o=el('option',t);o.value=v;o.selected=(selected||[]).includes(v);node.append(o);}}
  function cuisineOptions(){selectOptions(cuisine,data.cuisines.cuisineRegions.filter(x=>x.countryId===country.value).map(x=>[x.id,x.culinaryNames?.[locale]||x.culinaryNames?.['en-US']||x.name]),record.cuisine_region_ids||[]);}
  cuisineOptions();country.onchange=()=>{record.cuisine_region_ids=[];cuisineOptions();};
  selectOptions(region,data.geography.geographicRegions.map(x=>[x.id,x.names?.[locale]||x.names?.['en-US']||x.name||x.id]),record.geographic_region_ids||[]);
  const address=field(fields,tr('门店地址'),record.address);
  const latitude=field(fields,tr('纬度'),record.lat);latitude.type='number';latitude.step='any';latitude.min='-90';latitude.max='90';
  const longitude=field(fields,tr('经度'),record.lon);longitude.type='number';longitude.step='any';longitude.min='-180';longitude.max='180';
  const station=field(fields,tr('最近车站'),record.station_names);
  const hours=field(fields,tr('营业时间'),record.hours);
  const methods=field(fields,tr('料理做法及证据（JSON）'),JSON.stringify(record.cooking_methods||[],null,2),'textarea');methods.className='code';
  const maps=field(fields,tr('Google Maps 链接'),record.map_url);
  const website=field(fields,tr('官方网站'),record.official_source);
  const min=field(fields,tr('人均最低价（日元）'),record.min);min.type='number';min.min='0';
  const max=field(fields,tr('人均最高价（日元）'),record.max);max.type='number';max.min='0';
  const dish=field(fields,tr('代表菜（展示文字）'),record.dish);
  const dishes=field(fields,tr('代表菜证据（1–3 项 JSON）'),JSON.stringify(record.representative_dishes??null,null,2),'textarea');dishes.className='code';
  const prices={};for(const [k,label] of [['lunch_min_jpy',tr('午餐最低价')],['lunch_max_jpy',tr('午餐最高价')],['dinner_min_jpy',tr('晚餐最低价')],['dinner_max_jpy',tr('晚餐最高价')]]){
    prices[k]=field(fields,label+tr('（日元）'),record[k]);prices[k].type='number';prices[k].min='0';
  }
  const status=field(fields,tr('营业状态'),record.operating_status,'select',[['unknown',tr('待核验')],['confirmed_open',tr('核实营业')],['relocated',tr('迁址')],['permanently_closed',tr('永久歇业')]]);
  const diet=field(fields,tr('饮食属性及证据（JSON）'),JSON.stringify(record.dietary_attributes||{},null,2),'textarea');diet.className='code';diet.parentElement.className='full';
  const desc=card(tr('三语资料')),df=el('div',undefined,'fields');desc.append(df);
  const descriptions={};for(const [loc,label] of [['zh-CN',tr('简体中文')],['ja-JP',tr('日本語')],['en-US','English']]){
    descriptions[loc]=field(df,label,record.description_localized?.[loc],'textarea');descriptions[loc].parentElement.className='full';
  }
  const advanced=el('details');desc.append(advanced);advanced.append(el('summary',tr('完整目录字段与来源证据')));
  const full=field(advanced,tr('目录 JSON'),JSON.stringify(record,null,2),'textarea');full.className='code';
  const evidenceCard=card(tr('字段核验依据')),ef=el('div',undefined,'fields');evidenceCard.append(ef);
  const source=field(ef,tr('核验来源 URL'),record.candidate_provenance?.name?.sources?.[0]||'');source.type='url';
  const checked=field(ef,tr('核验日期'),record.candidate_provenance?.name?.checked_on||'');checked.type='date';
  const checkLabel=el('label',tr('确认名称、地址、链接、三语简介、营业状态及所填价格和菜品均已由该来源核验'),'full');
  const evidenceCheck=el('input');evidenceCheck.type='checkbox';evidenceCheck.style.width='auto';checkLabel.prepend(evidenceCheck);ef.append(checkLabel);
  // The full editor is authoritative for additional fields. Form fields override their matching keys.
  function collect(){
    const r=JSON.parse(full.value);r.id=id.value;r.name=name.value.trim();r.name_original=original.value.trim()||null;r.branch_name=branch.value.trim()||null;r.brand_id=brand.value.trim()||null;
    r.country_id=country.value||null;r.cuisine_region_ids=Array.from(cuisine.selectedOptions,o=>o.value);r.geographic_region_ids=Array.from(region.selectedOptions,o=>o.value);
    if(address.value.trim())r.address=address.value.trim();else delete r.address;
    r.map_url=maps.value.trim()||null;r.official_source=website.value.trim()||null;
    if(latitude.value==='')delete r.lat;else r.lat=Number(latitude.value);
    if(longitude.value==='')delete r.lon;else r.lon=Number(longitude.value);
    if(station.value.trim())r.station_names=station.value.trim();else delete r.station_names;
    if(hours.value.trim())r.hours=hours.value.trim();else delete r.hours;
    r.cooking_methods=JSON.parse(methods.value);
    r.min=min.value===''?null:Number(min.value);r.max=max.value===''?null:Number(max.value);r.dish=dish.value.trim()||null;r.operating_status=status.value;
    r.representative_dishes=JSON.parse(dishes.value);
    for(const [k,v] of Object.entries(prices))r[k]=v.value===''?null:Number(v.value);
    r.dietary_attributes=JSON.parse(diet.value);r.description_localized=Object.fromEntries(Object.entries(descriptions).map(([k,v])=>[k,v.value.trim()]));
    if(evidenceCheck.checked && source.value && checked.value){
      r.candidate_provenance={...(r.candidate_provenance||{})};
      for(const k of ['name','name_original','branch_name','address','map_url','official_source','description_localized','operating_status','representative_dishes',...Object.keys(prices)])
        if(r[k]!=null) r.candidate_provenance[k]={status:'verified',sources:[source.value],checked_on:checked.value,confidence:'medium',evidence:tr('管理员确认所填字段与来源一致')};
    }
    return r;
  }
  const preview=card(tr('保存与预览'));const output=el('pre','','code');output.hidden=true;
  preview.append(buttonRow(action(tr('预览资料'),()=>{output.textContent=JSON.stringify(collect(),null,2);output.hidden=false;},true),
    action(tr('保存草稿'),async()=>{const d=await api('/api/drafts',{record:collect(),revision:editing?.revision});await refresh();editing=d;editor();notice(tr('草稿已保存'));}),
    action(tr('返回列表'),()=>go('restaurants'),true)));
  if(editing && ['draft','rejected'].includes(editing.status))preview.append(buttonRow(action(tr('核验已保存资料'),async()=>{
    const d=await api('/api/drafts/'+editing.id+'/verify',{revision:editing.revision});await refresh();editing=d;editor();notice(tr('资料核验通过'));},true)));
  if(editing?.status==='verified')preview.append(buttonRow(action(tr('提交审核'),async()=>{await api('/api/drafts/'+editing.id+'/submit',{revision:editing.revision});await refresh();go('review');notice(tr('已提交审核'));})));
  preview.append(output);
}
function review(){
  intro(tr('资料审核'),tr('审核通过仅生成候选资料，正式目录仍须经过既有发布流程。'));
  const c=card(tr('审核队列'));
  table(c,[tr('餐厅'),tr('状态'),tr('操作')],data.drafts.filter(d=>d.status!=='draft').map(d=>{
    const actions=el('div');if(d.status==='pending'){
      actions.append(action(tr('查看资料'),()=>{const pre=el('pre',JSON.stringify(d.record,null,2),'code');actions.append(pre);},true));
      const note=el('textarea');note.placeholder=tr('填写审核依据');actions.append(note);
      for(const [decision,label] of [['accepted',tr('通过')],['rejected',tr('拒绝')]])actions.append(action(label,async()=>{
        if(!confirm(tr('确认记录此审核决定？')))return;
        await api('/api/drafts/'+d.id+'/decide',{revision:d.revision,decision,note:note.value});await refresh();render();notice(tr('审核结果已记录'));
      },true));
    } else if(d.status==='accepted'){
      actions.append(action(tr('发布确认预览'),async()=>{
        const plan=await api('/api/drafts/'+d.id+'/release-preview');
        actions.append(el('pre',JSON.stringify(plan,null,2),'code'));
        notice(tr('发布预览已生成，正式发布已关闭'));
      },true));
      actions.append(action(tr('导出候选 JSON'),async()=>{
      const v=await api('/api/drafts/'+d.id+'/export');const url=URL.createObjectURL(new Blob([JSON.stringify(v,null,2)],{type:'application/json'}));
      const a=el('a');a.href=url;a.download=d.id+'.json';a.click();URL.revokeObjectURL(url);
      },true));
    }
    else actions.append(action(tr('重新编辑'),()=>{editing=d;go('restaurants');editor();},true));
    return [d.record.name,tr(statuses[d.status]),actions];
  }));
  if(data.mode==='production'){
    const feedback=card(tr('用户提交的资料审核'));
    api('/api/legacy/reviews').then(result=>{
      table(feedback,[tr('餐厅'),tr('内容'),tr('操作')],result.rows.map(row=>{
        const controls=el('div'),note=el('textarea');note.placeholder=tr('填写审核说明');controls.append(note);
        for(const [status,label] of [['accepted',tr('通过')],['rejected',tr('拒绝')]])controls.append(action(label,async()=>{
          if(!note.value.trim()||!confirm(tr('确认记录此审核决定？')))return;
          await api('/api/legacy/reviews',{requestId:row.request_id,status,note:note.value.trim()});render();
        },true));
        return [row.restaurant_id||'—',row.message,controls];
      }));
    }).catch(()=>feedback.append(el('p',tr('审核服务暂不可用'),'hint')));
  }
}
function audit(){intro(tr('操作日志'),tr('记录操作人员、时间和对象标识，日志不包含邮件正文或密钥。'));const c=card(tr('最近操作'));
  table(c,[tr('时间'),tr('操作人员'),tr('操作'),tr('对象')],data.audit.map(x=>[new Date(x.at).toLocaleString(locale,{timeZone:'Asia/Tokyo'}),x.actor,x.action,x.target]));}
function shellLanguage(){
 $('.navlabel').textContent=t('operations');document.querySelector('nav').setAttribute('aria-label',t('navigation'));
 document.documentElement.lang=locale;document.querySelectorAll('nav button').forEach(b=>b.textContent=t(b.dataset.page));
 $('#theme').textContent=t('theme');$('#logout').textContent=t('logout');$('.site-link').textContent=t('site');$('.headerline').textContent=t('overview');$('#menu').textContent='☰ '+t('navigation');
}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>go(b.dataset.page));
$('#language').value=locale;$('#language').onchange=e=>{setLocale(e.target.value);shellLanguage();render();};
$('#menu').onclick=()=>{document.body.classList.toggle('nav-open');$('#menu').setAttribute('aria-expanded',String(document.body.classList.contains('nav-open')));};
shellLanguage();
$('#theme').onclick=()=>{const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=theme;localStorage.setItem('console-theme',theme);};
$('#logout').onclick=async()=>{try{await api('/api/logout',{});data=null;root.replaceChildren(el('p',tr('会话已退出')));csrf='';
  if(base)location.replace('/admin/');
  else root.append(action(tr('重新进入本机预览'),()=>location.reload()));
}catch(e){notice(e.message);}};
document.documentElement.dataset.theme=localStorage.getItem('console-theme')||'light';
function loginForm(){
  document.body.classList.add('auth-pending');root.replaceChildren();
  const c=card(),form=el('form'),password=field(form,tr('管理密码'),'');password.type='password';
  password.autocomplete='current-password';password.required=true;password.maxLength=256;
  const submit=el('button',tr('登录'));submit.type='submit';form.append(submit);c.append(form);
  form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;const value=password.value;password.value='';
    try{await api('/api/login',{password:value});location.reload();}catch(err){notice(err.status===429?tr('尝试次数过多，请15分钟后重试'):tr('验证失败'));password.focus();}
    finally{submit.disabled=false;}};
  password.focus();
}
try{const s=await api('/api/session');csrf=s.csrf;await refresh();document.body.classList.remove('auth-pending');render();
 ops=await api('/api/operations');render();
 setInterval(async()=>{if(document.hidden||!data)return;try{ops=await api('/api/operations?range='+selectedRange());if(['overview','traffic','users','catalog','passports','infrastructure','costs','versions'].includes(page))render();}catch(e){if(e.status===401){data=null;ops=null;csrf='';loginForm();}}},300000);
}
catch(e){if(e.message==='password_required')loginForm();else root.append(el('p',tr('连接失败：')+e.message,'error'));}
