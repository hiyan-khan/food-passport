import { fetchJsonWithFallback, prepareCityCatalog, resolveCity } from "./catalog-runtime.mjs";
import { validateManifest } from "./scripts/catalog-validation.mjs";

const manifestUrl = new URL("./data/manifest.json", import.meta.url);
const memoryCache = new Map();
const storage = (() => { try { return sessionStorage; } catch { return null; } })();
const fallbackGroups = Array.isArray(window.__FOOD_DATA) ? window.__FOOD_DATA : [];
const fallbackTaxonomy = window.__FOOD_TAXONOMY || {};
const read = async (url, key, validate = () => true) => (await fetchJsonWithFallback(url.href, key, { memoryCache, storage, validate })).value;

function normalizeCity(value, manifest) {
  try {
    const saved = localStorage.getItem("food-passport-city");
    const candidate = resolveCity(manifest, saved) || resolveCity(manifest, value);
    if (candidate?.status === "open") return candidate;
  } catch { /* private browsing may disable local storage */ }
  return manifest.cities.find((city) => city.status === "open") || null;
}

let manifest, geography, cuisines, activeCity, activeGroups = [];
let loadError = null;
try {
  manifest = await read(manifestUrl, "manifest", (value) => validateManifest(value).valid || "manifest validation failed");
  const geographyUrl = new URL(manifest.global.geographyUrl, manifestUrl);
  const cuisinesUrl = new URL(manifest.global.cuisinesUrl, manifestUrl);
  [geography, cuisines] = await Promise.all([
    read(geographyUrl, `geography:${manifest.manifestVersion}`),
    read(cuisinesUrl, `cuisines:${manifest.manifestVersion}`)
  ]);
  activeCity = normalizeCity("tokyo", manifest);
  if (!activeCity) throw new Error("No open city catalog is configured");
  const cityUrl = new URL(activeCity.catalogUrl, manifestUrl);
  const catalog = await read(cityUrl, `city:${activeCity.id}:${activeCity.dataVersion}`, (value) => {
    try { prepareCityCatalog(value, activeCity, geography, cuisines); return true; }
    catch (error) { return error.message; }
  });
  activeGroups = prepareCityCatalog(catalog, activeCity, geography, cuisines);
} catch (error) {
  loadError = error;
  if (fallbackGroups.length) {
    activeGroups = fallbackGroups.map((group) => ({ ...group, city_id: "tokyo" }));
    activeCity = { id: "tokyo", status: "open", names: { "zh-CN": "东京", "ja-JP": "東京", "en-US": "Tokyo" } };
    geography = { culturalRegions: fallbackTaxonomy.culturalRegions || [], countries: fallbackTaxonomy.countries || [], regionPolicy: fallbackTaxonomy.regionPolicy || {} };
    cuisines = { cuisineRegions: fallbackTaxonomy.cuisineRegions || [], dishes: fallbackTaxonomy.dishes || [] };
  }
}

function installCatalog(city, groups) {
  activeCity = city;
  activeGroups = groups;
  window.__FOOD_CITY_ID = city.id;
  window.__FOOD_DATA = groups;
  window.__FOOD_TAXONOMY = {
    version: manifest?.taxonomyVersion ?? fallbackTaxonomy.version,
    culturalRegions: geography?.culturalRegions || [],
    countries: geography?.countries || [],
    cuisineRegions: cuisines?.cuisineRegions || [],
    dishes: cuisines?.dishes || [],
    regionPolicy: geography?.regionPolicy || {}
  };
  window.__FOOD_MANIFEST = manifest || null;
  window.dispatchEvent(new CustomEvent("food-passport:catalog-loaded", { detail: { cityId: city.id, count: groups.reduce((sum, group) => sum + group.restaurants.length, 0), dataVersion: city.dataVersion || "legacy-fallback" } }));
}

if (activeCity && activeGroups.length) installCatalog(activeCity, activeGroups);
else {
  const banner = document.createElement("div");
  banner.className = "data-load-error";
  banner.setAttribute("role", "alert");
  banner.textContent = "餐厅目录暂时无法读取，请检查网络后刷新。";
  document.querySelector(".app-shell")?.prepend(banner);
}

window.foodPassportData = Object.freeze({
  getManifest: () => manifest,
  getCity: () => activeCity,
  getCities: () => manifest?.cities || [],
  async selectCity(value) {
    if (!manifest && activeCity && [activeCity.id, ...Object.values(activeCity.names || {})].includes(value)) return { ok: true, city: activeCity, groups: activeGroups };
    const city = resolveCity(manifest, value);
    if (!city) return { ok: false, message: "找不到该城市配置" };
    if (city.status !== "open" || !city.catalogUrl) return { ok: false, city, message: "该城市尚未开放" };
    if (city.id === activeCity?.id) return { ok: true, city, groups: activeGroups };
    try {
      const url = new URL(city.catalogUrl, manifestUrl);
      const catalog = await read(url, `city:${city.id}:${city.dataVersion}`, (value) => {
        try { prepareCityCatalog(value, city, geography, cuisines); return true; }
        catch (error) { return error.message; }
      });
      const groups = prepareCityCatalog(catalog, city, geography, cuisines);
      installCatalog(city, groups);
      try { localStorage.setItem("food-passport-city", city.id); } catch { /* optional persistence */ }
      return { ok: true, city, groups };
    } catch (error) {
      return { ok: false, city, message: "城市数据加载失败；已保留上次可用目录", error };
    }
  },
  async refresh() {
    try {
      memoryCache.clear();
      const nextManifest = await read(manifestUrl, `manifest-refresh:${Date.now()}`, (value) => validateManifest(value).valid || "manifest validation failed");
      const city = resolveCity(nextManifest, activeCity?.id);
      if (!city?.catalogUrl || city.status !== "open") throw new Error("active city is unavailable");
      const url = new URL(city.catalogUrl, manifestUrl);
      const catalog = await read(url, `city-refresh:${city.id}:${Date.now()}`, () => true);
      const groups = prepareCityCatalog(catalog, city, geography, cuisines);
      manifest = nextManifest;
      installCatalog(city, groups);
      return true;
    } catch { return false; }
  }
});

await import("./v0.1.mjs?fp=fp9");
await import("./v0.2.mjs?fp=fp9");
if (loadError) window.setTimeout(() => window.foodPassportV01?.showDataWarning?.(), 200);
