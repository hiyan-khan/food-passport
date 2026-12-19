import fs from 'node:fs';
const g=JSON.parse(fs.readFileSync('data/global/geography.json'));
const out='docs/geography-35/review';fs.mkdirSync(out,{recursive:true});
const names=new Intl.DisplayNames(['zh-CN'],{type:'region'});
const countryName=c=>names.of(c.isoAlpha2Code)||c.name;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const countries=new Map(g.countries.map(c=>[c.id,c]));
const mapped=new Set(g.geographicCountryMappings.filter(m=>m.regionIds.length).map(m=>m.countryId));
const member=m=>`${countryName(countries.get(m.countryId))} (${m.countryId})${m.reviewRequired?' †':''}${m.regionIds.length>1?' *':''}`;
const rows=g.geographicRegions.map(r=>{
 const list=g.geographicCountryMappings.filter(m=>m.regionIds.includes(r.id));
 return [r.parentContinent,r.names['zh-CN'],r.id,list.map(member).join('、')||'仅国家内部区域，国家归属见说明',r.id.startsWith('us-')?'美国内部探索区域；无审核依据的美国餐厅不默认计入':r.id==='north-asia'?'俄罗斯亚洲部分/西伯利亚；俄罗斯原餐厅归属保留在东欧':''];
});
const unassigned=g.geographicCountryMappings.filter(m=>!m.regionIds.length);
const intro=`覆盖原目录全部 ${g.countries.length} 个国家/地区稳定 ID，其中 ${mapped.size} 个有地区候选关系、${unassigned.length} 个待确认。† 表示继承旧目录的待审核关系，并非本轮批准；* 表示跨区探索。国家政治边界、国家 ID 和 M49 未改。美国分区的逐州界线、俄罗斯内部细分暂不推断。南极等超出六洲目录范围的条目仍保留在未分配清单。`;
const table=(headers,rs)=>'<table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rs.map(row=>'<tr>'+row.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
const full=g.geographicCountryMappings.map(m=>{const c=countries.get(m.countryId);return [c.id,countryName(c),c.name,m.regionIds.join(', ')||'未分配',m.restaurantRegionIds.join(', ')||'不默认分配',m.reviewRequired?'待审核':m.status];});
fs.writeFileSync(out+'/mapping-35.md','# 35分区完整国家与地区映射\n\n'+intro+'\n\n|大洲|地区|稳定 ID|国家及地区|内部区域说明|\n|---|---|---|---|---|\n'+rows.map(r=>'|'+r.join('|')+'|').join('\n')+'\n\n## 未分配的原目录条目\n\n'+unassigned.map(member).join('、')+'\n\n完整逐国归属与餐厅默认归属见 countries-248.tsv。\n');
fs.writeFileSync(out+'/countries-248.tsv','countryId\t中文名称\t原始名称\t探索地区\t餐厅默认地区\t状态\n'+full.map(r=>r.join('\t')).join('\n')+'\n');
fs.writeFileSync(out+'/mapping-35.html',`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Food Passport · 35分区完整映射</title><style>body{font:16px/1.65 system-ui;background:#faf5ea;color:#24302f;margin:24px}h1{font-size:28px}table{border-collapse:collapse;width:100%;margin:24px 0}td,th{padding:12px;text-align:left;border-bottom:1px solid #d5cbb9;vertical-align:top}th{background:#e8dfce}td:nth-child(3){overflow-wrap:anywhere}section{overflow:auto}a{color:#17614d}small{color:#55625d}</style><h1>35分区 · 完整国家与地区映射</h1><p>${esc(intro)}</p><p><a href="index.html">返回测试说明</a> · <a href="countries-248.tsv">下载248条明细</a></p><section>${table(['大洲','分区','稳定 ID','国家及地区','说明'],rows)}</section><h2>未分配的原目录条目</h2><p>${esc(unassigned.map(member).join('、'))}</p><details><summary>全部248条国家/地区明细</summary><section>${table(['ID','中文','原始名称','探索分区','餐厅默认分区','状态'],full)}</section></details></html>`);
fs.writeFileSync(out+'/index.html',`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Food Passport · 独立测试</title><style>body{max-width:680px;margin:40px auto;padding:0 24px;font:18px/1.65 system-ui;color:#25372f;background:#faf5ea}a,button{display:block;padding:14px 18px;margin:14px 0;background:#234b3d;color:#fff;border:0;border-radius:12px;text-decoration:none;font:inherit}small{display:block;color:#66716a}img{width:100%;height:auto}button{cursor:pointer}</style><h1>Food Passport · 独立测试</h1><p>35分区、欢迎章及地区章验收。此站只保存独立的本机测试数据，不连接生产账户。地区奖励自动发放仍关闭。</p><a href="../">打开 iPhone 测试站</a><a href="mapping-35.html">完整35分区映射表</a><a href="stamps-overview.png">欢迎章 + 35枚地区章渲染总览</a><button id="sample">载入36枚测试样本（重置本站测试记录）</button><small>可选：载入后进入护照，点击盖章。切换各洲护照可测试对应地区章；不会发放生产奖励。</small><p id="status" role="status"></p><script type="module">
import {acceptanceNamespace,accountPilot} from '../app/release-mode.mjs';
import {createUserStore} from '../app/passport/store.mjs';
import {createUserState,claimPassport,completePassportMigration} from '../app/passport/model.mjs';
import {GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS} from '../app/passport/collections.mjs';
document.querySelector('#sample').onclick=async()=>{
 const button=document.querySelector('#sample'),status=document.querySelector('#status');button.disabled=true;
 try{if(!acceptanceNamespace||accountPilot)throw Error('此入口只允许独立验收构建');
 const config=await fetch('../app/passport/config.json').then(r=>r.json());
 if(config.awards.geographicRegionCommemorativeStamps!==false)throw Error('地区奖励必须关闭');
 const now=new Date().toISOString();let state=claimPassport(createUserState(),{continentId:'asia',config,now});
 state.awards.push(...GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS.map(s=>({id:s.awardId,type:s.type,subjectId:s.subjectId,continentId:s.continentId,title:s.names['zh-CN'],status:'pending',awardedAt:now,sourceVisitId:null,ruleVersion:0})));
 const manifest=await fetch('../data/manifest.json').then(r=>r.json());const taxonomy=await fetch(new URL('../data/'+manifest.global.geographyUrl,location.href)).then(r=>r.json());
 state=completePassportMigration(state,taxonomy,{config,now});await createUserStore({namespace:acceptanceNamespace}).replaceState(state);status.textContent='36枚本地测试样本已载入，点击上方打开测试站。';
 }catch(e){status.textContent=e.message;}finally{button.disabled=false;}
};</script></html>`);
console.log({regions:rows.length,countries:full.length,mapped:mapped.size,unassigned:unassigned.map(m=>m.countryId)});
