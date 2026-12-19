// Candidate-only validation. This module never writes the public catalog.
export const VENUE_SERVICES = Object.freeze(['restaurant','bar','izakaya','cafe','dessert','bakery','buffet','takeaway','food_shop','food_truck','wineBar','shishaBar','regionalShop']);
export const PROTECTED_FIELDS = Object.freeze(['id','legacy_favorite_key','brand_id','brand_name','country_id','cuisine_area_id','cuisine_country_ids','cuisine_region_ids','passport_award_country_id','passport_award_cuisine_region_ids','release_status','memorial','replaced_by']);
export const FIELDS = Object.freeze(['name','name_original','branch_name','country_id','cuisine_area_id','cuisine_region_ids','venue_services','address','coordinates','nearest_station','representative_dishes','lunch_min_jpy','lunch_max_jpy','dinner_min_jpy','dinner_max_jpy','hours','closed_days','seat_count','operating_status','map_url','tabelog_url','external_rating','official_source','social_links','halal_status','vegetarian_status','brand_id','related_restaurant_ids','description_localized']);
export function webUrl(value) { try { const u=new URL(value); return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password; } catch { return false; } }
export function validDate(value) { return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value; }
export function makeMapsUrl(name,address,placeId=null) {
  if (!name?.trim() || !address?.trim()) throw new Error('Verified name and address required');
  const p = new URLSearchParams({api:'1',query:`${name} ${address}`});
  if (placeId) p.set('query_place_id',placeId);
  return `https://www.google.com/maps/search/?${p}`;
}
export function duplicateCandidates(input, catalog) {
  const norm = s => String(s||'').normalize('NFKC').toLocaleLowerCase().replace(/[\s\p{P}]/gu,'');
  if (!input?.name?.trim()) throw new Error('name is required');
  return catalog.filter(r=>norm(r.name)===norm(input.name) || (input.address && norm(r.address)===norm(input.address)) || (input.tabelog_url && r.tabelog_url===input.tabelog_url)).map(r=>r.id);
}
export function validateCandidate(record, baseline) {
  if(!record || typeof record!=='object' || Array.isArray(record)) return {valid:false,errors:['candidate must be an object']};
  const errors=[]; const fail=s=>errors.push(`${record.id}: ${s}`);
  if (!baseline || record.id!==baseline.id) fail('unknown stable id');
  if(record.review_status!=='pending_review') fail('AI candidates must stay pending_review');
  for(const k of PROTECTED_FIELDS) if(JSON.stringify(record.protected?.[k])!==JSON.stringify(baseline?.[k])) fail(`protected field changed: ${k}`);
  const f=record.fields||{};
  if(typeof f!=='object' || Array.isArray(f)) return {valid:false,errors:['fields must be an object']};
  for(const k of ['country_id','cuisine_area_id','cuisine_region_ids','brand_id']) if(f[k]!=null && JSON.stringify(f[k])!==JSON.stringify(baseline?.[k])) fail(`protected field changed in candidate: ${k}`);
  for(const k of ['name','name_original','branch_name','address','hours','closed_days']) if(f[k]!=null && (typeof f[k]!=='string'||!f[k].trim())) fail(`invalid text: ${k}`);
  for(const k of FIELDS) {
    if(!(k in f)) fail(`missing field: ${k}`);
    const p=record.provenance?.[k];
    if(!p) {fail(`missing provenance: ${k}`); continue;}
    if(!['verified','unknown','protected_legacy'].includes(p.status)) fail(`invalid provenance status: ${k}`);
    if(f[k]===null && (!p.reason || p.status!=='unknown')) fail(`null reason/status required: ${k}`);
    if(f[k]!=null && p.status==='unknown') fail(`unknown field must be null: ${k}`);
    if(p.status==='protected_legacy' && (!['country_id','cuisine_area_id','cuisine_region_ids','brand_id'].includes(k) || JSON.stringify(f[k])!==JSON.stringify(baseline?.[k]))) fail(`invalid legacy field: ${k}`);
    if(p.status==='verified' && !validDate(p.checked_on)) fail(`invalid evidence date: ${k}`);
    if(f[k]!=null && p.status==='verified' && (!Array.isArray(p.sources) || !p.sources.length || !p.sources.every(webUrl) || !/^\d{4}-\d{2}-\d{2}$/.test(p.checked_on||'') || !['high','medium','low'].includes(p.confidence))) fail(`evidence required: ${k}`);
  }
  if(f.venue_services!=null && (!Array.isArray(f.venue_services)||!f.venue_services.length||new Set(f.venue_services).size!==f.venue_services.length||f.venue_services.some(v=>!VENUE_SERVICES.includes(v)))) fail('invalid venue_services');
  for(const k of ['lunch_min_jpy','lunch_max_jpy','dinner_min_jpy','dinner_max_jpy','seat_count']) if(f[k]!=null && (!Number.isInteger(f[k])||f[k]<0)) fail(`invalid number: ${k}`);
  for(const meal of ['lunch','dinner']) if(f[`${meal}_min_jpy`]!=null&&f[`${meal}_max_jpy`]!=null&&f[`${meal}_min_jpy`]>f[`${meal}_max_jpy`]) fail(`${meal} range reversed`);
  if(f.coordinates!=null) {const c=f.coordinates;if(!Number.isFinite(c.lat)||!Number.isFinite(c.lon)||Math.abs(c.lat)>90||Math.abs(c.lon)>180||!c.license||!webUrl(c.source)||!validDate(c.acquired_on)) fail('coordinates need valid range and reuse evidence');}
  if(f.nearest_station!=null) {const s=f.nearest_station;if(!s.name || (s.walk_minutes!=null&&(!Number.isFinite(s.walk_minutes)||s.walk_minutes<0))) fail('invalid station');if(s.walk_minutes_range!=null && (!Array.isArray(s.walk_minutes_range)||s.walk_minutes_range.length!==2||s.walk_minutes_range.some(n=>!Number.isFinite(n)||n<0)||s.walk_minutes_range[0]>s.walk_minutes_range[1])) fail('invalid station minute range');}
  if(f.social_links!=null && (!Array.isArray(f.social_links)||!f.social_links.length||f.social_links.some(s=>!s?.platform||!webUrl(s.url)))) fail('invalid social links');
  if(f.related_restaurant_ids!=null && (!Array.isArray(f.related_restaurant_ids)||new Set(f.related_restaurant_ids).size!==f.related_restaurant_ids.length||f.related_restaurant_ids.includes(record.id))) fail('invalid related restaurant ids');
  if(f.operating_status!=null && !['open','temporarily_closed','closed','relocated'].includes(f.operating_status)) fail('invalid operating status');
  if(f.representative_dishes!=null && (!Array.isArray(f.representative_dishes)||f.representative_dishes.length<1||f.representative_dishes.length>3||f.representative_dishes.some(d=>!d?.name||!webUrl(d.source)||!validDate(d.checked_on)))) fail('one to three sourced dishes required');
  if(f.description_localized!=null && !['zh-CN','en-US','ja-JP'].every(l=>typeof f.description_localized[l]==='string'&&f.description_localized[l].trim())) fail('three descriptions required');
  for(const k of ['map_url','tabelog_url','official_source']) if(f[k]!=null&&!webUrl(f[k])) fail(`invalid URL: ${k}`);
  if(f.tabelog_url!=null&&!/^https:\/\/tabelog\.com\/(?:[a-z]{2}\/)?[a-z]+\/A\d+\/A\d+\/\d+\/?$/.test(f.tabelog_url)) fail('Tabelog must be a specific store');
  if(f.external_rating!=null) {const r=f.external_rating;if(r.provider!=='tabelog'||!Number.isFinite(r.score)||r.score<0||r.score>5||!Number.isInteger(r.review_count)||r.review_count<0||!validDate(r.queried_on)||!webUrl(r.permission_url)||!Array.isArray(r.permission_scope)||!r.permission_scope.includes('store_and_display')) fail('external rating requires explicit storage/display permission');}
  return {valid:!errors.length,errors};
}

// Draft-only intake: candidate discovery and approval are separate operations.
export function createSubmission(input) {
  if(typeof input?.name!=='string'||!input.name.trim()) throw new Error('name is required');
  return {name:input.name.trim(),area:input.area??null,photos:input.photos??[],links:input.links??[],reason:input.reason??null,review_status:'pending_review'};
}
