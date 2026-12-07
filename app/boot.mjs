import { preferenceKey } from "./release-mode.mjs";
import { fetchJsonWithFallback, prepareCityCatalog, resolveCity } from "./catalog/runtime.mjs";
import { validateAbout, validateManifest } from "./catalog/validation.mjs";

const manifestUrl = new URL("../data/manifest.json", import.meta.url);
const memoryCache = new Map();
const storage = (() => { try { return sessionStorage; } catch { return null; } })();
const read = (url, key, validate, immutable = false) => fetchJsonWithFallback(new URL(url, manifestUrl).href, key, {
  memoryCache, storage: null, validate, immutable, cache: immutable ? "force-cache" : "no-cache"
});
const lastReleaseKey = preferenceKey(`food-passport:last-good-release:${manifestUrl.pathname}`);
let savedReleaseVersion;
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
  try { return localStorage.getItem(preferenceKey("food-passport-city")); } catch { return null; }
}

function sharedRequest(manifest, key, validate) {
  const { global } = manifest;
  const version = global[`${key}Version`];
  return read(global[`${key}Url`], `${key}:${version || manifest.manifestVersion}`,
    (value) => (!version || value?.contentVersion === version) && validate(value), Boolean(version));
}

function cityRequest(city) {
  const versioned = new URL(city.catalogUrl, manifestUrl).pathname.endsWith(`/${city.dataVersion}.json`);
  return read(city.catalogUrl, `city:${city.id}:${city.dataVersion}`,
    (catalog) => catalog?.cityId === city.id && catalog?.dataVersion === city.dataVersion && Array.isArray(catalog.restaurants), versioned)
    .then(({ value: catalog, usedFallback }) => ({ city, catalog, usedFallback }));
}

async function loadCity(release, city) {
  const next = await cityRequest(city);
  const groups = prepareCityCatalog(next.catalog, city, release.geography, release.cuisines);
  return { ...release, ...next, groups };
}

async function loadRelease(preferredCity) {
  const { value: manifest, usedFallback } = await read(manifestUrl, "manifest", (value) => validateManifest(value).valid);
  const candidate = resolveCity(manifest, preferredCity);
  const city = candidate?.status === "open" ? candidate : manifest.cities.find((item) => item.status === "open");
  if (!city) throw new Error("No open city is configured");
  const [geography, cuisines, next] = await Promise.all([
    sharedRequest(manifest, "geography", (value) => Array.isArray(value?.countries) && Array.isArray(value?.culturalRegions)),
    sharedRequest(manifest, "cuisines", (value) => Array.isArray(value?.cuisineRegions) && Array.isArray(value?.dishes)),
    cityRequest(city)
  ]);
  const groups = prepareCityCatalog(next.catalog, city, geography.value, cuisines.value);
  return { manifest, geography: geography.value, cuisines: cuisines.value, ...next, groups,
    usedFallback: next.usedFallback || usedFallback || geography.usedFallback || cuisines.usedFallback };
}

function install(release) {
  current = release;
  const { manifest, geography, cuisines, city, catalog, groups, usedFallback } = release;
  window.__FOOD_CITY_ID = city.id;
  window.__FOOD_DATA = groups;
  window.__FOOD_TAXONOMY = { ...geography, ...cuisines, version: manifest.taxonomyVersion };
  const version = `${manifest.manifestVersion}:${manifest.global.geographyVersion}:${manifest.global.cuisinesVersion}:${city.id}:${city.dataVersion}`;
  if (savedReleaseVersion !== version) {
    savedReleaseVersion = version;
    try { storage?.setItem(lastReleaseKey, JSON.stringify({ manifest, geography, cuisines, catalog, city })); } catch { /* optional cache */ }
  }
  loadState = usedFallback ? "cached" : "";
  showStatus();
  performance.mark("catalog-ready");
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
  async getAbout() {
    const manifest = current?.manifest || (await read(manifestUrl, "manifest", (value) => validateManifest(value).valid)).value;
    const { value } = await sharedRequest(manifest, "about", validateAbout);
    return value;
  },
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
      try { localStorage.setItem(preferenceKey("food-passport-city"), city.id); } catch { /* optional preference */ }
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
const loading = refresh();
const explore = import("./explore.mjs");
const shell = import("./shell.mjs");
if (!(await loading) && !current) {
  try {
    const release = JSON.parse(storage?.getItem(lastReleaseKey));
    const city = resolveCity(release.manifest, release.city.id);
    if (city?.status !== "open" || !validateManifest(release.manifest).valid) throw new Error("Invalid cached release");
    install({ ...release, city, usedFallback: true, groups: prepareCityCatalog(release.catalog, city, release.geography, release.cuisines) });
  } catch { /* the retry banner remains available */ }
}
await Promise.all([explore, shell]);
window.dispatchEvent(new Event("food-passport:ui-ready"));
showStatus();

document.querySelector(".bottom-nav")?.removeAttribute("inert");
document.documentElement.dataset.appReady = "true";
performance.mark("app-ready");
