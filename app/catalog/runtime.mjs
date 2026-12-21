import { validateCityCatalog } from "./validation.mjs";

export function resolveCity(manifest, value) {
  return manifest?.cities?.find((city) => city.id === value || Object.values(city.names || {}).includes(value)) || null;
}

export function prepareCityCatalog(catalog, city, geography, cuisines) {
  const check = validateCityCatalog(catalog, {
    expectedCityId: city.id,
    expectedVersion: city.dataVersion,
    countries: geography.countries, culturalRegions: geography.culturalRegions, geographicRegions: geography.geographicRegions,
    cuisineRegions: cuisines.cuisineRegions
  });
  if (!check.valid) throw new Error(check.errors.join("; "));
  const countries = new Map(geography.countries.map((country) => [country.id, country]));
  const areas = new Map(geography.culturalRegions.map((region) => [region.id, region]));
  const groups = new Map();
  for (const row of catalog.restaurants) {
    const country = countries.get(row.country_id);
    if (!country) {
      const area = areas.get(row.cuisine_area_id);
      if (!groups.has(area.id)) groups.set(area.id, {
        city_id: city.id, country: area.name, continent: area.parentContinent, product_continent: area.parentContinent,
        region_id: area.id, region_name: area.name, product_region_id: area.id, flag: "", emoji: "🍽️", description: "",
        lat: area.mapAnchor?.lat ?? 0, lon: area.mapAnchor?.lon ?? 0, geographic_affiliations: [], restaurants: []
      });
      groups.get(area.id).restaurants.push(row);
      continue;
    }
    if (!groups.has(country.id)) {
      const region = country.primaryRegionId || country.regionId;
      const profile = cuisines.countryCuisines?.[country.id];
      const flag = [...country.isoAlpha2Code].map((letter) => String.fromCodePoint(127397 + letter.charCodeAt(0))).join("");
      groups.set(country.id, {
        country_id: country.id, country: country.name, city_id: city.id,
        continent: country.productContinent, product_continent: country.productContinent,
        region_id: region, region_name: region, product_region_id: region,
        lat: country.mapAnchor?.lat ?? 0, lon: country.mapAnchor?.lon ?? 0,
        flag, emoji: "🍽️", description: "", ...profile,
        geographic_affiliations: [country.m49].filter(Boolean).map((m49) => ({
          country_id: country.id, m49_code: m49.m49Code, iso_alpha2: m49.isoAlpha2Code,
          iso_alpha3: m49.isoAlpha3Code, region_code: m49.regionCode, region_name: m49.regionName,
          subregion_code: m49.subregionCode, subregion_name: m49.subregionName
        })),
        restaurants: []
      });
    }
    groups.get(country.id).restaurants.push(row);
  }
  return [...groups.values()];
}

export async function fetchJsonWithFallback(url, cacheKey, {
  fetchImpl = globalThis.fetch,
  memoryCache = new Map(),
  storage = globalThis.sessionStorage,
  cache = "no-cache",
  immutable = false,
  validate = () => true
} = {}) {
  if (immutable && memoryCache.has(cacheKey)) {
    const value = memoryCache.get(cacheKey);
    if (validate(value) === true) return { value, usedFallback: false, networkError: null };
  }
  let networkError = null;
  try {
    const response = await fetchImpl(url, { cache });
    if (!response?.ok) throw new Error(`HTTP ${response?.status ?? "error"}`);
    const text = typeof response.text === "function" ? await response.text() : null;
    const start = performance.now();
    const value = text === null ? await response.json() : JSON.parse(text);
    performance.measure("catalog-json-parse", { start, end: performance.now(), detail: { url } });
    const verdict = validate(value);
    if (verdict !== true) throw new Error(typeof verdict === "string" ? verdict : "invalid JSON payload");
    memoryCache.set(cacheKey, value);
    try { storage?.setItem(`food-passport-cache:${cacheKey}`, JSON.stringify(value)); } catch { /* storage can be unavailable */ }
    return { value, usedFallback: false, networkError: null };
  } catch (error) {
    networkError = error;
  }
  const inMemory = memoryCache.get(cacheKey);
  if (inMemory !== undefined) {
    try {
      const verdict = validate(inMemory);
      if (verdict === true) return { value: inMemory, usedFallback: true, networkError };
    } catch { /* reject stale invalid cache */ }
  }
  try {
    const serialized = storage?.getItem(`food-passport-cache:${cacheKey}`);
    if (serialized) {
      const cached = JSON.parse(serialized);
      const verdict = validate(cached);
      if (verdict === true) {
        memoryCache.set(cacheKey, cached);
        return { value: cached, usedFallback: true, networkError };
      }
    }
  } catch { /* ignore unavailable or invalid cached data */ }
  throw networkError || new Error("resource unavailable");
}
