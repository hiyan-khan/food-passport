import { fetchJsonWithFallback, prepareCityCatalog, resolveCity } from "./catalog/runtime.mjs";
import { validateManifest } from "./catalog/validation.mjs";

const manifestUrl = new URL("../data/manifest.json", import.meta.url);
const memoryCache = new Map();
const storage = (() => { try { return sessionStorage; } catch { return null; } })();
const read = (url, key, validate) => fetchJsonWithFallback(new URL(url, manifestUrl).href, key, { memoryCache, storage, validate });
const lastReleaseKey = "food-passport:last-good-release";
const banner = document.createElement("div");
banner.className = "data-load-error";
banner.hidden = true;
banner.setAttribute("role", "status");
const message = document.createElement("span");
const retry = document.createElement("button");
retry.type = "button";
banner.append(message, retry);
document.querySelector(".app-shell").prepend(banner);

let current;
let loadState = "";
let selection = 0;

const statuses = {
  "zh-CN": ["正在读取餐厅目录…", "餐厅目录暂时无法读取。", "正在使用上次有效的餐厅目录。", "重试"],
  "ja-JP": ["レストラン情報を読み込み中…", "レストラン情報を読み込めません。", "最終更新時のレストラン情報を表示しています。", "再試行"],
  "en-US": ["Loading restaurants…", "Restaurant data is unavailable.", "Showing the last available restaurant directory.", "Retry"]
};
function showStatus() {
  const copy = statuses[window.__FOOD_PASSPORT_LOCALE || document.documentElement.lang] || statuses["zh-CN"];
  banner.hidden = !loadState;
  message.textContent = copy[["loading", "error", "cached"].indexOf(loadState)] || "";
  retry.textContent = copy[3];
  retry.hidden = loadState === "loading";
}

function savedCity() {
  try { return localStorage.getItem("food-passport-city"); } catch { return null; }
}

async function loadCity(release, city) {
  const { geography, cuisines } = release;
  const prepare = (value) => prepareCityCatalog(value, city, geography, cuisines);
  const { value: catalog, usedFallback } = await read(city.catalogUrl, `city:${city.id}:${city.dataVersion}`, (value) => {
    prepare(value);
    return true;
  });
  return { ...release, city, catalog, groups: prepare(catalog), usedFallback };
}

async function loadRelease(preferredCity) {
  const { value: manifest, usedFallback } = await read(manifestUrl, "manifest", (value) => validateManifest(value).valid);
  const [geography, cuisines] = await Promise.all([
    read(manifest.global.geographyUrl, `geography:${manifest.manifestVersion}`, (value) => Array.isArray(value?.countries) && Array.isArray(value?.culturalRegions)),
    read(manifest.global.cuisinesUrl, `cuisines:${manifest.manifestVersion}`, (value) => Array.isArray(value?.cuisineRegions) && Array.isArray(value?.dishes))
  ]);
  const candidate = resolveCity(manifest, preferredCity);
  const city = candidate?.status === "open" ? candidate : manifest.cities.find((item) => item.status === "open");
  if (!city) throw new Error("No open city is configured");
  const next = await loadCity({ manifest, geography: geography.value, cuisines: cuisines.value }, city);
  return { ...next, usedFallback: next.usedFallback || usedFallback || geography.usedFallback || cuisines.usedFallback };
}

function install(release) {
  current = release;
  const { manifest, geography, cuisines, city, catalog, groups, usedFallback } = release;
  window.__FOOD_CITY_ID = city.id;
  window.__FOOD_DATA = groups;
  window.__FOOD_TAXONOMY = { ...geography, ...cuisines, version: manifest.taxonomyVersion };
  try { storage?.setItem(lastReleaseKey, JSON.stringify({ manifest, geography, cuisines, catalog, city })); } catch { /* optional cache */ }
  loadState = usedFallback ? "cached" : "";
  showStatus();
  window.dispatchEvent(new CustomEvent("food-passport:catalog-loaded", {
    detail: { cityId: city.id, count: catalog.restaurants.length, dataVersion: city.dataVersion }
  }));
}

async function refresh() {
  const request = ++selection;
  try {
    const next = await loadRelease(current?.city.id || savedCity());
    if (request !== selection) return false;
    install(next);
    return !next.usedFallback;
  } catch {
    if (request === selection) {
      loadState = current ? "cached" : "error";
      showStatus();
    }
    return false;
  }
}

window.foodPassportData = Object.freeze({
  getManifest: () => current?.manifest,
  getCity: () => current?.city,
  getCities: () => current?.manifest.cities || [],
  getLegacyFavorites: () => current?.catalog.legacyFavorites,
  refresh,
  async selectCity(value) {
    const city = resolveCity(current?.manifest, value);
    if (!city || city.status !== "open") return { ok: false, city };
    const request = ++selection;
    if (city.id === current.city.id) return { ok: true, city, groups: current.groups };
    try {
      const next = await loadCity(current, city);
      if (request !== selection) return { ok: false, superseded: true };
      install(next);
      try { localStorage.setItem("food-passport-city", city.id); } catch { /* optional preference */ }
      return { ok: true, city, groups: next.groups };
    } catch {
      return { ok: false, city };
    }
  }
});

retry.onclick = refresh;
window.addEventListener("food-passport:language", showStatus);
loadState = "loading";
showStatus();
if (!(await refresh()) && !current) {
  try {
    const release = JSON.parse(storage?.getItem(lastReleaseKey));
    const city = resolveCity(release.manifest, release.city.id);
    if (city?.status !== "open" || !validateManifest(release.manifest).valid) throw new Error("Invalid cached release");
    install({ ...release, city, usedFallback: true, groups: prepareCityCatalog(release.catalog, city, release.geography, release.cuisines) });
  } catch { /* the retry banner remains available */ }
}
await import("./explore.mjs");
await import("./shell.mjs");
showStatus();

document.querySelector(".bottom-nav")?.removeAttribute("inert");
document.documentElement.dataset.appReady = "true";
