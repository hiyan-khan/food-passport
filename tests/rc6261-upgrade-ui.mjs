// RC6.26.1 regression: real old RC6.25/RC6.26 service-worker caches upgrade
// automatically to the namespaced build without reusing stale app/data/map
// bytes. Runs in Chromium and Playwright WebKit (Safari engine) against local
// copies of the official old packages and a local candidate build.
//
//   node scripts/build-restricted.mjs
//   RC6261_OLD_625_DIST=<extracted rc6.25 package> \
//   RC6261_OLD_626_DIST=<extracted rc6.26 package> \
//   node tests/rc6261-upgrade-ui.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { chromium, webkit } from "playwright";

const candidateDist = path.resolve(process.env.RC6261_CANDIDATE_DIST || "dist");
const oldSources = [
  ["rc6.23", process.env.RC6261_OLD_623_DIST],
  ["rc6.25", process.env.RC6261_OLD_625_DIST],
  ["rc6.26", process.env.RC6261_OLD_626_DIST]
].filter(([, dir]) => dir).map(([name, dir]) => ({ name, dir: path.resolve(dir) }));
if (!oldSources.length) {
  throw new Error("Set RC6261_OLD_623_DIST, RC6261_OLD_625_DIST and/or RC6261_OLD_626_DIST to extracted old release packages.");
}
const selectedNames = (process.env.RC6261_SCENARIOS || oldSources.map((source) => source.name).join(","))
  .split(",").map((name) => name.trim()).filter(Boolean);
const sources = oldSources.filter((source) => selectedNames.includes(source.name));
const engineNames = (process.env.RC6261_ENGINES || "chromium,webkit").split(",").map((name) => name.trim());
const mime = {
  ".mjs": "text/javascript", ".js": "text/javascript", ".html": "text/html", ".json": "application/json",
  ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".geojson": "application/geo+json",
  ".txt": "text/plain", ".xml": "application/xml"
};

async function candidateInfo() {
  const entries = await readdir(candidateDist);
  const namespace = entries.find((name) => /^app-[a-f0-9]{12}$/.test(name))?.slice(4);
  assert.ok(namespace, "candidate must be a namespaced RC6.26.1 build");
  const version = JSON.parse(await readFile(path.join(candidateDist, "version.json"), "utf8"));
  const manifest = JSON.parse(await readFile(path.join(candidateDist, "data", "manifest.json"), "utf8"));
  return { namespace, build: version.build, manifestVersion: manifest.manifestVersion };
}

async function oldWorkerInfo(directory) {
  const entries = await readdir(directory);
  const version = JSON.parse(await readFile(path.join(directory, "version.json"), "utf8"));
  const worker = await readFile(path.join(directory, "offline-worker.js"), "utf8");
  const publicFiles = JSON.parse(worker.match(/const PUBLIC_FILES = (\[.*\]);/)[1]);
  assert.ok(!entries.some((name) => /^app-[a-f0-9]{12}$/.test(name)), `${directory} must be a legacy non-namespaced package`);
  return { build: version.build, publicFiles: publicFiles.length };
}

let activeDirectory = candidateDist;
const sendJson = (response, status, value) => {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
};
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/api/account/status" && request.method === "GET") {
      sendJson(response, 200, { available: true, captchaRequired: false, captchaSiteKey: "",
        passwordEnabled: true, googleEnabled: true, emailUiEnabled: false });
      return;
    }
    if (url.pathname === "/api/account/session" && request.method === "GET") {
      sendJson(response, 200, { authenticated: false });
      return;
    }
    if (url.pathname === "/api/account/state" && request.method === "GET") {
      sendJson(response, 401, { error: "authentication_required" });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      response.writeHead(503, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
      response.end("unavailable");
      return;
    }
    const relative = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
    const filename = path.resolve(activeDirectory, "." + relative);
    if (!filename.startsWith(activeDirectory + path.sep)) throw new Error("invalid path");
    const bytes = await readFile(filename);
    const headers = {
      "Content-Type": mime[path.extname(filename)] || "application/octet-stream",
      "Cache-Control": pathnameCache(url.pathname, filename)
    };
    response.writeHead(200, headers);
    response.end(bytes);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
    response.end("not found");
  }
});
function pathnameCache(pathname, filename) {
  if (pathname === "/version.json") return "no-store";
  if (pathname === "/" || filename.endsWith(".html")) return "no-store";
  if (/\.(?:mjs|js|css|webmanifest)$/.test(filename)) return "no-cache";
  return "private, max-age=0, must-revalidate";
}
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const info = await candidateInfo();
const brandAssetBase = `assets-${info.namespace}/brand/v1.0`;

async function appReady(page) {
  await page.waitForFunction(() => document.documentElement.dataset.appReady === "true" &&
    Boolean(window.foodPassportExplore && window.__FOOD_TAXONOMY), null, { timeout: 30000 });
}
async function mapReady(page) {
  await page.waitForFunction(() => performance.getEntriesByName("pixel-map-ready").length > 0, null, { timeout: 20000 });
  await page.waitForFunction(() => [...document.querySelectorAll(".globe-label")].some((node) =>
    node.classList.contains("is-visible")), null, { timeout: 20000 });
}
async function diagnostics(page) {
  return page.evaluate(() => window.foodPassportExplore.globeDiagnostics());
}
async function waitDiag(page, predicate, timeout = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await diagnostics(page);
    if (predicate(value)) return value;
    await page.waitForTimeout(60);
  }
  throw new Error(`waitDiag timeout: ${JSON.stringify(await diagnostics(page))}`);
}
async function until(page, predicate, timeout = 45000, message = "condition") {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await predicate()) return;
    await page.waitForTimeout(150);
  }
  throw new Error(`Timed out waiting for ${message}`);
}
async function oldCache(page, oldBuild, expectedCount) {
  return page.evaluate(async ({ build, expected }) => {
    const names = await caches.keys();
    const name = names.find((entry) => entry.startsWith("food-passport-public:") && entry.endsWith(":" + build));
    if (!name) return { count: 0, names };
    const requests = await (await caches.open(name)).keys();
    return { count: requests.length, expected, names };
  }, { build: oldBuild, expected: expectedCount });
}
async function goCountry(page) {
  await page.evaluate(() => window.foodPassportExplore.resetGlobe());
  await waitDiag(page, (value) => value.level === "world");
  let asia = page.locator('.globe-label.is-visible[data-kind="continent"][data-node-id="亚洲"]');
  if (!(await asia.count())) asia = page.locator('.globe-label.is-visible[data-kind="continent"]').first();
  await asia.click();
  await waitDiag(page, (value) => value.level === "region");
  const eastAsia = page.locator(".region-shortcuts button").filter({ hasText: "东亚" }).first();
  await eastAsia.waitFor({ state: "visible" });
  await eastAsia.click();
  await waitDiag(page, (value) => value.level === "country" || value.level === "local");
}
async function sampleColor(page, lat, lon) {
  return page.evaluate(async ({ lat, lon }) => {
    const diag = window.foodPassportExplore.globeDiagnostics();
    const moduleBase = new URL("./", document.querySelector('script[type="module"][src*="/boot.mjs"]').src).href;
    const { projectUnit } = await import(moduleBase + "globe/camera.mjs");
    const [px, py, pz] = projectUnit(lat, lon, diag.center.lat, diag.center.lon);
    const x = Math.round(diag.canvas.centerX + diag.canvas.radius * diag.zoom * px);
    const y = Math.round(diag.canvas.centerY - diag.canvas.radius * diag.zoom * py);
    const canvas = document.querySelector("#earth");
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return { visible: false, x, y, diag };
    const pixel = [...canvas.getContext("2d").getImageData(x, y, 1, 1).data].slice(0, 3);
    const depth = Math.max(0, pz);
    const light = .66 + .34 * depth;
    const palette = { ocean: [6, 30, 56], land: [82, 192, 235], highlight: [102, 163, 171], border: [48, 111, 142] };
    let classification = null, bestDistance = Infinity;
    for (const [name, color] of Object.entries(palette)) {
      const expected = color.map((channel) => channel * light);
      const distance = Math.hypot(...pixel.map((channel, index) => channel - expected[index]));
      if (distance < bestDistance) { bestDistance = distance; classification = name; }
    }
    return { visible: true, x, y, pixel, depth, classification, bestDistance, diag };
  }, { lat, lon });
}

async function waitSample(page, lat, lon, expected, timeout = 8000) {
  const started = Date.now();
  let sample;
  while (Date.now() - started < timeout) {
    sample = await sampleColor(page, lat, lon);
    if (sample.visible && sample.classification === expected) return sample;
    await page.waitForTimeout(120);
  }
  throw new Error(`sample color never became ${expected}: ${JSON.stringify(sample)}`);
}

async function runScenario(engineName, source) {
  const engine = engineName === "webkit" ? webkit : chromium;
  const browser = await engine.launch({ headless: true });
  const old = await oldWorkerInfo(source.dir);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    activeDirectory = source.dir;
    await context.addCookies([{ name: "fp-upgrade-session", value: "keep", url: base }]);
    await page.goto(base);
    await appReady(page);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 30000 });
    await page.reload();
    await appReady(page);
    assert.equal(await page.locator('meta[name="food-passport-build"]').getAttribute("content"), old.build);
    await until(page, async () => (await oldCache(page, old.build, old.publicFiles)).count >= old.publicFiles,
      50000, `${engineName}/${source.name} old cache prewarm (${old.publicFiles} files)`);
    const warmed = await oldCache(page, old.build, old.publicFiles);
    assert.ok(warmed.count >= old.publicFiles, `${engineName}/${source.name}: old cache ${warmed.count}/${old.publicFiles}`);
    const seeded = await page.evaluate(async () => {
      const { createUserStore } = await import("/app/passport/store.mjs");
      const { claimPassport, createUserState, recordVisit } = await import("/app/passport/model.mjs");
      const config = await (await fetch("/app/passport/config.json")).json();
      const manifest = await (await fetch("/data/manifest.json")).json();
      const catalog = await (await fetch("/data/" + manifest.cities[0].catalogUrl)).json();
      const taxonomy = window.__FOOD_TAXONOMY;
      const store = createUserStore();
      let state = claimPassport(await store.getState(), { config, continentId: "europe" });
      const row = catalog.restaurants.find((item) => item.country_id === "jp" &&
        item.release_status === "verified" && item.operating_status === "confirmed_open");
      state = recordVisit(state, row, {}, { config, taxonomy, rows: catalog.restaurants }).state;
      state.favorites.push({ restaurantId: "upgrade-favorite" });
      await store.saveState(state);
      localStorage.setItem("food-passport-upgrade-fixture", "keep-me");
      await caches.open("upgrade-unrelated-cache");
      return { favorites: state.favorites, visits: state.visits.length, volumes: state.volumes.length,
        passport: Boolean(state.passport) };
    });
    assert.ok(seeded.visits >= 1 && seeded.volumes >= 1 && seeded.passport);

    // Deploy the new candidate while this tab still has the old worker/controller
    // and the fully warmed legacy cache.
    activeDirectory = candidateDist;
    if (process.env.RC6261_OLD_PENDING !== "0") {
      // An already-open RC6.25/RC6.26 tab can notice the deployment first and
      // install the canonical worker URL as a legacy waiting worker. Opening or
      // refreshing into the new HTML must still replace it with build-B1's
      // versioned worker and activate without showing a stuck legacy banner.
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await page.waitForFunction(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return registration?.waiting?.state === "installed" ||
          registration?.installing?.state === "installed";
      }, null, { timeout: 20000 });
      await page.waitForFunction(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return registration?.waiting?.state === "installed";
      }, null, { timeout: 20000 });
    }
    const requests = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.origin === base) requests.push(url.pathname);
    });
    let navigations = 0;
    page.on("framenavigated", (frame) => { if (frame === page.mainFrame()) navigations++; });
    await page.reload();
    await appReady(page);
    assert.equal(await page.locator('meta[name="food-passport-build"]').getAttribute("content"), info.build);
    navigations = 0;
    const loaded = await page.evaluate(() => ({
      metaBuild: document.querySelector('meta[name="food-passport-build"]')?.content,
      manifestVersion: window.foodPassportData.getManifest().manifestVersion,
      countries: window.__FOOD_TAXONOMY.countries?.length,
      archived: window.__FOOD_TAXONOMY.archivedCountries?.map((country) => country.id).sort(),
      hasHkCountry: window.__FOOD_TAXONOMY.countries?.some((country) => country.id === "hk") ?? null,
      hasMoCountry: window.__FOOD_TAXONOMY.countries?.some((country) => country.id === "mo") ?? null,
      hasMapOwnership: Boolean(window.__FOOD_TAXONOMY.mapOwnership),
      hasPick: typeof window.foodPassportExplore.pickCountryAt
    }));
    assert.equal(loaded.metaBuild, info.build);
    assert.equal(loaded.manifestVersion, info.manifestVersion);
    assert.deepEqual(loaded.archived, ["hk", "mo"]);
    assert.equal(loaded.hasHkCountry, false);
    assert.equal(loaded.hasMoCountry, false);
    assert.equal(loaded.hasMapOwnership, true);
    assert.equal(loaded.hasPick, "function");

    // The page must switch from the legacy controller to this build's
    // versioned worker automatically, without a banner or extra reload.
    await page.waitForFunction(async (build) => {
      const registration = await navigator.serviceWorker.getRegistration();
      const controller = navigator.serviceWorker.controller;
      return Boolean(controller && registration?.active &&
        new URL(controller.scriptURL).pathname === `/offline-worker-${build}.js` &&
        registration.active.scriptURL === controller.scriptURL &&
        !registration.waiting && !registration.installing);
    }, info.build, { timeout: 40000 });
    assert.equal(await page.locator(".app-update").isVisible(), false);
    assert.equal(navigations, 0, "automatic repair must not reload the already-new document");
    const appRequests = requests.filter((pathname) =>
      /^\/(?:app|app-|data|data-|assets|assets-|manifest)/.test(pathname));
    assert.ok(appRequests.some((pathname) => pathname.startsWith(`/app-${info.namespace}/`)));
    assert.ok(appRequests.some((pathname) => pathname.startsWith(`/data-${info.namespace}/`)));
    assert.ok(appRequests.some((pathname) => pathname.startsWith(`/assets-${info.namespace}/`)));
    assert.ok(!appRequests.some((pathname) => /^\/(?:app|data|assets)\//.test(pathname)),
      `new document reused canonical paths: ${JSON.stringify(appRequests.filter((pathname) => /^\/(?:app|data|assets)\//.test(pathname)))}`);

    // Only the current namespaced cache remains; old build cache is retired
    // while unrelated caches are preserved.
    try {
      await until(page, async () => page.evaluate(async (build) => {
        const names = await caches.keys();
        const ours = names.filter((name) => name.startsWith("food-passport-public:"));
        if (ours.length !== 1 || !ours[0].endsWith(":" + build)) return false;
        const requests = await (await caches.open(ours[0])).keys();
        const paths = requests.map((request) => new URL(request.url).pathname);
        return paths.some((pathname) => pathname.endsWith("/maps/country-ownership.png")) &&
          paths.some((pathname) => pathname.endsWith("/maps/ne-50m-admin0.geojson")) &&
          paths.some((pathname) => pathname.includes("/passport/reader.css")) &&
          paths.some((pathname) => pathname.includes("/cities/tokyo/"));
      }, info.build), 50000, `${engineName}/${source.name} versioned cache warm`);
    } catch (error) {
      const debug = await page.evaluate(async () => {
        const names = await caches.keys();
        const summary = {};
        for (const name of names) {
          const requests = await (await caches.open(name)).keys();
          summary[name] = requests.slice(0, 8).map((request) => new URL(request.url).pathname).concat(`(${requests.length})`);
        }
        const registration = await navigator.serviceWorker.getRegistration();
        return { names, summary, controller: navigator.serviceWorker.controller?.scriptURL,
          active: registration?.active?.scriptURL, waiting: registration?.waiting?.scriptURL,
          installing: registration?.installing?.scriptURL, build: document.querySelector('meta[name="food-passport-build"]')?.content };
      });
      console.error("CACHE DEBUG", JSON.stringify(debug, null, 2));
      throw error;
    }
    const cacheState = await page.evaluate(async (build) => {
      const names = await caches.keys();
      const current = names.find((name) => name.endsWith(":" + build));
      const requests = await (await caches.open(current)).keys();
      return { names, paths: requests.map((request) => new URL(request.url).pathname) };
    }, info.build);
    assert.ok(cacheState.names.includes("upgrade-unrelated-cache"));
    const ourCaches = cacheState.names.filter((name) => name.startsWith("food-passport-public:"));
    assert.equal(ourCaches.length, 1);
    assert.ok(ourCaches[0].endsWith(":" + info.build));
    assert.ok(cacheState.paths.length >= 50, `expected warmed versioned cache, got ${cacheState.paths.length}`);
    assert.ok(cacheState.paths.every((pathname) =>
      pathname === "/favicon.ico" || pathname === "/" || pathname === "/index.html" ||
      pathname.startsWith(`/app-${info.namespace}/`) || pathname.startsWith(`/data-${info.namespace}/`) ||
      pathname.startsWith(`/assets-${info.namespace}/`) ||
      pathname === `/manifest-${info.namespace}.webmanifest`), "cache contains non-versioned paths");
    assert.ok(!cacheState.paths.some((pathname) => /^\/(?:app|data|assets)\//.test(pathname)));

    // IndexedDB, localStorage and session cookies survive the worker switch.
    const persisted = await page.evaluate(async () => {
      const moduleBase = new URL("./", document.querySelector('script[type="module"][src*="/boot.mjs"]').src).href;
      const { createUserStore } = await import(moduleBase + "passport/store.mjs");
      const state = await createUserStore().getState();
      return { favorites: state.favorites, visits: state.visits.length, volumes: state.volumes.length,
        passport: Boolean(state.passport), local: localStorage.getItem("food-passport-upgrade-fixture") };
    });
    assert.deepEqual(persisted, { ...seeded, local: "keep-me" });
    const cookies = await context.cookies(base);
    assert.equal(cookies.find((cookie) => cookie.name === "fp-upgrade-session")?.value, "keep");

    // Real rendered map/data checks after the upgrade: same country color,
    // picking, HKG/MAC/TWN mapping, zoom and country detail panel.
    await mapReady(page);
    await goCountry(page);
    await waitDiag(page, (value) => value.highlighted === "cn" && value.level === "country");
    const diag = await diagnostics(page);
    assert.deepEqual(diag.selectedOwners, [46, 196, 197, 198]);
    for (const [name, lat, lon, expected] of [
      ["taipei", 25.033, 121.565, "cn"], ["kaohsiung", 22.627, 120.302, "cn"],
      ["hongKong", 22.319, 114.169, "cn"], ["macau", 22.198, 113.544, "cn"],
      ["beijing", 39.904, 116.407, "cn"], ["tokyo", 35.68, 139.76, "jp"]
    ]) {
      assert.equal(await page.evaluate(({ lat, lon }) =>
        window.foodPassportExplore.pickCountryAt(lat, lon), { lat, lon }), expected, `${source.name} pick ${name}`);
    }
    const mainland = await waitSample(page, 34.0, 108.5, "highlight");
    const taiwan = await waitSample(page, 23.8, 120.95, "highlight");
    assert.ok(mainland.visible && mainland.classification === "highlight", JSON.stringify(mainland));
    assert.ok(taiwan.visible && taiwan.classification === "highlight", JSON.stringify(taiwan));
    assert.equal(await page.locator('.globe-label[data-node-id="hk"], .globe-label[data-node-id="mo"], .globe-label[data-node-id="tw"]').count(), 0);
    await page.locator("#level-up").click();
    await waitDiag(page, (value) => value.level === "region" && value.highlighted === null);
    const unselectedMainland = await waitSample(page, 34.0, 108.5, "land");
    const unselectedTaiwan = await waitSample(page, 23.8, 120.95, "land");
    assert.ok(unselectedMainland.classification === "land", JSON.stringify(unselectedMainland));
    assert.ok(unselectedTaiwan.classification === "land", JSON.stringify(unselectedTaiwan));
    await goCountry(page);
    await waitDiag(page, (value) => value.highlighted === "cn" && value.level === "country");
    const chinaLabel = page.locator('.globe-label.is-visible[data-kind="country"][data-node-id="cn"]');
    await chinaLabel.waitFor({ state: "visible" });
    await chinaLabel.click();
    await waitDiag(page, (value) => value.focus === "cn" && (value.level === "local" || value.level === "country"));
    assert.match(await page.locator("#focus-title").innerText(), /中餐|中国菜|Chinese|中華/);
    // Reversible zoom across world/region thresholds on the upgraded build.
    await page.evaluate(() => window.foodPassportExplore.resetGlobe());
    await waitDiag(page, (value) => value.level === "world" && Math.abs(value.zoom - 1) < 0.01);
    await page.evaluate(() => {
      for (let index = 0; index < 2; index++) document.querySelector("#earth").dispatchEvent(
        new WheelEvent("wheel", { deltaY: -900, bubbles: true, cancelable: true }));
    });
    await waitDiag(page, (value) => value.level === "region" && value.zoom > 1.5);
    await page.evaluate(() => {
      for (let index = 0; index < 2; index++) document.querySelector("#earth").dispatchEvent(
        new WheelEvent("wheel", { deltaY: 900, bubbles: true, cancelable: true }));
    });
    await waitDiag(page, (value) => value.level === "world" && Math.abs(value.zoom - 1) < 0.02);
    // Offline read of the versioned bundle after repair.
    const offlineAsset = `/${brandAssetBase}/03_Web_Favicon/web_navbar_logo_dark.svg`;
    assert.ok(cacheState.paths.includes(offlineAsset), `cache missing ${offlineAsset}`);
    if (engineName === "chromium") {
      await context.setOffline(true);
      assert.equal(await page.evaluate(async (url) => (await fetch(url)).status, offlineAsset), 200);
      await context.setOffline(false);
    } else {
      // Playwright WebKit offline emulation blocks worker-served fetches even
      // when the cache entry exists; verify the cache content directly.
      assert.equal(await page.evaluate(async (url) => Boolean(await caches.match(url)), offlineAsset), true);
    }
    assert.deepEqual(errors, [], `${engineName}/${source.name} page errors`);
    console.log(`PASS ${engineName} ${source.name} (${old.build}) → RC6.26.1 (${info.build}): ` +
      `${warmed.count} old cached files, automatic versioned worker repair, no mixed data, cache isolation, ` +
      `data retention, ${mainland.classification}/${taiwan.classification} Taiwan highlight, HKG/MAC/TWN→cn, zoom, detail`);
  } finally {
    await context.close();
    await browser.close();
  }
}

try {
  for (const engineName of engineNames) {
    if (engineName !== "chromium" && engineName !== "webkit") throw new Error(`Unknown engine: ${engineName}`);
    for (const source of sources) await runScenario(engineName, source);
  }
} finally {
  await new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); });
}
