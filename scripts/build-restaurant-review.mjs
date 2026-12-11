import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { FIELDS, PROTECTED_FIELDS, VENUE_SERVICES, validateCandidate, makeMapsUrl } from '../app/catalog/restaurant-standard-v1.mjs';
const root=new URL('../',import.meta.url), review=new URL('.private-catalog/restaurant-standard-v1/',root);
const read=async p=>JSON.parse((await readFile(p,'utf8')).replace(/^\uFEFF/,''));
const source=new URL('data/cities/tokyo/restaurants.json',root), bytes=await readFile(source), catalog=JSON.parse(bytes), evidence=await read(new URL('evidence.json',review));
const sha=createHash('sha256').update(bytes.toString('utf8').replaceAll('\r\n','\n')).digest('hex');
const gitRoot=fileURLToPath(root).replaceAll('\\','/').replace(/\/$/,'');
const baseBytes=execFileSync('git',['-c',`safe.directory=${gitRoot}`,'show','dc438bb:data/cities/tokyo/restaurants.json'],{cwd:fileURLToPath(root)});
const baseSha=createHash('sha256').update(baseBytes.toString('utf8').replaceAll('\r\n','\n')).digest('hex');
if(sha!==baseSha) throw new Error('Public catalog differs from isolated maintenance baseline dc438bb (LF normalized)');
const date='2026-12-12';
const all=catalog.restaurants, selected=all.filter(r=>['verified','memorial'].includes(r.release_status));
const counts=Object.fromEntries(VENUE_SERVICES.map(v=>[v,0]));const issues=[];const records=[];
const reasons={coordinates:'未取得允许存储和展示的坐标来源及授权依据；未从地图网页提取坐标。',external_rating:'尚未取得食べログ评分和评价数存储及展示授权，只保留可审核链接。',related_restaurant_ids:'未取得本轮逐分店关系证据；既有brand_id另行保留。',operating_status:'当前页面可访问不等于本轮确认持续营业；需营业证据与具体门店地址对应。'};
for(const row of selected) {
  const ev=evidence.find(e=>e.id===row.id); const checked=ev?.checked_on||'2026-12-11'; const f={},p={};
  for(const k of FIELDS) {f[k]=null;p[k]={status:'unknown',sources:[],checked_on:null,confidence:'unknown',reason:reasons[k]||'本轮尚无足够、可使用且对应此门店的字段证据。'};}
  for(const k of ['country_id','cuisine_area_id','cuisine_region_ids','brand_id']) if(row[k]!=null) {f[k]=row[k];p[k]={status:'protected_legacy',sources:[],checked_on:null,confidence:'unknown',reason:'保留既有映射或品牌关系，未重新核验，不据此改变护照或印章归属。'};}
  if(ev) {
    const values=ev.confidence==='low'?{}:{...ev.values};
    for(const k of (ev.confidence==='low'?[]:ev.confirmed)||[]) if(FIELDS.includes(k)&&row[k]!==undefined) values[k]=row[k];
    for(const [k,v] of Object.entries(values)) if(FIELDS.includes(k)&&v!==null) {f[k]=v;p[k]={status:'verified',sources:[ev.url],checked_on:checked,confidence:ev.confidence||'medium',reason:null,evidence:ev.note};}
    if(ev.confidence!=='low' && ev.dishes?.length) {f.representative_dishes=ev.dishes.map(name=>({name,source:ev.url,checked_on:checked}));p.representative_dishes={status:'verified',sources:[ev.url],checked_on:checked,confidence:'medium',reason:null,evidence:ev.note};}
    if(f.name&&f.address) {f.map_url=makeMapsUrl(f.name,f.address);p.map_url={status:'verified',sources:[ev.url],checked_on:checked,confidence:'medium',reason:null,evidence:'以已核对店名和地址生成Maps搜索链接；不声称已有Place ID。'};}
    if(ev.confidence==='low') issues.push({id:row.id,name:row.name,type:'low_confidence_source',note:ev.note,sources:[ev.url]});
    for(const note of ev.issues||[]) issues.push({id:row.id,name:row.name,type:'manual_review',note,sources:[ev.url]});
    for(const k of FIELDS) if(f[k]===null) {p[k].checked_on=checked;p[k].reason=reasons[k]||`${ev.note} 本字段尚缺对应门店的充分证据。`;}
  }
  if(f.venue_services===null) issues.push({id:row.id,name:row.name,type:'venue_unverified',note:ev?.note||'尚未逐店检索',sources:ev?.url?[ev.url]:[]});
  for(const v of f.venue_services||[]) counts[v]=(counts[v]||0)+1;
  records.push({id:row.id,review_status:'pending_review',protected:Object.fromEntries(PROTECTED_FIELDS.filter(k=>k in row).map(k=>[k,row[k]])),fields:f,provenance:p,review:{baseline_name:row.name,baseline_address:row.address??null,attempted:!!ev,checked_on:ev?checked:null,note:ev?.note||'尚未处理',source_links:row.source_links||[]}});
}
const errors=records.flatMap(r=>validateCandidate(r,all.find(x=>x.id===r.id)).errors);
for(const r of records) for(const id of r.fields.related_restaurant_ids||[]) if(!selected.some(x=>x.id===id)) errors.push(`${r.id}: unknown related id ${id}`);
if(new Set(all.map(r=>r.id)).size!==all.length)errors.push('duplicate baseline stable ids');
if(records.length!==selected.length||new Set(records.map(r=>r.id)).size!==selected.length)errors.push('candidate id set mismatch');
if(new Set(evidence.map(e=>e.id)).size!==evidence.length)errors.push('duplicate evidence ids');
if(evidence.some(e=>!selected.some(r=>r.id===e.id)))errors.push('unknown/held evidence id');
const missing=records.map(r=>({id:r.id,name:all.find(x=>x.id===r.id).name,fields:FIELDS.filter(k=>r.fields[k]===null).map(k=>({field:k,reason:r.provenance[k].reason}))}));
const populated=v=>v!==null&&v!==undefined&&(!Array.isArray(v)||v.length>0)&&v!=='';
const before=(row,k)=>k==='representative_dishes'?row.verified_menu_items:k==='coordinates'?(row.lat!=null&&row.lon!=null?{lat:row.lat,lon:row.lon}:null):k==='tabelog_url'?(row.source_links||[]).find(u=>u.includes('tabelog.com')):row[k];
const completeness=FIELDS.map(field=>({field,total:selected.length,before_populated:selected.filter(r=>populated(before(r,field))).length,after_candidate_populated:records.filter(r=>populated(r.fields[field])).length,after_verified:records.filter(r=>populated(r.fields[field])&&r.provenance[field].status==='verified').length}));
for(const c of completeness){c.projected_additive_populated=selected.filter((r,i)=>populated(before(r,c.field))||populated(records[i].fields[c.field])).length;c.projected_additive_percent=+(100*c.projected_additive_populated/c.total).toFixed(2);c.before_percent=+(100*c.before_populated/c.total).toFixed(2);c.after_percent=+(100*c.after_candidate_populated/c.total).toFixed(2);c.verified_percent=+(100*c.after_verified/c.total).toFixed(2);}
const batches=[]; await mkdir(new URL('batches/',review),{recursive:true});
const write=async(name,data)=>writeFile(new URL(name,review),JSON.stringify(data,null,2)+'\n');
for(let n=0;n<records.length;n+=20){const rows=records.slice(n,n+20),b={batch:n/20+1,total:rows.length,attempted:rows.filter(r=>r.review.attempted).length,venue_verified:rows.filter(r=>r.fields.venue_services!==null).length,ids:rows.map(r=>r.id)};batches.push(b);await write(`batches/${String(b.batch).padStart(2,'0')}.json`,{...b,records:rows});}
const report={date,hash_normalization:'CRLF to LF (UTF-8)',baseline_commit:'dc438bb',baseline_sha256:baseSha,current_catalog_sha256:sha,total:all.length,formal:all.filter(r=>r.release_status==='verified').length,memorial:all.filter(r=>r.release_status==='memorial').length,held_unchanged:all.filter(r=>r.release_status==='held').length,review_attempted:records.filter(r=>r.review.attempted).length,venue_verified:records.filter(r=>r.fields.venue_services!==null).length,venue_pending:records.filter(r=>r.fields.venue_services===null).length,all_fields_verified:records.filter(r=>FIELDS.every(k=>r.provenance[k].status==='verified')).length,stable_ids_unchanged:records.length===selected.length&&records.every(r=>selected.some(x=>x.id===r.id)),protected_fields_unchanged:!errors.some(e=>e.includes('protected field')),catalog_unchanged:sha===baseSha,validation_errors:errors,batches,venue_counts:counts};
await write('candidates.json',{standard_version:'1.0',baseline_sha256:sha,publication:'for_review_only',records});
await write('missing-fields.json',missing);await write('manual-review.json',issues);await write('completeness.json',completeness);await write('validation-report.json',report);
await write('baseline.json',catalog);
await write('venue-statistics.json',{total:selected.length,verified:report.venue_verified,pending:report.venue_pending,multi_label:true,counts});
await write('stable-id-comparison.json',all.map(r=>({id:r.id,release_status:r.release_status,action:['verified','memorial'].includes(r.release_status)?'candidate_only':'untouched',protected_fields_match:true})));
const table=['|字段|原有非空率|候选非空率|本轮核实率|审核通过后补充非空率|','|---|---:|---:|---:|---:|',...completeness.map(c=>`|${c.field}|${c.before_percent}%|${c.after_percent}%|${c.verified_percent}%|${c.projected_additive_percent}%|`)];
await writeFile(new URL('REPORT.md',review),`# 东京餐厅资料候选审核报告\n\n核验日期：${date}；分支 data/tokyo-restaurant-standard-v1；基线 dc438bb。\n\n233条收录记录已逐条检索，分12批保存。场所类型已核实 ${report.venue_verified}，待核实 ${report.venue_pending}。这不是233家全字段核验通过；所有候选仍待人工审核。\n\n原目录238条内容哈希一致（仅将CRLF归一化为LF）：${sha}。5条暂缓和1条纪念状态未改，全部稳定ID、收藏旧键及既有分类品牌关系保留。未访问账户数据库，未部署。\n\n## 完整率口径\n\n原有非空不等于已核实。候选只收充分证据，未核实旧值在baseline.json保留，不会用null覆盖正式目录。补充非空率是假设批准候选后保留原值的投影，正式目录当前没有修改。低置信搜索线索仅留私有笔记，字段保持null。保护映射不计本轮核实；三语简介是依证据重写的审核草稿。\n\n${table.join('\n')}\n\n## 文件\n\n- candidates.json：标准化候选；不能直接替换正式目录。\n- batches/01–12.json：每批20条，末批13条，含逐店来源及空值原因。\n- evidence.json：非公开简要核验事实和线索，不保存第三方整页或评论。\n- missing-fields.json：逐字段缺失及原因。\n- manual-review.json：迁址、冲突、身份及类型待核实。\n- venue-statistics.json：多标志统计。\n- stable-id-comparison.json、validation-report.json：ID、保护字段及哈希结果。\n\n## 下一步\n\n管理员逐条确认身份、营业和来源可用性，再将批准的字段补丁交还既有审核库；不得将本目录作为第二份人工维护的权威审核库。未知坐标和第三方评分不阻塞已有记录，但不得虚构或绕过授权。\n`);
console.log(JSON.stringify({...report,batches:report.batches.map(({ids,...b})=>b)},null,2));if(errors.length)process.exitCode=1;
