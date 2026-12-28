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

    assert.equal((await page.request.get(base + "/brand-preview/")).status(), 404);
    assert.deepEqual(errors, []);
    console.log(`PASS ${name} (${browser.version()}): guest app, SVGs/layout, official static light/dark assets`);
  } finally { await browser.close(); }
}

async function pwaUpgrade(keepOpen = false) {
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
    dist = candidate;
    traceUpgrade = true;
    let navigations = 0;
    page.on("framenavigated", frame => { if (frame === page.mainFrame()) navigations++; });
    if (process.env.BRAND_CASES === "legacy-versioned-check") {
      // Diagnostic only: ask the browser to fetch the exact published
      // worker without reload, activation or synthetic consent.
      await page.evaluate(async () => {
        const { build } = await (await fetch("/version.json", { cache: "no-store" })).json();
        void navigator.serviceWorker.register(`/offline-worker.js?v=${build}`,
          { scope: "/", updateViaCache: "none" });
      });
    } else if (process.env.BRAND_CASES?.includes("browser-check")) {
      const diagnostics = await context.newCDPSession(page);
      await diagnostics.send("ServiceWorker.enable");
      await diagnostics.send("ServiceWorker.updateRegistration", { scopeURL: base + "/" });
    } else {
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    }
    // A published version is not a ready worker. RC6.23 can display its
    // banner while update() is still checking or the worker is installing.
    await until(page, async () => page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return registration?.waiting?.state === "installed";
    }));
    assert.equal(navigations, 0);
    if (keepOpen) {
      await page.locator(".app-update button:not(.app-update-later)").click();
    } else {
      const waitingScript = await page.evaluate(async () =>
        (await navigator.serviceWorker.getRegistration()).waiting.scriptURL);
      const reopened = await context.newPage();
      const observer = await context.newCDPSession(reopened);
      let released = false, closed = false;
      observer.on("ServiceWorker.workerVersionUpdated", ({ versions }) => {
        if (closed && versions.some(worker => worker.scriptURL === waitingScript && worker.status === "activated")) {
          released = true;
        }
      });
      await observer.send("ServiceWorker.enable");
      closed = true;
      await page.close();
      await until(reopened, () => released);
      page = reopened;
      await page.goto(base);
    }
    const cdp = await context.newCDPSession(page);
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
      throw new Error(`Upgrade did not load ${build}: ${JSON.stringify(status)}. Requests: ${upgradeRequests.size}. Update requests: ${JSON.stringify([...upgradeRequests].filter(([url]) => /offline-worker|version\.json|^\/$/.test(url)))}. Failures: ${JSON.stringify(failures)}`, { cause: error });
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
      const currentCaches = result.names.filter(name => name.startsWith("food-passport-public:")).length;
      if (result.files.includes(maskable) && currentCaches === 1) break;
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
    console.log(`PASS ${baseline} → ${candidate} PWA upgrade (${keepOpen ? "existing tab" : "reopened"}), installability, cached icon and local data`);
  } finally {
    dist = candidate;
    traceUpgrade = false;
    await context?.close();
    await rm(profile, { recursive: true, force: true });
  }
}

async function until(page, predicate) {
  const end = Date.now() + 12000;
  while (Date.now() < end) {
    if (await predicate()) return;
    await delay(100);
  }
  const state = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker?.getRegistration();
    return { version: document.querySelector('meta[name="food-passport-build"]')?.content,
      installed: reg?.waiting?.state, installing: reg?.installing?.state,
      active: reg?.active?.scriptURL, online: navigator.onLine };
  });
  assert.fail(`PWA state not reached: ${JSON.stringify(state)}`);
}

async function consentUpgrade() {
  const { worker, assets } = builds.get(candidate);
  const current = JSON.parse(assets.get(resolve(candidate, "version.json"))).build;
  // Simulate the next RC6.24 package with the same app code and a new
  // generated build fingerprint. No production URL or state is used.
  const next = current.replace(/^./, current[0] === "a" ? "b" : "a");
  const nextDir = candidate + "-next-fixture";
  builds.set(nextDir, { worker, assets: new Map([...assets].map(([path, bytes]) => {
    const relative = path.slice(candidate.length + 1).replaceAll("\\", "/");
    return [resolve(nextDir, relative), ["version.json", "index.html", "offline-worker.js"].includes(relative)
      ? Buffer.from(bytes.toString().replaceAll(current, next)) :
      relative === "app/shell.css" ? Buffer.from(bytes.toString() + "\n/* next-build-fixture */") : bytes];
  })) });
  const browser = await launch(chromium);
  try {
    const context = await browser.newContext();
    const peer = await context.newPage(), page = await context.newPage();
    for (const tab of [peer, page]) {
      await tab.goto(base);
      await appReady(tab);
      await tab.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    }
    const original = await page.evaluate(async () => {
      await (await fetch("/app/shell.css")).text();
      await caches.open("independent-test-cache");
      localStorage.setItem("rc624-fixture", "local setting");
      const { createUserStore } = await import("/app/passport/store.mjs");
      const store = createUserStore();
      const state = await store.getState();
      state.favorites.push({ restaurantId: "update-fixture" });
      await store.saveState(state);
      return state.favorites;
    });
    await until(page, () => page.evaluate(async () => Boolean(await caches.match("/app/shell.css"))));
    let peerNavigations = 0, navigations = 0;
    peer.on("framenavigated", frame => { if (frame === peer.mainFrame()) peerNavigations++; });
    page.on("framenavigated", frame => { if (frame === page.mainFrame()) navigations++; });
    await context.setOffline(true);
    dist = nextDir;
    await peer.bringToFront();
    await page.bringToFront();
    assert.equal(await page.locator(".app-update").isVisible(), false);
    await context.setOffline(false);
    // Focus/resume requests a check even on browsers that do not dispatch
    // an online event until the next network operation.
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await until(page, async () => page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return registration?.waiting?.state === "installed";
    }));
    await page.locator(".app-update").waitFor({ state: "visible" });
    await page.getByRole("button", { name: "立即更新", exact: true }).waitFor();
    assert.equal(navigations, 0);
    assert.equal(peerNavigations, 0);
    await page.evaluate(() => {
      window.__FOOD_PASSPORT_LOCALE = "ja-JP";
      window.dispatchEvent(new Event("food-passport:language"));
    });
    await page.getByRole("button", { name: "後で", exact: true }).click();
    assert.equal(await page.locator(".app-update").isVisible(), false);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    assert.equal(await page.locator(".app-update").isVisible(), false);

    await peer.bringToFront();
    await peer.evaluate(() => {
      window.__FOOD_PASSPORT_LOCALE = "en-US";
      window.dispatchEvent(new Event("food-passport:language"));
      window.dispatchEvent(new Event("focus"));
    });
    const apply = peer.getByRole("button", { name: "Update now", exact: true });
    await apply.waitFor({ state: "visible" });
    await peer.evaluate(() => {
      document.querySelector(".account-dialog").showModal();
      document.querySelector(".app-update button").click();
    });
    await peer.getByText("Finish the current action or close the editing window before updating.").waitFor();
    assert.equal(peerNavigations, 0);
    await peer.evaluate(() => document.querySelector(".account-dialog").close());
    await apply.click();
    await until(peer, async () => {
      const version = await peer.locator('meta[name="food-passport-build"]').getAttribute("content");
      if (version === next) return true;
      const notice = await peer.locator(".app-update [role=status]").textContent();
      assert.doesNotMatch(notice, /Finish work in your other tabs|still pending/,
        `confirmed update failed while the second tab was open: ${notice}`);
      return false;
    });
    await appReady(peer);
    assert.equal(peerNavigations, 1);
    assert.equal(navigations, 0);
    assert.equal(await page.locator('meta[name="food-passport-build"]').getAttribute("content"), current);
    const css = async tab => tab.evaluate(async () => (await fetch("/app/shell.css")).text());
    assert.match(await css(peer), /next-build-fixture/);
    assert.doesNotMatch(await css(page), /next-build-fixture/, "existing tab retains its scoped stylesheet");
    assert.deepEqual(await peer.evaluate(async () => {
      const { createUserStore } = await import("/app/passport/store.mjs");
      return { favorites: (await createUserStore().getState()).favorites,
        local: localStorage.getItem("rc624-fixture"), independent: (await caches.keys()).includes("independent-test-cache") };
    }), { favorites: original, local: "local setting", independent: true });
    console.log("PASS waiting worker, background/online discovery, later, Japanese/English controls, account dialog guard, single-tab consent, peer and local data retention");
  } finally {
    dist = candidate;
    builds.delete(nextDir);
    await browser.close();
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
  for (const entry of process.env.BRAND_CASES ? [] : cases) {
    try { await visualCase(...entry); }
    catch (error) { failures.push(entry[0]); console.error(entry[0], error); }
  }
  if (baseline) {
    const openTab = () => pwaUpgrade(true);
    const checks = process.env.BRAND_CASES?.startsWith("legacy-") ? [openTab, pwaUpgrade] :
      process.env.BRAND_CASES?.startsWith("hot") ? [openTab] :
      process.env.BRAND_CASES === "consent" ? [consentUpgrade] :
      [pwaUpgrade, openTab, consentUpgrade, comparePageLoad];
    for (const check of checks) {
      try { await check(); }
      catch (error) { failures.push(check.name); console.error(error); }
    }
  }
  assert.deepEqual(failures, []);
} finally { server.close(); }
