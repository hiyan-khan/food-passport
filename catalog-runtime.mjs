import { validateCityCatalog } from "./scripts/catalog-validation.mjs";

export function resolveCity(manifest, value) {
  return manifest?.cities?.find((city) => city.id === value || Object.values(city.names || {}).includes(value)) || null;
}

export function prepareCityCatalog(catalog, city, geography, cuisines) {
  const check = validateCityCatalog(catalog, {
    expectedCityId: city.id,
    countries: geography?.countries || [],
    cuisineRegions: cuisines?.cuisineRegions || []
  });
  if (!check.valid) throw new Error(check.errors.join("; "));
  return catalog.cuisineGroups.map((group) => ({ ...group, city_id: city.id }));
}

export async function fetchJsonWithFallback(url, cacheKey, {
  fetchImpl = globalThis.fetch,
  memoryCache = new Map(),
  storage = globalThis.sessionStorage,
  validate = () => true
} = {}) {
  let networkError = null;
  try {
    const response = await fetchImpl(url, { cache: "no-store" });
    if (!response?.ok) throw new Error(`HTTP ${response?.status ?? "error"}`);
    const value = await response.json();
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
