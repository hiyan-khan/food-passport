import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const data = JSON.parse(await readFile(new URL("../restaurants.json", import.meta.url), "utf8"));
const browserData = await readFile(new URL("../data.js", import.meta.url), "utf8");
const taxonomy = JSON.parse(await readFile(new URL("../taxonomy.json", import.meta.url), "utf8"));

test("records have required fields and sourced ratings", () => {
 assert.ok(Array.isArray(data) && data.length > 0);
 const seen = new Set();
 for (const c of data) {
  for (const k of ["continent","flag","country","lat","lon","emoji","description","region_id","restaurants"]) assert.ok(k in c, "missing cuisine field: "+k);
  for (const r of c.restaurants) {
   for (const k of ["name","area","min","max","dish","rating","count","source","checked","scoreSource","status"]) assert.ok(k in r, "missing restaurant field: "+k);
   assert.equal(typeof r.name,"string"); assert.equal(typeof r.area,"string");
   assert.ok(r.rating===null || (typeof r.rating==="number" && r.rating>=0 && r.rating<=5));
   assert.ok(r.count===null || (Number.isInteger(r.count) && r.count>=0));
   if(r.rating!==null){assert.ok(r.count!==null);assert.ok(r.source);assert.ok(r.checked);assert.ok(r.scoreSource);}
   const id=c.country+"|"+r.name+"|"+r.area; assert.ok(!seen.has(id),"duplicate "+id); seen.add(id);
  }
 }
});

test("generated browser data matches canonical JSON", () => {
 assert.ok(browserData.startsWith("const D=")); assert.ok(browserData.endsWith(";"));
 const dStart=browserData.indexOf("const D=")+8,dEnd=browserData.indexOf(";const T=");
 const generatedData=JSON.parse(browserData.slice(dStart,dEnd));
 const generatedTaxonomy=JSON.parse(browserData.slice(dEnd+9,-1));
 const expected=data.map(c=>({...c,region_name:taxonomy.culturalRegions.find(r=>r.id===c.region_id)?.name||"其他"}));
 assert.deepEqual(generatedData,expected);
 assert.deepEqual(generatedTaxonomy,taxonomy);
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
 const mongolia=data.find(c=>c.country==="蒙古").restaurants;
 assert.ok(mongolia.length>0&&mongolia.every(r=>r.country_id==="mn"));
 for(const group of data){assert.ok(culturalRegions.has(group.region_id),"unknown cultural region: "+group.country);assert.equal(countries.get(group.country_id||group.cuisine_country_ids?.[0])?.regionId,group.region_id,"cuisine group and country taxonomy disagree: "+group.country)}
});

test("global M49 catalog reserves every official country or area and keeps culinary classification independent",()=>{
 const byId=new Map(taxonomy.countries.map(c=>[c.id,c]));
 assert.equal(taxonomy.countries.length,248);
 assert.equal(new Set(taxonomy.countries.map(c=>c.m49Code)).size,248);
 assert.equal(new Set(taxonomy.countries.map(c=>c.isoAlpha2Code)).size,248);
 assert.equal(new Set(taxonomy.countries.map(c=>c.isoAlpha3Code)).size,248);
 assert.equal(new Set(taxonomy.countries.map(c=>c.primaryRegionId).filter(Boolean)).size,25);
 assert.ok(taxonomy.culturalRegions.every(r=>taxonomy.countries.some(c=>c.primaryRegionId===r.id)));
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
  assert.equal(group.product_continent,byId.get(group.country_id||group.cuisine_country_ids?.[0]).productContinent,group.country);
  assert.ok(group.geographic_affiliations.length,group.country);
  for(const affiliation of group.geographic_affiliations){
   const country=byId.get(affiliation.country_id);assert.ok(country,group.country);
   assert.equal(affiliation.m49_code,country.m49Code);
  }
 }
 assert.equal(taxonomy.regionPolicy.countryCatalogSource,"https://unstats.un.org/unsd/methodology/m49/overview/");
});

test("every restaurant remains reachable through the shared cultural taxonomy",()=>{
 const ids=data.flatMap(g=>g.restaurants.map(r=>r.id)).sort();
 const reachable=data.flatMap(g=>g.restaurants.filter(r=>{
  const region=taxonomy.culturalRegions.find(x=>x.id===g.region_id);
  return Boolean(region&&taxonomy.countries.some(c=>c.id===r.country_id||((r.cuisine_country_ids||[]).includes(c.id)&&c.regionId===region.id)));
 }).map(r=>r.id)).sort();
 assert.deepEqual(reachable,ids);
 assert.ok(taxonomy.culturalRegions.every(r=>Number.isInteger(r.order)));
});
