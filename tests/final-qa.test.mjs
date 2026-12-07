import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import test from "node:test";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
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

test("the offline worker serves only its own preview's exact public bundle", async () => {
  const root = "https://example.com/project/preview/r10/";
  const sibling = "https://example.com/project/preview/r9/";
  const paths = ["index.html", "app/boot.mjs", "data/manifest.json", "assets/passports/marks.svg"];
  const worker = (await readFile(new URL("../scripts/offline-worker.js", import.meta.url), "utf8"))
    .replace("/* offline-files */ []", JSON.stringify(paths)).replace("offline-build-version", "new");
  const prefix = (url) => `food-passport-public:${encodeURIComponent(url)}:`;
  const listeners = new Map(), installed = [], removed = [], networkRequests = [];
  const onlineHome = new Response("online", { headers: { "content-type": "text/html; charset=utf-8" } });
  let networkHome = onlineHome;
  let cachedHome = new Response("offline", { headers: { "content-type": "text/html" } });
  let skipped = false;
  const cache = {
    addAll(requests) { installed.push(...requests); },
    match: (url) => url === root ? cachedHome : url
  };
  const caches = { keys: () => [prefix(root) + "old", prefix(root) + "new", prefix(sibling) + "old", "private-cache"],
    delete: (key) => removed.push(key), open: () => cache };
  const execution = (scope, add) => vm.runInNewContext(worker, { URL, Request, Response, caches,
    async fetch(url, options) {
      networkRequests.push([url.href, options]);
      if (!networkHome) throw new TypeError("offline");
      return networkHome;
    },
    self: { location: { href: root + "offline-worker.js" }, registration: { scope }, clients: { claim() {} },
      skipWaiting() { assert.equal(installed.length, paths.length); skipped = true; }, addEventListener: add } });
  execution(root, (type, fn) => listeners.set(type, fn));
  const delivered = (type, url, props = {}) => {
    let pending;
    const callback = (promise) => { pending = promise; };
    listeners.get(type)({ request: { url, method: "GET", headers: new Headers(), ...props }, waitUntil: callback, respondWith: callback });
    return pending;
  };
  await delivered("install");
  assert.deepEqual(installed.map((req) => req.url), [root, ...paths.slice(1).map((path) => root + path)]);
  assert.ok(installed.every((req) => req.credentials === "omit" && req.redirect === "error"));
  assert.ok(skipped);
  await delivered("activate");
  assert.deepEqual(removed, [prefix(root) + "old"]);
  const home = (path = "") => delivered("fetch", root + path, { mode: "navigate" });
  assert.equal(await home("?globeStyle=pixel"), onlineHome);
  assert.equal(await home("index.html?globeStyle=vector"), onlineHome);
  assert.deepEqual(networkRequests.map(([url]) => url), [root + "?globeStyle=pixel", root + "?globeStyle=vector"]);
  assert.ok(networkRequests.every(([, options]) => options.redirect === "error" && options.cache === "no-cache"));
  networkHome = null;
  assert.equal(await home(), cachedHome);
  assert.equal(await home("index.html"), cachedHome);
  networkHome = new Response("unavailable", { status: 503 });
  assert.equal(await home(), cachedHome);
  Object.defineProperty(cachedHome, "redirected", { value: true });
  assert.equal((await home()).type, "error");
  cachedHome = Response.redirect(root);
  assert.equal((await home()).type, "error");
  cachedHome = new Response("{}");
  assert.equal((await home()).type, "error");
  networkHome = onlineHome;
  assert.equal(await home(), onlineHome);
  assert.equal(home("data/manifest.json"), undefined);
  assert.equal(await delivered("fetch", root + "data/manifest.json"), root + "data/manifest.json");
  assert.equal(await delivered("fetch", root + "assets/passports/marks.svg#europe"), root + "assets/passports/marks.svg");
  for (const url of [sibling, root + "api/profile", "https://example.com/project/", "https://other.example/restaurants.json"]) {
    assert.equal(delivered("fetch", url), undefined, url);
  }
  assert.equal(delivered("fetch", root + "app/boot.mjs", { method: "POST" }), undefined);
  assert.equal(delivered("fetch", root + "app/boot.mjs", { headers: new Headers({ authorization: "test" }) }), undefined);
  execution("https://example.com/project/", () => assert.fail("Worker must reject a site-wide scope"));
});

test("the V0.3 offline build precaches the passport artwork and only public assets", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "food-passport-offline-test-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  await Promise.all(["app", "assets", "data", "scripts", "index.html", "manifest.webmanifest"].map((path) =>
    cp(new URL(`../${path}`, import.meta.url), join(directory, path), { recursive: true })));
  await promisify(execFile)(process.execPath, [
    join(directory, "scripts/generate-data.mjs"), "--acceptance", "food-passport-acceptance-test", "--offline"
  ]);
  const worker = await readFile(join(directory, "dist/offline-worker.js"), "utf8");
  const bundle = JSON.parse(worker.match(/^const PUBLIC_FILES = (\[.*\]);$/m)[1]);
  for (const publicFile of ["app/passport/reader.css", "app/passport/config.json", "assets/passports/marks.svg", "assets/branding/food-passport-mark.png"]) {
    assert.ok(bundle.includes(publicFile), publicFile);
  }
  assert.ok(bundle.some((path) => /^data\/global\/cameraIndex-/.test(path)));
  assert.ok(bundle.some((path) => /^data\/cities\/tokyo\//.test(path)));
  assert.ok(bundle.every((path) => !/(^|\/)(?:\.\.|private|backups|staging|profile)(?:\/|$)/.test(path)));
});
