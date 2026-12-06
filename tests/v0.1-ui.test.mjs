import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { SUPPORTED_CITY, REGION_ORDER, availableAreas, centroid, chooseRandomRestaurant, compareRegions, configureTaxonomy, directorySearchRows, distanceKm, doubleTapZoomTarget, flattenRestaurants, formatPrice, globeCanvasTransform, globeEntities, groupByContinent, parseFlavors, ratingSummary, regionForCountry, restaurantRegions, resolveCityFromCoordinates, restaurantsForCity, sortAvailability, sortRestaurants, verifiedDishOptions, zoomLevelForZoom } from "../v0.1-core.mjs";
import { isPublicRestaurant } from "../restaurant-eligibility.mjs";
const source = await readFile(new URL("../data.js", import.meta.url), "utf8");
const dStart=source.indexOf("const D=")+8,dEnd=source.indexOf(";const T=");
const data = JSON.parse(source.slice(dStart,dEnd));
const taxonomy = JSON.parse(await readFile(new URL("../taxonomy.json", import.meta.url), "utf8"));
configureTaxonomy(taxonomy);
const allRows=flattenRestaurants(data);
const activeRows=restaurantsForCity(data,SUPPORTED_CITY);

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

test("V0.1 directory stays connected to the complete canonical data file",()=>{
 assert.ok(data.length>0); assert.equal(allRows.length,data.reduce((n,c)=>n+c.restaurants.length,0));
 assert.equal(activeRows.length,data.flatMap(c=>c.restaurants).filter(isPublicRestaurant).length); assert.ok(activeRows.every(isPublicRestaurant)); assert.deepEqual(restaurantsForCity(data,"大阪"),[]);
 const unresolved=data.flatMap(c=>c.restaurants).filter(r=>r.verification_note?.includes("候选记录")||r.status==="旧目录待复核");assert.ok(unresolved.length>0);for(const row of unresolved)assert.ok(!activeRows.some(active=>active.id===row.id),row.name+" unresolved candidate leaked into public directory");
 for(const status of ["unknown","temporarily_closed","permanently_closed","relocated"]){const hidden=data.flatMap(c=>c.restaurants).filter(r=>r.operating_status===status);for(const row of hidden)assert.ok(!activeRows.some(active=>active.id===row.id),row.name+" leaked into active directory")}
 assert.ok(data.flatMap(c=>c.restaurants).some(r=>r.name==="&BEEF"&&r.operating_status==="permanently_closed"),"closed history must remain stored");
});
test("legacy home filters map, listing, and random pool to confirmed-open records",async()=>{
 const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
 assert.ok(html.includes("r.operating_status==='confirmed_open'&&(!ct"));
 assert.ok(html.includes("d.restaurants.filter(r=>r.operating_status==='confirmed_open').map(r=>r.area)"));
 assert.ok(html.includes("家营业中"));assert.ok(!html.includes("家候选 ·"));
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
 assert.ok(shandiz&&shandiz.operating_status==="unknown","single-source SHANDIZ candidate must stay out of the public count");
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
 const jamaica=allRows.find(r=>r.country_id==="jm");assert.ok(jamaica&&!isPublicRestaurant(jamaica),"unverified Jamaica candidate stays out of the public map");assert.equal(regionForCountry("牙买加","北美洲"),"加勒比");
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
 assert.ok(namesInSouth.has("ALDO 南青山店")); assert.ok(!namesInSouth.has("&BEEF")); assert.ok(!namesInSouth.has("ALDO"));
});
test("regional category totals use the supported city and do not invent other cities",()=>{
 const regions=restaurantRegions(data); assert.equal(regions.reduce((n,r)=>n+r.countries.reduce((m,c)=>m+c.restaurants.length,0),0),activeRows.length);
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
test("globe labels use scoped hierarchy and keep all active restaurants reachable",()=>{
 const world=globeEntities(data,taxonomy,SUPPORTED_CITY,"world");
 const asiaRegions=globeEntities(data,taxonomy,SUPPORTED_CITY,"region",{continent:"亚洲"});
 const eastCountries=globeEntities(data,taxonomy,SUPPORTED_CITY,"country",{regionId:"东亚"});
 const chinaLocal=globeEntities(data,taxonomy,SUPPORTED_CITY,"local",{countryId:"cn"});
 const restaurantGroups=globeEntities(data,taxonomy,SUPPORTED_CITY,"restaurant");
 assert.ok(world.some(x=>x.name==="亚洲"));
 assert.ok(asiaRegions.some(x=>x.name==="东亚"));assert.ok(!asiaRegions.some(x=>x.name==="西欧"));
 assert.ok(eastCountries.some(x=>x.id==="cn"));assert.ok(!eastCountries.some(x=>x.id==="fr"));
 assert.ok(chinaLocal.some(x=>x.id==="cn.shaanxi"&&x.geographyName==="陕西"));
 assert.ok(chinaLocal.every(x=>x.countryId==="cn"));
 assert.ok(restaurantGroups.some(x=>x.rows.some(r=>r.cuisine==="中国")));
 assert.equal(restaurantGroups.reduce((n,x)=>n+x.rows.length,0),activeRows.length);
 const countryIds=eastCountries.flatMap(group=>group.rows.map(row=>row.id));
 const eastRows=activeRows.filter(row=>row.country_id==="cn"||row.country_id==="jp"||row.country_id==="kr");
 assert.ok(countryIds.length>0);assert.ok(eastRows.length>0);
 assert.ok(world.every(group=>group.rows.length>0));assert.ok(asiaRegions.every(group=>group.rows.length>0));assert.ok(eastCountries.every(group=>group.rows.length>0));
 assert.ok(allRows.some(row=>row.cuisine==="黎巴嫩 / 叙利亚"),"cross-country history remains in canonical records");
 for(const name of ["Gatemo Tabum","SERENDIB","BANDARA LANKA","アズ・フィノム","ALLT GOTT","トルカリ","西安麺荘 秦唐記 新川本店"])assert.ok(restaurantGroups.some(g=>g.rows.some(r=>r.name===name)),"restaurant not mapped on the globe: "+name);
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
 assert.deepEqual(availableAreas(data),[...new Set(activeRows.map(r=>r.area))].sort((a,b)=>a.localeCompare(b,"zh-CN")));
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
 assert.deepEqual(plov.verified_menu_items.map(item=>item.id),["uz.plov"]);const unverifiedLamb=allRows.find(row=>row.id==="tokyo-tr-e9053c68857f485c");assert.ok(unverifiedLamb&&!isPublicRestaurant(unverifiedLamb));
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
 const nirvanam=restaurantsForCity(data,"东京").find(row=>row.id==="tokyo-nirvanam-kamiyacho-20261206");assert.ok(nirvanam);assert.deepEqual(nirvanam.cuisine_region_ids,["in.south"]);assert.ok(nirvanam.operating_status_sources.includes("https://www.nirvanam.jp/en"));
 assert.ok(!restaurantsForCity(data,"东京").filter(row=>row.cuisine==="印度"&&row.id!==nirvanam.id).some(row=>row.cuisine_region_ids?.includes("in.north")||row.cuisine_region_ids?.includes("in.south")),"generic Indian restaurants stay out of unsupported regional subcategories");
});
test("restaurant search covers restaurant names, cuisine aliases, verified dishes, and double-tap zoom steps",()=>{
 const sainuu=activeRows.find(row=>row.id==="tokyo-sainuu-4e0a-91ce"),india=activeRows.find(row=>row.cuisine==="印度");
 assert.deepEqual(directorySearchRows([sainuu],"冰煮羊",taxonomy).map(row=>row.id),[sainuu.id]);assert.deepEqual(directorySearchRows([sainuu],"内蒙菜",taxonomy).map(row=>row.id),[sainuu.id]);assert.deepEqual(directorySearchRows([india],"印度",taxonomy).map(row=>row.id),[india.id]);
 assert.equal(doubleTapZoomTarget(1,true),1.42);assert.equal(doubleTapZoomTarget(2.02,true),2.48);assert.equal(doubleTapZoomTarget(2.48,false),2.02);assert.equal(doubleTapZoomTarget(1,false),.8);
});
test("public restaurant status labels distinguish opening verification from cuisine verification",async()=>{
 const js=await readFile(new URL("../v0.1.mjs",import.meta.url),"utf8");
 assert.ok(js.includes("function operatingStatusLabel(r)"));assert.ok(js.includes("营业状态已核实 · 核验日期 "));assert.ok(js.includes("operating_status_checked"));assert.ok(js.includes("营业核验来源 ↗"));assert.ok(js.includes("营业已核验 "));assert.ok(!js.includes("候选待核查"));
});
test("explore layout uses the full dynamic stage and its dish tags are real controls",async()=>{
 const css=await readFile(new URL("../v0.1.css",import.meta.url),"utf8"),js=await readFile(new URL("../v0.1.mjs",import.meta.url),"utf8");
 assert.match(css,/body\{height:100svh;overflow:hidden;height:100dvh\}/);assert.match(css,/#earth\{position:absolute;width:100%;height:100%;inset:0/);assert.ok(!css.includes(".explore-view.has-focus #earth{top:32%}"));assert.match(css,/\.world-label\{[^}]*pointer-events:none/);
 assert.ok(js.includes("ResizeObserver(resizeCanvas)"));assert.ok(js.includes("state.dishFilter===item.id?null:item.id"));assert.ok(js.includes("verifiedDishOptions(visibleRows,TAXONOMY.dishes||[])"));assert.ok(js.includes("doubleTapZoomTarget(state.zoom,center)"));assert.ok(js.includes("product_region_id||c.region_id)===state.regionId"));
});
test("round-two UI preserves the brand while adding gestures, sort controls, and automatic zoom",async()=>{
 const html=await readFile(new URL("../v0.1.html",import.meta.url),"utf8"),css=await readFile(new URL("../v0.1.css",import.meta.url),"utf8"),js=await readFile(new URL("../v0.1.mjs",import.meta.url),"utf8"),core=await readFile(new URL("../v0.1-core.mjs",import.meta.url),"utf8");
 for(const s of ["从地球，找到下一餐","点亮地区，发现餐厅","detail-overlay","region-tabs","country-tabs","directory-advanced","directory-query","directory-random","filter-local","filter-dish","filter-budget","filter-distance","sort-tabs","sort-note","panel-close","nav-passport-logo","__FOOD_TAXONOMY"])assert.ok(html.includes(s),s);
 for(const s of ["#05090f","env(safe-area-inset-bottom)","@media(prefers-reduced-motion:reduce)","@keyframes rise","directory-sort","is-swipe-active","flex-wrap:wrap","touch-action:pan-x pan-y","position:sticky"])assert.ok(css.includes(s),s);
 for(const s of ["营业状态已核实","营业核验来源 ↗","营业已核验 ","当前筛选 ","pixelTexture","prefers-reduced-motion","pointercancel","popstate","history.pushState","openDetail","restoreExploreState","requestAnimationFrame","syncLevelFromZoom","zoomLevelForZoom","doubleTapZoomTarget","directorySearchRows","当前筛选没有可抽选的营业中餐厅","sortRestaurants","swipeDownStart","closeFocusPanel","configureTaxonomy","globeEntities","refreshCanonicalDirectory","../restaurants.json","resetAndRefresh","startInertia","scheduleIdleCheck","countryTabs.style.top","state.level===\"world\"&&!spinFrame","productContinent(c)","product_region_id"])assert.ok(js.includes(s),s);
 assert.match(js,/function swipeDownStart\(e,kind\)\{const target=e\.target;if\(target\.closest\("button,a,input,select,textarea,summary"\)\)return;/);
 assert.ok(core.includes("m49_geography"));
 assert.match(html,/data-tab="restaurants" type="button"><svg class="nav-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3v4m3-4v4m3-4v4a3 3 0 0 1-6 0M8 10v11M18 3c-2 2-3 5-3 8h3m0-8v18"\/><\/svg><span>餐厅<\/span><\/button>/);
 assert.match(css,/\.nav-svg\{[^}]*stroke-width:1\.6/);assert.match(css,/\.nav-passport-logo\{[^}]*background:transparent;border:0/);
 assert.ok(js.includes("state.regionTab=group.name;state.countryTab=null"),"changing the top-level filter resets the country selection");
 assert.ok(!js.includes("rgba(131,196,231,.2)"));assert.ok(!js.includes("strokeStyle=\"rgba(143,207,241,.68)\""));
 for(const banned of ["EXPLORE BY CUISINE","料理目录分布示意","continent-rail","zoom-in","zoom-out"])assert.ok(!html.includes(banned),banned);
});

test("globe texture, labels, and zoom levels share the same visible canvas scale",async()=>{
 const js=await readFile(new URL("../v0.1.mjs",import.meta.url),"utf8");
 assert.deepEqual(globeCanvasTransform(1,200,300),{scale:1,x:0,y:0});
 assert.deepEqual(globeCanvasTransform(2,200,300),{scale:2,x:-200,y:-300});
 assert.equal(globeCanvasTransform(99,200,300).scale,6.2);assert.equal(globeCanvasTransform(0,200,300).scale,.8);
 assert.match(js,/const transform=globeCanvasTransform\(state\.zoom,C,cy\);ctx\.save\(\);ctx\.translate\(transform\.x,transform\.y\);ctx\.scale\(transform\.scale,transform\.scale\);ctx\.drawImage\(pixelCanvas,0,0,S,H\);ctx\.restore\(\)/);
 assert.match(js,/return\[C\+R\*state\.zoom\*Math\.cos\(a\)\*Math\.sin\(h\),cy-R\*state\.zoom\*/);
 assert.ok(js.includes("Math.min(6.2,pinch.zoom"));
});

test("globe border A is pixel-stepped by default and smooth vector B remains available",async()=>{
 const js=await readFile(new URL("../v0.1.mjs",import.meta.url),"utf8"),css=await readFile(new URL("../v0.2.css",import.meta.url),"utf8");
 assert.match(js,/get\("globeStyle"\)==="vector"\?"vector":"pixel"/);
 assert.ok(js.includes("Math.round(x/2)*2"),"pixel mode snaps boundary vertices to a discrete grid");
 assert.ok(js.includes("function drawVectorLand()"),"vector mode draws country polygons as land");
 assert.ok(js.includes("selectedIso"),"selected country uses the same mode-specific highlight renderer");
 assert.ok(css.includes('html[data-globe-style="pixel"] .globe-label:hover'));
 assert.ok(css.includes('html[data-globe-style="vector"] .globe-label[aria-pressed="true"]'));
});

test("directory random opens a filtered restaurant detail immediately and rerolls without repeats",async()=>{
 const js=await readFile(new URL("../v0.1.mjs",import.meta.url),"utf8");
 assert.match(js,/const pool=state\.directoryRows\.filter\(row=>row\.operating_status===\"confirmed_open\"\),chosen=chooseRandomRestaurant\(pool,state\.lastRandomRestaurant\);if\(!chosen\)\{toast\("当前筛选没有可抽选的营业中餐厅"\);return\}state\.lastRandomRestaurant=chosen\.id\|\|chosen\.name;state\.randomPool=\[\.\.\.pool\];openDetail\(chosen,\{random:true\}\)/);
 assert.match(js,/function rerollRandomRestaurant\(\)\{const chosen=chooseRandomRestaurant\(state\.randomPool,state\.lastRandomRestaurant\);if\(!chosen\)return;state\.lastRandomRestaurant=chosen\.id\|\|chosen\.name;state\.detail=\{\.\.\.chosen\};window\.__FOOD_ACTIVE_RESTAURANT=state\.detail;renderDetail\(chosen\);\$\("#detail-overlay"\)\.scrollTop=0\}/);
 assert.match(js,/id="detail-reroll" class="detail-reroll" type="button"/);
 assert.ok(js.includes('state.randomMode=false;state.randomPool=[]'),"closing detail clears random mode while leaving directory filters intact");
 assert.ok(!js.includes("今天吃："),"random should no longer only show a toast");
});


test("official source image is used for all branding contexts",async()=>{
 const html=await readFile(new URL("../v0.1.html",import.meta.url),"utf8");
 const manifest=JSON.parse(await readFile(new URL("../manifest.webmanifest",import.meta.url),"utf8"));
 assert.match(html,/class="brand-logo" src="\.\/assets\/branding\/food-passport-logo-transparent\.png"/);
 assert.match(html,/class="nav-passport-logo" src="\.\/assets\/branding\/food-passport-logo-transparent\.png"/);
 assert.match(html,/rel="icon" type="image\/png" sizes="32x32" href="\.\/assets\/icons\/favicon-32\.png"/);
 assert.match(html,/rel="apple-touch-icon" sizes="180x180" href="\.\/assets\/icons\/apple-touch-icon\.png"/);
 assert.match(html,/rel="manifest" href="\.\/manifest\.webmanifest"/);
 assert.match(html,/data\.js\?fp=fp9/);assert.match(html,/v0\.1\.mjs\?fp=fp9/);assert.match(html,/v0\.1\.css\?fp=fp9/);
 assert.equal(manifest.icons.length,2);
 assert.deepEqual(manifest.icons.map(x=>x.sizes),["192x192","512x512"]);
 for(const [file,size] of [["../assets/branding/food-passport-logo.png",1254],["../assets/branding/food-passport-logo-transparent.png",1254],["../assets/icons/favicon-32.png",32],["../assets/icons/favicon-48.png",48],["../assets/icons/apple-touch-icon.png",180],["../assets/icons/pwa-192.png",192],["../assets/icons/pwa-512.png",512]]){
  const png=await readFile(new URL(file,import.meta.url));
  assert.equal(png.toString("ascii",1,4),"PNG");
  assert.equal(png.readUInt32BE(16),size,file+" width");
  assert.equal(png.readUInt32BE(20),size,file+" height");
 }
 const transparentLogo=await readFile(new URL("../assets/branding/food-passport-logo-transparent.png",import.meta.url));
 const alpha=pngAlphaStats(transparentLogo);assert.ok(alpha.transparent>0,"outside background is transparent");assert.ok(alpha.opaque>0,"logo remains opaque");
});

