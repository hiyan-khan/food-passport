import test from "node:test";
import assert from "node:assert/strict";
import { data, taxonomy, tokyo, geography, cuisines } from "./fixtures/current-catalog.mjs";
import { validateGlobalTaxonomy } from "../app/catalog/validation.mjs";

test("records have required fields and sourced ratings", () => {
 assert.ok(Array.isArray(data) && data.length > 0);
 const seen = new Set();
 for (const c of data) {
  for (const k of ["continent","flag","country","lat","lon","emoji","description","region_id","restaurants"]) assert.ok(k in c, "missing cuisine field: "+k);
  for (const r of c.restaurants) {
   for (const k of ["name","area","min","max","dish","rating","count","source","checked","scoreSource","status"]) if(r.release_status!=="held")assert.ok(k in r, "missing restaurant field: "+k);
   assert.equal(typeof r.name,"string"); assert.equal(typeof r.area,"string");
   assert.ok(r.rating==null || (typeof r.rating==="number" && r.rating>=0 && r.rating<=5));
   assert.ok(r.count==null || (Number.isInteger(r.count) && r.count>=0));
   if(r.rating!=null){assert.ok(r.count!==null);assert.ok(r.source);assert.ok(r.checked);assert.ok(r.scoreSource);}
   const id=c.country+"|"+r.name+"|"+r.area; assert.ok(!seen.has(id),"duplicate "+id); seen.add(id);
  }
 }
});

test("runtime city groups represent each canonical store exactly once", () => {
  const rows = data.flatMap((group) => group.restaurants);
  assert.equal(rows.length, tokyo.restaurants.length);
  assert.deepEqual(new Set(rows.map((row) => row.id)), new Set(tokyo.restaurants.map((row) => row.id)));
});
test("country and regional cuisine identifiers are stable and valid",()=>{
 const countries=new Map(taxonomy.countries.map(x=>[x.id,x]));
 const regions=new Map(taxonomy.cuisineRegions.map(x=>[x.id,x]));
 const culturalRegions=new Map(taxonomy.culturalRegions.map(x=>[x.id,x]));
 assert.equal(countries.size,taxonomy.countries.length,"duplicate country ID");
 assert.equal(regions.size,taxonomy.cuisineRegions.length,"duplicate region ID");
 assert.equal(culturalRegions.size,taxonomy.culturalRegions.length,"duplicate cultural region ID");
 const seenIds=new Set();
 for(const c of data) for(const r of c.restaurants){
  assert.ok(r.id,"missing stable restaurant ID: "+r.name);assert.ok(!seenIds.has(r.id),"duplicate restaurant ID "+r.id);seenIds.add(r.id)
  if(r.country_id) assert.ok(countries.has(r.country_id),"unknown country ID "+r.country_id);
  for(const id of r.cuisine_country_ids||[]) assert.ok(countries.has(id),"unknown cuisine country ID "+id);
  for(const id of r.cuisine_region_ids||[]){assert.ok(regions.has(id),"unknown cuisine region ID "+id);if(r.country_id)assert.equal(regions.get(id).countryId,r.country_id,"region belongs to another country: "+id)}
  assert.ok(["confirmed_open","temporarily_closed","permanently_closed","relocated","unknown"].includes(r.operating_status),"missing operating status: "+r.name);
  if(r.operating_status==="confirmed_open"){
   assert.ok(r.operating_status_checked&&r.operating_status_sources?.length&&r.operating_status_evidence&&r.next_operating_review,"incomplete operating verification: "+r.name);
  }
  if(r.operating_status==="permanently_closed"||r.operating_status==="relocated")assert.ok(r.operating_status_history?.length,"missing retained history: "+r.name);
 }
 const ice=data.flatMap(c=>c.restaurants).find(r=>r.name==="SAINUU冰煮羊炉");
 assert.equal(ice.country_id,"cn");assert.ok(ice.cuisine_region_ids.includes("cn.inner-mongolia"));
 const innerMongolia=regions.get("cn.inner-mongolia");assert.equal(innerMongolia.countryId,"cn");
 const mongolia=data.find(c=>c.country_id==="mn").restaurants;
 assert.ok(mongolia.length>0&&mongolia.every(r=>r.country_id==="mn"));
 for(const group of data){assert.ok(culturalRegions.has(group.region_id),"unknown cultural region: "+group.country);if(group.country_id)assert.equal(countries.get(group.country_id)?.regionId,group.region_id,"cuisine group and country taxonomy disagree: "+group.country)}
});

test("global M49 catalog keeps 246 active countries plus 2 archived historical records and independent culinary classification",()=>{
 const byId=new Map(taxonomy.countries.map(c=>[c.id,c]));
 const archivedById=new Map(taxonomy.archivedCountries.map(c=>[c.id,c]));
 assert.equal(taxonomy.countries.length,246);
 assert.equal(taxonomy.archivedCountries.length,2);
 assert.deepEqual([...archivedById.keys()].sort(),["hk","mo"]);
 assert.equal(byId.has("hk"),false);assert.equal(byId.has("mo"),false);assert.equal(byId.has("tw"),false);
 const all=[...taxonomy.countries,...taxonomy.archivedCountries];
 assert.equal(new Set(all.map(c=>c.m49Code)).size,248);
 assert.equal(new Set(all.map(c=>c.isoAlpha2Code)).size,248);
 assert.equal(new Set(all.map(c=>c.isoAlpha3Code)).size,248);
 assert.equal(new Set(taxonomy.countries.map(c=>c.m49Code)).size,246);
 assert.equal(new Set(taxonomy.countries.map(c=>c.primaryRegionId).filter(Boolean)).size,25);
 assert.ok(taxonomy.culturalRegions.every(r=>all.some(c=>c.primaryRegionId===r.id)));
 const hk=archivedById.get("hk"),mo=archivedById.get("mo");
 assert.equal(hk.name,"China, Hong Kong Special Administrative Region");
 assert.equal(hk.isoAlpha2Code,"HK");assert.equal(hk.isoAlpha3Code,"HKG");assert.equal(hk.m49Code,"344");
 assert.equal(hk.regionId,"东亚");assert.equal(hk.primaryRegionId,"东亚");assert.equal(hk.productContinent,"亚洲");
 assert.deepEqual(hk.mapAnchor,{lat:22.449,lon:114.098});
 assert.equal(mo.name,"China, Macao Special Administrative Region");
 assert.equal(mo.isoAlpha2Code,"MO");assert.equal(mo.isoAlpha3Code,"MAC");assert.equal(mo.m49Code,"446");
 assert.equal(mo.regionId,"东亚");assert.equal(mo.primaryRegionId,"东亚");assert.equal(mo.productContinent,"亚洲");
 assert.deepEqual(mo.mapAnchor,{lat:22.13,lon:113.556});
 assert.equal(taxonomy.geographicCountryMappings.length,246);
 assert.equal(taxonomy.archivedGeographicCountryMappings.length,2);
 assert.deepEqual(new Map(taxonomy.archivedGeographicCountryMappings.map(m=>[m.countryId,m])).get("hk"),
  {countryId:"hk",regionIds:["east-asia"],restaurantRegionIds:["east-asia"],status:"geographic-review-approved",reviewRequired:false});
 assert.deepEqual(new Map(taxonomy.archivedGeographicCountryMappings.map(m=>[m.countryId,m])).get("mo"),
  {countryId:"mo",regionIds:["east-asia"],restaurantRegionIds:["east-asia"],status:"geographic-review-approved",reviewRequired:false});
 assert.ok(taxonomy.geographicCountryMappings.every(m=>m.countryId!=="hk"&&m.countryId!=="mo"&&m.countryId!=="tw"));
 assert.equal(taxonomy.regionPolicy.archivedOn,"2026-12-28");
 assert.match(taxonomy.regionPolicy.countryCatalogScope,/246/);
 assert.match(taxonomy.regionPolicy.archivedCountryPolicy,/Hong Kong/);
 for(const country of taxonomy.countries){
  assert.equal(country.m49.m49Code,country.m49Code);
  assert.equal(country.m49.isoAlpha2Code,country.isoAlpha2Code);
  assert.equal(country.m49.isoAlpha3Code,country.isoAlpha3Code);
  assert.ok(country.m49.source.startsWith("https://unstats.un.org/"));
  assert.ok(country.primaryRegionId || country.classificationStatus==="not_applicable",country.name);
  if(country.primaryRegionId)assert.ok(taxonomy.culturalRegions.some(r=>r.id===country.primaryRegionId),country.name);
 }
 assert.equal(byId.get("ir").m49.subregionCode,"034");assert.equal(byId.get("ir").primaryRegionId,"中东");
 assert.equal(byId.get("ge").m49.subregionCode,"145");assert.equal(byId.get("ge").primaryRegionId,"高加索");
 assert.equal(byId.get("mx").primaryRegionId,"中美洲");assert.equal(byId.get("jm").primaryRegionId,"加勒比");
 assert.equal(byId.get("za").primaryRegionId,"南部非洲");assert.equal(byId.get("cm").primaryRegionId,"中非");
 assert.equal(byId.get("al").primaryRegionId,"巴尔干");assert.equal(byId.get("at").primaryRegionId,"中欧");
 assert.equal(byId.get("aq").classificationStatus,"not_applicable");
 for(const group of data){
  assert.equal(group.product_region_id,group.region_id,group.country);
  if (!group.country_id) continue;
  assert.equal(group.product_continent,byId.get(group.country_id).productContinent,group.country);
  assert.ok(group.geographic_affiliations.length,group.country);
  for(const affiliation of group.geographic_affiliations){
   const country=byId.get(affiliation.country_id);assert.ok(country,group.country);
   assert.equal(affiliation.m49_code,country.m49Code);
  }
 }
 assert.equal(taxonomy.regionPolicy.countryCatalogSource,"https://unstats.un.org/unsd/methodology/m49/overview/");
});

test("global cuisine taxonomy adds three China L4 regions without creating separate HK/MO/TW country categories",()=>{
 assert.equal(validateGlobalTaxonomy(geography,cuisines).valid,true,validateGlobalTaxonomy(geography,cuisines).errors.join("\n"));
 assert.equal(taxonomy.cuisineRegions.length,42);
 assert.equal(taxonomy.cuisineRegions.filter(n=>n.countryId==="cn").length,17);
 const byId=new Map(taxonomy.cuisineRegions.map(n=>[n.id,n]));
 const expected={
  "cn.hong-kong":{
   name:"香港料理",geographyName:"香港",culinaryName:"香港料理",
   geographyNames:{"zh-CN":"香港","ja-JP":"香港","en-US":"Hong Kong"},
   culinaryNames:{"zh-CN":"香港料理","ja-JP":"香港料理","en-US":"Hong Kong Cuisine"},
   anchor:{lat:22.27,lon:114.17,cityId:2089},
   source:"https://www.discoverhongkong.com/eng/food-and-drink.html",
   labels:["香港","香港 · 区域示意锚点"]
  },
  "cn.macao":{
   name:"澳门料理",geographyName:"澳门",culinaryName:"澳门料理",
   geographyNames:{"zh-CN":"澳门","ja-JP":"マカオ","en-US":"Macao"},
   culinaryNames:{"zh-CN":"澳门料理","ja-JP":"マカオ料理","en-US":"Macanese Cuisine"},
   anchor:{lat:22.2,lon:113.55,cityId:2240},
   source:"https://www.macaotourism.gov.mo/en/dining/taste-of-macao/local-food",
   labels:["澳门","澳门 · 区域示意锚点"]
  },
  "cn.taiwan":{
   name:"台湾料理",geographyName:"台湾",culinaryName:"台湾料理",
   geographyNames:{"zh-CN":"台湾","ja-JP":"台湾","en-US":"Taiwan"},
   culinaryNames:{"zh-CN":"台湾料理","ja-JP":"台湾料理","en-US":"Taiwanese Cuisine"},
   anchor:{lat:25.08,lon:121.52,cityId:2375},
   source:"https://eng.taiwan.net.tw/m1.aspx?sNo=0002026",
   labels:["台湾","台北 · 区域示意锚点"]
  }
 };
 for(const [id,want] of Object.entries(expected)){
  const node=byId.get(id);assert.ok(node,id);
  assert.equal(node.countryId,"cn");assert.equal(node.name,want.name);assert.equal(node.geographyName,want.geographyName);
  assert.equal(node.culinaryName,want.culinaryName);
  assert.deepEqual(node.geographyNames,want.geographyNames);assert.deepEqual(node.culinaryNames,want.culinaryNames);
  assert.ok(node.aliases.length>0);assert.equal(node.reviewedOn,"2026-12-28");
  assert.ok(node.culinaryIntro.trim().length>0);
  assert.ok(node.sources.some(s=>s.url===want.source&&/^https:\/\//.test(s.url)&&s.label.trim().length>0));
  assert.equal(node.mapAnchor.lat,want.anchor.lat);assert.equal(node.mapAnchor.lon,want.anchor.lon);
  assert.equal(node.mapAnchor.type,"representative-city-center");assert.equal(node.mapAnchor.coordinateSystem,"WGS-84");
  assert.equal(node.mapAnchor.source,`https://ungegn.un.org/dashboard/cities/details?id=${want.anchor.cityId}`);
  assert.ok(node.mapAnchor.label.includes(want.labels[1].split(" · ")[0])&&node.mapAnchor.label.includes("区域示意锚点"));
  assert.ok(node.mapAnchor.note.includes("UNGEGN"));
 }
 assert.ok(!taxonomy.cuisineRegions.some(n=>["hk","mo","tw"].includes(n.countryId)||/^(hk|mo|tw)(\.|$)/.test(n.id)));
 assert.deepEqual(taxonomy.cuisineRegions.slice(-3).map(n=>n.id),["cn.hong-kong","cn.macao","cn.taiwan"]);
 for(const id of ["hk","mo","tw"]) assert.equal(taxonomy.countryCuisines[id],undefined);
 assert.equal(taxonomy.countryCuisines.cn.names["en-US"],"Chinese cuisine");
});

test("every restaurant remains reachable through the shared cultural taxonomy",()=>{
 const ids=data.flatMap(g=>g.restaurants.map(r=>r.id)).sort();
 const reachable=data.flatMap(g=>g.restaurants.filter(r=>{
  const region=taxonomy.culturalRegions.find(x=>x.id===g.region_id);
  if (r.cuisine_area_id) return region?.id === r.cuisine_area_id;
  return Boolean(region&&taxonomy.countries.some(c=>c.id===r.country_id||((r.cuisine_country_ids||[]).includes(c.id)&&c.regionId===region.id)));
 }).map(r=>r.id)).sort();
 assert.deepEqual(reachable,ids);
 assert.ok(taxonomy.culturalRegions.every(r=>Number.isInteger(r.order)));
});
