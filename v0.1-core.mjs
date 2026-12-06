Attempting to perform the InitializeDefaultDrives operation on the 'FileSystem' provider failed.
export const SUPPORTED_CITY = "东京";
export const METRO_PREFECTURE_IDS = Object.freeze({ "东京": "jp-13", "东京都": "jp-13", Tokyo: "jp-13", "神奈川": "jp-14", "神奈川县": "jp-14", "埼玉": "jp-11", "埼玉县": "jp-11", "千叶": "jp-12", "千叶县": "jp-12" });
export let REGION_ORDER = [];
let taxonomyByName = new Map();
let taxonomyById = new Map();
let taxonomyRegionNames = new Map();
export function configureTaxonomy(taxonomy = {}) {
  taxonomyByName = new Map((taxonomy.countries || []).flatMap((c) => [[c.name, c], ...(c.aliases || []).map((alias) => [alias, c])]));
  taxonomyById = new Map((taxonomy.countries || []).map((country) => [country.id, country]));
  taxonomyRegionNames = new Map((taxonomy.culturalRegions || []).map((r) => [r.id, r.name]));
  REGION_ORDER = [...(taxonomy.culturalRegions || [])].sort((a,b)=>(a.order ?? 0)-(b.order ?? 0)).map((r) => r.name);
  return taxonomy;
}
export function compareRegions(a, b) {
  const order = new Map(REGION_ORDER.map((name, index) => [name, index]));
  return (order.get(a) ?? REGION_ORDER.length) - (order.get(b) ?? REGION_ORDER.length) || a.localeCompare(b, "zh-CN");
}
export function regionForCountry(country, _continent = "", taxonomy = null) {
  const config = taxonomy ? new Map((taxonomy.countries || []).flatMap((c) => [[c.name, c], ...(c.aliases || []).map((alias) => [alias, c])])) : taxonomyByName;
  const row = config.get(country);
  const regionId = row?.primaryRegionId || row?.regionId;
  if (regionId) return taxonomy ? taxonomyRegionNames.get(regionId) || regionId : taxonomyRegionNames.get(regionId) || row.regionName || regionId;
  return "待核查";
}
export function flattenRestaurants(data) {
  return data.flatMap((cuisine) => cuisine.restaurants.map((restaurant, index) => {
    const countryId = cuisine.country_id || cuisine.cuisine_country_ids?.[0] || restaurant.country_id;
    const country = taxonomyById.get(countryId);
    return {
      ...restaurant, city_id: restaurant.city_id || restaurant.cityId || cuisine.city_id || cuisine.cityId || null,
      cuisine: cuisine.country, continent: cuisine.product_continent || cuisine.continent,
      product_continent: cuisine.product_continent || cuisine.continent,
      product_region_id: cuisine.product_region_id || cuisine.region_id || country?.primaryRegionId || "",
      m49_geography: cuisine.geographic_affiliations || (country?.m49 ? [country.m49] : []),
      region: cuisine.region_name || regionForCountry(cuisine.country, cuisine.continent), region_id: cuisine.product_region_id || cuisine.region_id || "",
      flag: cuisine.flag, emoji: cuisine.emoji, cuisineDescription: cuisine.description, cuisineIndex: index, cuisineLat: cuisine.lat, cuisineLon: cuisine.lon,
    };
  }));
}
export function groupByContinent(data) {
  const groups = new Map();
  for (const cuisine of data) { const name = cuisine.product_continent || cuisine.continent; if (!groups.has(name)) groups.set(name, []); groups.get(name).push(cuisine); }
  return [...groups.entries()].map(([name, cuisines]) => ({ name, cuisines, ...centroid(cuisines) }));
}
export function centroid(items) {
  const located = items.filter((item) => Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lon)) && !(Number(item.lat) === 0 && Number(item.lon) === 0));
  if (!located.length) return { lat: 0, lon: 0 };
  let x=0,y=0,z=0;
  for (const item of located) { const lat=Number(item.lat)*Math.PI/180,lon=Number(item.lon)*Math.PI/180; x+=Math.cos(lat)*Math.cos(lon); y+=Math.cos(lat)*Math.sin(lon); z+=Math.sin(lat); }
  x/=located.length;y/=located.length;z/=located.length;
  return { lat:Math.atan2(z,Math.hypot(x,y))*180/Math.PI,lon:Math.atan2(y,x)*180/Math.PI };
}
export function parseFlavors(description = "") { return description.split(/[、，,/·]+/).map((x)=>x.trim()).filter(Boolean); }
export function allRestaurantsForCity(data, city) {
  const stableCityId = String(city || "").trim().toLowerCase();
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(stableCityId) && !METRO_PREFECTURE_IDS[city]) {
    return flattenRestaurants(data).filter((restaurant) => restaurant.city_id === stableCityId);
  }
  const prefectureId = METRO_PREFECTURE_IDS[city];
  if (!prefectureId) return [];
  return flattenRestaurants(data).filter((restaurant) => {
    const restaurantPrefectureId = restaurant.prefecture_id || restaurant.prefectureId || (restaurant.city === "Tokyo" || restaurant.city === "东京" ? "jp-13" : null);
    return restaurantPrefectureId === prefectureId;
  });
}
export function restaurantsForCity(data, city) { return allRestaurantsForCity(data,city).filter((restaurant)=>restaurant.operating_status==="confirmed_open"); }
export function verifiedDishOptions(rows, dishCatalog = []) {
  const catalog = new Map(dishCatalog.map((dish) => [dish.id, dish]));
  const options = new Map();
  for (const row of rows) {
    if (row.operating_status !== "confirmed_open") continue;
    for (const dish of row.verified_menu_items || []) {
      if (!dish?.id || !dish?.label || !/^https:\/\//.test(dish.source || "") || !/^\d{4}-\d{2}-\d{2}$/.test(dish.checked_on || "")) continue;
      if (!options.has(dish.id)) options.set(dish.id, { ...catalog.get(dish.id), id: dish.id, label: dish.label, rows: [] });
      const option = options.get(dish.id);
      if (!option.rows.some((item) => (item.id || item.name + "|" + item.area) === (row.id || row.name + "|" + row.area))) option.rows.push(row);
    }
  }
  return [...options.values()].sort((a, b) => a.label.localeCompare(b.label, "zh-CN"));
}
export function directorySearchRows(rows, query, taxonomy = {}) {
  const q = String(query || "").trim().toLocaleLowerCase();
  if (!q) return rows;
  const countryByName = new Map((taxonomy.countries || []).flatMap((c) => [[c.name, c], ...(c.aliases || []).map((alias) => [alias, c])]));
  const regions = new Map((taxonomy.cuisineRegions || []).map((item) => [item.id, item]));
  const dishes = new Map((taxonomy.dishes || []).map((item) => [item.id, item]));
  return rows.filter((row) => {
    const country = countryByName.get(row.cuisine);
    const localizedTerms = Object.values(row.localized || {}).flatMap((field) => Object.values(field || {}));
    const brandTerms = typeof row.brand_name === "object" ? Object.values(row.brand_name) : [row.brand_name];
    const localizedBrandTerms = typeof row.brand_name_localized === "object" ? Object.values(row.brand_name_localized) : [row.brand_name_localized];
    const terms = [row.name, row.branch_name, row.name_original, row.official_name_en, row.cuisine, row.dish, row.area, row.municipality_name, ...brandTerms, ...localizedBrandTerms, ...(row.station_names || []), ...(row.search_aliases || []), ...localizedTerms, ...(country?.aliases || [])];
    for (const id of row.cuisine_region_ids || []) { const region = regions.get(id); if (region) terms.push(region.name, ...(region.aliases || []), region.culinaryName); }
    for (const item of row.verified_menu_items || []) { const dish = dishes.get(item.id); terms.push(item.label, item.menu_item, ...(dish?.aliases || [])); }
    return terms.filter(Boolean).some((term) => String(term).toLocaleLowerCase().includes(q));
  });
}
export function restaurantRegions(data, city = SUPPORTED_CITY) {
  const groups = new Map();
  const seenStores = new Set();
  for (const row of restaurantsForCity(data,city)) {
    const storeKey = row.id || `${row.cuisine}|${row.name}|${row.area}`;
    if (seenStores.has(storeKey)) continue;
    seenStores.add(storeKey);
    if (!groups.has(row.region)) groups.set(row.region,new Map());
    const countries=groups.get(row.region);
    if (!countries.has(row.cuisine)) countries.set(row.cuisine,[]);
    countries.get(row.cuisine).push(row);
  }
  return [...groups].map(([name,countries])=>({name,countries:[...countries].map(([country,restaurants])=>({country,restaurants}))})).sort((a,b)=>compareRegions(a.name,b.name));
}
const LEVELS = ["world", "region", "country", "local", "restaurant"];
const ZOOM_UP = [1.2, 1.65, 2.1, 2.7];
const ZOOM_DOWN = [1.08, 1.5, 1.92, 2.45];
export function zoomLevelForZoom(zoom, currentLevel = "world") {
  let index = Math.max(0, LEVELS.indexOf(currentLevel));
  while (index < ZOOM_UP.length && zoom >= ZOOM_UP[index]) index++;
  while (index > 0 && zoom < ZOOM_DOWN[index - 1]) index--;
  return LEVELS[index];
}
export function doubleTapZoomTarget(zoom, center = true) {
  const steps = [1, 1.42, 2.02, 2.48, 3.05, 3.6];
  return center ? steps.find((value) => value > zoom + 0.03) || 6.0 : [...steps].reverse().find((value) => value < zoom - 0.03) || 0.8;
}
export function globeCanvasTransform(zoom, centerX, centerY) {
  const value = Number(zoom);
  const scale = Math.max(0.8, Math.min(6.2, Number.isFinite(value) ? value : 1));
  return { scale, x: centerX * (1 - scale), y: centerY * (1 - scale) };
}
export function globeEntities(data, taxonomy, city, level, scope = {}) {
  const countries = taxonomy?.countries || [], regions = taxonomy?.culturalRegions || [], localMeta = new Map((taxonomy?.cuisineRegions || []).map((x) => [x.id, x]));
  const byId = new Map(countries.map((c) => [c.id, c]));
  const byName = new Map(countries.flatMap((c) => [[c.name,c], ...(c.aliases || []).map((a) => [a,c])]));
  const allRows = restaurantsForCity(data, city);
  const stableId = (r) => r.id || r.store_id || r.storeId || `${r.cuisine}|${r.name}|${r.area}`;
  const dedupe = (rows) => [...new Map(rows.map((r) => [stableId(r), r])).values()];
  const rows = dedupe(allRows);
  const cuisines = data.map((g) => {
    const country = byId.get(g.country_id || g.cuisine_country_ids?.[0]) || byName.get(g.country);
    const matching = dedupe((g.restaurants || []).filter((r) => rows.some((live) => stableId(live) === stableId(r))));
    return { ...g, country_id: g.country_id || country?.id || null, product_continent: g.product_continent || g.continent || country?.productContinent || country?.continent, product_region_id: g.product_region_id || g.region_id || country?.primaryRegionId || country?.regionId, restaurants: matching };
  }).filter((g) => g.restaurants.length);
  const rowsFor = (groups) => dedupe(groups.flatMap((g) => g.restaurants || []));
  const groupCountryIds=(g)=>new Set([g.country_id,...(g.cuisine_country_ids||[])].filter(Boolean));
  const rowCountryIds=(r)=>new Set([r.country_id,...(r.cuisine_country_ids||[]),byName.get(r.cuisine)?.id].filter(Boolean));
  const centerFor = (groups) => {
    const located = groups.filter(hasCoordinates);
    if (located.length) return centroid(located);
    const country = byId.get(groups[0]?.country_id);
    return country?.mapAnchor || {};
  };
  const countryEntities = countries.map((country) => {
    const groups = cuisines.filter((g) => g.country_id === country.id || byName.get(g.country)?.id === country.id);
    const center = groups.some(hasMapCoordinates) ? centerFor(groups) : (country.mapAnchor || {});
    return { kind: "country", id: country.id, name: country.name, country: country.name, countryId: country.id, cuisines: groups, rows: rowsFor(groups), ...center };
  }).filter((x) => x.rows.length && hasMapCoordinates(x));
  if (level === "world") return [...new Set(cuisines.map((g) => g.product_continent).filter(Boolean))].map((name) => {
    const groups = cuisines.filter((g) => g.product_continent === name), rs = rowsFor(groups);
    return { kind: "continent", id: name, name, cuisines: groups, rows: rs, ...centerFor(groups) };
  }).filter((x) => x.rows.length && hasMapCoordinates(x));
  if (level === "region") return regions.filter((r) => !scope.continent || r.parentContinent === scope.continent).map((region) => {
    const groups = cuisines.filter((g) => g.product_region_id === region.id), rs = rowsFor(groups);
    return { kind: "region", id: region.id, name: region.name, cuisines: groups, rows: rs, ...centerFor(groups) };
  }).filter((x) => x.rows.length && hasMapCoordinates(x));
  if (level === "country") return countries.filter((c) => !scope.regionId || (c.primaryRegionId || c.regionId) === scope.regionId).map((country) => {
    const groups = cuisines.filter((g) => groupCountryIds(g).has(country.id) || byName.get(g.country)?.id === country.id), rs = rowsFor(groups);
    const center = groups.some(hasMapCoordinates) ? centerFor(groups) : (country.mapAnchor || {});
    return { kind: "country", id: country.id, name: country.name, country: country.name, countryId: country.id, cuisines: groups, rows: rs, ...center };
  }).filter((x) => x.rows.length && hasMapCoordinates(x));
  if (level === "restaurant") {
    const countryId = scope.countryId, groups = new Map();
    for (const row of rows) {
      const rowCountryId = row.country_id || byName.get(row.cuisine)?.id;
      if (countryId && !rowCountryIds(row).has(countryId)) continue;
      if (scope.localId && !(row.cuisine_region_ids || []).includes(scope.localId)) continue;
      const localMetaItem = (row.cuisine_region_ids || []).map((id) => localMeta.get(id)).find((meta) => meta?.mapAnchor && hasMapCoordinates(meta.mapAnchor));
      const country = countryEntities.find((item) => item.id === rowCountryId);
      const anchor = localMetaItem?.mapAnchor || { lat: row.cuisineLat, lon: row.cuisineLon } || country || {};
      const point = hasMapCoordinates(anchor) ? anchor : country;
      if (!hasMapCoordinates(point)) continue;
      const key = localMetaItem?.id || `country:${rowCountryId || row.cuisine}`;
      if (!groups.has(key)) groups.set(key, { kind: "restaurant", id: key, name: localMetaItem?.culinaryName || localMetaItem?.name || row.cuisine, country: row.cuisine, countryId: rowCountryId, localId: localMetaItem?.id || null, lat: point.lat, lon: point.lon, rows: [] });
      groups.get(key).rows.push(row);
    }
    return [...groups.values()].map((g) => ({ ...g, rows: dedupe(g.rows) }));
  }
  if (level === "local") {
    const countryId = scope.countryId, groups = new Map();
    if (!countryId) return [];
    for (const row of rows) {
      const rowCountryId = row.country_id || byName.get(row.cuisine)?.id;
      if (!rowCountryIds(row).has(countryId)) continue;
      for (const id of row.cuisine_region_ids || []) {
        const meta = localMeta.get(id), anchor = meta?.mapAnchor || {};
        if (!meta || meta.countryId !== countryId || !hasMapCoordinates(anchor)) continue;
        if (!groups.has(id)) groups.set(id, { kind: "local", id, geographyName: meta.geographyName || meta.name, name: meta.geographyName || meta.name, cuisineName: meta.culinaryName || meta.cuisineName || meta.name, country: row.cuisine, countryId, lat: anchor.lat, lon: anchor.lon, anchorLabel: anchor.label || "", rows: [] });
        groups.get(id).rows.push(row);
      }
    }
    return [...groups.values()].map((g) => ({ ...g, rows: dedupe(g.rows) }));
  }
  return [];
}
function hasMapCoordinates(item) { return Number.isFinite(item?.lat) && Number.isFinite(item?.lon) && !(item.lat === 0 && item.lon === 0); }
export function distanceKm(a, b) {
  if (!a || !b || ![a.lat,a.lon,b.lat,b.lon].every(Number.isFinite)) return null;
  const rad = Math.PI / 180, p1=a.lat*rad,p2=b.lat*rad,dp=(b.lat-a.lat)*rad,dl=(b.lon-a.lon)*rad;
  const h=Math.sin(dp/2)**2+Math.cos(p1)*Math.cos(p2)*Math.sin(dl/2)**2;
  return 6371*2*Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));
}
function hasCoordinates(row) { return Number.isFinite(row.lat)&&Number.isFinite(row.lon)&&!(row.lat===0&&row.lon===0); }
function effectiveScoreSource(row) { return row.scoreSource||row.source||""; }
export function sortAvailability(rows, userLocation = null) {
  return {
    recommended: true,
    recent: Boolean(userLocation && rows.some(hasCoordinates)),
    rating: rows.some(row=>Number.isFinite(row.rating)),
    price: rows.some(row=>Number.isFinite(row.min)),
    newest: rows.some(row=>Number.isFinite(Date.parse(row.added_on||row.created_on||""))),
  };
}
export function chooseRandomRestaurant(rows, previousId = null, random = Math.random) {
  const eligible = rows.filter((row) => row?.operating_status === "confirmed_open");
  if (!eligible.length) return null;
  const pool = eligible.length > 1 && eligible.some((row) => row.id === previousId)
    ? eligible.filter((row) => row.id !== previousId)
    : eligible;
  const index = Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)));
  return pool[index] || null;
}
export function sortRestaurants(rows, sort = "recommended", { userLocation = null } = {}) {
  const original = rows.map((row,index)=>({row,index}));
  const byIndex=(a,b)=>a.index-b.index;
  const missingLast=(a,b,av,bv,descending=false)=>{
    const ah=Number.isFinite(av),bh=Number.isFinite(bv);
    if(ah!==bh)return ah?-1:1;
    if(!ah)return byIndex(a,b);
    if(av===bv)return byIndex(a,b);
    return descending?bv-av:av-bv;
  };
  const result=original.sort((a,b)=>{
    const x=a.row,y=b.row;
    if(sort==="recent")return missingLast(a,b,distanceKm(userLocation,x),distanceKm(userLocation,y));
    if(sort==="rating"){
      const xs=effectiveScoreSource(x),ys=effectiveScoreSource(y);
      if(Boolean(xs)!==Boolean(ys))return xs?-1:1;
      if(xs&&ys&&xs!==ys)return xs.localeCompare(ys,"zh-CN")||byIndex(a,b);
      const rated=missingLast(a,b,x.rating,y.rating,true);
      if(rated)return rated;
      return missingLast(a,b,x.count,y.count,true);
    }
    if(sort==="price")return missingLast(a,b,x.min,y.min);
    if(sort==="newest")return missingLast(a,b,Date.parse(x.added_on||x.created_on||""),Date.parse(y.added_on||y.created_on||""),true);
    const quality=(row)=>[row.verification_level==="店铺与菜系已核实"?1:0,row.official_source?1:0,Array.isArray(row.source_links)?row.source_links.length:0];
    const qx=quality(x),qy=quality(y);
    for(let i=0;i<qx.length;i++)if(qx[i]!==qy[i])return qy[i]-qx[i];
    const xs=effectiveScoreSource(x),ys=effectiveScoreSource(y);
    if(xs&&xs===ys){const rated=missingLast(a,b,x.rating,y.rating,true);if(rated)return rated;const counted=missingLast(a,b,x.count,y.count,true);if(counted)return counted;}
    return byIndex(a,b);
  });
  return result.map(({row})=>row);
}
export function formatPrice(restaurant) {
  const {min,max}=restaurant;
  if(Number.isFinite(min)&&Number.isFinite(max))return "¥"+min.toLocaleString("ja-JP")+"–"+max.toLocaleString("ja-JP")+" / 人";
  if(Number.isFinite(min))return "¥"+min.toLocaleString("ja-JP")+" 起 / 人";
  return "预算暂无资料";
}
export function ratingSummary(restaurant) {
  if(!Number.isFinite(restaurant.rating))return "评分待核查";
  const source=restaurant.scoreSource||restaurant.source||"来源待标注";
  const count=Number.isFinite(restaurant.count)?" · "+restaurant.count.toLocaleString("ja-JP")+" 人评价":"";
  const checked=restaurant.checked?" · 核查 "+restaurant.checked:"";
  return source+" "+restaurant.rating+" / 5"+count+checked+" · 历史网页快照";
}
export function resolveCityFromCoordinates(lat,lon) {
  if(!Number.isFinite(lat)||!Number.isFinite(lon))return null;
  if(lat>=35.45&&lat<=35.95&&lon>=139.25&&lon<=140.05)return SUPPORTED_CITY;
  return null;
}
export function availableAreas(data) { return [...new Set(allRestaurantsForCity(data,SUPPORTED_CITY).filter((r)=>r.operating_status==="confirmed_open").map((r)=>r.area).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"zh-CN")); }

