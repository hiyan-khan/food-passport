import { SUPPORTED_LOCALES, translate, localizedTaxonomyLabel } from "../i18n.mjs";
import { isPublicRestaurant } from "./eligibility.mjs";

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
export function restaurantsForCity(data, city) { return allRestaurantsForCity(data,city).filter(isPublicRestaurant); }
export function verifiedDishOptions(rows, dishCatalog = []) {
  const catalog = new Map(dishCatalog.map((dish) => [dish.id, dish]));
  const options = new Map();
  for (const row of rows) {
    if (!isPublicRestaurant(row)) continue;
    for (const dish of row.verified_menu_items || []) {
      if (!dish?.id || !dish?.label || !/^https:\/\//.test(dish.source || "") || !/^\d{4}-\d{2}-\d{2}$/.test(dish.checked_on || "")) continue;
      if (!options.has(dish.id)) options.set(dish.id, { ...catalog.get(dish.id), id: dish.id, label: dish.label, rows: [] });
      const option = options.get(dish.id);
      if (!option.rows.some((item) => (item.id || item.name + "|" + item.area) === (row.id || row.name + "|" + row.area))) option.rows.push(row);
    }
  }
  return [...options.values()].sort((a, b) => a.label.localeCompare(b.label, "zh-CN"));
}
function normalizeSearch(value) {
  return typeof value === "string" ? value.normalize("NFKC").toLowerCase().trim() : "";
}

function brandNames(row) {
  const names = [row.name, row.branch_name, row.name_original, row.official_name_en,
    row.brand_name, row.brand_name_localized, row.name_localized, row.localized?.name];
  return names.flatMap((value) => typeof value === "object" && value ? Object.values(value) : value)
    .map(normalizeSearch).filter(Boolean);
}

function latinBrandKeys(names) {
  // Include the full Latin spelling and individual brand words from bilingual names.
  return new Set(names.flatMap((name) => (name.match(/[a-z0-9]+(?:[ .'’-]+[a-z0-9]+)*/g) || [])
    .flatMap((phrase) => [phrase.replace(/[^a-z0-9]/g, ""), ...phrase.match(/[a-z0-9]+/g)])));
}

function oneBrandTypo(query, brand) {
  if (!/^[a-z]{5,24}$/.test(brand) || Math.abs(query.length - brand.length) > 1) return false;
  let at = 0;
  while (at < query.length && at < brand.length && query[at] === brand[at]) at++;
  if (query.length > brand.length) return query.slice(at + 1) === brand.slice(at);
  if (brand.length > query.length) return brand.slice(at + 1) === query.slice(at);
  return query.slice(at + 1) === brand.slice(at + 1) ||
    (query[at] === brand[at + 1] && query[at + 1] === brand[at] && query.slice(at + 2) === brand.slice(at + 2));
}

export function directorySearchResults(rows, query, taxonomy = {}) {
  const text = normalizeSearch(query);
  if (!text) return { rows, suggestions: false };
  const words = text.split(/\s+/u);
  const compactBrand = /^[a-z0-9]+(?:\s+[a-z0-9]+)*$/.test(text) ? words.join("") : "";
  const allowTypo = /^[a-z]{5,24}$/.test(text);
  const countries = new Map((taxonomy.countries || []).map((country) => [country.id, country]));
  const countryNames = new Map((taxonomy.countries || []).flatMap((country) => [[country.name, country.id], ...(country.aliases || []).map((alias) => [alias, country.id])]));
  const regions = new Map((taxonomy.cuisineRegions || []).map((item) => [item.id, item]));
  const dishes = new Map((taxonomy.dishes || []).map((item) => [item.id, item]));
  const exact = [], candidates = [];
  for (const row of rows) {
    const brands = brandNames(row);
    const keys = compactBrand ? latinBrandKeys(brands) : null;
    const localized = Object.values(row.localized || {}).flatMap((field) => Object.values(field || {}));
    const terms = [...brands, row.cuisine, row.dish, row.area, row.municipality, row.municipality_name,
      ...[row.station_names].flat(), ...Object.values(row.station_names_localized || {}),
      ...(row.search_aliases || []), ...localized, row.address, ...Object.values(row.address_localized || {}), ...Object.values(row.description_localized || {})];
    for (const id of new Set([row.country_id || countryNames.get(row.cuisine), ...(row.cuisine_country_ids || [])])) {
      const country = countries.get(id);
      if (!country) continue;
      terms.push(country.name, ...(country.aliases || []), ...SUPPORTED_LOCALES.flatMap((locale) => [
        localizedTaxonomyLabel(locale, "country", id, country.name, country),
        localizedTaxonomyLabel(locale, "countryCuisines", id, country.name, taxonomy.countryCuisines?.[id])
      ]));
    }
    for (const id of row.cuisine_region_ids || []) {
      const region = regions.get(id);
      if (region) terms.push(region.name, ...(region.aliases || []), region.culinaryName,
        ...Object.values(region.geographyNames || {}), ...Object.values(region.culinaryNames || {}));
    }
    for (const item of row.verified_menu_items || []) {
      if (!item?.id || !/^https:\/\//.test(item.source || "") || !/^\d{4}-\d{2}-\d{2}$/.test(item.checked_on || "")) continue;
      const dish = dishes.get(item.id);
      terms.push(item.label, item.menu_item, ...Object.values(dish?.names || {}), ...(dish?.aliases || []));
    }
    const fields = terms.map(normalizeSearch).filter(Boolean);
    if (keys?.has(compactBrand) || words.every((word) => fields.some((field) => field.includes(word)))) exact.push(row);
    else if (allowTypo && [...keys].some((brand) => oneBrandTypo(text, brand))) candidates.push(row);
  }
  return exact.length ? { rows: exact, suggestions: false } : { rows: candidates, suggestions: candidates.length > 0 };
}

export function directorySearchRows(rows, query, taxonomy) {
  return directorySearchResults(rows, query, taxonomy).rows;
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
export function doubleTapZoomTarget(zoom, center = true) {
  const steps = [1, 1.72, 3.15, 5.7, 8, 12, 20, 32];
  return center ? steps.find((value) => value > zoom + 0.03) || 32 : [...steps].reverse().find((value) => value < zoom - 0.03) || 0.8;
}
export function explorationCatalog(data, taxonomy, city) {
  const countries = taxonomy.countries || [];
  const regions = taxonomy.geographicRegions || taxonomy.culturalRegions || [];
  const mappings = new Map((taxonomy.geographicCountryMappings || []).map(item => [item.countryId, item]));
  const resolveRegion = (id) => regions.some(r => r.id === id) ? [id] : taxonomy.geographicRegionAliases?.[id] || [];
  const local = taxonomy.cuisineRegions || [];
  const byCountry = new Map(countries.map((country) => [country.id, country]));
  const byName = new Map(countries.flatMap((country) => [[country.name, country], ...(country.aliases || []).map((name) => [name, country])]));
  const localById = new Map(local.map((node) => [node.id, node]));
  const regionById = new Map(regions.map((region) => [region.id, region]));
  const sets = new Map();
  for (const row of restaurantsForCity(data, city)) {
    const stableId = row.id || row.store_id || row.storeId || `${row.cuisine}|${row.name}|${row.area}`;
    const add = (kind, id) => {
      if (!id) return;
      const key = `${kind}:${id}`;
      if (!sets.has(key)) sets.set(key, new Map());
      sets.get(key).set(stableId, row);
    };
    if (row.cuisine_area_id) {
      const resolved = resolveRegion(row.cuisine_area_id);
      const area = resolved.length === 1 ? regionById.get(resolved[0]) : null;
      add("region", area?.id);
      add("continent", area?.parentContinent);
    }
    for (const id of row.geographic_region_ids || []) {
      const area = regionById.get(id);
      if (!area) continue;
      add("region", id);
      add("continent", area.parentContinent);
    }
    const origins = new Set([row.country_id || byName.get(row.cuisine)?.id, ...(row.cuisine_country_ids || [])]);
    for (const id of row.cuisine_region_ids || []) {
      const node = localById.get(id);
      if (!node) continue;
      origins.add(node.countryId);
      add("local", id);
    }
    for (const id of origins) {
      const country = byCountry.get(id);
      if (!country) continue;
      add("country", id);
      const mapped = mappings.get(id)?.restaurantRegionIds || resolveRegion(country.primaryRegionId || country.regionId);
      for (const regionId of mapped) {
        const region = regionById.get(regionId);
        add("region", region?.id);
      }
      add("continent", country.productContinent || country.continent);
    }
  }
  const rowsFor = (kind, id) => {
    const ids = kind === "region" ? resolveRegion(id) : [id];
    return [...new Map(ids.flatMap(key => [...(sets.get(`${kind}:${key}`)?.entries() || [])])).values()];
  };
  const anchors = new Map(data.map((group) => [group.country_id || byName.get(group.country)?.id, { lat: group.lat, lon: group.lon }]));
  const countryNodes = countries.map((country) => ({
    ...(country.mapAnchor || anchors.get(country.id) || {}), kind: "country", id: country.id, name: country.name, countryId: country.id,
    regionId: country.primaryRegionId || country.regionId,
    regionIds: mappings.get(country.id)?.regionIds || resolveRegion(country.primaryRegionId || country.regionId),
    continent: country.productContinent || country.continent,
    rows: rowsFor("country", country.id)
  })).filter(hasMapCoordinates);
  const regionNodes = regions.map((region) => ({
    ...(region.mapAnchor || centroid(countryNodes.filter((country) => country.regionId === region.id))),
    kind: "region", id: region.id, name: region.name, continent: region.parentContinent,
    rows: rowsFor("region", region.id)
  })).filter(hasMapCoordinates);
  const continentNodes = [...new Set(regions.map((region) => region.parentContinent))].map((id) => ({
    ...(taxonomy.continentAnchors?.[id] || centroid(regionNodes.filter((region) => region.continent === id))),
    kind: "continent", id, name: id, rows: rowsFor("continent", id)
  })).filter(hasMapCoordinates);
  const localNodes = local.filter((node) => hasMapCoordinates(node.mapAnchor) && rowsFor("local", node.id).length).map((node) => ({
    ...node.mapAnchor, kind: "local", id: node.id, name: node.geographyName || node.name,
    geographyName: node.geographyName || node.name, cuisineName: node.culinaryName || node.cuisineName || node.name,
    countryId: node.countryId, rows: rowsFor("local", node.id)
  }));
  const covered = {
    world: continentNodes.filter((node) => node.rows.length),
    region: regionNodes,
    country: countryNodes.filter((node) => node.rows.length),
    local: localNodes
  };
  return {
    rowsFor,
    hasCoverage: (kind, id) => rowsFor(kind, id).length > 0,
    labels(level, countryId) {
      return level === "local" ? covered.local.filter((node) => node.countryId === countryId) : covered[level] || [];
    },
    entities(level, scope = {}) {
      if (level === "world") return continentNodes;
      if (level === "region") return regionNodes.filter((region) => !scope.continent || region.continent === scope.continent);
      if (level === "country") return countryNodes.filter((country) => (!scope.continent || country.continent === scope.continent || country.regionIds.some(id => regionById.get(id)?.parentContinent === scope.continent)) && (!scope.regionId || resolveRegion(scope.regionId).some(id => country.regionIds.includes(id))));
      if (level === "local") return localNodes.filter((node) => node.countryId === scope.countryId);
      return [];
    }
  };
}

export function globeEntities(data, taxonomy, city, level, scope = {}) {
  return explorationCatalog(data, taxonomy, city).entities(level, scope);
}
function hasMapCoordinates(item) { return Number.isFinite(item?.lat) && Number.isFinite(item?.lon) && !(item.lat === 0 && item.lon === 0); }
export function distanceKm(a, b) {
  if (!Number.isFinite(a?.lat) || !Number.isFinite(a?.lon) || Math.abs(a.lat)>90 || Math.abs(a.lon)>180 || !hasCoordinates(b)) return null;
  const rad = Math.PI / 180, p1=a.lat*rad,p2=b.lat*rad,dp=(b.lat-a.lat)*rad,dl=(b.lon-a.lon)*rad;
  const h=Math.sin(dp/2)**2+Math.cos(p1)*Math.cos(p2)*Math.sin(dl/2)**2;
  return 6371*2*Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));
}
function hasCoordinates(row) { return Number.isFinite(row?.lat)&&Number.isFinite(row?.lon)&&Math.abs(row.lat)<=90&&Math.abs(row.lon)<=180&&!(row.lat===0&&row.lon===0); }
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
  const eligible = rows.filter(isPublicRestaurant);
  if (!eligible.length) return null;
  const pool = eligible.length > 1 && eligible.some((row) => row.id === previousId)
    ? eligible.filter((row) => row.id !== previousId)
    : eligible;
  const index = Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)));
  return pool[index] || null;
}
export function sortRestaurants(rows, sort = "recommended", { userLocation = null } = {}) {
  const original = rows.map((row,index)=>({row,index})).filter(({row}) => sort !== "recent" || Number.isFinite(distanceKm(userLocation, row)));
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
export function formatPrice(restaurant, locale = "zh-CN") {
  const { min, max } = restaurant;
  if (!Number.isFinite(min)) return translate(locale, "budgetUnknown");
  return translate(locale, Number.isFinite(max) ? "priceRange" : "priceFrom", {
    min: min.toLocaleString(locale), max: max?.toLocaleString(locale), unit: translate(locale, "perPerson")
  });
}
export function ratingSummary(restaurant, locale = "zh-CN") {
  if (!Number.isFinite(restaurant.rating)) return translate(locale, "ratingUnknown");
  const source = restaurant.scoreSource || restaurant.source || translate(locale, "ratingSourceUnknown");
  const count = Number.isFinite(restaurant.count) ? translate(locale, "ratingCount", { count: restaurant.count.toLocaleString(locale) }) : null;
  const checked = restaurant.checked ? translate(locale, "checkedDate", { date: restaurant.checked }) : null;
  return [`${source} ${restaurant.rating} / 5`, count, checked, translate(locale, "historicRating")].filter(Boolean).join(" · ");
}
export function resolveCityFromCoordinates(lat,lon) {
  if(!Number.isFinite(lat)||!Number.isFinite(lon))return null;
  if(lat>=35.45&&lat<=35.95&&lon>=139.25&&lon<=140.05)return SUPPORTED_CITY;
  return null;
}
export function availableAreas(data) { return [...new Set(allRestaurantsForCity(data,SUPPORTED_CITY).filter(isPublicRestaurant).map((r)=>r.area).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"zh-CN")); }
