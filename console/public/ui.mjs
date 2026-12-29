const $=s=>document.querySelector(s);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
let csrf='',data=null,page='overview',editing=null,noticeTimer;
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
  if(!rows.length){parent.append(el('p','暂无记录','empty'));return;}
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
function go(p){page=p;document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===p));render();}
function render(){
  root.replaceChildren();if(!data)return;
  if(real())$('.pill').textContent=data.mode==='production'?'● 管理员已验证':data.mode==='preview'?'● 安全预览 · 账户未连接':'● 真实数据 · 只读接入';
  if(page==='overview') overview();
  if(page==='invites') invites();
  if(page==='restaurants') restaurants();
  if(page==='review') review();
  if(page==='audit') audit();
}
function overview(){
  intro('工作概览','管理内测邀请与餐厅资料，所有操作均在隔离环境中记录。');
  const grid=el('div',undefined,'grid');root.append(grid);
  const metrics=[[data.invites.filter(x=>x.status==='active').length,'有效邀请'],[data.drafts.filter(x=>x.status==='draft').length,'资料草稿'],[data.drafts.filter(x=>x.status==='pending').length,'待审核资料']];
  if(real())metrics.unshift([data.records.filter(r=>['verified','memorial'].includes(r.release_status)).length,'正式餐厅'],[data.users.length,'已注册用户']);
  for(const [num,label] of metrics){
    const c=el('div',undefined,'card');c.append(el('div',String(num),'metric'),el('div',label,'caption'));grid.append(c);
  }
  if(real()){
    const connection=card('系统连接与目录版本');
    connection.append(el('p',data.mode==='preview'?'● food-passport-dev 已连接 · 账户系统未连接':'● food-passport-auth 已连接 · food-passport-dev 已连接','hint'),
      el('p','正式目录 '+data.version+' · 开发库 '+(data.dev.heads[0]?.version||'未知'),'muted'),
      el('p','RC6.26 正式发布时间 2026-12-28 16:20 UTC','hint'),
      el('p','开发库最近更新 '+(data.dev.heads[0]?.updated_at?new Date(data.dev.heads[0].updated_at).toLocaleString():'未知'),'hint'));
  }
  const c=card('运营工作');c.append(el('p','邀请资格与邮件状态独立管理。餐厅资料须提交审核，审核通过后仅可导出候选资料。','muted'),
    buttonRow(action('管理内测邀请',()=>go('invites')),action('录入餐厅资料',()=>{editing=null;go('restaurants');editor();},true)));
  const a=card('最近操作');table(a,['时间','操作','对象'],data.audit.slice(0,5).map(x=>[new Date(x.at).toLocaleString(),x.action,x.target]));
}
function invites(){
  intro('内测用户','邀请资格与邮件发送状态分别跟踪。隔离环境不会创建原生账户。');
  if(real()){
    const list=card('现有邀请名单'),search=el('input');search.placeholder='搜索邮箱、昵称或 UID';list.append(search);
    const filter=el('select');for(const [v,t] of [['all','全部状态'],['registered','已注册'],['pending','未注册'],['revoked','已撤销']]){
      const o=el('option',t);o.value=v;filter.append(o);}list.append(filter);
    const results=el('div');list.append(results);
    const draw=()=>{results.replaceChildren();table(results,['邮箱','昵称 / UID','状态','注册日期','邮件状态','操作'],
      data.invites.filter(x=>(filter.value==='all'||x.registration===filter.value)&&[x.email,x.nickname,x.uid].some(v=>String(v||'').toLowerCase().includes(search.value.toLowerCase())))
      .map(x=>[x.email,[x.nickname,x.uid].filter(Boolean).join(' / '),({registered:'已注册',pending:'未注册',revoked:'已撤销'})[x.registration],
        x.registeredAt?new Date(x.registeredAt).toLocaleDateString():'—',x.mail||'—',inviteActions(x)]));};
    search.oninput=draw;filter.onchange=draw;draw();
    const users=card('已注册用户');table(users,['昵称','UID','注册日期'],data.users.map(x=>[x.nickname,x.uid,x.registeredAt?new Date(x.registeredAt).toLocaleDateString():'—']));
    if(data.mode==='production' && data.capabilities?.inviteWrites){
      const add=card('新增或重新邀请'),email=field(add,'邮箱','');email.type='email';
      add.append(buttonRow(action('确认新增邀请',async()=>{
        const value=email.value.trim().toLowerCase();if(!email.reportValidity()||!confirm('确认添加邀请资格？邮件需单独发送。'))return;
        await businessInvite('add',value);await refresh();render();
      })));
    } else card('写入保护').append(el('p','当前仅允许读取。','hint'));
    return;
  }
  const c=card('新增邀请'),fields=el('div',undefined,'fields');c.append(fields);
  const input=field(fields,'邮箱列表，每行一个或使用逗号分隔','','textarea');input.parentElement.className='full';
  const locale=field(fields,'邮件语言','zh-CN','select',[['zh-CN','简体中文'],['ja-JP','日本語'],['en-US','English']]);
  const preview=el('p','','hint');c.append(preview);
  c.append(buttonRow(action('解析预览',async()=>{const p=await api('/api/invites/preview',{text:input.value,locale:locale.value});preview.textContent='有效 '+p.items.length+' · 重复 '+p.duplicates.length+' · 无效 '+p.invalid.length+' · '+p.valid.join(', ');},true),
    action('确认邀请',async()=>{const r=await api('/api/invites',{text:input.value,locale:locale.value});await refresh();render();notice('已处理 '+r.length+' 条邀请');})));
  const list=card('邀请记录'),bar=el('div',undefined,'toolbar');list.append(bar);
  const search=el('input');search.placeholder='搜索邮箱';search.type='search';bar.append(search);
  const filter=el('select');[['all','全部状态'],['active','有效'],['revoked','已撤销']].forEach(([v,t])=>{const o=el('option',t);o.value=v;filter.append(o);});bar.append(filter);
  const results=el('div');list.append(results);
  const draw=()=>{results.replaceChildren();const rows=data.invites.filter(x=>x.email.includes(search.value.toLowerCase())&&(filter.value==='all'||x.status===filter.value));
    table(results,['邮箱','资格','邮件状态','操作'],rows.map(x=>{const actions=el('div');
      if(x.status==='active'){
        if(['queued','failed'].includes(x.mail))actions.append(action('发送邮件',async()=>{await api('/api/invites/'+x.id+'/send',{});await refresh();render();},true));
        actions.append(action('撤销',async()=>{if(!confirm('确认撤销此邀请资格？'))return;await api('/api/invites/'+x.id+'/revoke',{});await refresh();render();},true));
      }
      return [x.email,x.status==='active'?'有效':'已撤销',({queued:'排队中',accepted:'服务商已受理',failed:'失败',unknown:'待核实',sending:'发送中',cancelled:'已取消'})[x.mail]||x.mail,actions];
    }));
  };search.oninput=draw;filter.onchange=draw;draw();
  const info=card('Google OAuth 测试用户');info.append(el('p','Google Auth Platform 的测试用户名单需在控制台维护。当前未接入未经验证的管理接口。邀请记录不会自动变更 Google 名单。','hint'));
}
async function businessInvite(actionName,email){
  let confirmation='';
  if(actionName!=='add'){
    if(!confirm(actionName==='send'?'确认向此邮箱发送邀请邮件？':'确认撤销此邮箱的邀请资格？'))return;
    confirmation=prompt('请再次输入完整邮箱以确认')?.trim().toLowerCase()||'';
    if(confirmation!==email){notice('邮箱确认不一致');return;}
  }
  await api('/api/business/invites/'+actionName,{email,confirm:confirmation,requestId:crypto.randomUUID(),locale:'zh-CN'});
  notice('操作已记录');
}
function inviteActions(x){
  const box=el('div');
  if(data.mode!=='production'||!data.capabilities?.inviteWrites)return box;
  if(x.registration==='revoked')box.append(action('重新邀请',async()=>{if(confirm('确认恢复邀请资格？')){await businessInvite('add',x.email);await refresh();render();}},true));
  else {
    if(data.capabilities.mail)box.append(action('发送邮件',async()=>{await businessInvite('send',x.email);await refresh();render();},true));
    if(x.registration==='pending' && data.capabilities.revoke)box.append(action('撤销资格',async()=>{await businessInvite('revoke',x.email);await refresh();render();},true));
  }
  return box;
}
const statuses={draft:'草稿',verified:'资料已核验',pending:'待审核',accepted:'已通过',rejected:'已拒绝'};
function restaurants(){
  intro('餐厅资料','维护隔离草稿、核对重复门店并提交审核。稳定 ID 创建后不可修改。');
  const c=card('资料草稿');c.append(buttonRow(action('新增餐厅',()=>{editing=null;editor();})));
  table(c,['餐厅','稳定 ID','状态','操作'],data.drafts.map(d=>[d.record.name||'未命名',d.id,statuses[d.status],
    d.status==='accepted'?'已锁定':action('编辑',()=>{editing=d;editor();},true)]));
  const ref=card(real()?'正式目录 · '+data.version:'隔离参考目录');
  const search=el('input');search.placeholder='搜索名称、ID、地址或料理';ref.append(search);
  const filter=el('select');for(const [v,t] of [['all','全部状态'],['verified','正式收录'],['memorial','纪念条目'],['held','暂缓收录']]){
    const o=el('option',t);o.value=v;filter.append(o);}ref.append(filter);
  const results=el('div');ref.append(results);
  const draw=()=>{results.replaceChildren();const rows=data.records.filter(r=>(filter.value==='all'||r.release_status===filter.value)&&[r.name,r.id,r.address,r.country_id,r.brand_id,...(r.cuisine_region_ids||[])].some(v=>String(v||'').toLowerCase().includes(search.value.toLowerCase())));
    const groups=new Map();for(const r of rows){const key=r.brand_id||'';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
    for(const [brand,items] of groups){const parent=brand&&items.length>1?el('details'):results;
      if(parent!==results){parent.append(el('summary',brand+' · '+items.length+' 家门店'));results.append(parent);}
      table(parent,['餐厅','ID','地址','操作'],items.map(r=>[r.name,r.id,r.address,
        action('导入草稿',async()=>{await api('/api/drafts/'+r.id+'/import',{});await refresh();editing=data.drafts.find(d=>d.id===r.id);editor();},true)]));}
  };search.oninput=draw;filter.onchange=draw;draw();
}
function editor(){
  root.replaceChildren();intro(editing?'编辑餐厅资料':'新增餐厅资料','资料保存在隔离草稿中。展开完整字段可维护证据、营业历史及其他目录字段。');
  let record=structuredClone(editing?.record||{id:'venue-'+crypto.randomUUID(),name:'',country_id:'',cuisine_region_ids:[],
    geographic_region_ids:[],address:'',operating_status:'unknown',description_localized:{'zh-CN':'','ja-JP':'','en-US':''}});
  const c=card('门店信息'),fields=el('div',undefined,'fields');c.append(fields);
  const id=field(fields,'稳定 ID',record.id);id.disabled=true;
  const name=field(fields,'展示名称',record.name);
  const original=field(fields,'原文名称',record.name_original);
  const branch=field(fields,'分店名称',record.branch_name);
  const brand=field(fields,'品牌 ID',record.brand_id);
  const country=field(fields,'料理国家 / 区域',record.country_id,'select',[['','请选择'],...data.geography.countries.map(x=>[x.id,x.names?.['zh-CN']||x.name||x.id])]);
  const cuisine=field(fields,'料理分区','','select');
  const region=field(fields,'地理分区','','select');
  cuisine.multiple=true;region.multiple=true;cuisine.size=4;region.size=4;
  function selectOptions(node,items,selected){node.replaceChildren();for(const [v,t] of items){const o=el('option',t);o.value=v;o.selected=(selected||[]).includes(v);node.append(o);}}
  function cuisineOptions(){selectOptions(cuisine,data.cuisines.cuisineRegions.filter(x=>x.countryId===country.value).map(x=>[x.id,x.culinaryNames?.['zh-CN']||x.name]),record.cuisine_region_ids||[]);}
  cuisineOptions();country.onchange=()=>{record.cuisine_region_ids=[];cuisineOptions();};
  selectOptions(region,data.geography.geographicRegions.map(x=>[x.id,x.names?.['zh-CN']||x.name||x.id]),record.geographic_region_ids||[]);
  const address=field(fields,'门店地址',record.address);
  const latitude=field(fields,'纬度',record.lat);latitude.type='number';latitude.step='any';latitude.min='-90';latitude.max='90';
  const longitude=field(fields,'经度',record.lon);longitude.type='number';longitude.step='any';longitude.min='-180';longitude.max='180';
  const station=field(fields,'最近车站',record.station_names);
  const hours=field(fields,'营业时间',record.hours);
  const methods=field(fields,'料理做法及证据（JSON）',JSON.stringify(record.cooking_methods||[],null,2),'textarea');methods.className='code';
  const maps=field(fields,'Google Maps 链接',record.map_url);
  const website=field(fields,'官方网站',record.official_source);
  const min=field(fields,'人均最低价（日元）',record.min);min.type='number';min.min='0';
  const max=field(fields,'人均最高价（日元）',record.max);max.type='number';max.min='0';
  const dish=field(fields,'代表菜（展示文字）',record.dish);
  const dishes=field(fields,'代表菜证据（1–3 项 JSON）',JSON.stringify(record.representative_dishes??null,null,2),'textarea');dishes.className='code';
  const prices={};for(const [k,label] of [['lunch_min_jpy','午餐最低价'],['lunch_max_jpy','午餐最高价'],['dinner_min_jpy','晚餐最低价'],['dinner_max_jpy','晚餐最高价']]){
    prices[k]=field(fields,label+'（日元）',record[k]);prices[k].type='number';prices[k].min='0';
  }
  const status=field(fields,'营业状态',record.operating_status,'select',[['unknown','待核验'],['confirmed_open','核实营业'],['relocated','迁址'],['permanently_closed','永久歇业']]);
  const diet=field(fields,'饮食属性及证据（JSON）',JSON.stringify(record.dietary_attributes||{},null,2),'textarea');diet.className='code';diet.parentElement.className='full';
  const desc=card('三语资料'),df=el('div',undefined,'fields');desc.append(df);
  const descriptions={};for(const [loc,label] of [['zh-CN','简体中文'],['ja-JP','日本語'],['en-US','English']]){
    descriptions[loc]=field(df,label,record.description_localized?.[loc],'textarea');descriptions[loc].parentElement.className='full';
  }
  const advanced=el('details');desc.append(advanced);advanced.append(el('summary','完整目录字段与来源证据'));
  const full=field(advanced,'目录 JSON',JSON.stringify(record,null,2),'textarea');full.className='code';
  const evidenceCard=card('字段核验依据'),ef=el('div',undefined,'fields');evidenceCard.append(ef);
  const source=field(ef,'核验来源 URL',record.candidate_provenance?.name?.sources?.[0]||'');source.type='url';
  const checked=field(ef,'核验日期',record.candidate_provenance?.name?.checked_on||'');checked.type='date';
  const checkLabel=el('label','确认名称、地址、链接、三语简介、营业状态及所填价格和菜品均已由该来源核验','full');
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
        if(r[k]!=null) r.candidate_provenance[k]={status:'verified',sources:[source.value],checked_on:checked.value,confidence:'medium',evidence:'管理员确认所填字段与来源一致'};
    }
    return r;
  }
  const preview=card('保存与预览');const output=el('pre','','code');output.hidden=true;
  preview.append(buttonRow(action('预览资料',()=>{output.textContent=JSON.stringify(collect(),null,2);output.hidden=false;},true),
    action('保存草稿',async()=>{const d=await api('/api/drafts',{record:collect(),revision:editing?.revision});await refresh();editing=d;editor();notice('草稿已保存');}),
    action('返回列表',()=>go('restaurants'),true)));
  if(editing && ['draft','rejected'].includes(editing.status))preview.append(buttonRow(action('核验已保存资料',async()=>{
    const d=await api('/api/drafts/'+editing.id+'/verify',{revision:editing.revision});await refresh();editing=d;editor();notice('资料核验通过');},true)));
  if(editing?.status==='verified')preview.append(buttonRow(action('提交审核',async()=>{await api('/api/drafts/'+editing.id+'/submit',{revision:editing.revision});await refresh();go('review');notice('已提交审核');})));
  preview.append(output);
}
function review(){
  intro('资料审核','审核通过仅生成候选资料，正式目录仍须经过既有发布流程。');
  const c=card('审核队列');
  table(c,['餐厅','状态','操作'],data.drafts.filter(d=>d.status!=='draft').map(d=>{
    const actions=el('div');if(d.status==='pending'){
      actions.append(action('查看资料',()=>{const pre=el('pre',JSON.stringify(d.record,null,2),'code');actions.append(pre);},true));
      const note=el('textarea');note.placeholder='填写审核依据';actions.append(note);
      for(const [decision,label] of [['accepted','通过'],['rejected','拒绝']])actions.append(action(label,async()=>{
        if(!confirm('确认记录此审核决定？'))return;
        await api('/api/drafts/'+d.id+'/decide',{revision:d.revision,decision,note:note.value});await refresh();render();notice('审核结果已记录');
      },true));
    } else if(d.status==='accepted'){
      actions.append(action('发布确认预览',async()=>{
        const plan=await api('/api/drafts/'+d.id+'/release-preview');
        actions.append(el('pre',JSON.stringify(plan,null,2),'code'));
        notice('发布预览已生成，正式发布已关闭');
      },true));
      actions.append(action('导出候选 JSON',async()=>{
      const v=await api('/api/drafts/'+d.id+'/export');const url=URL.createObjectURL(new Blob([JSON.stringify(v,null,2)],{type:'application/json'}));
      const a=el('a');a.href=url;a.download=d.id+'.json';a.click();URL.revokeObjectURL(url);
      },true));
    }
    else actions.append(action('重新编辑',()=>{editing=d;go('restaurants');editor();},true));
    return [d.record.name,statuses[d.status],actions];
  }));
  if(data.mode==='production'){
    const feedback=card('用户提交的资料审核');
    api('/api/legacy/reviews').then(result=>{
      table(feedback,['餐厅','内容','操作'],result.rows.map(row=>{
        const controls=el('div'),note=el('textarea');note.placeholder='填写审核说明';controls.append(note);
        for(const [status,label] of [['accepted','通过'],['rejected','拒绝']])controls.append(action(label,async()=>{
          if(!note.value.trim()||!confirm('确认记录此审核决定？'))return;
          await api('/api/legacy/reviews',{requestId:row.request_id,status,note:note.value.trim()});render();
        },true));
        return [row.restaurant_id||'—',row.message,controls];
      }));
    }).catch(()=>feedback.append(el('p','审核服务暂不可用','hint')));
  }
}
function audit(){intro('操作日志','记录操作人员、时间和对象标识，日志不包含邮件正文或密钥。');const c=card('最近操作');
  table(c,['时间','操作人员','操作','对象'],data.audit.map(x=>[new Date(x.at).toLocaleString(),x.actor,x.action,x.target]));}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>go(b.dataset.page));
$('#theme').onclick=()=>{const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=theme;localStorage.setItem('console-theme',theme);};
$('#logout').onclick=async()=>{try{await api('/api/logout',{});data=null;root.replaceChildren(el('p','会话已退出'));csrf='';
  if(base)location.replace('/admin/');
  else root.append(action('重新进入本机预览',()=>location.reload()));
}catch(e){notice(e.message);}};
document.documentElement.dataset.theme=localStorage.getItem('console-theme')||'light';
function loginForm(){
  document.body.classList.add('auth-pending');root.replaceChildren();
  const c=card(),form=el('form'),password=field(form,'管理密码','');password.type='password';
  password.autocomplete='current-password';password.required=true;password.maxLength=256;
  const submit=el('button','登录');submit.type='submit';form.append(submit);c.append(form);
  form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;const value=password.value;password.value='';
    try{await api('/api/login',{password:value});location.reload();}catch(err){notice(err.status===429?'尝试次数过多，请15分钟后重试':'验证失败');password.focus();}
    finally{submit.disabled=false;}};
  password.focus();
}
try{const s=await api('/api/session');csrf=s.csrf;await refresh();document.body.classList.remove('auth-pending');render();}
catch(e){if(e.message==='password_required')loginForm();else root.append(el('p','连接失败：'+e.message,'error'));}
