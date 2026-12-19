import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { SUPPORTED_CITY, REGION_ORDER, availableAreas, centroid, chooseRandomRestaurant, compareRegions, configureTaxonomy, directorySearchRows, distanceKm, doubleTapZoomTarget, flattenRestaurants, formatPrice, globeEntities, groupByContinent, parseFlavors, ratingSummary, regionForCountry, restaurantRegions, resolveCityFromCoordinates, restaurantsForCity, sortAvailability, sortRestaurants, verifiedDishOptions } from "../app/catalog/queries.mjs";
import { isPublicRestaurant } from "../app/catalog/eligibility.mjs";
import { data, taxonomy } from "./fixtures/current-catalog.mjs";
import { semanticLevel, countryCoverage, GLOBE_STOPS } from "../app/globe/camera.mjs";
configureTaxonomy(taxonomy);
const allRows=flattenRestaurants(data);
const activeRows=restaurantsForCity(data,"tokyo");

function pngAlphaStats(png){
 assert.equal(png[25],6,"logo PNG must include an RGBA alpha channel");assert.equal(png[24],8,"logo PNG must use 8-bit channels");
 const width=png.readUInt32BE(16),height=png.readUInt32BE(20),chunks=[];let offset=8;
 while(offset<png.length){const size=png.readUInt32BE(offset),type=png.toString("ascii",offset+4,offset+8);if(type==="IDAT")chunks.push(png.subarray(offset+8,offset+8+size));offset+=size+12;}
 const raw=inflateSync(Buffer.concat(chunks)),stride=width*4,previous=Buffer.alloc(stride);let rawOffset=0,transparent=0,opaque=0;
 for(let y=0;y<height;y++){
  const filter=raw[rawOffset++],row=Buffer.from(raw.subarray(rawOffset,rawOffset+stride));rawOffset+=stride;
  for(let x=0;x<stride;x++){
   const left=x>=4?row[x-4]:0,up=previous[x],upperLeft=x>=4?previous[x-4]:0;
   if(filter===1)row[x]=(row[x]+left)&255;
   else if(filter===2)row[x]=(row[x]+up)&255;
   else if(filter===3)row[x]=(row[x]+Math.floor((left+up)/2))&255;
   else if(filter===4){const p=left+up-upperLeft,pa=Math.abs(p-left),pb=Math.abs(p-up),pc=Math.abs(p-upperLeft);row[x]=(row[x]+(pa<=pb&&pa<=pc?left:pb<=pc?up:upperLeft))&255;}
   else assert.equal(filter,0,"unsupported PNG filter");
  }
  for(let x=3;x<stride;x+=4){if(row[x]===0)transparent++;if(row[x]===255)opaque++;}
  row.copy(previous);
 }
 return{transparent,opaque};
}

test("Directory stays connected to the complete canonical data file",()=>{
 assert.ok(data.length>0); assert.equal(allRows.length,data.reduce((n,c)=>n+c.restaurants.length,0));
 assert.equal(activeRows.length,data.flatMap(c=>c.restaurants).filter(isPublicRestaurant).length); assert.ok(activeRows.every(isPublicRestaurant)); assert.deepEqual(restaurantsForCity(data,"大阪"),[]);
 const unresolved=data.flatMap(c=>c.restaurants).filter(r=>r.release_status==="held");assert.ok(unresolved.length>0);for(const row of unresolved)assert.ok(!activeRows.some(active=>active.id===row.id),row.name+" unresolved candidate leaked into public directory");
 for(const status of ["unknown","temporarily_closed","permanently_closed","relocated"]){const hidden=data.flatMap(c=>c.restaurants).filter(r=>r.operating_status===status);for(const row of hidden)assert.ok(!activeRows.some(active=>active.id===row.id),row.name+" leaked into active directory")}
 assert.ok(data.flatMap(c=>c.restaurants).some(r=>r.name==="&BEEF"&&r.operating_status==="permanently_closed"),"closed history must remain stored");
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
 const jameJam=allRows.find(r=>r.id==="tokyo-jame-jam-asagaya-20261206");
 const shandiz=allRows.find(r=>r.name==="SHANDIZ");
 assert.ok(jameJam&&jameJam.operating_status==="confirmed_open");
 assert.deepEqual(jameJam.cuisine_region_ids,["ir.persian"]);
 assert.equal(jameJam.address,"東京都杉並区阿佐谷南2-20-7 鈴木ビル1F");
 assert.ok(jameJam.operating_status_sources.length>=2);
 assert.ok(shandiz && isPublicRestaurant(shandiz) && shandiz.operating_status_sources.some((url) => url.includes("tabelog.com")), "SHANDIZ has a matched owner-managed store page");
 assert.ok(taxonomy.cuisineRegions.some(c=>c.id==="ir.persian"&&c.countryId==="ir"));
});
test("continent centroids ignore unknown zero coordinates",()=>{
 const groups=groupByContinent(data); assert.ok(groups.length>=5); assert.ok(groups.every(g=>Number.isFinite(g.lat)&&Number.isFinite(g.lon)));
 assert.deepEqual(centroid([]),{lat:0,lon:0}); assert.ok(groups.some(g=>g.name==="亚洲"));
 const centered=centroid([{lat:0,lon:0},{lat:40,lon:120}]);assert.equal(centered.lat,40);assert.ok(Math.abs(centered.lon-120)<1e-9);
});
test("cultural regions classify Jamaica and the Caucasus consistently",()=>{
 assert.equal(regionForCountry("牙买加","北美洲"),"加勒比"); assert.equal(regionForCountry("格鲁吉亚","亚洲"),"高加索");
 assert.equal(regionForCountry("墨西哥","北美洲"),"中美洲"); assert.equal(regionForCountry("未登记美洲国家","美洲"),"待核查");
 const jamaica=allRows.find(r=>r.country_id==="jm");assert.ok(jamaica&&isPublicRestaurant(jamaica)&&jamaica.operating_status_sources.length>=2,"Jamaica store has current matching sources");assert.equal(regionForCountry("牙买加","北美洲"),"加勒比");
 assert.equal(regionForCountry("俄罗斯","欧洲"),"东欧");assert.equal(regionForCountry("格鲁吉亚","亚洲"),"高加索");
 assert.ok(data.every(c=>!c.country_id||c.region_name===regionForCountry(c.country,c.continent)));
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
 for(const group of data){if(!group.country_id)continue;const country=byId.get(group.country_id);assert.ok(country,group.country);assert.equal(group.region_id,country.primaryRegionId,group.country);assert.equal(group.continent,country.productContinent,group.country)}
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
 assert.ok(namesInSouth.has("ALDO 南青山店")); assert.ok(!namesInSouth.has("&BEEF")); assert.ok(!namesInSouth.has("ALDO"));
});
test("regional category totals use the supported city and do not invent other cities",()=>{
 const regions=restaurantRegions(data,"tokyo"); assert.equal(regions.reduce((n,r)=>n+r.countries.reduce((m,c)=>m+c.restaurants.length,0),0),activeRows.length);
 assert.ok(regions.every(r=>r.countries.length>0)); assert.deepEqual(restaurantRegions(data,"大阪"),[]);
});
test("region ordering has a stable cultural sequence independent of restaurant counts",()=>{
 assert.ok(compareRegions("东亚","加勒比")<0);assert.ok(compareRegions("加勒比","南美")<0);assert.ok(compareRegions("高加索","东欧")<0);
});
test("zoom hysteresis and country projection allow reversible semantic levels", () => {
  const focus = { id: "jp" };
  assert.equal(semanticLevel(1.1, "world", null), "world");
  assert.equal(semanticLevel(1.49, "world", focus), "world");
  assert.equal(semanticLevel(GLOBE_STOPS.region.enter, "world", focus), "region");
  assert.equal(semanticLevel(1.4, "region", null), "region");
  assert.equal(semanticLevel(2.79, "region", focus), "region");
  assert.equal(semanticLevel(GLOBE_STOPS.country.enter, "region", null), "country");
  assert.equal(semanticLevel(2.7, "country", null), "country");
  assert.equal(semanticLevel(5.49, "country", focus, { visible: true, size: .7 }), "country");
  assert.equal(semanticLevel(6, "country", null, { visible: true, size: .7 }), "country");
  assert.equal(semanticLevel(6, "country", focus, { visible: true, size: .3 }), "country");
  assert.equal(semanticLevel(6, "country", focus, { visible: true, size: .7 }), "local");
  assert.equal(semanticLevel(5.1, "local", focus, { visible: true, size: .55 }), "local");
  assert.equal(semanticLevel(5.4, "local", focus, { visible: false, size: .65 }), "country");
  assert.equal(semanticLevel(1.42, "country", null), "region");
  assert.equal(semanticLevel(1, "region", null), "world");
  assert.ok(Math.abs(countryCoverage({minX:-.2,maxX:.2,minY:-.3,maxY:.3}, 600, 400, 600).size - .6) < 1e-9);
});

test("map labels stay at one level and their grouped rows cover all active store IDs", () => {
  const world = globeEntities(data,taxonomy,"tokyo","world");
  const asia = globeEntities(data,taxonomy,"tokyo","region",{continent:"亚洲"});
  const southeast = globeEntities(data,taxonomy,"tokyo","country",{regionId:"东南亚"});
  const china = globeEntities(data,taxonomy,"tokyo","local",{countryId:"cn"});
  assert.ok(world.every((item) => item.kind === "continent"));
  assert.ok(asia.some((item) => item.id === "east-asia" && item.kind === "region"));
  for (const id of ["mm","vn","la"]) assert.ok(southeast.some((item) => item.id === id && item.kind === "country"));
  assert.ok(china.some((item) => item.id === "cn.shaanxi" && item.geographyName === "陕西"));
  assert.ok(china.every((item) => item.countryId === "cn" && item.kind === "local"));
  assert.deepEqual(new Set(world.flatMap((item) => item.rows.map((row) => row.id))), new Set(activeRows.map((row) => row.id)));
  assert.ok(globeEntities(data,taxonomy,"osaka","country",{regionId:"东南亚"}).every((item) => !item.rows.length));
});
test("origin map anchors are labeled as representative, sourced centers and never replace shop addresses",()=>{
 const store=taxonomy.cuisineRegions.find(x=>x.id==="cn.shaanxi"),country=taxonomy.countries.find(x=>x.id==="lk");
 for(const anchor of [store.mapAnchor,country.mapAnchor]){
  assert.ok(anchor&&Number.isFinite(anchor.lat)&&Number.isFinite(anchor.lon));assert.equal(anchor.type,"representative-city-center");assert.ok(anchor.source.startsWith("https://"));assert.match(anchor.note,/非东京店铺地址或餐厅坐标|非东京店铺地址/);
 }
 const shaanxi=data.find(x=>x.country==="中国").restaurants.find(r=>r.name==="西安麺荘 秦唐記 新川本店");
 assert.equal(shaanxi.address,"東京都中央区新川1-13-6 中央精器ビル1F");assert.equal(shaanxi.rating,null);assert.equal(shaanxi.min,null);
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
 assert.deepEqual(availableAreas(data),[...new Set(restaurantsForCity(data,"东京").map(r=>r.area))].sort((a,b)=>a.localeCompare(b,"zh-CN")));
});
test("random restaurant stays inside confirmed filtered results and avoids an immediate repeat",()=>{
 const candidates=[{id:"a",operating_status:"confirmed_open"},{id:"b",operating_status:"confirmed_open"},{id:"closed",operating_status:"permanently_closed"}];
 assert.equal(chooseRandomRestaurant(candidates,"a",()=>0).id,"b");
 assert.equal(chooseRandomRestaurant(candidates,"a",()=>0.99).id,"b");
 assert.equal(chooseRandomRestaurant([{id:"a",operating_status:"confirmed_open"}],"a",()=>0).id,"a");
 assert.equal(chooseRandomRestaurant([{id:"closed",operating_status:"permanently_closed"}],null,()=>0),null);
});
test("prices, rating provenance, and missing values remain explicit",()=>{
 assert.equal(formatPrice({min:null,max:null}),"预算暂无资料");assert.match(ratingSummary({rating:4.1,count:12,source:"Tabelog",checked:"2025-01-01"}),/历史网页快照/);assert.match(ratingSummary({rating:null}),/待核查/);
});
test("location resolution only recognizes the supported city and does not save coordinates",()=>{
 assert.equal(resolveCityFromCoordinates(35.68,139.76),"东京");assert.equal(resolveCityFromCoordinates(40.7,-74),null);assert.equal(resolveCityFromCoordinates(NaN,0),null);
});
test("dish filters require current menu evidence and only return confirmed-open restaurants",()=>{
 const plov=activeRows.find(row=>row.id==="tokyo-samarkand-terrace-9ad8-7530-9a6c-573a"),lamb=activeRows.find(row=>row.id==="tokyo-tr-e9053c68857f485c");
 assert.deepEqual(plov.verified_menu_items.map(item=>item.id),["uz.plov"]);const unverifiedLamb=allRows.find(row=>row.id==="tokyo-tr-e9053c68857f485c");assert.ok(lamb && isPublicRestaurant(lamb)); assert.equal(unverifiedLamb.verified_menu_items?.length || 0, 0);
 for(const row of [plov])for(const item of row.verified_menu_items){assert.ok(item.source.startsWith("https://"));assert.match(item.checked_on,/^\d{4}-\d{2}-\d{2}$/);assert.ok(item.menu_item)}
 const options=verifiedDishOptions([...activeRows, {...plov,id:"closed-test",operating_status:"permanently_closed"}]);
 assert.deepEqual(options.map(item=>item.id),["cn.ice-boiled-lamb","cn.uyghur-polo","uz.plov"]);assert.deepEqual(options.find(item=>item.id==="uz.plov").rows.map(row=>row.id),[plov.id]);
 assert.deepEqual(verifiedDishOptions([{operating_status:"confirmed_open",verified_menu_items:[{id:"unverified",label:"假菜",source:"",checked_on:"2026-12-06"}]}]),[]);
});
test("dish descriptions, restaurant menu evidence, and local cuisine copy are source-backed",()=>{
 const sainuu=activeRows.find(row=>row.id==="tokyo-sainuu-4e0a-91ce"),ice=sainuu.verified_menu_items.find(item=>item.id==="cn.ice-boiled-lamb");
 assert.ok(ice);assert.match(ice.source,/tabelog\.com\/.*dtlmenu/);assert.equal(ice.checked_on,"2026-12-06");
 const opt=verifiedDishOptions([sainuu],taxonomy.dishes).find(item=>item.id===ice.id);assert.match(opt.description,/羊肉/);assert.ok(opt.sources.some(source=>source.url===ice.source));
 const tarim=restaurantsForCity(data,"东京").find(row=>row.id==="tokyo-silk-road-tarim-nishishinjuku-20261206");assert.ok(tarim);assert.equal(tarim.country_id,"cn");assert.deepEqual(tarim.cuisine_region_ids,["cn.xinjiang-uyghur"]);assert.deepEqual(tarim.verified_menu_items.map(item=>item.id),["cn.uyghur-polo"]);assert.equal(taxonomy.cuisineRegions.find(item=>item.id==="cn.xinjiang-uyghur").mapAnchor.type,"representative-city-center");
 const china=taxonomy.countries.find(item=>item.id==="cn"),india=taxonomy.countries.find(item=>item.id==="in"),north=taxonomy.cuisineRegions.find(item=>item.id==="in.north"),south=taxonomy.cuisineRegions.find(item=>item.id==="in.south"),inner=taxonomy.cuisineRegions.find(item=>item.id==="cn.inner-mongolia");
 assert.equal(china.culinaryName,"中餐");assert.equal(inner.culinaryName,"蒙餐");assert.ok(china.sources[0].url.startsWith("https://"));assert.match(india.culinaryIntro,/地域差异/);assert.match(north.culinaryName,/北印度/);assert.match(south.culinaryName,/南印度/);assert.ok(north.sources.length&&south.sources.length);
 const nirvanam=restaurantsForCity(data,"东京").find(row=>row.id==="tokyo-nirvanam-kamiyacho-20261206");assert.ok(nirvanam);assert.deepEqual(nirvanam.cuisine_region_ids,["in.south"]);assert.ok(nirvanam.operating_status_sources.some((url) => url.includes("nirvanam.jp")));
 assert.ok(!restaurantsForCity(data,"东京").filter(row=>row.cuisine==="印度"&&row.id!==nirvanam.id&&!row.name.includes("エリックサウス")).some(row=>row.cuisine_region_ids?.includes("in.north")||row.cuisine_region_ids?.includes("in.south")),"generic Indian restaurants stay out of unsupported regional subcategories");
});
test("restaurant search covers restaurant names, cuisine aliases, verified dishes, and double-tap zoom steps",()=>{
 const sainuu=activeRows.find(row=>row.id==="tokyo-sainuu-4e0a-91ce"),india=activeRows.find(row=>row.cuisine==="印度");
 assert.deepEqual(directorySearchRows([sainuu],"冰煮羊",taxonomy).map(row=>row.id),[sainuu.id]);assert.deepEqual(directorySearchRows([sainuu],"内蒙菜",taxonomy).map(row=>row.id),[sainuu.id]);assert.deepEqual(directorySearchRows([india],"印度",taxonomy).map(row=>row.id),[india.id]);
 assert.equal(doubleTapZoomTarget(1,true),1.72);assert.equal(doubleTapZoomTarget(2.02,true),3.15);assert.equal(doubleTapZoomTarget(2.48,false),1.72);assert.equal(doubleTapZoomTarget(1,false),.8);
});
test("normal restaurant cards omit verification notices and preserve the memorial state",async()=>{
 const js=await readFile(new URL("../app/explore.mjs",import.meta.url),"utf8");
 assert.doesNotMatch(js,/operatingVerified|operating_status_checked/); assert.match(js,/row.memorial.*t\("memorialStatus"\)/);assert.ok(js.includes("detail-sources"));assert.ok(js.includes("directoryCounts"));assert.ok(!js.includes("候选待核查"));
});
test("explore layout uses the full dynamic stage and its dish tags are real controls",async()=>{
 const css=await readFile(new URL("../app/explore.css",import.meta.url),"utf8"),js=await readFile(new URL("../app/explore.mjs",import.meta.url),"utf8");
 assert.match(css,/body\{height:100svh;overflow:hidden;height:100dvh\}/);assert.match(css,/#earth\{position:absolute;width:100%;height:100%;inset:0/);assert.ok(!css.includes(".explore-view.has-focus #earth{top:32%}"));assert.match(css,/\.world-label\{[^}]*pointer-events:none/);
 assert.ok(js.includes("ResizeObserver(schedule)"));assert.ok(js.includes("state.dishFilter===item.id?null:item.id"));assert.ok(js.includes("verifiedDishOptions(visibleRows, TAXONOMY.dishes || [])"));assert.ok(js.includes("doubleTapZoomTarget(camera.zoom, center)"));assert.ok(js.includes("index().rowsFor(scope.kind, scope.id)"));
});
test("round-two UI preserves the brand while adding gestures, sort controls, and automatic zoom",async()=>{
 const html=await readFile(new URL("../index.html",import.meta.url),"utf8"),css=await readFile(new URL("../app/explore.css",import.meta.url),"utf8"),js=await readFile(new URL("../app/explore.mjs",import.meta.url),"utf8"),core=await readFile(new URL("../app/catalog/queries.mjs",import.meta.url),"utf8");
 for(const s of ["从地球，找到下一餐","点亮地区，发现餐厅","detail-overlay","region-tabs","country-tabs","directory-advanced","directory-query","directory-random","filter-local","filter-dish","filter-budget","filter-distance","sort-tabs","sort-note","panel-close","nav-passport-logo"])assert.ok(html.includes(s),s);
 for(const s of ["#05090f","env(safe-area-inset-bottom)","@media(prefers-reduced-motion:reduce)","@keyframes rise","directory-sort","is-swipe-active","flex-wrap:wrap","touch-action:pan-x pan-y","position:sticky"])assert.ok(css.includes(s),s);
 for(const s of ["memorialStatus","restaurantDetails","directoryCounts","emptyDirectory","pixelGlobe","prefers-reduced-motion","pointercancel","popstate","history.pushState","openDetail","restoreExploreState","requestAnimationFrame","updateCamera","semanticLevel","doubleTapZoomTarget","directorySearchResults","noRandom","sortRestaurants","swipeDownStart","closeFocusPanel","configureTaxonomy","refreshCanonicalDirectory","resetAndRefresh","startInertia","countryTabs.style.top"])assert.ok(js.includes(s),s);
 assert.match(js,/function swipeDownStart\(e,kind\)\{const target=e\.target;if\(target\.closest\("button,a,input,select,textarea,summary"\)\)return;/);
 assert.ok(core.includes("m49_geography"));
 assert.match(html,/data-tab="restaurants" type="button"><svg class="nav-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3v4m3-4v4m3-4v4a3 3 0 0 1-6 0M8 10v11M18 3c-2 2-3 5-3 8h3m0-8v18"\/><\/svg><span>餐厅<\/span><\/button>/);
 assert.match(css,/\.nav-svg\{[^}]*stroke-width:1\.6/);assert.match(css,/\.nav-passport-logo\{[^}]*background:transparent;border:0/);
 assert.ok(js.includes("state.regionTab=group.name;state.countryTab=null"),"changing the top-level filter resets the country selection");
 assert.ok(!js.includes("rgba(131,196,231,.2)"));assert.ok(!js.includes("strokeStyle=\"rgba(143,207,241,.68)\""));
 for(const banned of ["EXPLORE BY CUISINE","料理目录分布示意","continent-rail","zoom-in","zoom-out"])assert.ok(!html.includes(banned),banned);
});

test("map uses the same projection and selected-country ownership for raster boundaries", async () => {
  const ui = await readFile(new URL("../app/explore.mjs", import.meta.url), "utf8");
  const raster = await readFile(new URL("../app/globe/pixels.mjs", import.meta.url), "utf8");
  assert.match(ui, /projectUnit\(lat, lon, camera.lat, camera.lon\)/);
  assert.match(ui, /pixelGlobe\(ctx, ownership, /);
  assert.match(ui, /get\("globeStyle"\)==="vector"\?"vector":"pixel"/);
  assert.match(raster, /right && right !== owner/);
  assert.match(raster, /below && below !== owner/);
  assert.match(raster, /selected.has\(owner\)/);
  assert.match(raster, /imageSmoothingEnabled = false/);
});
test("directory random opens a filtered restaurant detail immediately and rerolls without repeats",async()=>{
 const js=await readFile(new URL("../app/explore.mjs",import.meta.url),"utf8");
 assert.match(js,/const pool=state\.directoryRows,chosen=chooseRandomRestaurant\(pool,state\.lastRandomRestaurant\);if\(!chosen\)\{toast\(t\("noRandom"\)\);return\}state\.lastRandomRestaurant=chosen\.id\|\|chosen\.name;state\.randomPool=\[\.\.\.pool\];openDetail\(chosen,\{random:true\}\)/);
 assert.match(js,/function rerollRandomRestaurant\(\)\{const chosen=chooseRandomRestaurant\(state\.randomPool,state\.lastRandomRestaurant\);if\(!chosen\)return;state\.lastRandomRestaurant=chosen\.id\|\|chosen\.name;state\.detail=\{\.\.\.chosen\};window\.__FOOD_ACTIVE_RESTAURANT=state\.detail;renderDetail\(chosen\);\$\("#detail-overlay"\)\.scrollTop=0\}/);
 assert.match(js,/id="detail-reroll" class="detail-reroll" type="button"/);
 assert.ok(js.includes('state.randomMode=false;state.randomPool=[]'),"closing detail clears random mode while leaving directory filters intact");
 assert.ok(!js.includes("今天吃："),"random should no longer only show a toast");
});


test("official source image is used for all branding contexts",async()=>{
 const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
 const manifest=JSON.parse(await readFile(new URL("../manifest.webmanifest",import.meta.url),"utf8"));
 assert.match(html,/class="brand-logo" src="\.\/assets\/branding\/food-passport-mark\.png"/);
 assert.match(html,/class="nav-passport-logo" src="\.\/assets\/branding\/food-passport-mark\.png"/);
 assert.match(html,/rel="icon" type="image\/png" sizes="32x32" href="\.\/assets\/icons\/favicon-32\.png"/);
 assert.match(html,/rel="apple-touch-icon" sizes="180x180" href="\.\/assets\/icons\/apple-touch-icon\.png"/);
 assert.match(html,/rel="manifest" href="\.\/manifest\.webmanifest"/);
 assert.match(html,/app\/boot\.mjs/);assert.match(html,/app\/explore\.css/);
 assert.equal(manifest.icons.length,2);
 assert.deepEqual(manifest.icons.map(x=>x.sizes),["192x192","512x512"]);
 for(const [file,size] of [["../assets/branding/food-passport-logo.png",1254],["../assets/branding/food-passport-logo-transparent.png",1254],["../assets/branding/food-passport-mark.png",144],["../assets/icons/favicon-32.png",32],["../assets/icons/favicon-48.png",48],["../assets/icons/apple-touch-icon.png",180],["../assets/icons/pwa-192.png",192],["../assets/icons/pwa-512.png",512]]){
  const png=await readFile(new URL(file,import.meta.url));
  assert.equal(png.toString("ascii",1,4),"PNG");
  assert.equal(png.readUInt32BE(16),size,file+" width");
  assert.equal(png.readUInt32BE(20),size,file+" height");
 }
 const transparentLogo=await readFile(new URL("../assets/branding/food-passport-logo-transparent.png",import.meta.url));
 const alpha=pngAlphaStats(transparentLogo);assert.ok(alpha.transparent>0,"outside background is transparent");assert.ok(alpha.opaque>0,"logo remains opaque");
});


test("map labels depend on eligible city coverage at every level and rebuild for new catalogs", async () => {
  const { explorationCatalog } = await import("../app/catalog/queries.mjs");
  const index = explorationCatalog(data, taxonomy, "tokyo");
  const asia = index.labels("world").find((item) => item.id === "亚洲");
  const east = index.labels("region").find((item) => item.id === "east-asia");
  const country = index.labels("country");
  for (const id of ["cn", "jp", "mn", "mm", "us", "mx", "ca"]) assert.ok(country.some((item) => item.id === id));
  for (const id of ["kp", "tj", "kz"]) {
    assert.ok(index.entities("country").some((item) => item.id === id), "retains geography");
    assert.ok(!country.some((item) => item.id === id), "hides zero restaurant labels");
  }
  assert.ok(index.labels("local", "lk").length === 0);
  assert.ok(index.labels("local", "jp").every((item) => item.rows.length > 0));
  const fixture = { city_id: "fixture", id: "fixture-kp", name: "Fixture", country_id: "kp", operating_status: "confirmed_open", release_status: "verified" };
  const group = { country_id: "kp", country: "朝鲜", restaurants: [fixture, fixture, { ...fixture, id: "closed", operating_status: "permanently_closed" }] };
  const added = explorationCatalog([...data, group], taxonomy, "fixture");
  assert.deepEqual(added.labels("country").map((item) => [item.id, item.rows.length]), [["kp", 1]]);
  assert.equal(added.labels("region").length, 35);
  assert.deepEqual(added.labels("region").filter(item => item.rows.length).map((item) => [item.id, item.rows.length]), [[east.id, 1]]);
  assert.deepEqual(added.labels("world").map((item) => [item.id, item.rows.length]), [[asia.id, 1]]);
  assert.equal(explorationCatalog(data, taxonomy, "fixture").labels("country").length, 0);
});

test("country focus keeps a small country without local labels in context", async () => {
  const { countryFocusZoom, GLOBE_STOPS } = await import("../app/globe/camera.mjs");
  assert.equal(countryFocusZoom(.025, false), 4.1);
  assert.ok(countryFocusZoom(.025, true) >= GLOBE_STOPS.local.enter);
  assert.ok(countryFocusZoom(.8, false) >= GLOBE_STOPS.country.enter);
});

test("long map labels stay inside the safe area and near their geographic anchors", async () => {
  const { placeGlobeLabel } = await import("../app/globe/labels.mjs");
  const viewport = { left: 5, right: 380, top: 95, bottom: 610 };
  const drawer = { left: 10, right: 370, top: 330, bottom: 610 };
  const occupied = { left: 140, right: 310, top: 160, bottom: 202 };
  assert.equal(placeGlobeLabel([{ x: 220, y: 62 }], 190, 38, viewport, [drawer], 36), null);
  assert.equal(placeGlobeLabel([{ x: 230, y: 480 }], 190, 38, viewport, [drawer], 36), null);
  const position = placeGlobeLabel([{ x: 220, y: 182 }, { x: 195, y: 280 }], 190, 38, viewport, [drawer, occupied], 36);
  assert.ok(position.box.top >= occupied.bottom + 5);
  assert.ok(position.box.bottom + 5 <= drawer.top);
  assert.ok(position.box.left >= viewport.left && position.box.right <= viewport.right);
});
