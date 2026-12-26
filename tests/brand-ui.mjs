import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, devices, firefox, webkit } from "playwright";

const candidate = resolve(process.env.BRAND_CANDIDATE_DIST || "dist");
const baseline = process.env.BRAND_BASELINE_DIST && resolve(process.env.BRAND_BASELINE_DIST);
const artifacts = process.env.BRAND_SCREENSHOTS;
const brand = "assets/brand/v1.0";
const standard = `${brand}/01_Standard_Logo`;
const sourceLayers = resolve("brand-preview/release/06_Animation_Layers/horizontal_canvas_svg");
const mime = {
  ".css": "text/css", ".html": "text/html", ".ico": "image/x-icon", ".js": "text/javascript",
  ".json": "application/json", ".mjs": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".webp": "image/webp"
};

// Keep the two immutable builds in memory so switching the origin never mixes
// bytes from different versions, and disk I/O does not drive cold-load results.
const builds = new Map();
for (const directory of new Set([candidate, baseline].filter(Boolean))) {
  const worker = (await import(pathToFileURL(resolve(directory, "_worker.js")))).default;
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  const assets = new Map(await Promise.all(entries.filter(entry => entry.isFile()).map(async entry => {
    const filename = resolve(entry.parentPath, entry.name);
    return [filename, await readFile(filename)];
  })));
  builds.set(directory, { worker, assets });
}
let dist = candidate;
let traceUpgrade = false;
const upgradeRequests = new Map();
const server = createServer(async (request, response) => {
  try {
    if (traceUpgrade) upgradeRequests.set(request.url, "pending");
    const origin = `http://${request.headers.host}`;
    const incoming = new Request(new URL(request.url, origin), { headers: request.headers });
    const directory = dist;
    const { worker, assets } = builds.get(directory);
    const result = await worker.fetch(incoming, { ASSETS: { fetch: asset => {
      const pathname = new URL(asset.url).pathname;
      const filename = resolve(directory, "." + (pathname.endsWith("/") ? pathname + "index.html" : pathname));
      const bytes = assets.get(filename);
      return bytes ? new Response(bytes, {
        headers: { "Content-Type": mime[extname(filename)] || "application/octet-stream" }
      }) : new Response(null, { status: 404 });
    } } });
    const body = Buffer.from(await result.arrayBuffer());
    if (traceUpgrade) upgradeRequests.set(request.url, result.status);
    response.writeHead(result.status, { ...Object.fromEntries(result.headers), "Content-Length": body.length, Connection: "close" });
    response.end(body);
  } catch (error) {
    console.error(error);
    response.writeHead(500).end();
  }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const profile = name => devices[name];
const cases = [
  ["chrome-desktop", chromium, { viewport: { width: 1366, height: 900 } }],
  ["android-mobile", chromium, profile("Pixel 7")],
  ["firefox-desktop", firefox, { viewport: { width: 1280, height: 800 } }],
  ["webkit-desktop", webkit, { viewport: { width: 1280, height: 800 } }],
  ["ios-mobile", webkit, profile("iPhone 13")]
];

async function appReady(page) {
  await page.waitForFunction(() => document.documentElement.dataset.appReady === "true");
}
async function capture(page, name) {
  if (artifacts) await page.screenshot({ path: resolve(artifacts, name + ".png"), animations: "disabled" });
}
async function assertBrand(page, selector) {
  await page.locator(selector).waitFor({ state: "visible" });
  assert.ok(await page.locator(selector).evaluate(async image => {
    await image.decode();
    return image.naturalWidth > 0 && image.getBoundingClientRect().width >= 48;
  }));
}
async function compareFinalPixels(page, file) {
  const differences = await page.evaluate(async url => {
    const svg = document.querySelector("#stage svg");
    const rendered = new XMLSerializer().serializeToString(svg);
    const blob = URL.createObjectURL(new Blob([rendered], { type: "image/svg+xml" }));
    const raster = async src => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 1100;
      canvas.height = 360;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0, 1100, 360);
      return context.getImageData(0, 0, 1100, 360).data;
    };
    try {
      const [actual, expected] = await Promise.all([raster(blob), raster(url)]);
      let differentPixels = 0;
      for (let i = 0; i < actual.length; i += 4) {
        if (actual.subarray(i, i + 4).some((channel, offset) => channel !== expected[i + offset])) differentPixels++;
      }
      return differentPixels;
    } finally { URL.revokeObjectURL(blob); }
  }, new URL(file, base).href);
  assert.equal(differences, 0, "animation at rest matches the official SVG pixel for pixel");
}
const launch = engine => engine.launch({
  executablePath: engine === chromium ? process.env.BRAND_CHROME_PATH : undefined
});

async function visualCase(name, engine, options) {
  const browser = await launch(engine);
  try {
    const context = await browser.newContext({ ...options, colorScheme: "dark" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", response => {
      if (response.url().startsWith(base + "/" + brand) && response.status() >= 400) errors.push(response.url());
    });
    assert.equal((await page.goto(base)).status(), 200);
    await appReady(page);
    await assertBrand(page, ".brand-logo");
    await assertBrand(page, ".nav-passport-logo");
    assert.equal(await page.locator("dialog.account-dialog[open]").count(), 0);
    assert.ok(await page.locator(".brand-logo").evaluate(node => {
      const rect = node.getBoundingClientRect();
      return rect.right <= document.querySelector(".city-tools").getBoundingClientRect().left &&
        rect.height >= 28 && document.documentElement.scrollWidth === innerWidth;
    }));
    await capture(page, name + "-app-dark");

    await page.locator("#global-menu-button").click();
    await page.locator("#global-about-open").click();
    await assertBrand(page, "#about-page .brand-lockup");
    await capture(page, name + "-about-dark");

    await page.goto(base + "/privacy.html");
    await assertBrand(page, "h1 img");
    await capture(page, name + "-legal-light");

    await page.goto(base + "/brand-preview/");
    const play = page.locator("#play");
    await page.waitForFunction(() => !document.querySelector("#play").disabled);
    assert.equal(await page.locator("#stage svg [id^=layer-]").count(), 11);
    await compareFinalPixels(page, standard + "/culipassia_horizontal_for_dark_bg_transparent.svg");
    await capture(page, name + "-animation-dark");

    await page.locator("#surface").selectOption("light");
    await play.click();
    await page.waitForFunction(() => document.querySelector("#stage").dataset.playing === "true");
    const duration = await page.locator("#stage").evaluate(stage =>
      Math.max(...stage.getAnimations({ subtree: true }).map(animation => animation.effect.getComputedTiming().endTime)));
    assert.equal(duration, 2160);
    const frameStats = await page.locator("#stage").evaluate(stage => new Promise(resolve => {
      const intervals = [];
      let previous;
      const sample = (time) => {
        if (previous !== undefined) intervals.push(time - previous);
        previous = time;
        if (stage.dataset.playing) requestAnimationFrame(sample);
        else {
          intervals.sort((a, b) => a - b);
          resolve({ frames: intervals.length, p95Ms: Math.round(intervals[Math.floor(intervals.length * .95)]) });
        }
      };
      requestAnimationFrame(sample);
    }));
    assert.ok(frameStats.frames > 0);
    console.log(`${name} animation frame sample: ${JSON.stringify(frameStats)}`);
    await compareFinalPixels(page, brand + "/00_Master/culipassia_master_horizontal.svg");
    await capture(page, name + "-animation-light");

    await page.locator("#surface").selectOption("transparent");
    assert.equal(await page.locator("#stage").evaluate(node => getComputedStyle(node).backgroundColor), "rgba(0, 0, 0, 0)");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator("#status").getByText("已启用减少动态效果，显示静态 Logo。").waitFor();
    await play.click();
    assert.equal(await page.locator("#stage").evaluate(node => node.getAnimations({ subtree: true }).length), 0);

    if (name === "chrome-desktop") {
      const layers = await Promise.all((await readdir(sourceLayers)).filter(path => path.endsWith(".svg"))
        .map(path => readFile(resolve(sourceLayers, path), "utf8")));
      assert.deepEqual(await page.evaluate(layers => {
        const master = document.querySelector("#stage svg");
        return layers.flatMap(source => {
          const layer = new DOMParser().parseFromString(source, "image/svg+xml").querySelector("[id^='layer-']");
          return master.querySelector(`#${layer.id}`).isEqualNode(layer) ? [] : [layer.id];
        });
      }, layers), ["layer-11-wordmark-culipassia"], "only the official dark wordmark differs from the light layers");
      await page.locator("#surface").selectOption("light");
      assert.ok(await page.evaluate(layers => layers.every(source => {
        const layer = new DOMParser().parseFromString(source, "image/svg+xml").querySelector("[id^='layer-']");
        return document.querySelector(`#${layer.id}`).isEqualNode(layer);
      }), layers));
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${name} (${browser.version()}): guest app, SVGs/layout, official light/dark pixels, transparent background, reduced motion`);
  } finally { await browser.close(); }
}

async function pwaUpgrade() {
  const profile = await mkdtemp(join(tmpdir(), "culipassia-brand-pwa-"));
  let context;
  try {
    dist = baseline;
    context = await chromium.launchPersistentContext(profile, { executablePath: process.env.BRAND_CHROME_PATH });
    let page = context.pages()[0] || await context.newPage();
    await page.goto(base);
    await appReady(page);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 30000 });
    // Relaunch so the baseline app starts under its installed worker.
    await page.reload();
    await appReady(page);
    const oldBuild = await page.locator('meta[name="food-passport-build"]').getAttribute("content");
    const { build } = JSON.parse(await readFile(resolve(candidate, "version.json"), "utf8"));
    const original = await page.evaluate(async () => {
      localStorage.setItem("tokyo-food-fav", JSON.stringify(["legacy-record"]));
      await caches.open("unrelated-cache");
      const { createUserStore } = await import("/app/passport/store.mjs");
      const database = createUserStore();
      const state = await database.getState();
      state.favorites.push({ restaurantId: "history-fixture" });
      await database.saveState(state);
      return state.favorites;
    });
    assert.notEqual(build, oldBuild);
    // Reopening an installed app exercises the browser's update check
    // without retaining an old tab as a client of the previous worker.
    const reopened = await context.newPage();
    await page.close();
    page = reopened;
    dist = candidate;
    traceUpgrade = true;
    let navigations = 0;
    page.on("framenavigated", frame => { if (frame === page.mainFrame()) navigations++; });
    const cdp = await context.newCDPSession(page);
    await cdp.send("ServiceWorker.enable");
    await cdp.send("ServiceWorker.setForceUpdateOnPageLoad", { forceUpdateOnPageLoad: true });
    await page.goto(base);
    await cdp.send("ServiceWorker.setForceUpdateOnPageLoad", { forceUpdateOnPageLoad: false });
    try {
      await page.waitForFunction(build =>
        document.querySelector('meta[name="food-passport-build"]').content === build &&
        Boolean(navigator.serviceWorker.controller), build, { timeout: 30000 });
    } catch (error) {
      const status = await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return { build: document.querySelector('meta[name="food-passport-build"]').content,
          active: registration?.active?.scriptURL, waiting: registration?.waiting?.state,
          installing: registration?.installing?.state, caches: await caches.keys() };
      });
      const failures = [...upgradeRequests].filter(([, status]) => status !== 200);
      throw new Error(`Upgrade did not load ${build}: ${JSON.stringify(status)}. Requests: ${upgradeRequests.size}. Failures: ${JSON.stringify(failures)}`, { cause: error });
    }
    await appReady(page);
    await assertBrand(page, ".brand-logo");
    const maskable = `/${brand}/04_App_PWA/ivory_bg/pwa-maskable-ivory-512x512.png`;
    const deadline = Date.now() + 25000;
    let result;
    do {
      result = await page.evaluate(async (build) => {
        const { createUserStore } = await import("/app/passport/store.mjs");
        const state = await createUserStore().getState();
        const names = await caches.keys();
        const current = names.find(name => name.endsWith(":" + build));
        const requests = current ? await (await caches.open(current)).keys() : [];
        return { favorites: state.favorites, legacy: localStorage.getItem("tokyo-food-fav"), names,
          files: requests.map(request => new URL(request.url).pathname) };
      }, build);
      if (result.files.includes(maskable)) break;
      await delay(200);
    } while (Date.now() < deadline);
    assert.deepEqual(result.favorites, original);
    assert.equal(result.legacy, JSON.stringify(["legacy-record"]));
    assert.equal(result.names.filter(name => name.startsWith("food-passport-public:")).length, 1);
    assert.ok(result.names.includes("unrelated-cache"));
    assert.ok(result.files.includes(maskable), "official maskable icon was warmed");
    assert.ok(result.files.every(path => !path.startsWith("/api/") && !path.startsWith("/brand-preview/") &&
      !path.startsWith("/assets/icons/") && !path.includes("food-passport-mark")));
    const { installabilityErrors } = await Promise.race([
      cdp.send("Page.getInstallabilityErrors"),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Installability diagnostics timed out")), 12000).unref())
    ]);
    assert.deepEqual(installabilityErrors, [], "Chromium installability diagnostics");
    await context.setOffline(true);
    assert.equal(await page.evaluate(async url => (await fetch(url)).status,
      `/${brand}/03_Web_Favicon/web_navbar_logo_dark.svg`), 200);
    assert.ok(navigations <= 2, "the reopened app does not enter a refresh loop");
    console.log("PASS RC6.23 → V1.0 PWA upgrade, Chromium installability, cached SVG, IndexedDB/localStorage and unrelated cache");
  } finally {
    dist = candidate;
    traceUpgrade = false;
    await context?.close();
    await rm(profile, { recursive: true, force: true });
  }
}

async function comparePageLoad() {
  const browser = await launch(chromium);
  try {
    const results = new Map([[baseline, []], [candidate, []]]);
    for (let sample = 0; sample < 5; sample++) {
      for (const [directory, measurements] of results) {
        dist = directory;
        const context = await browser.newContext({ serviceWorkers: "block" });
        try {
          const page = await context.newPage();
          await page.goto(base);
          await appReady(page);
          measurements.push(await page.evaluate(() => ({
            appReadyMs: Math.round(performance.getEntriesByName("app-ready")[0].startTime),
            brandBytes: performance.getEntriesByType("resource")
              .filter(entry => /\/assets\/(brand\/|branding\/)/.test(entry.name))
              .reduce((bytes, entry) => bytes + entry.encodedBodySize, 0)
          })));
        } finally { await context.close(); }
      }
    }
    console.log("Cold local page load (five interleaved runs): " +
      JSON.stringify({ baseline: results.get(baseline), candidate: results.get(candidate) }));
  } finally { dist = candidate; await browser.close(); }
}

try {
  if (artifacts) await mkdir(artifacts, { recursive: true });
  const failures = [];
  for (const entry of process.env.BRAND_CASES === "pwa" ? [] : cases) {
    try { await visualCase(...entry); }
    catch (error) { failures.push(entry[0]); console.error(entry[0], error); }
  }
  if (baseline) {
    for (const check of [pwaUpgrade, comparePageLoad]) {
      try { await check(); }
      catch (error) { failures.push(check.name); console.error(error); }
    }
  }
  assert.deepEqual(failures, []);
} finally { server.close(); }
