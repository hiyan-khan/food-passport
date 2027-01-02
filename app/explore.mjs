import { DIETARY_KEYS, METHOD_KEYS, verifiedDiet, verifiedMethods, verifiedPrice } from "./catalog/attributes.mjs";
import { allCountries } from "./catalog/archive.mjs";
import { createLocationController } from "./catalog/location.mjs";
import { matchesExploration } from "./catalog/discovery.mjs";
import { openReviewDialog } from "./catalog/review.mjs";
import { MAX_ZOOM, GLOBE_STOPS, unproject, projectUnit, projectedCountry, projectedCountries, countryCoverage, countryFocusZoom, semanticLevel } from "./globe/camera.mjs";
import { placeGlobeLabel } from "./globe/labels.mjs";
import { createPixelGlobe, loadOwnership, sampleOwnership } from "./globe/pixels.mjs";
import { buildMapOwnershipIndex, mapFeatureCountryId, selectedOwnersForCountry } from "./globe/ownership.mjs";
import { localizedRestaurantField, restaurantDetails } from "./catalog/details.mjs";
import {SUPPORTED_CITY,chooseRandomRestaurant,compareRegions,configureTaxonomy,directorySearchResults,distanceKm,doubleTapZoomTarget,flattenRestaurants,formatPrice,explorationCatalog,restaurantRegions,restaurantsForCity,sortRestaurants,verifiedDishOptions} from "./catalog/queries.mjs";
import { translate, localizedTaxonomyLabel } from "./i18n.mjs";
import { groupRestaurantsByBrand, explorationAnchorPoints } from "./catalog/domain.mjs";
let D=Array.isArray(window.__FOOD_DATA)?window.__FOOD_DATA:[];
let TAXONOMY=configureTaxonomy(window.__FOOD_TAXONOMY||{});
const $=s=>document.querySelector(s), canvas=$("#earth"),ctx=canvas.getContext("2d",{alpha:true});
const S=400,R=176,C=200;let H=S,cy=C;canvas.width=S;canvas.height=H;
const GLOBE_STYLE=new URLSearchParams(location.search).get("globeStyle")==="vector"?"vector":"pixel";document.documentElement.dataset.globeStyle=GLOBE_STYLE;
const state={city:window.__FOOD_CITY_ID||SUPPORTED_CITY,focusOpen:false,activeTab:"explore",detail:null,regionTab:"全部区域",countryTab:null,dishFilter:null,sort:"recommended",userLocation:null,scrollTop:0,directoryQuery:"",dietarySelections:[],methodSelections:[],filtersTouched:false,legacyHalalWhole:false,spatialAction:0,locationStatus:"",directoryBudget:"",directoryDistance:"",randomRestaurant:null,lastRandomRestaurant:null,randomPool:[],randomMode:false,directoryRows:[],dietaryFilters:{halal:false,vegetarian:false},expandedBrands:new Set(),explorationAwards:[]};
const labelNodes = new Map();
const camera = { lon: 78, lat: 20, zoom: 1, level: "world", countryId: null, coverage: 0 };
let listScope = null, catalogIndex, visibleLabelCount = 0;
let taxonomyRegions=new Map((TAXONOMY.cuisineRegions||[]).map(x=>[x.id,x]));
const mapBase = new URL("../data/manifest.json", import.meta.url);
const mapResource = (value, file) => new URL(value || file, new URL("global/geography.json", mapBase));
let worldBoundaries, ownership, cameraMapIndex, cameraOwners, cameraOwnership, mapFeatures, mapLoad, mapFailed = false;

function updateGeography() {
  const features = mapFeatures || TAXONOMY.mapIndex || [];
  cameraMapIndex = new Map(features.map((feature) => [feature.iso3, feature]));
  cameraOwnership = buildMapOwnershipIndex(features, TAXONOMY);
  cameraOwners = cameraOwnership.countriesByOwner;
}
updateGeography();

window.addEventListener("food-passport:catalog-loaded", (event) => {
  D = window.__FOOD_DATA || [];
  TAXONOMY = configureTaxonomy(window.__FOOD_TAXONOMY || {});
  state.city = event.detail?.cityId || state.city;
  taxonomyRegions = new Map((TAXONOMY.cuisineRegions || []).map((node) => [node.id, node]));
  catalogIndex = null;
  updateGeography();
  prepareMap();
  if (state.activeTab === "restaurants") renderDirectory();
  if (state.focusOpen) renderPanel();
  updateCamera();
});

const pixelGlobe = createPixelGlobe();
const featuresFor = (countryId) => cameraOwnership?.featuresForCountry(countryId) || [];
const featureFor = (countryId) => {
  const features = featuresFor(countryId);
  if (!features.length) return null;
  const iso3 = countryMetaForName(countryId)?.isoAlpha3Code;
  return features.find((feature) => feature.iso3 === iso3) || features[0];
};
async function readMapResource(url) {
  const response = await fetch(url, { cache: "force-cache" });
  if (!response.ok) throw new Error(`Map request failed: ${response.status}`);
  return response.json();
}

function mapStatus() {
  const status = $("#map-status");
  status.hidden = Boolean(ownership);
  status.textContent = t(mapFailed ? "mapUnavailable" : "mapPreparing");
}

function prepareMap() {
  const global = window.foodPassportData?.getManifest()?.global;
  if (!global || mapLoad || state.activeTab !== "explore" || document.documentElement.dataset.appReady !== "true") return;
  const index = global.cameraIndexUrl
    ? readMapResource(new URL(global.cameraIndexUrl, mapBase)).then((value) => {
      if (value.contentVersion !== global.cameraIndexVersion || !Array.isArray(value.mapIndex)) throw new Error("Invalid camera index");
      return value.mapIndex;
    }) : Promise.resolve(TAXONOMY.mapIndex);
  mapLoad = Promise.all([index, loadOwnership(mapResource(TAXONOMY.ownershipResourceUrl, "../../assets/maps/country-ownership.png"))])
    .then(([features, texture]) => {
      mapFeatures = features;
      ownership = texture;
      mapFailed = false;
      updateGeography();
      performance.mark("pixel-map-ready");
      updateCamera();
      resumeWorldSpin();
      if (GLOBE_STYLE === "vector") {
        readMapResource(mapResource(TAXONOMY.boundaryResourceUrl, "../../assets/maps/ne-50m-admin0.geojson"))
          .then((boundaries) => { worldBoundaries = boundaries; schedule(); }).catch(console.error);
      }
    }).catch((error) => { mapFailed = true; mapLoad = null; console.warn(error); }).finally(mapStatus);
}

window.addEventListener("food-passport:ui-ready", () => {
  requestAnimationFrame(() => setTimeout(prepareMap, 0));
}, { once: true });

function countryAt(lat, lon) {
  return cameraOwners.get(sampleOwnership(ownership, lat, lon)) || null;
}

function countryFit(group) {
  const features = featuresFor(group.id);
  const bounds = projectedCountries(features, group.lat, group.lon);
  const local = index().labels("local", group.id);
  if (!bounds) return { lat: group.lat, lon: group.lon, zoom: countryFocusZoom(0, local.length > 0) };
  const lat = group.lat + Math.asin((bounds.minY + bounds.maxY) / 2) * 180 / Math.PI;
  const lon = group.lon + Math.asin((bounds.minX + bounds.maxX) / 2) * 180 / Math.PI / Math.max(.22, Math.cos(lat * Math.PI / 180));
  const owns = (center) => countryAt(center.lat, center.lon)?.id === group.id;
  const fit = (center) => {
    const box = projectedCountries(features, center.lat, center.lon) || bounds;
    const span = Math.max((box.maxX - box.minX) * R / S, (box.maxY - box.minY) * R / H);
    return { lat: center.lat, lon: center.lon, zoom: countryFocusZoom(span, local.length > 0), box };
  };
  const center = owns({ lat, lon }) ? { lat, lon } : group;
  const { stage, viewport, blocked } = labelLayout();
  // Prefer the country center when it exposes a usable label. A coastal or
  // narrow country may need one of its covered local anchors in the center.
  for (const point of [center, ...local]) {
    if (!owns(point)) continue;
    const { box, ...target } = fit(point);
    const radius = R * target.zoom;
    const coverage = countryCoverage(box, radius, S, H);
    if (semanticLevel(target.zoom, "country", group.id, coverage) !== "local") continue;
    if (local.some((node) => {
      const [x, y, depth] = projectUnit(node.lat, node.lon, target.lat, target.lon);
      const anchor = { x: (C + x * radius) / S * stage.width, y: (cy - y * radius) / H * stage.height };
      return depth > 0 && placeGlobeLabel([anchor], 110, 32, viewport, blocked, 0);
    })) return target;
  }
  const { box, ...target } = fit(center);
  return target;
}
function drawCountryBorders(selectedId=highlightedCountry()){if(!worldBoundaries?.features)return;ctx.save();ctx.lineJoin="round";ctx.lineCap="round";for(const feature of worldBoundaries.features){const selected=selectedId&&mapFeatureCountryId(feature.properties?.iso3,TAXONOMY)===selectedId;ctx.strokeStyle=selected?"rgba(255,220,133,.98)":"rgba(194,224,242,.7)";ctx.lineWidth=selected?1.5:.68;const walk=c=>{if(typeof c[0]?.[0]==="number"){ctx.beginPath();let started=false,last=null;for(const[lon,lat]of c){if(last&&Math.abs(lon-last[0])>180){if(started)ctx.stroke();ctx.beginPath();started=false}const[x,y,z]=project(lat,lon);if(z<0){if(started)ctx.stroke();ctx.beginPath();started=false}else{if(!started){ctx.moveTo(x,y);started=true}else ctx.lineTo(x,y)}last=[lon,lat]}if(started)ctx.stroke();return}for(const item of c)walk(item)};walk(feature.geometry.coordinates)}ctx.restore()}
function drawVectorLand(selectedId=highlightedCountry()){if(!worldBoundaries?.features)return;ctx.save();ctx.beginPath();ctx.arc(C,cy,R*camera.zoom,0,Math.PI*2);ctx.clip();const ocean=ctx.createRadialGradient(C-R*.38,cy-R*.42,0,C,cy,R*camera.zoom);ocean.addColorStop(0,"#0b3857");ocean.addColorStop(.65,"#082844");ocean.addColorStop(1,"#041521");ctx.fillStyle=ocean;ctx.fillRect(0,0,S,H);for(const feature of worldBoundaries.features){const geometry=feature.geometry;if(!geometry)continue;const polygons=geometry.type==="Polygon"?[geometry.coordinates]:geometry.type==="MultiPolygon"?geometry.coordinates:[];for(const polygon of polygons){ctx.beginPath();for(const ring of polygon){const points=ring.map(([lon,lat])=>{const[x,y,z]=project(lat,lon);return{x,y,z,lon}});const clipped=[];for(let i=0;i<points.length;i++){const a=points[(i+points.length-1)%points.length],b=points[i];if(Math.abs(a.lon-b.lon)>180)continue;if(a.z>=0&&b.z>=0)clipped.push(b);else if(a.z>=0&&b.z<0){const t=a.z/(a.z-b.z);clipped.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:0})}else if(a.z<0&&b.z>=0){const t=a.z/(a.z-b.z);clipped.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:0},b)}}if(clipped.length<3)continue;ctx.moveTo(clipped[0].x,clipped[0].y);for(const point of clipped.slice(1))ctx.lineTo(point.x,point.y);ctx.closePath()}ctx.fillStyle=selectedId&&mapFeatureCountryId(feature.properties?.iso3,TAXONOMY)===selectedId?"#66a3ab":"#52c0eb";try{ctx.fill("evenodd")}catch{ctx.fill()}}}ctx.restore()}
let raf=0,spinFrame=0,motionFrame=0,cameraFrame=0,drag=null,pointers=new Map(),pinch=null,toastTimer=0,lastInteraction=performance.now(),lastExploreTap=null,lastCanvasTap=null,canvasPickTimer=0;
function esc(s){return String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
function reduced(){return matchMedia("(prefers-reduced-motion: reduce)").matches}
function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("is-visible");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("is-visible"),2400)}
function project(lat, lon) {
  const [x, y, z] = projectUnit(lat, lon, camera.lat, camera.lon);
  return [C + R * camera.zoom * x, cy - R * camera.zoom * y, z];
}
function matchesFilters(row) {
  return matchesExploration(row, state);
}
function currentData(){return D.map(cuisine=>({...cuisine,restaurants:cuisine.restaurants.filter(matchesFilters)})).filter(cuisine=>cuisine.restaurants.length)}
function filtersChanged() {
  state.filtersTouched = true; state.randomRestaurant = null; catalogIndex = null;
  renderFilterControls(); renderPanel(); if (state.activeTab === "restaurants") renderDirectory(); updateCamera();
}
function clearDistanceForNavigation() {
  state.spatialAction++;
  state.directoryDistance = ""; if(state.sort === "recent") state.sort = "recommended"; catalogIndex = null;
  $("#filter-distance").value = ""; renderFilterControls();
}
function renderFilterControls() {
  for (const [kind, keys, selected, prefix, any] of [["diet", DIETARY_KEYS, state.dietarySelections, "dietary", "anyDiet"], ["method", METHOD_KEYS, state.methodSelections, "method", "anyMethod"]]) {
    const host = $("#" + kind + "-options"); host.replaceChildren();
    for (const key of keys) {
      const label = document.createElement("label"), input = document.createElement("input"), text = document.createElement("span");
      input.type = "checkbox"; input.value = key; input.checked = selected.includes(key);
      text.textContent = t(prefix + "." + key); label.append(input, text); host.append(label);
      input.onchange = () => { if(key === "halal_friendly")state.legacyHalalWhole=false; const field = kind === "diet" ? "dietarySelections" : "methodSelections"; state[field] = input.checked ? [...state[field], key] : state[field].filter(value => value !== key); filtersChanged(); $("#"+kind+"-options input[value="+key+"]").focus(); };
    }
    $("#"+kind+"-selection").textContent = selected.length ? selected.map(key => key === "halal_friendly" && state.legacyHalalWhole ? t("legacyWholeHalal") : t(prefix+"."+key)).join(" · ") : t(any);
    $("#"+kind+"-clear").textContent = t("clearSelection");
  }
  const count = state.dietarySelections.length + state.methodSelections.length + Boolean(state.directoryBudget) + Boolean(state.directoryDistance);
  $("#filter-status").textContent = count ? t("activeFilters", {count}) : "";
  $("#diet-filter-title").textContent = t("dietaryFilters"); $("#method-filter-title").textContent = t("cookingMethods");
  $("#filters-reset").textContent = t("resetFilters"); $("#location-retry").textContent = t("retryLocation");
  $("#filter-rule").textContent = t("filterRule");
  $("#location-status").textContent = state.locationStatus ? t("location."+state.locationStatus) : t("locationPermissionNote");
}
function index() { return catalogIndex ??= explorationCatalog(currentData(), TAXONOMY, state.city); }
function updateCamera() {
  const id = camera.zoom >= GLOBE_STOPS.country.exit ? countryAt(camera.lat, camera.lon)?.id : null;
  const features = id ? featuresFor(id) : [];
  const bounds = projectedCountries(features, camera.lat, camera.lon);
  const coverage = bounds ? countryCoverage(bounds, R * camera.zoom, S, H) : null;
  const hasLocal = id && camera.zoom >= GLOBE_STOPS.local.exit && index().labels("local", id).length > 0;
  const previous = camera.level === "local" && camera.countryId !== id ? "country" : camera.level;
  camera.level = semanticLevel(camera.zoom, previous, hasLocal ? id : null, coverage);
  camera.countryId = ["country", "local"].includes(camera.level) ? id || null : null;
  camera.coverage = coverage?.size || 0;
  $("#level-up").hidden = camera.level === "world";
  schedule();
}

export function globeDiagnostics() {
  const highlighted = highlightedCountry();
  return {
    zoom: camera.zoom, level: camera.level, focus: camera.countryId, coverage: camera.coverage,
    center: { lat: camera.lat, lon: ((camera.lon + 180) % 360 + 360) % 360 - 180 },
    filter: listScope ? { id: listScope.id, kind: listScope.kind, open: state.focusOpen } : null,
    visibleLabels: visibleLabelCount,
    highlighted,
    selectedOwners: highlighted ? [...selectedOwnersForCountry(cameraOwnership, highlighted)].sort((a, b) => a - b) : [],
    canvas: { width: S, height: H, centerX: C, centerY: cy, radius: R }
  };
}
function localizedCity(){const locale=window.__FOOD_PASSPORT_LOCALE||"zh-CN";return window.foodPassportData.getCity()?.names[locale]||""}
function countryMetaForName(name){return allCountries(TAXONOMY).find(item=>item.id===name||item.name===name||(item.aliases||[]).includes(name))||null}
function localizedCategory(type,id,name,meta=null){return window.__FOOD_PASSPORT_LOCALIZE_CATEGORY?.(type,id,name,meta)||name}
function localizedCountryCuisine(meta){if(!meta)return "";const custom=localizedCategory("countryCuisines",meta.id,"__missing__",TAXONOMY.countryCuisines?.[meta.id]);if(custom!=="__missing__")return custom;const name=localizedCategory("country",meta.id,meta.name,meta),locale=window.__FOOD_PASSPORT_LOCALE||"zh-CN";return locale==="en-US"?name+" cuisine":name+(locale==="zh-CN"?"料理":"料理")}
function globeDisplayName(group){if(group.kind==="continent")return localizedCategory("continent",group.id,group.name,{names:TAXONOMY.continentNames?.[group.id]});if(group.kind==="region")return localizedCategory("region",group.id,group.name,(TAXONOMY.geographicRegions||TAXONOMY.culturalRegions||[]).find(item=>item.id===group.id));if(group.kind==="country"){const meta=countryMetaForName(group.id)||countryMetaForName(group.name);return localizedCategory("country",meta?.id||group.id,group.name,meta)}if(group.kind==="local")return localizedCategory("geography",group.id,group.geographyName||group.name,taxonomyRegions.get(group.id));return group.name}
function visibleLandAnchors(viewport, stage, level) {
  const byNode = new Map();
  if (!ownership || level === "local" || level === "region") return byNode;
  const radius = R * camera.zoom;
  const step = Math.max(16, stage.width / 27);
  for (let y = viewport.top + step / 2; y < viewport.bottom; y += step) {
    for (let x = viewport.left + step / 2; x < viewport.right; x += step) {
      const coordinate = unproject((x / stage.width * S - C) / radius,
        (cy - y / stage.height * H) / radius, camera.lat, camera.lon);
      if (!coordinate) continue;
      const country = countryAt(coordinate.lat, coordinate.lon);
      if (!country) continue;
      const id = level === "country" ? country.id : level === "region" ? country.primaryRegionId || country.regionId : country.productContinent || country.continent;
      if (!byNode.has(id)) byNode.set(id, []);
      byNode.get(id).push({ x, y });
    }
  }
  return byNode;
}

function labelLayout() {
  const stage = $("#globe-labels").getBoundingClientRect();
  const relativeBox = (node) => {
    const bounds = node.getBoundingClientRect();
    return { left: bounds.left - stage.left, right: bounds.right - stage.left,
      top: bounds.top - stage.top, bottom: bounds.bottom - stage.top };
  };
  const viewport = { left: 5, right: stage.width - 5,
    top: Math.max(5, relativeBox($(".world-label")).bottom + 8),
    bottom: Math.min(stage.height, relativeBox($(".bottom-nav")).top) - 5 };
  const blocked = [relativeBox($("#world-view"))];
  if (!$("#focus-panel").hidden) blocked.push(relativeBox($("#focus-panel")));
  return { stage, viewport, blocked };
}

function renderLabels() {
  const host = $("#globe-labels");
  const { stage, viewport, blocked } = labelLayout();
  const land = visibleLandAnchors(viewport, stage, camera.level);
  const candidates = [];

  for (const group of index().labels(camera.level, camera.countryId)) {
    const [x, y, depth] = project(group.lat, group.lon);
    const primary = { x: x / S * stage.width, y: y / H * stage.height };
    const onStage = depth > .06 && primary.x >= 0 && primary.x <= stage.width && primary.y >= 0 && primary.y <= stage.height;
    const points = land.get(group.id) || [];
    if (!onStage && !points.length) continue;
    const reference = depth > .06 ? primary : { x: stage.width / 2, y: (viewport.top + viewport.bottom) / 2 };
    const distance = (point) => Math.hypot(point.x - reference.x, point.y - reference.y);
    const anchors = points.sort((a, b) => distance(a) - distance(b));
    if (onStage) anchors.unshift(primary);

    const key = `${group.kind}:${group.id}`;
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
    button.classList.toggle("is-uncovered", group.rows.length === 0);
    button.dataset.nodeId = group.id;
    const caption = `${globeDisplayName(group)} · ${group.rows.length}`;
    if (button.textContent !== caption) {
      button.textContent = caption;
      button.title = caption;
    }
    const selected = state.focusOpen && listScope?.kind === group.kind && listScope?.id === group.id;
    button.setAttribute("aria-pressed", String(selected));
    button.hidden = false;
    candidates.push({ key, button, anchors, depth, samples: points.length });
  }

  // Read actual wrapped label sizes together, then apply positions.
  const measured = candidates.map((item) => ({ ...item, width: item.button.offsetWidth, height: item.button.offsetHeight }));
  measured.sort((a, b) => Math.max(0, b.depth) - Math.max(0, a.depth) || b.samples - a.samples);
  const active = new Set();
  for (const { key, button, anchors, width, height } of measured) {
    const position = placeGlobeLabel(anchors, width, height, viewport, blocked, 36);
    if (!position) continue;
    blocked.push(position.box);
    active.add(key);
    button.style.left = `${position.x}px`;
    button.style.top = `${position.y}px`;
    button.classList.add("is-visible");
  }
  visibleLabelCount = active.size;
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
  const drawer = $("#focus-panel");
  const mobileDrawer = !drawer.hidden && rect.width < 760;
  // Center the projection inside the exposed map when a narrow drawer is
  // open. The overlay changes the layout, while lat, lon and zoom stay put.
  const center = mobileDrawer
    ? Math.min(rect.height * .47, (drawer.getBoundingClientRect().top + $(".world-label").getBoundingClientRect().bottom) / 2 - rect.top)
    : rect.height / 2;
  const nextY = Math.round(nextH * center / rect.height);
  if (H === nextH && cy === nextY) return;
  H = nextH;
  cy = nextY;
  if (canvas.height !== H) canvas.height = H;
  updateCamera();
}
function drawExplorationLights(){if(!state.explorationAwards.length)return;const unique=explorationAnchorPoints(state.explorationAwards,TAXONOMY,D),seen=new Set();ctx.save();for(const point of unique){const key=`${point.lat.toFixed(4)}|${point.lon.toFixed(4)}`;if(seen.has(key))continue;seen.add(key);const[x,y,z]=project(point.lat,point.lon);if(z<.12)continue;const glow=ctx.createRadialGradient(x,y,0,x,y,10);glow.addColorStop(0,"rgba(255,224,132,.95)");glow.addColorStop(.28,"rgba(232,190,84,.72)");glow.addColorStop(1,"rgba(232,190,84,0)");ctx.fillStyle=glow;ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2);ctx.fill();ctx.fillStyle="#ffe49a";ctx.strokeStyle="rgba(255,246,211,.9)";ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,3.2,0,Math.PI*2);ctx.fill();ctx.stroke()}ctx.restore()}
function highlightedCountry() {
  return index().hasCoverage("country", camera.countryId) ? camera.countryId : null;
}
function draw() {
  if ($("#explore-view").hidden || document.body.classList.contains("passport-immersive")) return;
  ctx.clearRect(0, 0, S, H);
  const radius = R * camera.zoom;
  const selectedCountry = highlightedCountry();
  if (GLOBE_STYLE === "vector" && worldBoundaries) {
    drawVectorLand(selectedCountry);
    drawCountryBorders(selectedCountry);
  } else if (ownership) {
    const selected = new Set(selectedOwnersForCountry(cameraOwnership, selectedCountry));
    pixelGlobe(ctx, ownership, { width: S, height: H, centerX: C, centerY: cy, radius, zoom: camera.zoom, lat: camera.lat, lon: camera.lon, selected });
  } else {
    ctx.fillStyle = "#102b41";
    ctx.beginPath();
    ctx.arc(C, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  drawExplorationLights();
  renderLabels();
}
function schedule(){resizeCanvas();if(!raf)raf=requestAnimationFrame(()=>{raf=0;draw()})}
async function setCity(city) {
  clearDistanceForNavigation();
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

function selectGroup(group, { focusLocal = false } = {}) {
  clearDistanceForNavigation();
  state.focusOpen = true;
  state.dishFilter = null;
  state.scrollTop = 0;
  listScope = group;
  renderPanel();
  if (group.kind === "country") animateTo(countryFit(group));
  else if (group.kind === "local" && focusLocal) {
    const features = featuresFor(group.countryId);
    const bounds = projectedCountries(features, group.lat, group.lon);
    const span = bounds ? Math.max((bounds.maxX - bounds.minX) * R / S, (bounds.maxY - bounds.minY) * R / H) : 0;
    animateTo({ lat: group.lat, lon: group.lon, zoom: countryFocusZoom(span, true) });
  }
  else if (group.kind === "continent" || group.kind === "region") {
    animateTo({ lon: group.lon, lat: group.lat, zoom: group.kind === "continent" ? 1.72 : 3.15 });
  }
}

function animateTo(target, revolutions = 0) {
  stopCameraMotion();
  lastInteraction = performance.now();
  if (reduced()) {
    Object.assign(camera, target);
    updateCamera();
    resumeWorldSpin();
    return;
  }
  const from = { lon: camera.lon, lat: camera.lat, zoom: camera.zoom };
  const delta = ((target.lon - from.lon + 180) % 360 + 360) % 360 - 180 + 360 * revolutions;
  const start = performance.now();
  function step(now) {
    const progress = Math.min(1, (now - start) / 1050);
    const eased = 1 - Math.pow(1 - progress, 3);
    camera.lon = from.lon + delta * eased;
    camera.lat = from.lat + (target.lat - from.lat) * eased;
    camera.zoom = from.zoom + (target.zoom - from.zoom) * eased;
    updateCamera();
    if (progress < 1) cameraFrame = requestAnimationFrame(step);
    else {
      cameraFrame = 0;
      resumeWorldSpin();
    }
  }
  cameraFrame = requestAnimationFrame(step);
}
function showView(){const explore=state.activeTab==="explore";$("#explore-view").hidden=!explore;$("#restaurants-view").hidden=state.activeTab!=="restaurants";$("#placeholder-view").hidden=!["passport","community","mine"].includes(state.activeTab);document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("is-active",b.dataset.tab===state.activeTab));if(explore){prepareMap();renderPanel();resumeWorldSpin()}else if(state.activeTab==="restaurants")renderDirectory();else placeholder()}
function placeholder(){const names={passport:["护照","旅程记录","这里会成为你的个人美食护照。"],community:["社区","与食客分享","社区功能将在后续版本开放。"],mine:["我的","个人空间","个人设置将在后续版本开放。"]};const [title,kicker,copy]=names[state.activeTab];$("#placeholder-title").textContent=title;$("#placeholder-kicker").textContent=kicker;$("#placeholder-copy").textContent=copy}
const locale = () => window.__FOOD_PASSPORT_LOCALE || "zh-CN";
const t = (key, vars) => translate(locale(), key, vars) || key;
const dishName = (dish) => dish.names?.[locale()] || dish.label;
const restaurantArea = (row) => locale() === "zh-CN" ? row.area : row.address || row.area;
function regionName(id) {
  const region = (TAXONOMY.geographicRegions || TAXONOMY.culturalRegions)?.find((item) => item.id === id);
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
  mapStatus();
  const labels = {
    "#earth": "mapLabel", "#world-view": "worldReset", "#level-up": "levelUp", "#panel-close": "closeRegion",
    "#region-tabs": "regionFilter", "#country-tabs": "countryFilter", "#sort-tabs": "sortLabel",
    ".bottom-nav": "navigation", "#restaurants-view": "restaurants", "#detail-overlay": "details", "#detail-close": "close"
  };
  for (const [selector, key] of Object.entries(labels)) $(selector)?.setAttribute("aria-label", t(key));
  $("#world-view")?.setAttribute("title", t("worldReset"));
  const search = $('label[for="directory-query"]');
  if (search) search.textContent = t("search");
  for (const [id, key] of Object.entries({ "filter-budget": "budgetLimit", "filter-distance": "distance" })) {
    const select = $("#" + id);
    const labelText = select?.parentElement.firstChild;
    if (labelText?.nodeType === Node.TEXT_NODE) labelText.nodeValue = t(key);
  }
  renderFilterControls();
  $("#filter-budget").options[0].textContent = t("anyBudget");
  for (const option of $("#filter-distance").options) option.textContent = option.value ? t("withinKm", { km: option.value }) : t("anyDistance");
}

function restaurantButton(row, directory = false){
  if (directory) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "feed-card";
    card.dataset.restaurantId = row.id || "";
    const budget = verifiedPrice(row) ? `<p>${esc(formatPrice(row, locale()))}</p>` : "";
    const distance = distanceKm(state.userLocation, row);
    const distanceInfo = state.userLocation && (state.directoryDistance || state.sort === "recent")
      ? `<p>${esc(Number.isFinite(distance) ? t("approximateDistance", { km: distance.toLocaleString(locale(), { maximumFractionDigits: 1 }) }) : t("distanceUnknown"))}</p>` : "";
    card.innerHTML = `<span class="feed-art">${esc(row.emoji || "🍽️")}</span><span><h2>${esc(row.branch_name || row.name)}</h2>
      <p>${esc(row.flag)} ${esc(restaurantCuisine(row))} · ${esc(restaurantArea(row))}</p>${budget}${distanceInfo}</span><span class="feed-arrow">›</span>`;
    card.onclick = () => openDetail(row);
    return card;
  }
  const b = document.createElement("button");
  b.className = "restaurant-row";
  b.type = "button";
  const meta = row.memorial ? t("memorialStatus") : [restaurantCuisine(row), restaurantArea(row),
    verifiedPrice(row) ? formatPrice(row, locale()) : null].filter(Boolean).join(" · ");
  b.innerHTML = `<span class="restaurant-thumb">${esc(row.emoji || "🍽️")}</span><span><strong>${esc(row.name)}</strong><small>${esc(meta)}</small></span>
    <span class="row-action">${esc(t("details"))} ›</span>`;
  b.onclick = () => openDetail(row);
  return b;
}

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

function listRegions(){
  const nodes = index().entities("region");
  const covered = new Set(nodes.flatMap(node => node.rows.map(row => row.id)));
  const unassigned = restaurantsForCity(currentData(), state.city).filter(row => !covered.has(row.id));
  if (unassigned.length) nodes.push({ name: ({"zh-CN":"地区待确认","ja-JP":"地域確認待ち","en-US":"Region unassigned"})[locale()], rows: unassigned });
  return nodes.map(node => {
    const countries = new Map();
    for (const row of node.rows) {
      if (!countries.has(row.cuisine)) countries.set(row.cuisine, new Map());
      countries.get(row.cuisine).set(row.id, row);
    }
    return { name: node.id ? globeDisplayName(node) : node.name, countries: [...countries].map(([country, rows]) => ({country, restaurants: [...rows.values()]})) };
  });
}
let detailScrollFrame = 0;
function openDetail(row,{random=false}={}){state.detail={...row};window.__FOOD_ACTIVE_RESTAURANT=state.detail;state.randomMode=random;renderDetail(row,{preserveScroll:false});const overlay=$("#detail-overlay");overlay.hidden=false;overlay.scrollTop=0;history.pushState({foodPassportDetail:true},"","#restaurant-detail");$("#detail-close").focus({preventScroll:true})}
function renderDetail(row,{preserveScroll=true}={}){const overlay=$("#detail-overlay");const previousScroll=preserveScroll&&overlay&&!overlay.hidden?overlay.scrollTop:0;$("#detail-content").innerHTML=detailMarkup(row,state.randomMode);const reroll=$("#detail-reroll");if(reroll)reroll.addEventListener("click",rerollRandomRestaurant);$("#detail-correction")?.addEventListener("click",()=>openReviewDialog("correction", row));$("#detail-merchant")?.addEventListener("click",()=>openReviewDialog("merchant", row));if(overlay&&!overlay.hidden&&previousScroll>0){cancelAnimationFrame(detailScrollFrame);overlay.scrollTop=previousScroll;detailScrollFrame=requestAnimationFrame(()=>{detailScrollFrame=0;if(!overlay.hidden)overlay.scrollTop=Math.min(previousScroll,Math.max(0,overlay.scrollHeight-overlay.clientHeight));});}}
function rerollRandomRestaurant(){const chosen=chooseRandomRestaurant(state.randomPool,state.lastRandomRestaurant);if(!chosen)return;state.lastRandomRestaurant=chosen.id||chosen.name;state.detail={...chosen};window.__FOOD_ACTIVE_RESTAURANT=state.detail;renderDetail(chosen,{preserveScroll:false});$("#detail-overlay").scrollTop=0}
function detailMarkup(row, randomMode = false) {
  const language = locale();
  const { facts, venues, description, primary, sources } = restaurantDetails(row, language, state.userLocation);
  const link = (href, label) => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)} <span aria-hidden="true">↗</span></a>`;
  const title = localizedRestaurantField(row, "name", language);
  const localizedNote = value => typeof value === "string" ? value : value?.[language] || value?.["en-US"] || value?.["zh-CN"] || "";
  const evidenceMarkup = (label, item, scope = "") => `<li><strong>${esc(label)}</strong>${scope ? `<p>${esc(t("scope." + scope))}</p>` : ""}<p>${esc(localizedNote(item.notes))}</p>${scope ? `<p>${esc(localizedNote(item.cross_contact) || t("crossContactUnknown"))}</p>` : ""}<small>${esc(item.checked_on)} · ${item.sources.map(source => link(source.url, source.name)).join(" · ")}</small></li>`;
  const dietEvidence = DIETARY_KEYS.flatMap(key => { const item = verifiedDiet(row, key); return item ? [evidenceMarkup(t("dietary."+key), item, item.scope)] : []; });
  const methodEvidence = verifiedMethods(row).map(item => evidenceMarkup(t("method."+item.method) + " · " + item.dish_ids.map(id => { const dish = row.verified_menu_items.find(value => value.id === id); return dish.menu_item || dish.label; }).join(" · "), item));
  const price = verifiedPrice(row);
  return `<div class="detail-hero" aria-hidden="true">${esc(row.emoji || "🍽️")}</div>
    <h1 class="detail-title">${esc(title)}</h1><p class="detail-subtitle">${esc(row.flag)} ${esc(restaurantCuisine(row))}</p>
    ${venues.length ? `<p class="detail-venue" aria-label="${esc(t("venueServices"))}"><span aria-hidden="true">◆</span> ${esc(venues.join(" · "))}</p>` : ""}
    ${randomMode ? `<button id="detail-reroll" class="detail-reroll" type="button" ${state.randomPool.length > 1 ? "" : `disabled aria-label="${esc(t("onlyRestaurant"))}"`}>${esc(t("anotherRestaurant"))}</button>` : ""}
    ${row.memorial ? `<p class="record-status detail-status">${esc(t("memorialStatus"))}</p>` : ""}
    ${description ? `<section class="detail-section"><h2>${esc(t("aboutCuisine"))}</h2><p>${esc(description)}</p></section>` : ""}
    ${facts.length ? `<dl class="detail-facts">${facts.map(([label, value]) => `<div><dt>${esc(t(label))}</dt><dd>${esc(Array.isArray(value) ? value.join(" · ") : value)}</dd></div>`).join("")}</dl>` : ""}
    ${price ? `<p class="filter-help">${esc(t("period."+price.period))} · ${esc(localizedNote(price.notes))} · ${esc(price.checked_on)} · ${price.sources.map(source => link(source.url, source.name)).join(" · ")}</p>` : ""}
    ${dietEvidence.length ? `<section class="detail-section"><h2>${esc(t("dietaryInformation"))}</h2><ul class="attribute-evidence">${dietEvidence.join("")}</ul></section>` : ""}
    ${methodEvidence.length ? `<section class="detail-section"><h2>${esc(t("cookingMethods"))}</h2><ul class="attribute-evidence">${methodEvidence.join("")}</ul></section>` : ""}
    ${primary.length ? `<div class="detail-links">${primary.map(([label, href]) => link(href, t(label))).join("")}</div>` : ""}
    <div class="detail-review-actions"><button type="button" class="v02-secondary" id="detail-correction">${esc(t("reviewCorrection"))}</button><button type="button" class="v02-secondary" id="detail-merchant">${esc(t("reviewMerchant"))}</button></div>
    <details class="detail-sources"><summary>${esc(t("aboutSources"))}</summary><p>${esc(t("verifyAtVenue"))}</p>
    ${sources.length ? `<ul>${sources.map((url) => `<li>${link(url.href, url.hostname.replace(/^www\./, ""))}</li>`).join("")}</ul>` : ""}</details>`;
}
function restoreExploreState(){if(state.activeTab==="explore"){renderPanel();$("#panel-content").scrollTop=state.scrollTop;resumeWorldSpin()}schedule()}
function closeDetail(fromPop=false){if($("#detail-overlay").hidden)return;$("#detail-overlay").hidden=true;state.detail=null;window.__FOOD_ACTIVE_RESTAURANT=null;state.randomMode=false;state.randomPool=[];if(!fromPop&&history.state?.foodPassportDetail)history.back();if(state.activeTab==="explore")restoreExploreState();else if(state.activeTab==="restaurants")$("#all-restaurants").focus?.({preventScroll:true});$("#earth").focus({preventScroll:true})}
function setTab(tab){if(state.detail){$("#detail-overlay").hidden=true;state.detail=null;window.__FOOD_ACTIVE_RESTAURANT=null;if(history.state?.foodPassportDetail)history.back()}if(tab!=="explore")stopCameraMotion();state.activeTab=tab;showView()}
function canSpin() {
  return Boolean(ownership) && !document.hidden && !$("#explore-view").hidden &&
    !document.body.classList.contains("passport-immersive") &&
    camera.level === "world" && !state.detail && !pointers.size && !cameraFrame && !motionFrame && !reduced();
}
function animate() {
  spinFrame = 0;
  if (!canSpin()) return;
  if (performance.now() - lastInteraction > 1200) {
    camera.lon = (camera.lon + .035) % 360;
    schedule();
  }
  resumeWorldSpin();
}
function resumeWorldSpin() {
  if (!spinFrame && canSpin()) spinFrame = requestAnimationFrame(animate);
}
function stopCameraMotion() {
  cancelAnimationFrame(cameraFrame);
  cancelAnimationFrame(motionFrame);
  cancelAnimationFrame(spinFrame);
  cameraFrame = motionFrame = spinFrame = 0;
}
function pointerMidpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
function coordinateAt({ x, y }) {
  const rect = canvas.getBoundingClientRect();
  const scale = R * camera.zoom;
  return unproject(((x - rect.left) / rect.width * S - C) / scale,
    (cy - (y - rect.top) / rect.height * H) / scale, camera.lat, camera.lon);
}
function retainAnchor(anchor, point) {
  if (!anchor) return;
  for (let i = 0; i < 2; i++) {
    const current = coordinateAt(point);
    if (!current) break;
    camera.lat = Math.max(-79, Math.min(79, camera.lat + anchor.lat - current.lat));
    camera.lon += (anchor.lon - current.lon + 540) % 360 - 180;
  }
}
function cancelCanvasPick() {
  if (canvasPickTimer) clearTimeout(canvasPickTimer);
  canvasPickTimer = 0;
}
function pickCountryAtPoint(x, y) {
  if (camera.level !== "country") return;
  const coordinate = coordinateAt({ x, y });
  if (!coordinate) return;
  const country = countryAt(coordinate.lat, coordinate.lon);
  if (!country) return;
  const node = index().entities("country").find((item) => item.id === country.id);
  if (node) selectGroup(node);
}
function pointerDown(e) {
  const fromLabel = e.target.closest(".globe-label");
  if (e.target !== canvas && !fromLabel) return;
  cancelCanvasPick();
  stopCameraMotion();
  if (!fromLabel) canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  lastInteraction = performance.now();
  if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, lon: camera.lon, lat: camera.lat, moved: false, fromLabel, lastX: e.clientX, lastY: e.clientY, lastTime: performance.now(), vLon: 0, vLat: 0 };
  if (pointers.size === 2) {
    const [a, b] = pointers.values();
    for (const id of pointers.keys()) canvas.setPointerCapture(id);
    pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: camera.zoom, anchor: coordinateAt(pointerMidpoint(a, b)) };
    drag = null;
  }
}
function pointerMove(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  lastInteraction = performance.now();
  if (pointers.size === 2 && pinch) {
    const [a, b] = pointers.values();
    camera.zoom = Math.max(.8, Math.min(MAX_ZOOM, pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.distance)));
    retainAnchor(pinch.anchor, pointerMidpoint(a, b));
    updateCamera();
    return;
  }
  if (!drag || pointers.size !== 1) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) > 5) {
    drag.moved = true;
    cancelCanvasPick();
    lastCanvasTap = null;
    canvas.setPointerCapture(e.pointerId);
  }
  if (!drag.moved) return;
  const now = performance.now();
  const dt = Math.max(8, Math.min(64, now - drag.lastTime));
  const xScale = 185 / Math.max(1, canvas.clientWidth) / camera.zoom;
  const yScale = 150 / Math.max(1, canvas.clientHeight) / camera.zoom;
  drag.vLon = -(e.clientX - drag.lastX) * xScale / dt;
  drag.vLat = (e.clientY - drag.lastY) * yScale / dt;
  drag.lastX = e.clientX;
  drag.lastY = e.clientY;
  drag.lastTime = now;
  camera.lon = drag.lon - dx * xScale;
  camera.lat = Math.max(-75, Math.min(75, drag.lat + dy * yScale));
  updateCamera();
}

function startInertia(vLon, vLat) {
  if (reduced() || Math.hypot(vLon, vLat) < .012) return;
  let previous = performance.now();
  function coast(now) {
    const dt = Math.max(0, Math.min(50, now - previous));
    previous = now;
    camera.lon += vLon * dt;
    camera.lat = Math.max(-75, Math.min(75, camera.lat + vLat * dt));
    const friction = Math.pow(.91, dt / 16);
    vLon *= friction;
    vLat *= friction;
    updateCamera();
    if (Math.hypot(vLon, vLat) > .004) motionFrame = requestAnimationFrame(coast);
    else {
      motionFrame = 0;
      resumeWorldSpin();
    }
  }
  motionFrame = requestAnimationFrame(coast);
}

function pointerEnd(e) {
  if (!pointers.has(e.pointerId)) return;
  const released = drag;
  pointers.delete(e.pointerId);
  if (!pointers.size) {
    drag = pinch = null;
    if (released?.moved && performance.now() - released.lastTime < 100) startInertia(released.vLon, released.vLat);
    else if (released && !released.moved && !released.fromLabel) {
      const now = performance.now();
      const rect = canvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width, ny = (e.clientY - rect.top) / rect.height;
      if (lastCanvasTap && now - lastCanvasTap.time < 360 && Math.hypot(e.clientX - lastCanvasTap.x, e.clientY - lastCanvasTap.y) < 44) {
        cancelCanvasPick();
        lastCanvasTap = null;
        const center = Math.hypot((nx - .5) * 2, (ny - .5) * 2) < .56;
        const target = doubleTapZoomTarget(camera.zoom, center);
        if (Math.abs(target - camera.zoom) > .02) animateTo({ lon: camera.lon, lat: camera.lat, zoom: target });
      } else {
        cancelCanvasPick();
        const tap = { x: e.clientX, y: e.clientY, time: now };
        lastCanvasTap = tap;
        if (camera.level === "country") {
          canvasPickTimer = setTimeout(() => {
            canvasPickTimer = 0;
            if (lastCanvasTap !== tap) return;
            lastCanvasTap = null;
            pickCountryAtPoint(tap.x, tap.y);
          }, 360);
        }
      }
    }
    resumeWorldSpin();
  } else if (pointers.size === 1) {
    pinch = null;
    const [point] = pointers.values();
    drag = { x: point.x, y: point.y, lon: camera.lon, lat: camera.lat, moved: true,
      lastX: point.x, lastY: point.y, lastTime: performance.now(), vLon: 0, vLat: 0 };
  }
}

function cancelGesture(e) {
  if (!pointers.has(e.pointerId)) return;
  if (e.type === "lostpointercapture" && canvas.hasPointerCapture(e.pointerId)) return;
  cancelCanvasPick();
  pointers.clear();
  drag = pinch = lastCanvasTap = null;
  stopCameraMotion();
  lastInteraction = performance.now();
  resumeWorldSpin();
}

function wheel(e) {
  if (e.target !== canvas && !e.target.closest(".globe-label")) return;
  e.preventDefault();
  cancelCanvasPick();
  lastCanvasTap = null;
  stopCameraMotion();
  camera.zoom = Math.max(.8, Math.min(MAX_ZOOM, camera.zoom * Math.exp(Math.max(-.25, Math.min(.25, -e.deltaY * .0018)))));
  lastInteraction = performance.now();
  updateCamera();
  resumeWorldSpin();
}
$("#city-select").addEventListener("change",e=>setCity(e.target.value));$("#locate-button").addEventListener("click",locate);$("#world-view").addEventListener("click",resetWorld);$("#level-up").addEventListener("click",navigateUp);$("#detail-close").addEventListener("click",()=>closeDetail());$("#detail-overlay").addEventListener("click",e=>{if(e.target===$("#detail-overlay"))closeDetail()});
const globeStage = $(".globe-stage");
globeStage.addEventListener("pointerdown", pointerDown);
globeStage.addEventListener("pointermove", pointerMove);
globeStage.addEventListener("pointerup", pointerEnd);
globeStage.addEventListener("pointercancel", cancelGesture);
globeStage.addEventListener("lostpointercapture", cancelGesture);
globeStage.addEventListener("wheel", wheel, { passive: false });window.addEventListener("resize",schedule);window.addEventListener("orientationchange",schedule);if ("ResizeObserver" in window) {
  const observeLayout = new ResizeObserver(schedule);
  for (const node of [globeStage, $(".world-label"), $("#focus-panel")]) observeLayout.observe(node);
} else window.addEventListener("resize", resizeCanvas);resizeCanvas();document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopCameraMotion();
  else resumeWorldSpin();
});window.addEventListener("popstate",()=>{if(!$("#detail-overlay").hidden)closeDetail(true)});
$("#panel-content").addEventListener("scroll",e=>{state.scrollTop=e.currentTarget.scrollTop},{passive:true});
showView();
schedule();
resumeWorldSpin();

function renderLocalShortcuts(host, countryId, expanded) {
  const locals = index().labels("local", countryId);
  if (!locals.length) return;
  const shortcuts = document.createElement("details");
  shortcuts.id = "focus-local-shortcuts";
  shortcuts.open = expanded;
  const heading = document.createElement("summary");
  heading.textContent = t("localShortcuts");
  const list = document.createElement("ul");
  for (const group of locals) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.localShortcut = group.id;
    button.textContent = `${globeDisplayName(group)} · ${group.rows.length}`;
    button.onclick = () => selectGroup(group, { focusLocal: true });
    item.append(button);
    list.append(item);
  }
  shortcuts.append(heading, list);
  host.append(shortcuts);
}

function renderPanel(){
  const panel = $("#focus-panel"), open = state.focusOpen && !!listScope;
  panel.hidden = !open;
  $(".explore-view").classList.toggle("has-focus", open);
  if (!open) { schedule(); return; }
  crumbs();
  const scope = listScope;
  const local = scope.kind === "local" ? taxonomyRegions.get(scope.id) : null;
  const country = scope.kind === "country" ? countryMetaForName(scope.id) : null;
  const profile = local || country || (TAXONOMY.geographicRegions || TAXONOMY.culturalRegions)?.find((region) => region.id === scope.id);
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
  const content = $("#panel-content"), old = state.scrollTop;
  const wasExpanded = Boolean($("#focus-local-shortcuts")?.open);
  content.replaceChildren();
  if (scope.kind === "continent") {
    const regions = document.createElement("div");
    regions.className = "region-shortcuts";
    for (const region of index().entities("region", { continent: scope.id })) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "v02-quiet";
      button.textContent = `${globeDisplayName(region)} · ${region.rows.length}`;
      button.onclick = () => selectGroup(region);
      regions.append(button);
    }
    content.append(regions);
  }
  if (country) renderLocalShortcuts(content, country.id, wasExpanded);
  if(selectedDish){renderRestaurantGroups(content,sortRestaurants(matchingRows,"recommended"));if(!matchingRows.length)content.innerHTML=`<div class="empty-state">${esc(t("emptyDish"))}</div>`}
  else{
    const found=visibleRows;
    if(!found.length){
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = t("emptyScope");
      content.append(empty);
      const recommend = document.createElement("button");
      recommend.type = "button";
      recommend.className = "v02-secondary";
      recommend.textContent = ({"zh-CN":"推荐相关餐厅","ja-JP":"レストランを推薦","en-US":"Suggest a restaurant"})[locale()];
      recommend.onclick = () => window.__FOOD_PASSPORT_OPEN_ABOUT?.();
      content.append(recommend);
    }
    else renderRestaurantGroups(content,sortRestaurants(found,"recommended"));
    if (scope.kind === "country") {
      for (const memorial of flattenRestaurants(D).filter((row) => row.memorial && row.country_id === scope.id)) {
        const button = restaurantButton(memorial);
        button.classList.add("memorial-row");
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
  const addChip=(host,label,selected,onClick)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.classList.toggle("is-selected",selected);b.setAttribute("aria-pressed",String(selected));b.onclick=onClick;host.append(b);if(selected)requestAnimationFrame(()=>{if(host.scrollWidth<=host.clientWidth+1)return;const left=Math.max(0,Math.min(host.scrollWidth-host.clientWidth,b.offsetLeft-(host.clientWidth-b.offsetWidth)/2));host.scrollTo({left,behavior:reduced()?"auto":"smooth"});});};
  if (!allRows.length) {
    state.directoryCounts = { total: 0, verified: 0, shown: 0, brands: 0 };
    countryTabs.hidden = true;
    feed.innerHTML = `<div class="empty-state">${esc(t("emptyScope"))}</div>`;
    state.directoryRows = [];
    return;
  }
  addChip(regionTabs,t("all"),!selectedRegion,()=>{clearDistanceForNavigation();state.regionTab="全部区域";state.countryTab=null;renderDirectory()});
  for(const group of groups)addChip(regionTabs,regionName(group.name),group===selectedRegion,()=>{clearDistanceForNavigation();state.regionTab=group.name;state.countryTab=null;renderDirectory()});
  countryTabs.hidden=!selectedRegion;if(selectedRegion){addChip(countryTabs,t("all"),!country,()=>{clearDistanceForNavigation();state.countryTab=null;renderDirectory()});for(const item of countries)addChip(countryTabs,countryName(item.country),item===country,()=>{clearDistanceForNavigation();state.countryTab=item.country;renderDirectory()})}
  const countryId = country && countryMetaForName(country.country)?.id;
  let geo = selectedRegion ? index().rowsFor("region", selectedRegion.name) : eligibleRows;
  if (countryId) geo = index().rowsFor("country", countryId);
  else if (country) geo = geo.filter((row) => row.cuisine === country.country);
  let filtered = geo;
  const search = directorySearchResults(filtered, state.directoryQuery, TAXONOMY);
  filtered = search.rows;
  const note = $("#directory-search-status");
  note.hidden = !search.suggestions;
  note.textContent = search.suggestions ? t("searchSuggestions") : "";
  $("#directory-random").disabled = search.suggestions;
  const sortHost=$("#sort-tabs");sortHost.replaceChildren();countryTabs.style.top="40px";sortHost.style.top=(selectedRegion?40:0)+"px";
  const sortNames = { recommended: "Recommended", recent: "Recent", rating: "Rating", price: "Price" };
  for (const [id, label] of Object.entries(sortNames)) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = t("sort" + label);
    button.classList.toggle("is-selected", state.sort === id);
    button.disabled = id === "rating";
    if (button.disabled) button.title = t(id === "recent" ? "sortRecentHint" : id === "newest" ? "sortNewestHint" : "sortUnavailable");
    button.onclick = async () => { const action=++state.spatialAction; if (id === "recent" && !state.userLocation && !(await locate())) return; if(action!==state.spatialAction)return; state.sort = id; renderDirectory(); };
    sortHost.append(button);
  }
  const distanceNote = state.userLocation && (state.directoryDistance || state.sort === "recent")
    ? t("nearbyCoverage", { available: geo.filter(row => Number.isFinite(distanceKm(state.userLocation, row))).length, total: geo.length }) : "";
  $("#sort-note").textContent = [t("sortRule" + sortNames[state.sort]), distanceNote].filter(Boolean).join(" ");
  const verified = allRows.filter(row => row.operating_status === "confirmed_open").length;
  const ordered=sortRestaurants(filtered,state.sort,{userLocation:state.userLocation});
  const brands = groupRestaurantsByBrand(ordered).length;
  const shown = ordered.length;
  state.directoryCounts = { total: allRows.length, verified, shown, brands };
  state.directoryRows = search.suggestions ? [] : ordered;
  renderRestaurantGroups(feed, ordered, { directory: true, groups: groupRestaurantsByBrand(ordered) });
  if(!ordered.length)feed.innerHTML='<div class="empty-state">'+esc(t(state.userLocation && state.directoryDistance && !geo.some(row => Number.isFinite(distanceKm(state.userLocation, row))) ? "locationDataPending" : state.directoryQuery.trim() ? "emptySearch" : state.dietarySelections.length || state.methodSelections.length ? "noDietResults" : "emptyDirectory"))+'</div>';
  if(state.randomRestaurant){const picked=feed.querySelector(`[data-restaurant-id="${CSS.escape(state.randomRestaurant)}"]`);if(picked){picked.classList.add("is-random-picked");state.randomRestaurant=null}}
}
function closeFocusPanel(){if(!state.focusOpen)return;cancelCanvasPick();lastCanvasTap=null;state.focusOpen=false;state.dishFilter=null;$(".explore-view").classList.remove("has-focus");$("#focus-panel").hidden=true;schedule()}
function swipeDownStart(e,kind){const target=e.target;if(target.closest("button,a,input,select,textarea,summary"))return;if(kind==="panel"&&!(target.closest(".panel-head")||($("#panel-content").scrollTop<=0&&target.closest("#panel-content"))))return;if(kind==="detail"&&($("#detail-overlay").scrollTop>0||e.clientY-e.currentTarget.getBoundingClientRect().top>78))return;e.currentTarget.setPointerCapture?.(e.pointerId);const host=kind==="panel"?$("#focus-panel"):$("#detail-overlay");host._swipe={y:e.clientY,x:e.clientX,kind};host.classList.add("is-swipe-active")}
function swipeDownMove(e){const host=e.currentTarget.closest("#focus-panel")||$("#detail-overlay"),drag=host._swipe;if(!drag)return;const dy=e.clientY-drag.y,dx=e.clientX-drag.x;if(dy<0||Math.abs(dx)>Math.abs(dy)){host.style.removeProperty("--swipe-y");return}host.style.setProperty("--swipe-y",Math.min(dy,180)+"px")}
function swipeDownEnd(e){const host=e.currentTarget.closest("#focus-panel")||$("#detail-overlay"),drag=host._swipe;if(!drag)return;const dy=e.clientY-drag.y,dx=e.clientX-drag.x;host._swipe=null;host.classList.remove("is-swipe-active");host.style.removeProperty("--swipe-y");if(e.type==="pointerup"&&dy>=80&&Math.abs(dx)<Math.abs(dy)){if(drag.kind==="panel")closeFocusPanel();else closeDetail()}}
$(".panel-head").addEventListener("pointerdown",e=>swipeDownStart(e,"panel"));$(".panel-head").addEventListener("pointermove",swipeDownMove);$(".panel-head").addEventListener("pointerup",swipeDownEnd);$(".panel-head").addEventListener("pointercancel",swipeDownEnd);$("#panel-content").addEventListener("pointerdown",e=>swipeDownStart(e,"panel"));$("#panel-content").addEventListener("pointermove",swipeDownMove);$("#panel-content").addEventListener("pointerup",swipeDownEnd);$("#panel-content").addEventListener("pointercancel",swipeDownEnd);$("#detail-overlay").addEventListener("pointerdown",e=>swipeDownStart(e,"detail"));$("#detail-overlay").addEventListener("pointermove",swipeDownMove);$("#detail-overlay").addEventListener("pointerup",swipeDownEnd);$("#detail-overlay").addEventListener("pointercancel",swipeDownEnd);
function resetWorld({ revolutions = 0 } = {}) {
  cancelCanvasPick();
  lastCanvasTap = null;
  state.focusOpen = false;
  state.dishFilter = null;
  listScope = null;
  animateTo({ lon: 78, lat: 20, zoom: 1 }, revolutions);
  renderPanel();
}
function navigateUp() {
  stopCameraMotion();
  if (camera.level === "local") camera.zoom = GLOBE_STOPS.local.exit - .1;
  else if (camera.level === "country") camera.zoom = GLOBE_STOPS.country.exit - .1;
  else { resetWorld(); return; }
  updateCamera();
  resumeWorldSpin();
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
let locationStorage;
try { locationStorage = localStorage; } catch { /* Restricted storage is supported. */ }
const locationController = createLocationController({ geolocation: navigator.geolocation, permissions: navigator.permissions, storage: locationStorage,
  onChange({ status, location }) {
    state.locationStatus = status;
    if (location) state.userLocation = location;
    else if(status !== "requesting") { state.userLocation=null;state.directoryDistance="";$("#filter-distance").value="";if(state.sort==="recent")state.sort="recommended"; }
    renderFilterControls(); catalogIndex = null;
    if (state.activeTab === "restaurants") renderDirectory();
    if (state.detail) renderDetail(state.detail);
  }
});
async function locate(options = {}) {
  const location = await locationController.request(options);
  if (!location && !options.automatic) toast(t("location." + state.locationStatus));
  return location;
}
setTimeout(() => { void locate({ automatic: true }); }, 0);
async function refreshCanonicalDirectory(){
  if (!(await window.foodPassportData.refresh())) throw new Error("manifest refresh failed");
}
async function resetAndRefresh() {
  if (state.detail) closeDetail();
  resetWorld({ revolutions: 1 });
  toast(t("refreshingCatalog"));
  try {
    await refreshCanonicalDirectory();
    toast(t("catalogRefreshed"));
  } catch {
    toast(t("catalogRefreshFailed"));
  }
}
for (const button of document.querySelectorAll(".nav-item")) {
  button.addEventListener("click", (event) => {
    const tab = button.dataset.tab;
    const exploreTap = tab === "explore" && (event.detail > 0 || event.pointerType);
    const now = performance.now();
    const previous = lastExploreTap;
    lastExploreTap = exploreTap ? { time: now, x: event.clientX, y: event.clientY } : null;
    setTab(tab);
    if (exploreTap && previous && now - previous.time < 360 &&
        Math.hypot(event.clientX - previous.x, event.clientY - previous.y) <= 28) {
      lastExploreTap = null;
      void resetAndRefresh();
    }
  });
}
$("#panel-close").addEventListener("click",closeFocusPanel);
$("#directory-query").addEventListener("input",e=>{state.directoryQuery=e.target.value;state.randomRestaurant=null;renderDirectory()});
$("#filter-budget").addEventListener("change",e=>{state.directoryBudget=e.target.value;filtersChanged()});
$("#filter-distance").addEventListener("change",async e=>{const value=e.target.value,action=++state.spatialAction; if(value && !state.userLocation && !(await locate())) {e.target.value="";return}if(action!==state.spatialAction)return;state.directoryDistance=value;filtersChanged()});
$("#diet-clear").onclick=()=>{state.legacyHalalWhole=false;state.dietarySelections=[];filtersChanged()};
$("#method-clear").onclick=()=>{state.methodSelections=[];filtersChanged()};
$("#filters-reset").onclick=()=>{state.spatialAction++;state.legacyHalalWhole=false;state.dietarySelections=[];state.methodSelections=[];state.directoryBudget="";state.directoryDistance="";$("#filter-budget").value="";$("#filter-distance").value="";filtersChanged()};
$("#location-retry").onclick=()=>locate();
  $("#directory-random").addEventListener("click",()=>{const pool=state.directoryRows,chosen=chooseRandomRestaurant(pool,state.lastRandomRestaurant);if(!chosen){toast(t("noRandom"));return}state.lastRandomRestaurant=chosen.id||chosen.name;state.randomPool=[...pool];openDetail(chosen,{random:true})});
let appliedExploreLocale = null;
window.foodPassportExplore=Object.freeze({globeDiagnostics,setDietaryFilters(preferences={}){if(!state.filtersTouched){state.legacyHalalWhole=preferences.halal===true;state.dietaryFilters={halal:preferences.halal===true,vegetarian:preferences.vegetarian===true};state.dietarySelections=[...(preferences.halal?["halal_friendly"]:[]),...(preferences.vegetarian?["vegetarian_options"]:[])];renderFilterControls()}catalogIndex=null;renderPanel();if(state.activeTab==="restaurants")renderDirectory();updateCamera();return {...state.dietaryFilters}},getDietaryFilters(){return {...state.dietaryFilters}},getDirectoryCounts(){return {...state.directoryCounts}},locate(){locate()},resetGlobe(){resetWorld()},pickCountryAt(lat,lon){const country=countryAt(lat,lon);return country?country.id:null},cancelGlobeMotion(){lastExploreTap=null;stopCameraMotion()},getCurrentCity(){return state.city},setLocale(){const nextLocale=locale();const localeChanged=appliedExploreLocale!==nextLocale;appliedExploreLocale=nextLocale;localizeControls();renderPanel();if(state.activeTab==="restaurants")renderDirectory();if(state.detail&&localeChanged)renderDetail(state.detail);schedule();return true},showDataWarning(){toast("餐厅目录读取失败；当前显示最近一次可用数据")},setExplorationAwards(awards=[]){state.explorationAwards=Array.isArray(awards)?awards.filter(a=>a&&["country","cuisine-region"].includes(a.type)):[];schedule();return state.explorationAwards.length}});
