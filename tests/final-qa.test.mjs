import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import test from "node:test";
import { cp, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import vm from "node:vm";
import { directorySearchResults, restaurantsForCity } from "../app/catalog/queries.mjs";
import { data, taxonomy } from "./fixtures/current-catalog.mjs";

const active = restaurantsForCity(data, "tokyo");
const search = (query, rows = active) => directorySearchResults(rows, query, taxonomy);
const name = (row) => row.name;

test("Unicode, full-width, case and reordered terms match across fields of the same store", () => {
  for (const [query, expected] of [["新大久保 尼泊尔", /POKHARA/], ["尼泊尔　新大久保", /POKHARA/], ["北海道 汤咖喱", /GARAKU/],
    ["新疆 羊肉串", /YurTuz/], ["ＰＯＫＨＡＲＡ　ＮｅＰａＬ", /POKHARA/], ["NePAL\u2003\tポカラ", /POKHARA/], ["Yur Tuz", /YurTuz/]]) {
    const result = search(query);
    assert.ok(result.rows.some((row) => expected.test(name(row))), query);
    assert.equal(result.suggestions, false, query);
  }
  assert.deepEqual(search("新大久保 YurTuz"), { rows: [], suggestions: false });
  assert.deepEqual(search("海南鶏飯食堂 吉祥寺"), { rows: [], suggestions: false });
});

test("small brand typos suggest candidates only when exact matches are absent in the current dataset", () => {
  const result = search("Pokara");
  assert.equal(result.suggestions, true);
  assert.deepEqual(result.rows.map(name), ["POKHARA（ポカラ）"]);
  const exact = { name: "Pokara", brand_name: "Example" };
  assert.deepEqual(search("Pokara", [...active, exact]), { rows: [exact], suggestions: false });
  for (const query of ["Pokarazz", "Poka", "Pokara Mars", "Napal", "zzqa_no_restaurant_8450"]) {
    if (query === "Poka") assert.equal(search(query).suggestions, false, query);
    else assert.deepEqual(search(query), { rows: [], suggestions: false }, query);
  }
  const store = { name: "Fixture", verified_menu_items: [{ id: "cn.ice-boiled-lamb" }] };
  assert.deepEqual(search("Ice-boiled lamb hot pot", [store]).rows, []);
});

test("the offline worker falls back to its scoped bundle only after a network failure", async () => {
  const root = "https://example.com/project/preview/r10/";
  const sibling = "https://example.com/project/preview/r9/";
  const paths = ["index.html", "app/boot.mjs", "data/manifest.json", "assets/passports/marks.svg",
    "assets/passports/antarctica/page-01.webp"];
  const worker = (await readFile(new URL("../scripts/offline-worker.js", import.meta.url), "utf8"))
    .replace("/* offline-files */ []", JSON.stringify(paths))
    .replace("offline-build-version", "new");
  const prefix = (url) => `food-passport-public:${encodeURIComponent(url)}:`;
  const listeners = new Map(), installed = [], removed = [], networkRequests = [];
  const cache = {
    keys: async () => [],
    put(request) { installed.push(request); },
    match: (url) => url === root || url === root + "index.html" ?
      new Response("<!doctype html><title>Offline</title>", { headers: { "content-type": "text/html; charset=utf-8" } }) : url
  };
  const caches = { keys: () => [prefix(root) + "old", prefix(root) + "new", prefix(sibling) + "old", "private-cache"],
    delete: (key) => removed.push(key), open: () => cache };
  const execution = (scope, add, fetcher = async (url) => {
    if (url instanceof Request) return new Response("offline asset");
    networkRequests.push(typeof url === "string" ? url : url.url || url.href); throw new TypeError("offline");
  }) => vm.runInNewContext(worker, { URL, Request, Response, Headers, AbortController, setTimeout, clearTimeout, caches, fetch: fetcher,
    self: { location: { href: root + "offline-worker.js" }, registration: { scope }, clients: { claim() {}, matchAll: async () => [] },
      skipWaiting() {}, addEventListener: add } });
  execution(root, (type, fn) => listeners.set(type, fn));
  const delivered = (type, url, props = {}) => {
    let pending;
    const callback = (promise) => { pending = promise; };
    listeners.get(type)({ request: { url, method: "GET", headers: new Headers(), ...props }, waitUntil: callback, respondWith: callback });
    return pending;
  };
  assert.equal(listeners.has("install"), false);
  let warming;
  listeners.get("message")({ data: { type: "FOOD_PASSPORT_WARM_STATIC" }, waitUntil: promise => { warming = promise; } });
  await warming;
  assert.deepEqual(installed.map((req) => req.url), [root, ...paths.slice(1).map((path) => root + path)]);
  assert.ok(installed.every((req) => req.credentials === "omit" && req.redirect === "error"));
  await delivered("activate");
  assert.deepEqual(removed, [prefix(root) + "old"]);
  const home = (path = "") => delivered("fetch", root + path, { mode: "navigate" });
  for (const entry of ["", "?globeStyle=pixel", "index.html?globeStyle=vector"]) {
    const restored = await home(entry);
    assert.match(await restored.text(), /<title>Offline<\/title>/);
    assert.equal(restored.url, "");
    assert.equal(restored.headers.get("content-type"), "text/html; charset=utf-8");
  }
  assert.deepEqual(networkRequests, [root, root + "?globeStyle=pixel", root + "index.html?globeStyle=vector"]);
  assert.equal(home("data/manifest.json"), undefined);
  assert.equal(await delivered("fetch", root + "data/manifest.json"), root + "data/manifest.json");
  assert.equal(await delivered("fetch", root + "assets/passports/marks.svg#journey"), root + "assets/passports/marks.svg");
  assert.equal(await delivered("fetch", root + "assets/passports/antarctica/page-01.webp"), root + "assets/passports/antarctica/page-01.webp");
  for (const url of [sibling, root + "api/profile", root + "api/account/state", root + "auth/v1/token",
    root + "version.json", "https://example.com/project/", "https://other.example/restaurants.json"]) {
    assert.equal(delivered("fetch", url), undefined, url);
  }
  assert.equal(delivered("fetch", root + "app/boot.mjs", { method: "POST" }), undefined);
  assert.equal(delivered("fetch", root + "app/boot.mjs", { headers: new Headers({ authorization: "test" }) }), undefined);
  const cachedHtml = await (await home()).text();
  assert.doesNotMatch(cachedHtml, /authenticated|account-session|FP-[A-HJ-NP-Z2-9]{8}|Bearer /);
  execution("https://example.com/project/", () => assert.fail("Worker must reject a site-wide scope"));
  let signout;
  listeners.get("message")({ data: { type: "FOOD_PASSPORT_SIGNED_OUT" }, waitUntil: (promise) => { signout = promise; } });
  await signout;
  assert.ok(removed.includes(prefix(root) + "new"));
});

test("a mistaken offline list cannot cache account, auth or private paths", async () => {
  const root = "https://example.com/project/r10/";
  const worker = (await readFile(new URL("../scripts/offline-worker.js", import.meta.url), "utf8"))
    .replace("/* offline-files */ []", JSON.stringify(["index.html", "data/manifest.json", "api/account/state",
      "auth/v1/token", "version.json", "offline-worker.js", "../private/secret.json", "private/backup.json"]))
    .replace("offline-build-version", "guard-test");
  const installed = [];
  const listeners = new Map();
  const cache = { keys: async () => [], put(request) { installed.push(request.url); }, match: () => undefined };
  vm.runInNewContext(worker, { URL, Request, Response, Headers, AbortController, setTimeout, clearTimeout, fetch: async () => new Response("asset"),
    caches: { keys: () => [], delete() {}, open: () => cache },
    self: { location: { href: root + "offline-worker.js" }, registration: { scope: root },
      clients: { claim() {}, matchAll: async () => [] }, skipWaiting() {}, addEventListener: (type, fn) => listeners.set(type, fn) } });
  await new Promise((resolve, reject) => {
    let pending;
    listeners.get("message")({ data: { type: "FOOD_PASSPORT_WARM_STATIC" }, waitUntil: (promise) => { pending = promise; } });
    Promise.resolve(pending).then(resolve, reject);
  });
  assert.deepEqual(installed, [root, root + "data/manifest.json"]);
  for (const path of ["api/account/state", "auth/v1/token", "version.json", "offline-worker.js", "../private/secret.json"]) {
    assert.equal(listeners.get("fetch")({ request: { url: root + path, method: "GET", headers: new Headers() },
      respondWith() { assert.fail(`must not intercept ${path}`); } }), undefined, path);
  }
});

test("offline worker activates even when a restricted PWA cannot precache every asset", async () => {
  const root = "https://example.com/project/r10/";
  const worker = (await readFile(new URL("../scripts/offline-worker.js", import.meta.url), "utf8"))
    .replace("/* offline-files */ []", JSON.stringify(["index.html", "data/manifest.json"]))
    .replace("/* noindex */ false", "true")
    .replace("offline-build-version", "partial-cache");
  const stored = [];
  let skipped = false;
  const cache = {
    keys: async () => [],
    put(request) { stored.push(request.url); },
    match: () => undefined
  };
  const listeners = new Map();
  vm.runInNewContext(worker, { URL, Request, Response, Headers, AbortController, setTimeout, clearTimeout,
    fetch: async (request) => request.url.endsWith("data/manifest.json") ?
      new Response("unauthorized", { status: 401 }) : new Response("ok"),
    caches: { keys: () => [], delete() {}, open: () => cache },
    self: { location: { href: root + "offline-worker.js" }, registration: { scope: root },
      clients: { claim() {}, matchAll: async () => [] }, skipWaiting: () => { skipped = true; },
      addEventListener: (type, fn) => listeners.set(type, fn) } });
  let pending;
  listeners.get("activate")({ waitUntil: (promise) => { pending = promise; } });
  await pending;
  assert.equal(skipped, false);
  listeners.get("message")({ data: { type: "FOOD_PASSPORT_WARM_STATIC" }, waitUntil: promise => { pending = promise; } });
  await pending;
  assert.deepEqual(stored, [root]);
});

test("restricted worker never serves cached protected HTML when authorization is unavailable", async () => {
  const root = "https://example.com/project/r10/";
  const worker = (await readFile(new URL("../scripts/offline-worker.js", import.meta.url), "utf8"))
    .replace("/* offline-files */ []", JSON.stringify(["app/boot.mjs", "data/manifest.json"]))
    .replace("/* noindex */ false", "true")
    .replace("offline-build-version", "restricted-offline");
  const cache = {
    match: () => new Response("<!doctype html><title>Protected</title>", { headers: { "content-type": "text/html" } }),
    put: async () => {}
  };
  const listeners = new Map();
  vm.runInNewContext(worker, { URL, Request, Response, Headers, AbortController, setTimeout, clearTimeout,
    fetch: async () => { throw new TypeError("offline"); },
    caches: { keys: () => [], delete() {}, open: () => cache },
    self: { location: { href: root + "offline-worker.js" }, registration: { scope: root },
      clients: { claim() {}, matchAll: async () => [] }, skipWaiting() {}, addEventListener: (type, fn) => listeners.set(type, fn) } });
  let pending;
  listeners.get("fetch")({ request: { url: root, method: "GET", headers: new Headers(), mode: "navigate" },
    respondWith: (promise) => { pending = promise; } });
  const response = await pending;
  assert.equal(response.status, 503);
  assert.equal(await response.text(), "Offline");
});

test("the V0.3 offline build precaches the passport artwork and only public assets", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "food-passport-offline-test-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  await Promise.all(["app", "assets", "data", "scripts", "index.html", "legacy-migration.html", "sitemap.xml", "manifest.webmanifest"].map((path) =>
    cp(new URL(`../${path}`, import.meta.url), join(directory, path), { recursive: true })));
  await promisify(execFile)(process.execPath, [
    join(directory, "scripts/generate-data.mjs"), "--acceptance", "food-passport-acceptance-test", "--offline"
  ]);
  const worker = await readFile(join(directory, "dist/offline-worker.js"), "utf8");
  const bundle = JSON.parse(worker.match(/^const PUBLIC_FILES = (\[.*\]);$/m)[1]);
  const distEntries = await readdir(join(directory, "dist"));
  const namespace = distEntries.find((name) => /^app-[a-f0-9]{12}$/.test(name))?.slice(4);
  assert.ok(namespace, "build must emit a content-addressed namespace");
  for (const publicFile of [
    `app-${namespace}/theme-boot.js`,
    `app-${namespace}/passport/reader.css`, `app-${namespace}/passport/config.json`,
    `assets-${namespace}/passports/marks.svg`,
    `assets-${namespace}/passports/antarctica/page-01.webp`,
    `assets-${namespace}/passports/asia/emblem.webp`,
    `assets-${namespace}/passports/stamps/archive/countries/hk.webp`,
    `assets-${namespace}/passports/stamps/archive/countries/mo.webp`,
    `assets-${namespace}/brand/v1.0/01_Standard_Logo/culipassia_icon_transparent.svg`,
    `assets-${namespace}/brand/v1.0/03_Web_Favicon/web_navbar_logo_dark.svg`, "favicon.ico",
    `manifest-${namespace}.webmanifest`,
    `assets-${namespace}/brand/v1.0/04_App_PWA/ivory_bg/pwa-maskable-ivory-512x512.png`
  ]) {
    assert.ok(bundle.includes(publicFile), publicFile);
  }
  assert.ok(!bundle.some((path) => path.includes("assets/passports/stamps/countries/hk.webp") ||
    path.includes("assets/passports/stamps/countries/mo.webp")));
  assert.ok(bundle.every((path) => !path.startsWith("brand-preview/")));
  assert.ok(bundle.some((path) => new RegExp(`^data-${namespace}/global/cameraIndex-`).test(path)));
  assert.ok(bundle.some((path) => new RegExp(`^data-${namespace}/cities/tokyo/`).test(path)));
  assert.ok(bundle.every((path) => !/(^|\/)(?:\.\.|private|backups|staging|profile)(?:\/|$)/.test(path)));
  assert.ok(bundle.every((path) => !/^(?:api|auth|server|supabase)(?:\/|$)/.test(path)));
  assert.ok(bundle.every((path) => !/^(?:(?:app|data|assets)\/|manifest\.webmanifest$)/.test(path)),
    "versioned worker must not pre-cache canonical paths");
  assert.ok(!bundle.some((path) => /(^|\/)offline-worker(?:-[a-f0-9]+)?\.js$/.test(path)));
  assert.ok(!bundle.includes("version.json") && !bundle.includes("offline-worker.js"));
  assert.ok(!worker.includes("HOME_HTML") && !worker.includes("<!doctype html") && !worker.includes("<html"),
    "public worker must not embed the protected HTML shell");
  assert.doesNotMatch(worker, /SUPABASE_SERVICE_ROLE_KEY|RESEND_API_KEY|ACCOUNT_RATE_SECRET|alice@example/);
  const version = JSON.parse(await readFile(join(directory, "dist/version.json"), "utf8"));
  assert.deepEqual(Object.keys(version).sort(), ["build", "manifestVersion"]);
  const versionedWorker = await readFile(join(directory, `dist/offline-worker-${version.build}.js`), "utf8");
  assert.equal(versionedWorker, worker);
  const home = await readFile(join(directory, "dist/index.html"), "utf8");
  assert.ok(home.includes(`./app-${namespace}/boot.mjs`));
  assert.ok(home.includes(`./manifest-${namespace}.webmanifest`));
  assert.doesNotMatch(home, /["']\.\/(?:app|assets)\//);
  const versionedManifest = JSON.parse(await readFile(join(directory, `dist/data-${namespace}/manifest.json`), "utf8"));
  const versionedGeography = JSON.parse(await readFile(join(directory, "dist", `data-${namespace}`,
    versionedManifest.global.geographyUrl), "utf8"));
  assert.match(versionedGeography.ownershipResourceUrl,
    new RegExp(`^../../assets-${namespace}/maps/country-ownership\\.png$`));
  assert.match(versionedGeography.boundaryResourceUrl,
    new RegExp(`^../../assets-${namespace}/maps/ne-50m-admin0\\.geojson$`));
  assert.equal(versionedGeography.contentVersion, versionedManifest.global.geographyVersion);
  const canonicalManifest = JSON.parse(await readFile(join(directory, "dist/data/manifest.json"), "utf8"));
  assert.notEqual(canonicalManifest.global.geographyVersion, versionedManifest.global.geographyVersion);
  await promisify(execFile)(process.execPath, [join(directory, "scripts/generate-data.mjs"), "--offline"]);
  const releaseMode = await readFile(join(directory, "dist/app/release-mode.mjs"), "utf8");
  assert.match(releaseMode, /acceptanceNamespace = null/);
  assert.match(releaseMode, /offlineEnabled = true/);
  assert.match(releaseMode, /accountPilot = false/);
  const releaseWorker = await readFile(join(directory, "dist/offline-worker.js"), "utf8");
  assert.match(releaseWorker, /const BUILD = "[a-f0-9]+"/);
  assert.doesNotMatch(releaseWorker, /app\/acceptance\.mjs/);
});





 test("retired-origin navigation passes through and protected official navigation preserves opaque redirects", async () => {
  const worker = (await readFile(new URL("../scripts/offline-worker.js", import.meta.url), "utf8"))
    .replace("/* offline-files */ []", JSON.stringify(["app/boot.mjs"])).replace("/* noindex */ false", "true");
  const redirect = { type: "opaqueredirect", status: 0 };
  for (const root of ["https://foodpassport.net/", "https://www.foodpassport.net/", "https://culipassia.com/"]) {
    const listeners = new Map();
    vm.runInNewContext(worker, { URL, Request, Response, Headers, AbortController, setTimeout, clearTimeout, fetch: async () => redirect,
      caches: { open: () => { assert.fail("a redirect must not fall back to cached HTML"); } },
      self: { location: { href: root + "offline-worker.js" }, registration: { scope: root },
        clients: { claim() {}, matchAll: async () => [] }, skipWaiting() {}, addEventListener: (type, fn) => listeners.set(type, fn) } });
    let pending;
    listeners.get("fetch")({ request: { url: root + "?migration=alpha", method: "GET", headers: new Headers(), mode: "navigate" }, respondWith: value => { pending = value; } });
    if (root.includes("foodpassport.net")) assert.equal(pending, undefined);
    else assert.equal(await pending, redirect);
  }
});

test("a stalled static download cannot block an update and is retried on demand", async () => {
  const root = "https://example.com/";
  const icon = "assets/brand/v1.0/favicon.svg";
  const artwork = "assets/passports/artwork.webp";
  const worker = (await readFile(new URL("../scripts/offline-worker.js", import.meta.url), "utf8"))
    .replace("/* offline-files */ []", JSON.stringify([artwork, icon]));
  const listeners = new Map();
  const files = new Map();
  let skipped = false;
  let stall = true;
  let stalledSignal;
  const cache = {
    keys: async () => [...files.keys()].map(url => new Request(url)),
    match: async url => files.get(url)?.clone(),
    put: async (request, response) => files.set(request.url || request, response)
  };
  vm.runInNewContext(worker, { URL, Request, Response, Headers, AbortController,
    setTimeout: callback => setTimeout(callback, 20), clearTimeout,
    fetch: async request => {
      if (stall && request.url.endsWith(artwork)) {
        stalledSignal = request.signal;
        return new Promise(() => {});
      }
      return new Response("asset");
    },
    caches: { open: async () => cache },
    self: { location: { href: root + "offline-worker.js" }, registration: { scope: root },
      skipWaiting: () => { skipped = true; }, addEventListener: (type, fn) => listeners.set(type, fn) }
  });
  let pending;
  assert.equal(listeners.has("install"), false);
  assert.equal(skipped, false);
  assert.equal(stalledSignal, undefined);
  listeners.get("message")({ data: { type: "FOOD_PASSPORT_WARM_STATIC" }, waitUntil: promise => { pending = promise; } });
  await pending;
  assert.ok(stalledSignal.aborted);
  assert.deepEqual([...files.keys()], [root + icon]);
  stall = false;
  let response, cacheWrite;
  listeners.get("fetch")({
    request: new Request(root + artwork),
    respondWith: promise => { response = promise; },
    waitUntil: promise => { cacheWrite = promise; }
  });
  assert.equal(await (await response).text(), "asset");
  await cacheWrite;
  assert.ok(files.has(root + artwork));
});

test("versioned worker isolates caches between builds and never stores legacy paths", async () => {
  const root = "https://example.com/";
  const oldBuild = "a".repeat(20), newBuild = "b".repeat(20);
  const files = ["app-abc123def456/boot.mjs", "data-abc123def456/manifest.json",
    "assets-abc123def456/maps/country-ownership.png", "assets-abc123def456/passports/marks.svg",
    "manifest-abc123def456.webmanifest"];
  const worker = (await readFile(new URL("../scripts/offline-worker.js", import.meta.url), "utf8"))
    .replace("/* offline-files */ []", JSON.stringify(files))
    .replace("offline-build-version", newBuild);
  const prefix = (url) => `food-passport-public:${encodeURIComponent(url)}:`;
  const listeners = new Map();
  const currentFiles = new Map();
  const oldFiles = new Map([[root + "app/boot.mjs", new Response("old boot")]]);
  const cacheWrites = [], networkRequests = [];
  const cache = {
    keys: async () => [...currentFiles.keys()].map((url) => new Request(url)),
    match: async (url) => currentFiles.get(url)?.clone(),
    put: async (request, response) => { cacheWrites.push(request.url || request); currentFiles.set(request.url || request, response); }
  };
  const caches = {
    keys: async () => [prefix(root) + oldBuild, prefix(root) + newBuild, "unrelated"],
    delete: async () => {},
    open: async (name) => name === prefix(root) + newBuild ? cache : {
      keys: async () => [...oldFiles.keys()].map((url) => new Request(url)),
      match: async (url) => oldFiles.get(url)?.clone()
    },
    match: async (url, options) => options?.cacheName === prefix(root) + oldBuild ? oldFiles.get(url)?.clone() : undefined
  };
  const execution = (clients = { claim() {}, matchAll: async () => [] }) => vm.runInNewContext(worker, {
    URL, Request, Response, Headers, AbortController, setTimeout, clearTimeout,
    caches,
    fetch: async (request) => {
      const url = typeof request === "string" ? request : request.url;
      networkRequests.push(url);
      return new Response("net:" + url);
    },
    self: { location: { href: root + `offline-worker-${newBuild}.js` }, registration: { scope: root },
      clients, skipWaiting() {}, addEventListener: (type, fn) => listeners.set(type, fn) }
  });
  execution();
  const deliver = (clientId, url, props = {}) => {
    let result;
    listeners.get("fetch")({ request: { url, method: "GET", headers: new Headers(), ...props },
      clientId, respondWith: (value) => { result = value; }, waitUntil() {} });
    return result;
  };
  const message = (data, source = { id: "current" }) => {
    let pending;
    listeners.get("message")({ data, source, waitUntil: (value) => { pending = value; } });
    return pending;
  };
  message({ type: "FOOD_PASSPORT_PAGE_BUILD", build: oldBuild }, { id: "legacy" });
  message({ type: "FOOD_PASSPORT_PAGE_BUILD", build: newBuild }, { id: "current" });
  assert.equal(await (await deliver("legacy", root + "app/boot.mjs")).text(), "old boot");
  assert.deepEqual(cacheWrites, []);
  const legacyMiss = await deliver("legacy", root + "data/old-city.json");
  assert.equal(await legacyMiss.text(), "net:" + root + "data/old-city.json");
  const legacyVersioned = await deliver("legacy", root + "app-abc123def456/boot.mjs");
  assert.equal(await legacyVersioned.text(), "net:" + root + "app-abc123def456/boot.mjs");
  assert.deepEqual(cacheWrites, [], "legacy page reads must never populate the current cache");
  networkRequests.length = 0;
  assert.equal(deliver("current", root + "app/boot.mjs"), undefined, "current page must not intercept canonical paths");
  const currentFirst = await deliver("current", root + "app-abc123def456/boot.mjs");
  assert.equal(await currentFirst.text(), "net:" + root + "app-abc123def456/boot.mjs");
  assert.deepEqual(cacheWrites, [root + "app-abc123def456/boot.mjs"]);
  const currentSecond = await deliver("current", root + "app-abc123def456/boot.mjs");
  assert.equal(await currentSecond.text(), "net:" + root + "app-abc123def456/boot.mjs");
  assert.equal(networkRequests.filter((url) => url === root + "app-abc123def456/boot.mjs").length, 1);

  // A mismatched build must not warm this worker's cache; matching warm only
  // requests versioned paths in priority order (manifest/brand -> app/data/maps -> artwork).
  currentFiles.clear();
  networkRequests.length = 0;
  await message({ type: "FOOD_PASSPORT_WARM_STATIC", build: oldBuild });
  assert.deepEqual(networkRequests, []);
  await message({ type: "FOOD_PASSPORT_WARM_STATIC", build: newBuild }, { id: "current" });
  assert.deepEqual(networkRequests, [
    root + "manifest-abc123def456.webmanifest",
    root + "app-abc123def456/boot.mjs",
    root + "data-abc123def456/manifest.json",
    root + "assets-abc123def456/maps/country-ownership.png",
    root + "assets-abc123def456/passports/marks.svg"
  ]);
  assert.ok(networkRequests.every((url) => !/^\/(?:app|data|assets)\//.test(url.slice(root.length))));
});

test("a confirmed update waits if another in-scope tab would reload itself", async () => {
  const root = "https://example.com/app/";
  const worker = (await readFile(new URL("../scripts/offline-worker.js", import.meta.url), "utf8"))
    .replace("/* offline-files */ []", JSON.stringify(["app/boot.mjs"]))
    .replace("offline-build-version", "candidate");
  const listeners = new Map();
  const requester = { id: "owner", url: root };
  const legacy = { id: "legacy", url: root, postMessage() {} };
  const modern = { id: "modern", url: root, postMessage(data, [port]) { port.postMessage({ supported: true }); } };
  const sibling = { id: "sibling", url: "https://example.com/other/" };
  let windows = [requester, legacy, sibling], skips = 0;
  vm.runInNewContext(worker, { URL, MessageChannel, clearTimeout,
    setTimeout: (callback) => setTimeout(callback, 25),
    self: { location: { href: root + "offline-worker.js" }, registration: { scope: root },
      clients: { matchAll: async () => windows }, skipWaiting: async () => { skips++; },
      addEventListener: (type, fn) => listeners.set(type, fn) } });
  const send = async (type, source = requester) => {
    let pending, reply;
    listeners.get("message")({ data: { type }, source, ports: [{ postMessage(value) { reply = value; } }],
      waitUntil(promise) { pending = promise; } });
    await pending;
    return reply;
  };
  assert.equal((await send("FOOD_PASSPORT_BUILD")).build, "candidate");
  assert.equal((await send("SKIP_WAITING", sibling)).accepted, false);
  assert.equal((await send("SKIP_WAITING")).blocked, true);
  assert.equal(skips, 0);
  windows = [requester, modern, sibling];
  assert.equal((await send("SKIP_WAITING")).accepted, true);
  assert.equal(skips, 1);
});
