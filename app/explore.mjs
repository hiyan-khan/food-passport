import { MAX_ZOOM, GLOBE_STOPS, unproject, projectUnit, projectedCountry, countryCoverage, semanticLevel } from "./globe/camera.mjs";
import { createPixelGlobe, loadOwnership, sampleOwnership } from "./globe/pixels.mjs";
import {SUPPORTED_CITY,chooseRandomRestaurant,compareRegions,configureTaxonomy,directorySearchRows,distanceKm,doubleTapZoomTarget,flattenRestaurants,formatPrice,explorationCatalog,ratingSummary,restaurantRegions,resolveCityFromCoordinates,restaurantsForCity,sortAvailability,sortRestaurants,verifiedDishOptions} from "./catalog/queries.mjs";
import { translate, localizedTaxonomyLabel } from "./i18n.mjs";
import { dietaryEligible, groupRestaurantsByBrand, explorationAnchorPoints } from "./catalog/domain.mjs";
let D=Array.isArray(window.__FOOD_DATA)?window.__FOOD_DATA:[];
let TAXONOMY=configureTaxonomy(window.__FOOD_TAXONOMY||{});
const $=s=>document.querySelector(s), canvas=$("#earth"),ctx=canvas.getContext("2d",{alpha:true});
const S=400,R=176,C=200;let H=S,cy=C;canvas.width=S;canvas.height=H;
const GLOBE_STYLE=new URLSearchParams(location.search).get("globeStyle")==="vector"?"vector":"pixel";document.documentElement.dataset.globeStyle=GLOBE_STYLE;
const state={city:window.__FOOD_CITY_ID||SUPPORTED_CITY,lon:78,lat:20,zoom:1,level:"world",focusOpen:false,activeTab:"explore",detail:null,regionTab:"全部区域",countryTab:null,dishFilter:null,sort:"recommended",userLocation:null,scrollTop:0,directoryQuery:"",directoryLocal:"",directoryDish:"",directoryBudget:"",directoryDistance:"",randomRestaurant:null,lastRandomRestaurant:null,randomPool:[],randomMode:false,directoryRows:[],dietaryFilters:{halal:false,vegetarian:false},expandedBrands:new Set(),explorationAwards:[]};
const labelNodes = new Map();
const cameraScope = {};
let listScope = null, catalogIndex;
let taxonomyRegions=new Map((TAXONOMY.cuisineRegions||[]).map(x=>[x.id,x]));
window.addEventListener("food-passport:catalog-loaded",event=>{D=window.__FOOD_DATA||[];TAXONOMY=configureTaxonomy(window.__FOOD_TAXONOMY||{});state.city=event.detail?.cityId||state.city;taxonomyRegions=new Map((TAXONOMY.cuisineRegions||[]).map(x=>[x.id,x]));catalogIndex=null;cameraMapIndex=new Map((TAXONOMY.mapIndex||[]).map(feature=>[feature.iso3,feature]));cameraOwners=new Map((TAXONOMY.mapIndex||[]).map(feature=>[feature.owner,feature.iso3]));if(state.activeTab==="restaurants")renderDirectory();if(state.focusOpen)renderPanel();syncLevelFromZoom();schedule()});
const mapBase = new URL("../data/manifest.json", import.meta.url);
const mapResource = (value, file) => new URL(value || file, new URL("global/geography.json", mapBase));
let worldBoundaries, ownership, activeCoverage = 0;
let cameraMapIndex = new Map((TAXONOMY.mapIndex || []).map(feature => [feature.iso3, feature]));
let cameraOwners = new Map((TAXONOMY.mapIndex || []).map(feature => [feature.owner, feature.iso3]));
const pixelGlobe = createPixelGlobe();
const featureFor = (countryId) => cameraMapIndex.get(countryMetaForName(countryId)?.isoAlpha3Code);
const boundaryUrl = mapResource(TAXONOMY.boundaryResourceUrl, "../../assets/maps/ne-50m-admin0.geojson");
if (GLOBE_STYLE === "vector") fetch(boundaryUrl).then((response) => {
  if (!response.ok) throw new Error("map boundaries unavailable");
  return response.json();
}).then((value) => { worldBoundaries = value; schedule(); }).catch(console.error);
{
  loadOwnership(mapResource(TAXONOMY.ownershipResourceUrl, "../../assets/maps/country-ownership.png"))
    .then((value) => { ownership = value; performance.mark("pixel-map-ready"); syncLevelFromZoom(); schedule(); }).catch(console.error);
}

function countryFit(group) {
  const feature = featureFor(group.id);
  const initial = projectedCountry(feature, group.lat, group.lon);
  if (!initial) return { lat: group.lat, lon: group.lon, zoom: 3.4 };
  const lat = group.lat + Math.asin((initial.minY + initial.maxY) / 2) * 180 / Math.PI;
  const lon = group.lon + Math.asin((initial.minX + initial.maxX) / 2) * 180 / Math.PI / Math.max(.22, Math.cos(lat * Math.PI / 180));
  const box = projectedCountry(feature, lat, lon);
  const span = Math.max((box.maxX - box.minX) * R / S, (box.maxY - box.minY) * R / H);
  const hasLocal = index().entities("local", { countryId: group.id }).length > 0;
  return { lat, lon, zoom: Math.min(MAX_ZOOM, Math.max(hasLocal ? GLOBE_STOPS.local.enter + .15 : 3.2, .76 / span)) };
}
function drawCountryBorders(){if(!worldBoundaries?.features)return;const selectedIso=countryMetaForName(cameraScope.countryId)?.isoAlpha3Code;ctx.save();ctx.lineJoin="round";ctx.lineCap="round";for(const feature of worldBoundaries.features){const selected=selectedIso&&feature.properties?.iso3===selectedIso;ctx.strokeStyle=selected?"rgba(255,220,133,.98)":"rgba(194,224,242,.7)";ctx.lineWidth=selected?1.5:.68;const walk=c=>{if(typeof c[0]?.[0]==="number"){ctx.beginPath();let started=false,last=null;for(const[lon,lat]of c){if(last&&Math.abs(lon-last[0])>180){if(started)ctx.stroke();ctx.beginPath();started=false}const[x,y,z]=project(lat,lon);if(z<0){if(started)ctx.stroke();ctx.beginPath();started=false}else{if(!started){ctx.moveTo(x,y);started=true}else ctx.lineTo(x,y)}last=[lon,lat]}if(started)ctx.stroke();return}for(const item of c)walk(item)};walk(feature.geometry.coordinates)}ctx.restore()}
function drawVectorLand(){if(!worldBoundaries?.features)return;ctx.save();ctx.beginPath();ctx.arc(C,cy,R*state.zoom,0,Math.PI*2);ctx.clip();const ocean=ctx.createRadialGradient(C-R*.38,cy-R*.42,0,C,cy,R*state.zoom);ocean.addColorStop(0,"#0b3857");ocean.addColorStop(.65,"#082844");ocean.addColorStop(1,"#041521");ctx.fillStyle=ocean;ctx.fillRect(0,0,S,H);let colorIndex=0;for(const feature of worldBoundaries.features){const geometry=feature.geometry;if(!geometry)continue;const polygons=geometry.type==="Polygon"?[geometry.coordinates]:geometry.type==="MultiPolygon"?geometry.coordinates:[];for(const polygon of polygons){ctx.beginPath();for(const ring of polygon){const points=ring.map(([lon,lat])=>{const[x,y,z]=project(lat,lon);return{x,y,z,lon}});const clipped=[];for(let i=0;i<points.length;i++){const a=points[(i+points.length-1)%points.length],b=points[i];if(Math.abs(a.lon-b.lon)>180)continue;if(a.z>=0&&b.z>=0)clipped.push(b);else if(a.z>=0&&b.z<0){const t=a.z/(a.z-b.z);clipped.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:0})}else if(a.z<0&&b.z>=0){const t=a.z/(a.z-b.z);clipped.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:0},b)}}if(clipped.length<3)continue;ctx.moveTo(clipped[0].x,clipped[0].y);for(const point of clipped.slice(1))ctx.lineTo(point.x,point.y);ctx.closePath()}ctx.fillStyle=colorIndex++%2?"#2878a4":"#3289b7";try{ctx.fill("evenodd")}catch{ctx.fill()}}}ctx.restore()}
let raf=0,spinFrame=0,motionFrame=0,cameraFrame=0,drag=null,pointers=new Map(),pinch=null,toastTimer=0,priorHistory=false,lastInteraction=performance.now(),lastExploreTap=0,lastCanvasTap=null;
function esc(s){return String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
function reduced(){return matchMedia("(prefers-reduced-motion: reduce)").matches}
function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("is-visible");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("is-visible"),2400)}
function project(lat, lon) {
  const [x, y, z] = projectUnit(lat, lon, state.lat, state.lon);
  return [C + R * state.zoom * x, cy - R * state.zoom * y, z];
}
function currentData(){return D.map(cuisine=>({...cuisine,restaurants:cuisine.restaurants.filter(row=>dietaryEligible(row,state.dietaryFilters))})).filter(cuisine=>cuisine.restaurants.length)}
function index() { return catalogIndex ??= explorationCatalog(currentData(), TAXONOMY, state.city); }
function visibleGroups() {
  return index().entities(state.level, state.level === "local" ? cameraScope : {});
}
function syncLevelFromZoom() {
  const iso = cameraOwners.get(sampleOwnership(ownership, state.lat, state.lon));
  const inferred = iso && TAXONOMY.countries?.find((country) => country.isoAlpha3Code === iso)?.id;
  const previousFocus = cameraScope.countryId;
  const id = cameraScope.focus?.id || inferred;
  const feature = id && featureFor(id);
  const coverage = state.zoom >= GLOBE_STOPS.country.exit && feature
    ? countryCoverage(projectedCountry(feature, state.lat, state.lon), R * state.zoom, S, H)
    : null;
  const hasLocal = state.zoom >= GLOBE_STOPS.local.exit && id && index().entities("local", { countryId: id }).length > 0;
  const previous = state.level === "local" && previousFocus !== id ? "country" : state.level;
  state.level = semanticLevel(state.zoom, previous, hasLocal ? id : null, coverage);
  activeCoverage = coverage?.size || 0;
  cameraScope.countryId = state.level === "country" || state.level === "local" ? id || null : null;
  if (!cameraFrame && state.level !== "local" && state.level !== "country") cameraScope.focus = null;
  if (state.level === "world") cameraScope.continent = null;
  // The current camera view decides which countries are visible. A drawer
  // selection is a restaurant filter and must not hide nearby map labels.
  cameraScope.regionId = null;
  if (state.level === "world" && !spinFrame && !reduced()) spinFrame = requestAnimationFrame(animate);
  $("#level-up").hidden = state.level === "world";
}
export function globeDiagnostics() {
  return { zoom: state.zoom, level: state.level, focus: cameraScope.countryId, coverage: activeCoverage };
}
function countryMetaForName(name){return (TAXONOMY.countries||[]).find(item=>item.id===name||item.name===name||(item.aliases||[]).includes(name))||null}
function localizedCategory(type,id,name,meta=null){return window.__FOOD_PASSPORT_LOCALIZE_CATEGORY?.(type,id,name,meta)||name}
function localizedCountryCuisine(meta){if(!meta)return "";const custom=localizedCategory("countryCuisines",meta.id,"__missing__",TAXONOMY.countryCuisines?.[meta.id]);if(custom!=="__missing__")return custom;const name=localizedCategory("country",meta.id,meta.name,meta),locale=window.__FOOD_PASSPORT_LOCALE||"zh-CN";return locale==="en-US"?name+" cuisine":name+(locale==="zh-CN"?"料理":"料理")}
function localizedCity(){const locale=window.__FOOD_PASSPORT_LOCALE||"zh-CN";return window.foodPassportData.getCity()?.names[locale]||""}
function globeDisplayName(group){if(group.kind==="continent")return localizedCategory("continent",group.id,group.name,{names:TAXONOMY.continentNames?.[group.id]});if(group.kind==="region")return localizedCategory("region",group.id,group.name,(TAXONOMY.culturalRegions||[]).find(item=>item.id===group.id));if(group.kind==="country"){const meta=countryMetaForName(group.id)||countryMetaForName(group.name);return localizedCategory("country",meta?.id||group.id,group.name,meta)}if(group.kind==="local")return localizedCategory("geography",group.id,group.geographyName||group.name,taxonomyRegions.get(group.id));return group.name}
function renderLabels() {
  const host = $("#globe-labels");
  const rect = canvas.getBoundingClientRect();
  const stage = $(".globe-stage").getBoundingClientRect();
  const drawer = $("#focus-panel");
  const open = !drawer.hidden;
  const bounds = open ? drawer.getBoundingClientRect() : null;
  const titleBottom = $(".world-label").getBoundingClientRect().bottom - stage.top + 14;
  const active = new Set();
  const placed = [];
  const groups = visibleGroups().map((group) => ({ group, point: project(group.lat, group.lon) }));
  groups.sort((a, b) => Number(b.group.rows.length > 0) - Number(a.group.rows.length > 0) || b.point[2] - a.point[2]);
  for (const { group, point: [x, y, depth] } of groups) {
    if (depth < .06) continue;
    const px = rect.left - stage.left + x / S * rect.width;
    const py = rect.top - stage.top + y / H * rect.height;
    if (px < -8 || px > stage.width + 8 || py < -8 || py > stage.height + 8) continue;
    const name = globeDisplayName(group);
    const caption = group.rows.length ? `${name} · ${group.rows.length}` : name;
    const width = Math.max(40, Math.min(stage.width / 2, ctx.measureText(caption).width + 25));
    const half = width / 2;
    const offsets = [[0, 0], [0, -25], [0, 25], [-30, 0], [30, 0], [-38, -24], [38, -24], [-38, 24], [38, 24], [0, -52], [0, 52], [0, -78], [0, -105]];
    const position = offsets.map(([dx, dy]) => ({
      x: Math.min(stage.width - half - 4, Math.max(half + 4, px + dx)),
      y: Math.min(stage.height - 18, Math.max(titleBottom, py + dy))
    })).find((p) =>
      Math.hypot(p.x - px, p.y - py) <= (group.kind === "country" ? 46 : 105) &&
      (!bounds || p.y + stage.top + 12 < bounds.top || p.x + stage.left + half < bounds.left || p.x + stage.left - half > bounds.right) &&
      !placed.some((other) => Math.abs(other.x - p.x) < other.half + half + 4 && Math.abs(other.y - p.y) < 25));
    if (!position) continue;
    const key = `${group.kind}:${group.id}`;
    placed.push({ ...position, half });
    active.add(key);
    let button = labelNodes.get(key);
    if (!button) {
      button = document.createElement("button");
      button.className = "globe-label";
      button.type = "button";
      button.onclick = () => selectGroup(button.group);
      labelNodes.set(key, button);
      host.append(button);
    }
    button.group = group;
    button.dataset.kind = group.kind;
    button.dataset.nodeId = group.id;
    button.dataset.covered = String(group.rows.length > 0);
    button.classList.add("is-visible");
    button.hidden = false;
    button.textContent = caption;
    button.title = caption;
    button.setAttribute("aria-pressed", String(listScope?.kind === group.kind && listScope?.id === group.id));
    button.style.left = position.x + "px";
    button.style.top = position.y + "px";
  }
  for (const [key, button] of labelNodes) {
    if (!active.has(key)) {
      button.hidden = true;
      button.classList.remove("is-visible");
    }
  }
}

function resizeCanvas() {
  const rect = $(".globe-stage").getBoundingClientRect();
  if (!rect.width) return;
  const nextH = Math.max(260, Math.round(S * rect.height / rect.width));
  const nextY = nextH * (state.focusOpen && rect.width < 760 ? .39 : .5);
  if (H === nextH && cy === nextY) return;
  H = nextH;
  cy = nextY;
  canvas.height = H;
  schedule();
}
function drawExplorationLights(){if(!state.explorationAwards.length)return;const unique=explorationAnchorPoints(state.explorationAwards,TAXONOMY,D),seen=new Set();ctx.save();for(const point of unique){const key=`${point.lat.toFixed(4)}|${point.lon.toFixed(4)}`;if(seen.has(key))continue;seen.add(key);const[x,y,z]=project(point.lat,point.lon);if(z<.12)continue;const glow=ctx.createRadialGradient(x,y,0,x,y,10);glow.addColorStop(0,"rgba(255,224,132,.95)");glow.addColorStop(.28,"rgba(232,190,84,.72)");glow.addColorStop(1,"rgba(232,190,84,0)");ctx.fillStyle=glow;ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2);ctx.fill();ctx.fillStyle="#ffe49a";ctx.strokeStyle="rgba(255,246,211,.9)";ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,3.2,0,Math.PI*2);ctx.fill();ctx.stroke()}ctx.restore()}
function draw() {
  if (state.activeTab !== "explore" || document.querySelector(".passport-immersive")) return;
  ctx.clearRect(0, 0, S, H);
  const radius = R * state.zoom;
  if (GLOBE_STYLE === "vector" && worldBoundaries) {
    drawVectorLand();
    drawCountryBorders();
  } else if (ownership) {
    const iso = countryMetaForName(cameraScope.countryId)?.isoAlpha3Code;
    const selected = new Set(iso ? [cameraMapIndex.get(iso)?.owner] : []);
    pixelGlobe(ctx, ownership, { width: S, height: H, centerX: C, centerY: cy, radius, zoom: state.zoom, lat: state.lat, lon: state.lon, selected });
  } else {
    ctx.fillStyle = "#102b41";
    ctx.beginPath();
    ctx.arc(C, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  drawExplorationLights();
  ctx.font = "10px system-ui";
  renderLabels();
}
function schedule(){resizeCanvas();if(!raf)raf=requestAnimationFrame(()=>{raf=0;draw()})}
async function setCity(city) {
  const result = await window.foodPassportData.selectCity(city);
  if (!result.ok && !result.superseded) toast(window.__FOOD_PASSPORT_TRANSLATE?.("cityUnavailable") || "城市目录暂不可用");
  if (result.ok) {
    state.city = result.city.id;
    state.dishFilter = null;
    catalogIndex = null;
    renderPanel();
    renderDirectory();
  }
}

function selectGroup(group) {
  state.focusOpen = true;
  state.dishFilter = null;
  state.scrollTop = 0;
  listScope = group;
  if (group.kind === "continent") {
    Object.assign(cameraScope, { continent: group.id, regionId: null, countryId: null, focus: null });
    animateTo(group.lon, group.lat, 1.72);
  } else if (group.kind === "region") {
    Object.assign(cameraScope, { continent: group.continent, regionId: group.id, countryId: null, focus: null });
    animateTo(group.lon, group.lat, 3.15);
  } else if (group.kind === "country") {
    const target = countryFit(group);
    Object.assign(cameraScope, { continent: group.continent, regionId: group.regionId, countryId: group.id, focus: { id: group.id, zoom: target.zoom } });
    animateTo(target.lon, target.lat, target.zoom);
  }
  renderPanel();
}
function animateTo(lon,lat,zoom){
  lastInteraction=performance.now();stopCameraMotion();const from={lon:state.lon,lat:state.lat,zoom:state.zoom},delta=((lon-from.lon+540)%360)-180,start=performance.now(),duration=1050;
  if(reduced()){state.lon=lon;state.lat=lat;state.zoom=zoom;syncLevelFromZoom();schedule();return}
  function step(now){const t=Math.min(1,(now-start)/duration),e=1-Math.pow(1-t,3);state.lon=from.lon+delta*e;state.lat=from.lat+(lat-from.lat)*e;state.zoom=from.zoom+(zoom-from.zoom)*e;syncLevelFromZoom();schedule();if(t<1)cameraFrame=requestAnimationFrame(step);else{cameraFrame=0;syncLevelFromZoom();if(state.level==="world"&&!spinFrame&&!reduced())spinFrame=requestAnimationFrame(animate)}}
  cameraFrame=requestAnimationFrame(step);
}
function showView(){const explore=state.activeTab==="explore";$("#explore-view").hidden=!explore;$("#restaurants-view").hidden=state.activeTab!=="restaurants";$("#placeholder-view").hidden=!["passport","community","mine"].includes(state.activeTab);document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("is-active",b.dataset.tab===state.activeTab));if(explore)renderPanel();else if(state.activeTab==="restaurants")renderDirectory();else placeholder()}
function placeholder(){const names={passport:["护照","旅程记录","这里会成为你的个人美食护照。"],community:["社区","与食客分享","社区功能将在后续版本开放。"],mine:["我的","个人空间","个人设置将在后续版本开放。"]};const [title,kicker,copy]=names[state.activeTab];$("#placeholder-title").textContent=title;$("#placeholder-kicker").textContent=kicker;$("#placeholder-copy").textContent=copy}
const locale = () => window.__FOOD_PASSPORT_LOCALE || "zh-CN";
const t = (key, vars) => translate(locale(), key, vars) || key;
const dishName = (dish) => dish.names?.[locale()] || dish.label;
const restaurantArea = (row) => locale() === "zh-CN" ? row.area : row.address || row.area;
function regionName(id) {
  const region = TAXONOMY.culturalRegions?.find((item) => item.id === id);
  return localizedTaxonomyLabel(locale(), "region", id, region?.name || id, region);
}
function countryName(name) {
  const country = countryMetaForName(name);
  return country ? localizedTaxonomyLabel(locale(), "country", country.id, country.name, country) : regionName(name);
}
function restaurantCuisine(row) {
  const country = countryMetaForName(row.country_id);
  return country ? localizedCountryCuisine(country) : regionName(row.cuisine_area_id || row.cuisine);
}

function localizeControls() {
  const labels = {
    "#earth": "mapLabel", "#world-view": "worldReset", "#level-up": "levelUp", "#panel-close": "closeRegion",
    "#region-tabs": "regionFilter", "#country-tabs": "countryFilter", "#sort-tabs": "sortLabel",
    ".bottom-nav": "navigation", "#restaurants-view": "restaurants", "#detail-overlay": "details", "#detail-close": "close"
  };
  for (const [selector, key] of Object.entries(labels)) $(selector)?.setAttribute("aria-label", t(key));
  $("#world-view")?.setAttribute("title", t("worldReset"));
  const search = $('label[for="directory-query"]');
  if (search) search.textContent = t("search");
  for (const [id, key] of Object.entries({ "filter-local": "localCuisines", "filter-dish": "verifiedDishes", "filter-budget": "budgetLimit", "filter-distance": "distance" })) {
    const select = $("#" + id);
    const labelText = select?.parentElement.firstChild;
    if (labelText?.nodeType === Node.TEXT_NODE) labelText.nodeValue = t(key);
  }
  $("#filter-budget").options[0].textContent = t("anyBudget");
  for (const option of $("#filter-distance").options) option.textContent = option.value ? t("withinKm", { km: option.value }) : t("anyDistance");
}

function restaurantButton(row, directory = false){
  if (directory) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "feed-card";
    card.dataset.restaurantId = row.id || "";
    card.innerHTML = '<span class="feed-art">'+esc(row.emoji||"🍽️")+'</span><span><h2>'+esc(row.branch_name||row.name)+'</h2><p>'+esc(row.flag)+" "+esc(restaurantCuisine(row))+" · "+esc(restaurantArea(row))+'</p><p>'+esc(formatPrice(row, locale()))+" · "+esc(ratingSummary(row, locale()))+'</p><small class="record-status">'+esc(operatingStatusLabel(row))+'</small></span><span class="feed-arrow">›</span>';
    card.onclick = () => openDetail(row);
    return card;
  }
const b=document.createElement("button");b.className="restaurant-row";b.type="button";b.innerHTML='<span class="restaurant-thumb">'+esc(row.emoji||"🍽️")+'</span><span><strong>'+esc(row.name)+'</strong><small>'+esc(restaurantCuisine(row))+" · "+esc(restaurantArea(row))+" · "+esc(formatPrice(row, locale()))+'</small></span><span class="row-rating">'+(Number.isFinite(row.rating)?"★ "+row.rating:t("details")+" ›")+"</span>";b.onclick=()=>openDetail(row);return b}
function brandDisplayName(row){const value=row?.brand_name_localized||row?.brand_name||row?.name||"";if(typeof value==="string")return value;const locale=window.__FOOD_PASSPORT_LOCALE||"zh-CN";return value?.[locale]||value?.["zh-CN"]||value?.["ja-JP"]||value?.["en-US"]||row?.name||""}
function renderRestaurantGroups(host,rows,{directory=false,groups=groupRestaurantsByBrand(rows)}={}){
  for(const group of groups){
    if(group.rows.length<2||!group.brandId){host.append(restaurantButton(group.rows[0],directory));continue}
    const row=group.rows[0],key=group.brandId,expanded=state.expandedBrands.has(key),box=document.createElement("section");box.className="brand-group";box.dataset.brandId=key;
    const button=document.createElement("button");button.className="brand-card";button.type="button";button.setAttribute("aria-expanded",String(expanded));button.setAttribute("aria-label",`${brandDisplayName(row)} · ${t("scopeCount", { count: group.rows.length })} · ${t(expanded ? "collapseBranches" : "expandBranches")}`);
    const countText=t("branchCount",{count:group.rows.length});
    button.innerHTML='<span class="brand-art" aria-hidden="true">'+esc(row.emoji||"🍽️")+'</span><span><strong>'+esc(brandDisplayName(row))+'</strong><small>'+esc(restaurantCuisine(row))+" · "+esc(countText)+'</small></span><span class="brand-chevron" aria-hidden="true">'+(expanded?"⌄":"›")+'</span>';
    const branches=document.createElement("div");branches.className="brand-branches";branches.hidden=!expanded;
    for(const branch of group.rows){const card=restaurantButton(branch,directory);if(branch.branch_name&&!directory){const title=card.querySelector("strong");if(title)title.textContent=branch.branch_name}branches.append(card)}
    button.addEventListener("click",()=>{if(state.expandedBrands.has(key))state.expandedBrands.delete(key);else state.expandedBrands.add(key);const open=state.expandedBrands.has(key);button.setAttribute("aria-expanded",String(open));button.querySelector(".brand-chevron").textContent=open?"⌄":"›";button.setAttribute("aria-label", `${brandDisplayName(row)} · ${t(open ? "collapseBranches" : "expandBranches")}`);branches.hidden=!open});box.append(button,branches);host.append(box)
  }
}

function listRegions(){return restaurantRegions(currentData(),state.city)}
function openDetail(row,{random=false}={}){state.detail={...row};window.__FOOD_ACTIVE_RESTAURANT=state.detail;state.randomMode=random;renderDetail(row);const overlay=$("#detail-overlay");overlay.hidden=false;priorHistory=true;history.pushState({foodPassportDetail:true},"","#restaurant-detail");$("#detail-close").focus({preventScroll:true})}
function renderDetail(row){$("#detail-content").innerHTML=detailMarkup(row,state.randomMode);const reroll=$("#detail-reroll");if(reroll)reroll.addEventListener("click",rerollRandomRestaurant)}
function rerollRandomRestaurant(){const chosen=chooseRandomRestaurant(state.randomPool,state.lastRandomRestaurant);if(!chosen)return;state.lastRandomRestaurant=chosen.id||chosen.name;state.detail={...chosen};window.__FOOD_ACTIVE_RESTAURANT=state.detail;renderDetail(chosen);$("#detail-overlay").scrollTop=0}
function operatingStatusLabel(row) {
  if (row.memorial) return t("memorialStatus");
  return row.operating_status === "confirmed_open"
    ? t("operatingVerified", { date: row.operating_status_checked || t("unknown") })
    : t("operatingUnknown");
}

function detailMarkup(row, randomMode = false) {
  const url = row.map_url || "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent([row.name, row.address || row.area].filter(Boolean).join(" "));
  const links = [[url, "directions"], [row.source, "source"], [row.operating_status_sources?.[0], "operatingSource"]];
  const facts = [
    ["budget", formatPrice(row, locale())], ["address", row.address || row.area || t("unknown")],
    ["hours", row.hours || t("unknown")], ["distance", t("distanceUnknown")]
  ];
  const description = row.description_localized?.[locale()] || (locale() === "zh-CN" ? row.dish : "") || t("unknown");
  return `<div class="detail-hero" aria-hidden="true">${esc(row.emoji || "🍽️")}</div>
    <h1 class="detail-title">${esc(row.name)}</h1><p class="detail-subtitle">${esc(row.flag)} ${esc(restaurantCuisine(row))}</p>
    ${randomMode ? `<button id="detail-reroll" class="detail-reroll" type="button" ${state.randomPool.length > 1 ? "" : `disabled aria-label="${esc(t("onlyRestaurant"))}"`}>${esc(t("anotherRestaurant"))}</button>` : ""}
    <p class="record-status detail-status">${esc(operatingStatusLabel(row))}</p>
    <div class="detail-rating">${esc(ratingSummary(row, locale()))}</div>
    <div class="detail-grid">${facts.map(([label, value]) => `<div class="detail-fact"><small>${esc(t(label))}</small><strong>${esc(value)}</strong></div>`).join("")}</div>
    <section class="detail-section"><h2>${esc(t("aboutCuisine"))}</h2><p>${esc(description)}</p></section>
    <section class="detail-section"><h2>${esc(t("aboutSources"))}</h2><p>${esc(t("verifyAtVenue"))}</p></section>
    <div class="detail-links">${links.filter(([href]) => href).map(([href, label]) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(t(label))} ↗</a>`).join("")}</div>`;
}
function restoreExploreState(){if(state.activeTab==="explore"){renderPanel();$("#panel-content").scrollTop=state.scrollTop}schedule()}
function closeDetail(fromPop=false){if($("#detail-overlay").hidden)return;$("#detail-overlay").hidden=true;state.detail=null;window.__FOOD_ACTIVE_RESTAURANT=null;state.randomMode=false;state.randomPool=[];priorHistory=false;if(!fromPop&&history.state?.foodPassportDetail)history.back();if(state.activeTab==="explore")restoreExploreState();else if(state.activeTab==="restaurants")$("#all-restaurants").focus?.({preventScroll:true});$("#earth").focus({preventScroll:true})}
function setTab(tab){if(state.detail){$("#detail-overlay").hidden=true;state.detail=null;window.__FOOD_ACTIVE_RESTAURANT=null;if(history.state?.foodPassportDetail)history.back()}state.activeTab=tab;showView()}
function animate(){if(document.hidden||document.querySelector(".passport-immersive")||state.level!=="world"||state.detail||reduced()){spinFrame=0;return}if(performance.now()-lastInteraction>1200){state.lon=(state.lon+.035)%360;schedule()}spinFrame=requestAnimationFrame(animate)}
function stopCameraMotion(){cancelAnimationFrame(cameraFrame);cameraFrame=0;cancelAnimationFrame(motionFrame);motionFrame=0}
function pointerMidpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
function coordinateAt({ x, y }) {
  const rect = canvas.getBoundingClientRect();
  const scale = R * state.zoom;
  return unproject(((x - rect.left) / rect.width * S - C) / scale,
    (cy - (y - rect.top) / rect.height * H) / scale, state.lat, state.lon);
}
function retainAnchor(anchor, point) {
  if (!anchor) return;
  for (let i = 0; i < 2; i++) {
    const current = coordinateAt(point);
    if (!current) break;
    state.lat = Math.max(-79, Math.min(79, state.lat + anchor.lat - current.lat));
    state.lon += (anchor.lon - current.lon + 540) % 360 - 180;
  }
}
function pointerDown(e) {
  const fromLabel = e.target.closest(".globe-label");
  if (e.target !== canvas && !fromLabel) return;
  stopCameraMotion();
  cameraScope.focus = null;
  if (!fromLabel) canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  lastInteraction = performance.now();
  if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, lon: state.lon, lat: state.lat, moved: false, fromLabel, lastX: e.clientX, lastY: e.clientY, lastTime: performance.now(), vLon: 0, vLat: 0 };
  if (pointers.size === 2) {
    const [a, b] = pointers.values();
    for (const id of pointers.keys()) canvas.setPointerCapture(id);
    pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: state.zoom, anchor: coordinateAt(pointerMidpoint(a, b)) };
    drag = null;
  }
}
function pointerMove(e){if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});lastInteraction=performance.now();if(pointers.size===2&&pinch){const a=[...pointers.values()];state.zoom=Math.max(.8,Math.min(MAX_ZOOM,pinch.zoom*Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)/Math.max(1,pinch.distance)));retainAnchor(pinch.anchor,pointerMidpoint(...a));syncLevelFromZoom();schedule();return}if(drag&&pointers.size===1){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.moved&&Math.hypot(dx,dy)>5){drag.moved=true;canvas.setPointerCapture(e.pointerId);}if(!drag.moved)return;const now=performance.now(),dt=Math.max(8,Math.min(64,now-drag.lastTime)),sampleLon=-(e.clientX-drag.lastX)/Math.max(1,canvas.clientWidth)*185/state.zoom,sampleLat=(e.clientY-drag.lastY)/Math.max(1,canvas.clientHeight)*150/state.zoom;drag.vLon=sampleLon/dt;drag.vLat=sampleLat/dt;drag.lastX=e.clientX;drag.lastY=e.clientY;drag.lastTime=now;state.lon=drag.lon-dx/Math.max(1,canvas.clientWidth)*185/state.zoom;state.lat=Math.max(-75,Math.min(75,drag.lat+dy/Math.max(1,canvas.clientHeight)*150/state.zoom));syncLevelFromZoom();schedule()}}
function startInertia(vLon,vLat){if(reduced()||Math.hypot(vLon,vLat)<.012)return;let previous=performance.now();function coast(now){const dt=Math.max(0,Math.min(50,now-previous));previous=now;state.lon+=vLon*dt;state.lat=Math.max(-75,Math.min(75,state.lat+vLat*dt));const friction=Math.pow(.91,dt/16);vLon*=friction;vLat*=friction;syncLevelFromZoom();schedule();if(Math.hypot(vLon,vLat)>.004)motionFrame=requestAnimationFrame(coast);else motionFrame=0}motionFrame=requestAnimationFrame(coast)}
function pointerEnd(e){if(!pointers.has(e.pointerId))return;const released=drag;pointers.delete(e.pointerId);if(!pointers.size){drag=null;pinch=null;if(released?.moved)startInertia(released.vLon,released.vLat);else if(released&&!released.fromLabel&&e.type==="pointerup"){const now=performance.now(),rect=canvas.getBoundingClientRect(),nx=(e.clientX-rect.left)/rect.width,ny=(e.clientY-rect.top)/rect.height;if(lastCanvasTap&&now-lastCanvasTap.time<360&&Math.hypot(e.clientX-lastCanvasTap.x,e.clientY-lastCanvasTap.y)<44){lastCanvasTap=null;const center=Math.hypot((nx-.5)*2,(ny-.5)*2)<.56,target=doubleTapZoomTarget(state.zoom,center);stopCameraMotion();cancelAnimationFrame(spinFrame);spinFrame=0;if(Math.abs(target-state.zoom)>.02)animateTo(state.lon,state.lat,target);else lastInteraction=now}else lastCanvasTap={x:e.clientX,y:e.clientY,time:now}}}else if(pointers.size===1){pinch=null;const p=[...pointers.values()][0];drag={x:p.x,y:p.y,lon:state.lon,lat:state.lat,moved:true,lastX:p.x,lastY:p.y,lastTime:performance.now(),vLon:0,vLat:0}}}
function wheel(e){e.preventDefault();stopCameraMotion();cameraScope.focus=null;state.zoom=Math.max(.8,Math.min(MAX_ZOOM,state.zoom*Math.exp(Math.max(-.25,Math.min(.25,-e.deltaY*.0018)))));lastInteraction=performance.now();syncLevelFromZoom();schedule()}
$("#city-select").addEventListener("change",e=>setCity(e.target.value));$("#locate-button").addEventListener("click",locate);$("#world-view").addEventListener("click",resetWorld);$("#level-up").addEventListener("click",navigateUp);$("#detail-close").addEventListener("click",()=>closeDetail());$("#detail-overlay").addEventListener("click",e=>{if(e.target===$("#detail-overlay"))closeDetail()});
const globeStage = $(".globe-stage");
globeStage.addEventListener("pointerdown", pointerDown);
globeStage.addEventListener("pointermove", pointerMove);
globeStage.addEventListener("pointerup", pointerEnd);
globeStage.addEventListener("pointercancel", pointerEnd);canvas.addEventListener("wheel",wheel,{passive:false});window.addEventListener("resize",schedule);window.addEventListener("orientationchange",schedule);if("ResizeObserver" in window)new ResizeObserver(resizeCanvas).observe($(".globe-stage"));else window.addEventListener("resize",resizeCanvas);resizeCanvas();document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!spinFrame)spinFrame=requestAnimationFrame(animate)});window.addEventListener("popstate",()=>{if(!$("#detail-overlay").hidden)closeDetail(true)});
$("#panel-content").addEventListener("scroll",e=>{state.scrollTop=e.currentTarget.scrollTop},{passive:true});
showView();
schedule();
if (!reduced()) spinFrame = requestAnimationFrame(animate);

function renderPanel(){
  const panel = $("#focus-panel"), open = state.focusOpen && !!listScope;
  panel.hidden = !open;
  $(".explore-view").classList.toggle("has-focus", open);
  if (!open) { schedule(); return; }
  crumbs();
  const scope = listScope;
  const local = scope.kind === "local" ? taxonomyRegions.get(scope.id) : null;
  const country = scope.kind === "country" ? countryMetaForName(scope.id) : null;
  const profile = local || country || TAXONOMY.culturalRegions?.find((region) => region.id === scope.id);
  const title = local ? localizedCategory("cuisines", local.id, local.culinaryName || local.name, local) :
    country ? localizedCountryCuisine(country) : globeDisplayName(scope);
  $("#focus-title").textContent = title;
  const visibleRows = index().rowsFor(scope.kind, scope.id);
  const dishOptions = verifiedDishOptions(visibleRows, TAXONOMY.dishes || []);
  const selectedDish = dishOptions.find((item) => item.id === state.dishFilter);
  if (selectedDish) $("#focus-title").textContent = dishName(selectedDish);
  if (state.dishFilter && !selectedDish) state.dishFilter = null;
  const matchingRows = selectedDish ? selectedDish.rows : visibleRows;
  const count = t("scopeCount", { count: matchingRows.length });
  $("#focus-description").textContent = [localizedCity(), count].filter(Boolean).join(" · ");
  const citation=$("#focus-source"),source=selectedDish?.sources?.[0]||profile?.sources?.[0];citation.hidden=!source?.url;citation.href=source?.url||"#";citation.textContent=`${t("source")} ↗`;
  const tags=$("#flavor-chips");tags.replaceChildren();if(dishOptions.length){if(state.dishFilter){const clear=document.createElement("button");clear.type="button";clear.className="dish-chip is-selected";clear.textContent=t("allDishes");clear.setAttribute("aria-pressed","true");clear.onclick=()=>{state.dishFilter=null;renderPanel()};tags.append(clear)}for(const item of dishOptions){const node=document.createElement("button");node.type="button";node.className="dish-chip"+(state.dishFilter===item.id?" is-selected":"");node.textContent=dishName(item);node.setAttribute("aria-pressed",String(state.dishFilter===item.id));node.setAttribute("aria-label",`${dishName(item)} · ${t("scopeCount",{count:item.rows.length})}`);node.onclick=()=>{state.dishFilter=state.dishFilter===item.id?null:item.id;state.scrollTop=0;renderPanel()};tags.append(node)}}
  const content=$("#panel-content"),old=state.scrollTop;content.replaceChildren();
  if(selectedDish){renderRestaurantGroups(content,sortRestaurants(matchingRows,"recommended"));if(!matchingRows.length)content.innerHTML=`<div class="empty-state">${esc(t("emptyDish"))}</div>`}
  else{
    const found=visibleRows;
    if(!found.length){
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = t("emptyScope");
      content.append(empty);
    }
    else renderRestaurantGroups(content,sortRestaurants(found,"recommended"));
    if (scope.kind === "country") {
      for (const memorial of flattenRestaurants(D).filter((row) => row.memorial && row.country_id === scope.id)) {
        const button = restaurantButton(memorial);
        button.classList.add("memorial-row");
        button.querySelector("small").textContent = operatingStatusLabel(memorial);
        content.append(button);
      }
    }
  }
  content.scrollTop=selectedDish?0:old;schedule()
}function renderDirectory(){
  const groups=listRegions(),regionTabs=$("#region-tabs"),countryTabs=$("#country-tabs"),feed=$("#all-restaurants");
  const allRows=[...new Map(restaurantsForCity(D,state.city).map(r=>[r.id||r.name+"|"+r.area,r])).values()],eligibleRows=restaurantsForCity(currentData(),state.city);
  if(!groups.some(g=>g.name===state.regionTab)&&state.regionTab!=="全部区域")state.regionTab="全部区域";
  const selectedRegion=groups.find(g=>g.name===state.regionTab)||null,countries=selectedRegion?.countries||[],country=state.countryTab?countries.find(c=>c.country===state.countryTab):null;
  if(state.countryTab&&!country)state.countryTab=null;
  regionTabs.replaceChildren();countryTabs.replaceChildren();feed.replaceChildren();
  const addChip=(host,label,selected,onClick)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.classList.toggle("is-selected",selected);b.setAttribute("aria-pressed",String(selected));b.onclick=onClick;host.append(b);if(selected)requestAnimationFrame(()=>b.scrollIntoView({block:"nearest",inline:"center",behavior:reduced()?"auto":"smooth"}));};
  if (!allRows.length) {
    $("#restaurant-count").textContent = t("scopeCount", { count: 0 });
    countryTabs.hidden = true;
    feed.innerHTML = `<div class="empty-state">${esc(t("emptyScope"))}</div>`;
    state.directoryRows = [];
    return;
  }
  addChip(regionTabs,t("all"),!selectedRegion,()=>{state.regionTab="全部区域";state.countryTab=null;renderDirectory()});
  for(const group of groups)addChip(regionTabs,regionName(group.name),group===selectedRegion,()=>{state.regionTab=group.name;state.countryTab=null;renderDirectory()});
  countryTabs.hidden=!selectedRegion;if(selectedRegion){addChip(countryTabs,t("all"),!country,()=>{state.countryTab=null;renderDirectory()});for(const item of countries)addChip(countryTabs,countryName(item.country),item===country,()=>{state.countryTab=item.country;renderDirectory()})}
  const countryId = country && countryMetaForName(country.country)?.id;
  let geo = selectedRegion ? index().rowsFor("region", selectedRegion.name) : eligibleRows;
  if (countryId) geo = index().rowsFor("country", countryId);
  else if (country) geo = geo.filter((row) => row.cuisine === country.country);
  const allLocal=[...new Map(geo.flatMap(r=>(r.cuisine_region_ids||[]).map(id=>[id,{id,name:localizedTaxonomyLabel(locale(), "cuisines", id, taxonomyRegions.get(id)?.name || id, taxonomyRegions.get(id))}]))).values()].sort((a,b)=>a.name.localeCompare(b.name,locale()));
  const localSelect=$("#filter-local"),priorLocal=state.directoryLocal;localSelect.replaceChildren(new Option(t("allLocalCuisines"),""));for(const item of allLocal)localSelect.add(new Option(item.name,item.id));localSelect.value=allLocal.some(x=>x.id===priorLocal)?priorLocal:"";state.directoryLocal=localSelect.value;
  const dishSelect=$("#filter-dish"),dishOptions=verifiedDishOptions(geo,TAXONOMY.dishes||[]),priorDish=state.directoryDish;dishSelect.replaceChildren(new Option(t("allVerifiedDishes"),""));for(const item of dishOptions)dishSelect.add(new Option(dishName(item),item.id));dishSelect.value=dishOptions.some(x=>x.id===priorDish)?priorDish:"";state.directoryDish=dishSelect.value;
  let filtered=directorySearchRows(geo,state.directoryQuery,TAXONOMY);
  if(state.directoryLocal)filtered=filtered.filter(r=>(r.cuisine_region_ids||[]).includes(state.directoryLocal));
  if(state.directoryDish)filtered=filtered.filter(r=>(r.verified_menu_items||[]).some(x=>x.id===state.directoryDish));
  const budget=Number(state.directoryBudget);if(budget)filtered=filtered.filter(r=>Number.isFinite(r.min)&&r.min<=budget);
  const radius=Number(state.directoryDistance);if(radius){if(!state.userLocation){state.directoryDistance="";$("#filter-distance").value="";toast(t("geoPermissionNeeded"))}else filtered=filtered.filter(r=>Number.isFinite(r.lat)&&Number.isFinite(r.lon)&&distanceKm(state.userLocation,r)<=radius)}
  const counts=sortAvailability(filtered,state.userLocation);if(!counts[state.sort])state.sort="recommended";
  const sortHost=$("#sort-tabs");sortHost.replaceChildren();countryTabs.style.top="40px";sortHost.style.top=(selectedRegion?40:0)+"px";
  const sortNames = { recommended: "Recommended", recent: "Recent", rating: "Rating", price: "Price", newest: "Newest" };
  for (const [id, label] of Object.entries(sortNames)) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = t("sort" + label);
    button.classList.toggle("is-selected", state.sort === id);
    button.disabled = !counts[id];
    if (button.disabled) button.title = t(id === "recent" ? "sortRecentHint" : id === "newest" ? "sortNewestHint" : "sortUnavailable");
    button.onclick = () => { state.sort = id; renderDirectory(); };
    sortHost.append(button);
  }
  $("#sort-note").textContent = t("sortRule" + sortNames[state.sort]);
  const verified = allRows.filter(row => row.operating_status === "confirmed_open").length;
  const brands = groupRestaurantsByBrand(filtered).length;
  $("#restaurant-count").textContent = `${localizedCity()} · ${t("directoryCounts", { total: allRows.length, verified, shown: filtered.length, brands })}`;
  const ordered=sortRestaurants(filtered,state.sort,{userLocation:state.userLocation});state.directoryRows=ordered;
  renderRestaurantGroups(feed, ordered, { directory: true, groups: groupRestaurantsByBrand(ordered) });
  if(!ordered.length)feed.innerHTML='<div class="empty-state">'+esc(t(state.dietaryFilters.halal || state.dietaryFilters.vegetarian ? "noDietResults" : "emptyDirectory"))+'</div>';
  if(state.randomRestaurant){const picked=feed.querySelector(`[data-restaurant-id="${CSS.escape(state.randomRestaurant)}"]`);if(picked){picked.classList.add("is-random-picked");state.randomRestaurant=null}}
}
function closeFocusPanel(){if(!state.focusOpen)return;state.focusOpen=false;state.dishFilter=null;$(".explore-view").classList.remove("has-focus");$("#focus-panel").hidden=true;schedule()}
function swipeDownStart(e,kind){const target=e.target;if(target.closest("button,a,input,select,textarea,summary"))return;if(kind==="panel"&&!(target.closest(".panel-head")||($("#panel-content").scrollTop<=0&&target.closest("#panel-content"))))return;if(kind==="detail"&&($("#detail-overlay").scrollTop>0||e.clientY-e.currentTarget.getBoundingClientRect().top>78))return;e.currentTarget.setPointerCapture?.(e.pointerId);const host=kind==="panel"?$("#focus-panel"):$("#detail-overlay");host._swipe={y:e.clientY,x:e.clientX,kind};host.classList.add("is-swipe-active")}
function swipeDownMove(e){const host=e.currentTarget.closest("#focus-panel")||$("#detail-overlay"),drag=host._swipe;if(!drag)return;const dy=e.clientY-drag.y,dx=e.clientX-drag.x;if(dy<0||Math.abs(dx)>Math.abs(dy)){host.style.removeProperty("--swipe-y");return}host.style.setProperty("--swipe-y",Math.min(dy,180)+"px")}
function swipeDownEnd(e){const host=e.currentTarget.closest("#focus-panel")||$("#detail-overlay"),drag=host._swipe;if(!drag)return;const dy=e.clientY-drag.y,dx=e.clientX-drag.x;host._swipe=null;host.classList.remove("is-swipe-active");host.style.removeProperty("--swipe-y");if(dy>=80&&Math.abs(dx)<Math.abs(dy)){if(drag.kind==="panel")closeFocusPanel();else closeDetail()}}
$(".panel-head").addEventListener("pointerdown",e=>swipeDownStart(e,"panel"));$(".panel-head").addEventListener("pointermove",swipeDownMove);$(".panel-head").addEventListener("pointerup",swipeDownEnd);$(".panel-head").addEventListener("pointercancel",swipeDownEnd);$("#panel-content").addEventListener("pointerdown",e=>swipeDownStart(e,"panel"));$("#panel-content").addEventListener("pointermove",swipeDownMove);$("#panel-content").addEventListener("pointerup",swipeDownEnd);$("#panel-content").addEventListener("pointercancel",swipeDownEnd);$("#detail-overlay").addEventListener("pointerdown",e=>swipeDownStart(e,"detail"));$("#detail-overlay").addEventListener("pointermove",swipeDownMove);$("#detail-overlay").addEventListener("pointerup",swipeDownEnd);$("#detail-overlay").addEventListener("pointercancel",swipeDownEnd);function resetWorld() {
  Object.assign(cameraScope, { continent: null, regionId: null, countryId: null, focus: null });
  state.focusOpen = false;
  state.dishFilter = null;
  listScope = null;
  animateTo(78, 20, 1);
  renderPanel();
}
function navigateUp() {
  stopCameraMotion();
  cameraScope.focus = null;
  if (state.level === "local") state.zoom = GLOBE_STOPS.local.exit - .1;
  else if (state.level === "country") state.zoom = GLOBE_STOPS.country.exit - .1;
  else { resetWorld(); return; }
  syncLevelFromZoom();
  schedule();
}

function crumbs() {
  const host = $("#breadcrumbs");
  host.replaceChildren();
  const scope = listScope;
  if (!scope) return;
  const taxonomy = index();
  const itemFor = (level, id, constraints) => taxonomy.entities(level, constraints).find((node) => node.id === id);
  const country = scope.kind === "local" ? itemFor("country", scope.countryId) : scope.kind === "country" ? scope : null;
  const region = country ? itemFor("region", country.regionId) : scope.kind === "region" ? scope : null;
  const continent = region ? itemFor("world", region.continent) : scope.kind === "continent" ? scope : null;
  const world = document.createElement("button");
  world.type = "button";
  world.textContent = window.__FOOD_PASSPORT_TRANSLATE?.("world") || "世界";
  world.onclick = resetWorld;
  host.append(world);
  for (const item of [continent, region, country, scope.kind === "local" ? scope : null].filter(Boolean)) {
    const separator = document.createElement("span");
    separator.textContent = "›";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = globeDisplayName(item);
    button.onclick = () => selectGroup(item);
    host.append(separator, button);
  }
}
function locate(){if(!navigator.geolocation){toast(t("locationUnavailable"));return}navigator.geolocation.getCurrentPosition(pos=>{state.userLocation={lat:pos.coords.latitude,lon:pos.coords.longitude};const city=resolveCityFromCoordinates(pos.coords.latitude,pos.coords.longitude);if(city)setCity(city);else{toast(t("locationOutside"));renderDirectory()}},()=>toast(t("locationDenied")),{maximumAge:60000,timeout:8000})}
async function refreshCanonicalDirectory(){
  if (!(await window.foodPassportData.refresh())) throw new Error("manifest refresh failed");
}
function spinReset(){
  stopCameraMotion();cancelAnimationFrame(spinFrame);spinFrame=0;
  Object.assign(cameraScope, { continent: null, regionId: null, countryId: null, focus: null });listScope=null;state.focusOpen=false;state.scrollTop=0;state.zoom=1;state.level="world";
  $("#focus-panel").hidden=true;$(".explore-view").classList.remove("has-focus");if(state.activeTab!=="explore"){state.activeTab="explore";showView()}
  const from={lon:state.lon,lat:state.lat},base=78+720+(((78-state.lon+540)%360)-180),start=performance.now(),duration=reduced()?0:1850;
  if(!duration){state.lon=78;state.lat=20;schedule();if(!reduced())spinFrame=requestAnimationFrame(animate);return}
  function step(now){const t=Math.min(1,(now-start)/duration),e=1-Math.pow(1-t,3);state.lon=from.lon+(base-from.lon)*e;state.lat=from.lat+(20-from.lat)*e;schedule();if(t<1)cameraFrame=requestAnimationFrame(step);else{state.lon=78;cameraFrame=0;if(!spinFrame&&!reduced())spinFrame=requestAnimationFrame(animate)}}
  cameraFrame=requestAnimationFrame(step);
}
async function resetAndRefresh(){
  lastInteraction=performance.now();if(state.detail){$("#detail-overlay").hidden=true;state.detail=null;priorHistory=false;if(history.state?.foodPassportDetail)history.back()}
  toast(t("refreshingCatalog"));try{await refreshCanonicalDirectory();toast(t("catalogRefreshed"))}catch{toast(t("catalogRefreshFailed"))}
  spinReset();
}
let skipExploreClick=false;
document.querySelectorAll(".nav-item").forEach(button=>{
  button.addEventListener("pointerup",event=>{if(button.dataset.tab!=="explore")return;const now=performance.now();if(now-lastExploreTap<360){event.preventDefault();skipExploreClick=true;lastExploreTap=0;resetAndRefresh()}else lastExploreTap=now});
  button.addEventListener("click",event=>{if(button.dataset.tab==="explore"&&skipExploreClick){skipExploreClick=false;event.preventDefault();return}setTab(button.dataset.tab)});
});
$("#panel-close").addEventListener("click",closeFocusPanel);
$("#directory-query").addEventListener("input",e=>{state.directoryQuery=e.target.value;state.randomRestaurant=null;renderDirectory()});
$("#filter-local").addEventListener("change",e=>{state.directoryLocal=e.target.value;state.randomRestaurant=null;renderDirectory()});
$("#filter-dish").addEventListener("change",e=>{state.directoryDish=e.target.value;state.randomRestaurant=null;renderDirectory()});
$("#filter-budget").addEventListener("change",e=>{state.directoryBudget=e.target.value;state.randomRestaurant=null;renderDirectory()});
$("#filter-distance").addEventListener("change",e=>{state.directoryDistance=e.target.value;state.randomRestaurant=null;renderDirectory()});
  $("#directory-random").addEventListener("click",()=>{const pool=state.directoryRows,chosen=chooseRandomRestaurant(pool,state.lastRandomRestaurant);if(!chosen){toast(t("noRandom"));return}state.lastRandomRestaurant=chosen.id||chosen.name;state.randomPool=[...pool];openDetail(chosen,{random:true})});
window.foodPassportExplore=Object.freeze({setDietaryFilters(preferences={}){state.dietaryFilters={halal:preferences.halal===true,vegetarian:preferences.vegetarian===true};catalogIndex=null;renderPanel();if(state.activeTab==="restaurants")renderDirectory();schedule();return {...state.dietaryFilters}},getDietaryFilters(){return {...state.dietaryFilters}},locate(){locate()},resetGlobe(){resetWorld()},getCurrentCity(){return state.city},setLocale(){localizeControls();renderPanel();if(state.activeTab==="restaurants")renderDirectory();if(state.detail)renderDetail(state.detail);schedule();return true},showDataWarning(){toast("餐厅目录读取失败；当前显示最近一次可用数据")},setExplorationAwards(awards=[]){state.explorationAwards=Array.isArray(awards)?awards.filter(a=>a&&["country","cuisine-region"].includes(a.type)):[];schedule();return state.explorationAwards.length}});
