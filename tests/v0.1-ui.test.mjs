Attempting to perform the InitializeDefaultDrives operation on the 'FileSystem' provider failed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SUPPORTED_CITY, REGION_ORDER, availableAreas, centroid, compareRegions, configureTaxonomy, distanceKm, flattenRestaurants, formatPrice, globeEntities, groupByContinent, parseFlavors, ratingSummary, regionForCountry, restaurantRegions, resolveCityFromCoordinates, restaurantsForCity, sortAvailability, sortRestaurants, zoomLevelForZoom } from "../v0.1-core.mjs";
const source = await readFile(new URL("../data.js", import.meta.url), "utf8");
const dStart=source.indexOf("const D=")+8,dEnd=source.indexOf(";const T=");
const data = JSON.parse(source.slice(dStart,dEnd));
const taxonomy = JSON.parse(await readFile(new URL("../taxonomy.json", import.meta.url), "utf8"));
configureTaxonomy(taxonomy);
const allRows=flattenRestaurants(data);

test("V0.1 directory stays connected to the complete canonical data file",()=>{
 assert.ok(data.length>0); assert.equal(allRows.length,data.reduce((n,c)=>n+c.restaurants.length,0));
 assert.equal(restaurantsForCity(data,SUPPORTED_CITY).length,allRows.length); assert.deepEqual(restaurantsForCity(data,"大阪"),[]);
});
test("official restaurant additions retain their verified origins and hierarchical taxonomy",()=>{
 const bretagne=allRows.find(r=>r.id==="tokyo-le-bretagne-kagurazaka-20261206");
 const habsburg=allRows.find(r=>r.id==="tokyo-ginza-habsburg-veilchen-20261206");
 assert.ok(bretagne&&habsburg);
 assert.deepEqual(bretagne.cuisine_region_ids,["fr.bretagne"]);
 assert.equal(bretagne.address,"東京都新宿区神楽坂4-2 コンフォート神楽坂1F");
 assert.equal(bretagne.verification_level,"店铺与菜系已核实");
 assert.equal(habsburg.country_id,"at");
 assert.equal(habsburg.address,"東京都中央区銀座7-8-7 GINZA GREEN 7F");
 assert.equal(habsburg.verification_level,"店铺与菜系已核实");
 assert.ok(taxonomy.countries.some(c=>c.id==="at"&&c.regionId==="中欧"));
 assert.ok(taxonomy.cuisineRegions.some(c=>c.id==="fr.bretagne"&&c.countryId==="fr"));
});
test("continent centroids ignore unknown zero coordinates",()=>{
 const groups=groupByContinent(data); assert.ok(groups.length>=5); assert.ok(groups.every(g=>Number.isFinite(g.lat)&&Number.isFinite(g.lon)));
 assert.deepEqual(centroid([]),{lat:0,lon:0}); assert.ok(groups.some(g=>g.name==="亚洲"));
 const centered=centroid([{lat:0,lon:0},{lat:40,lon:120}]);assert.equal(centered.lat,40);assert.ok(Math.abs(centered.lon-120)<1e-9);
});
test("cultural regions classify Jamaica and the Caucasus consistently",()=>{
 assert.equal(regionForCountry("牙买加","北美洲"),"加勒比"); assert.equal(regionForCountry("格鲁吉亚","亚洲"),"高加索");
 assert.equal(regionForCountry("墨西哥","北美洲"),"中美洲"); assert.equal(regionForCountry("未登记美洲国家","美洲"),"待核查");
 const regions=restaurantRegions(data); assert.ok(regions.some(r=>r.name==="加勒比"&&r.countries.some(c=>c.country==="牙买加")));
 assert.equal(regionForCountry("俄罗斯","欧洲"),"东欧");assert.equal(regionForCountry("格鲁吉亚","亚洲"),"高加索");
 assert.ok(data.every(c=>c.region_name===regionForCountry(c.country,c.continent)));
});

test("25-region product taxonomy keeps M49 geography separate and migrations complete",()=>{
 const fixedOrder=["东亚","东南亚","南亚","中亚","中东","高加索","东欧","西欧","中欧","北欧","南欧","巴尔干","北美","中美洲","加勒比","南美","北非","东非","西非","中非","南部非洲","澳新","美拉尼西亚","密克罗尼西亚","波利尼西亚"];
 const expected={
  "亚洲":6,"欧洲":6,"北美洲":3,"南美洲":1,"非洲":5,"大洋洲":4
 };
 assert.equal(taxonomy.culturalRegions.length,25);
 assert.deepEqual(taxonomy.culturalRegions.map(r=>r.id),fixedOrder);
 for(const [parent,count] of Object.entries(expected))assert.equal(taxonomy.culturalRegions.filter(r=>r.parentContinent===parent).length,count,parent);
 assert.equal(new Set(taxonomy.culturalRegions.map(r=>r.id)).size,25);
 const byId=new Map(taxonomy.countries.map(c=>[c.id,c]));
 for(const group of data){const country=byId.get(group.country_id);assert.ok(country,group.country);assert.equal(group.region_id,country.primaryRegionId,group.country);assert.equal(group.continent,country.productContinent,group.country)}
 assert.equal(byId.get("at").regionId,"中欧");
 assert.equal(byId.get("hr").regionId,"巴尔干");
 assert.equal(byId.get("pl").primaryRegionId,"中欧");assert.equal(byId.get("cz").primaryRegionId,"中欧");
 assert.equal(byId.get("sk").primaryRegionId,"中欧");
 assert.ok(byId.get("gr").culturalTags.includes("巴尔干"));
 assert.equal(byId.get("ge").regionId,"高加索");
 assert.equal(byId.get("mx").regionId,"中美洲");
 assert.equal(byId.get("ma").regionId,"北非");
 assert.equal(byId.get("et").regionId,"东非");
 assert.equal(byId.get("ng").regionId,"西非");
 assert.equal(byId.get("jm").regionId,"加勒比");
 assert.equal(byId.get("ir").m49.subregionCode,"034");
 assert.equal(byId.get("ir").regionId,"中东");
 assert.equal(byId.get("at").m49.subregionCode,"155");
 assert.equal(taxonomy.regionPolicy.m49Source,"https://unstats.un.org/unsd/methodology/m49/overview/");
});
test("directory region order is fixed and South American baseline entries remain findable",()=>{
 const regions=restaurantRegions(data),names=regions.map(r=>r.name); assert.deepEqual(names,[...names].sort(compareRegions));
 const south=regions.find(r=>r.name==="南美"); assert.ok(south); const namesInSouth=new Set(south.countries.flatMap(c=>c.restaurants.map(r=>r.name)));
 for(const name of ["ALDO","Bépocah","&BEEF","GOCCHI BATTA","ALEGRIA","BARBACOA","BONE"])assert.ok(namesInSouth.has(name),"missing South America entry: "+name);
});
test("regional category totals use the supported city and do not invent other cities",()=>{
 const regions=restaurantRegions(data); assert.equal(regions.reduce((n,r)=>n+r.countries.reduce((m,c)=>m+c.restaurants.length,0),0),allRows.length);
 assert.ok(regions.every(r=>r.countries.length>0)); assert.deepEqual(restaurantRegions(data,"大阪"),[]);
});
test("region ordering has a stable cultural sequence independent of restaurant counts",()=>{
 assert.ok(compareRegions("东亚","加勒比")<0);assert.ok(compareRegions("加勒比","南美")<0);assert.ok(compareRegions("高加索","东欧")<0);
});
test("zoom thresholds switch hierarchy in both directions with hysteresis",()=>{
 assert.equal(zoomLevelForZoom(1.1,"world"),"world");assert.equal(zoomLevelForZoom(1.21,"world"),"region");
 assert.equal(zoomLevelForZoom(1.55,"region"),"region");assert.equal(zoomLevelForZoom(1.66,"region"),"country");
 assert.equal(zoomLevelForZoom(2.12,"country"),"local");assert.equal(zoomLevelForZoom(2.66,"local"),"local");
 assert.equal(zoomLevelForZoom(2.5,"restaurant"),"restaurant");assert.equal(zoomLevelForZoom(2.4,"restaurant"),"local");assert.equal(zoomLevelForZoom(1.04,"region"),"world");
});
test("globe labels at every precision use the full city data and keep current-city scoping",()=>{
 const world=globeEntities(data,taxonomy,SUPPORTED_CITY,"world"),regions=globeEntities(data,taxonomy,SUPPORTED_CITY,"region"),countries=globeEntities(data,taxonomy,SUPPORTED_CITY,"country"),local=globeEntities(data,taxonomy,SUPPORTED_CITY,"local"),restaurantGroups=globeEntities(data,taxonomy,SUPPORTED_CITY,"restaurant");
 assert.ok(world.some(x=>x.name==="亚洲"));assert.ok(regions.some(x=>x.name==="西欧"));assert.ok(regions.some(x=>x.name==="东亚"));
 assert.ok(countries.some(x=>x.country==="中国"));assert.ok(countries.some(x=>x.country==="法国"));
 assert.ok(local.some(x=>x.country==="中国"));assert.ok(restaurantGroups.some(x=>x.rows.some(r=>r.cuisine==="中国")));
 assert.equal(restaurantGroups.reduce((n,x)=>n+x.rows.length,0),allRows.length);
  const ids=(groups,rowsKey="rows")=>groups.flatMap(group=>(group[rowsKey]||[]).map(row=>row.id));
  assert.deepEqual([...ids(local)].sort(),allRows.map(row=>row.id).sort(),"local level must preserve each Tokyo restaurant exactly once");
  const countryIds=countries.flatMap(group=>group.cuisines.flatMap(cuisine=>cuisine.restaurants.map(row=>row.id)));
  assert.deepEqual(countryIds.sort(),allRows.map(row=>row.id).sort(),"country level must keep multi-country cuisine groups on one primary path");
  assert.ok(world.every(group=>group.cuisines.length>0));assert.ok(regions.every(group=>group.cuisines.length>0));assert.ok(countries.every(group=>group.cuisines.length>0));
  const blended=countries.find(group=>group.id==="lb");assert.ok(blended?.cuisines.some(cuisine=>cuisine.country==="黎巴嫩 / 叙利亚"),"cross-country directory entry keeps one primary globe path");
 for(const name of ["Gatemo Tabum","SERENDIB","BANDARA LANKA","アズ・フィノム","ALLT GOTT","トルカリ","西安麺荘 秦唐記 新川本店"])assert.ok(restaurantGroups.some(g=>g.rows.some(r=>r.name===name)),"restaurant not mapped on the globe: "+name);
 assert.ok(local.some(x=>x.id==="cn.shaanxi"&&x.anchorLabel.includes("西安")));
 assert.deepEqual(globeEntities(data,taxonomy,"大阪","restaurant"),[]);
});
test("origin map anchors are labeled as representative, sourced centers and never replace shop addresses",()=>{
 const store=taxonomy.cuisineRegions.find(x=>x.id==="cn.shaanxi"),country=taxonomy.countries.find(x=>x.id==="lk");
 for(const anchor of [store.mapAnchor,country.mapAnchor]){
  assert.ok(anchor&&Number.isFinite(anchor.lat)&&Number.isFinite(anchor.lon));assert.equal(anchor.type,"representative-city-center");assert.ok(anchor.source.startsWith("https://"));assert.match(anchor.note,/非东京店铺地址或餐厅坐标|非东京店铺地址/);
 }
 const shaanxi=data.find(x=>x.country==="中国").restaurants.find(r=>r.name==="西安麺荘 秦唐記 新川本店");
 assert.equal(shaanxi.address,"東京都中央区新川1-13-6-1F");assert.equal(shaanxi.rating,null);assert.equal(shaanxi.min,null);
});
test("distance sorting requires authorized location and restaurant coordinates",()=>{
 const rows=[{name:"near",lat:35.68,lon:139.76},{name:"far",lat:35.7,lon:139.8},{name:"unknown"}],loc={lat:35.68,lon:139.76};
 assert.equal(sortAvailability(rows,null).recent,false);assert.equal(sortAvailability(rows,loc).recent,true);
 assert.deepEqual(sortRestaurants(rows,"recent",{userLocation:loc}).map(r=>r.name),["near","far","unknown"]);
 assert.ok(Math.abs(distanceKm(loc,rows[1])-4.2)<1);
});
test("rating and price sort stably, keep missing values last, and never compare ratings across sources",()=>{
 const rows=[{name:"B higher",scoreSource:"B",rating:5,count:20},{name:"A lower",scoreSource:"A",rating:3,count:10},{name:"A higher",scoreSource:"A",rating:4,count:2},{name:"A higher tie",scoreSource:"A",rating:4,count:2},{name:"missing",rating:null,count:null},{name:"unknown source",rating:5,count:99}];
 assert.deepEqual(sortRestaurants(rows,"rating").map(r=>r.name),["A higher","A higher tie","A lower","B higher","unknown source","missing"]);
 const prices=[{name:"unknown"},{name:"mid",min:2000},{name:"low",min:800},{name:"low tie",min:800}];
 assert.deepEqual(sortRestaurants(prices,"price").map(r=>r.name),["low","low tie","mid","unknown"]);
});
test("newest sort uses only explicit collection dates and recommendation uses source quality",()=>{
 const noDates=[{name:"a",checked:"2026-12-06"},{name:"b",checked:"2020-01-01"}];assert.equal(sortAvailability(noDates).newest,false);
 const dates=[{name:"old",added_on:"2024-01-01"},{name:"new",added_on:"2026-01-01"},{name:"unknown"}];
 assert.deepEqual(sortRestaurants(dates,"newest").map(r=>r.name),["new","old","unknown"]);
 const quality=[{name:"legacy",source:"A",rating:5},{name:"checked",verification_level:"店铺与菜系已核实",official_source:"https://example.test",source_links:["https://example.test"],source:"B",rating:4}];
 assert.deepEqual(sortRestaurants(quality,"recommended").map(r=>r.name),["checked","legacy"]);
});
test("representative flavors and area choices come only from project records",()=>{
 assert.deepEqual(parseFlavors("烤肉、船形披萨，鹰嘴豆泥"),["烤肉","船形披萨","鹰嘴豆泥"]);
 assert.deepEqual(availableAreas(data),[...new Set(allRows.map(r=>r.area))].sort((a,b)=>a.localeCompare(b,"zh-CN")));
});
test("prices, rating provenance, and missing values remain explicit",()=>{
 assert.equal(formatPrice({min:null,max:null}),"预算暂无资料");assert.match(ratingSummary({rating:4.1,count:12,source:"Tabelog",checked:"2025-01-01"}),/历史网页快照/);assert.match(ratingSummary({rating:null}),/待核查/);
});
test("location resolution only recognizes the supported city and does not save coordinates",()=>{
 assert.equal(resolveCityFromCoordinates(35.68,139.76),"东京");assert.equal(resolveCityFromCoordinates(40.7,-74),null);assert.equal(resolveCityFromCoordinates(NaN,0),null);
});
test("round-two UI preserves the brand while adding gestures, sort controls, and automatic zoom",async()=>{
 const html=await readFile(new URL("../v0.1.html",import.meta.url),"utf8"),css=await readFile(new URL("../v0.1.css",import.meta.url),"utf8"),js=await readFile(new URL("../v0.1.mjs",import.meta.url),"utf8"),core=await readFile(new URL("../v0.1-core.mjs",import.meta.url),"utf8");
 for(const s of ["从地球，找到下一餐","点亮地区，发现餐厅","detail-overlay","region-tabs","country-tabs","local-tabs","sort-tabs","sort-note","panel-close","nav-passport-logo","__FOOD_TAXONOMY"])assert.ok(html.includes(s),s);
 for(const s of ["#05090f","env(safe-area-inset-bottom)","@media(prefers-reduced-motion:reduce)","@keyframes rise","directory-sort","is-swipe-active","flex-wrap:wrap","touch-action:pan-x pan-y","position:sticky"])assert.ok(css.includes(s),s);
 for(const s of ["候选待核查","店铺与菜系已核查","收录 ","已核查 ","当前筛选 ","pixelTexture","prefers-reduced-motion","pointercancel","popstate","history.pushState","openDetail","restoreExploreState","requestAnimationFrame","syncLevelFromZoom","zoomLevelForZoom","sortRestaurants","swipeDownStart","closeFocusPanel","configureTaxonomy","globeEntities","refreshCanonicalDirectory","../restaurants.json","resetAndRefresh","startInertia","scheduleIdleCheck","countryTabs.style.top","localTabs.style.top","state.level===\"world\"&&!spinFrame","productContinent(c)","product_region_id"])assert.ok(js.includes(s),s);
 assert.ok(core.includes("m49_geography"));
 assert.ok(js.includes("state.regionTab=group.name;state.countryTab=null;state.localTab=null"),"changing the top-level filter resets child selections");
 assert.ok(!js.includes("rgba(131,196,231,.2)"));assert.ok(!js.includes("strokeStyle=\"rgba(143,207,241,.68)\""));
 for(const banned of ["EXPLORE BY CUISINE","料理目录分布示意","continent-rail","zoom-in","zoom-out"])assert.ok(!html.includes(banned),banned);
});


test("official source image is used for all branding contexts",async()=>{
 const html=await readFile(new URL("../v0.1.html",import.meta.url),"utf8");
 const manifest=JSON.parse(await readFile(new URL("../manifest.webmanifest",import.meta.url),"utf8"));
 assert.match(html,/class="brand-logo" src="\.\/assets\/branding\/food-passport-logo\.png"/);
 assert.match(html,/class="nav-passport-logo" src="\.\/assets\/icons\/pwa-192\.png"/);
 assert.match(html,/rel="icon" type="image\/png" sizes="32x32" href="\.\/assets\/icons\/favicon-32\.png"/);
 assert.match(html,/rel="apple-touch-icon" sizes="180x180" href="\.\/assets\/icons\/apple-touch-icon\.png"/);
 assert.match(html,/rel="manifest" href="\.\/manifest\.webmanifest"/);
 assert.equal(manifest.icons.length,2);
 assert.deepEqual(manifest.icons.map(x=>x.sizes),["192x192","512x512"]);
 for(const [file,size] of [["../assets/branding/food-passport-logo.png",1254],["../assets/icons/favicon-32.png",32],["../assets/icons/favicon-48.png",48],["../assets/icons/apple-touch-icon.png",180],["../assets/icons/pwa-192.png",192],["../assets/icons/pwa-512.png",512]]){
  const png=await readFile(new URL(file,import.meta.url));
  assert.equal(png.toString("ascii",1,4),"PNG");
  assert.equal(png.readUInt32BE(16),size,file+" width");
  assert.equal(png.readUInt32BE(20),size,file+" height");
 }
});

