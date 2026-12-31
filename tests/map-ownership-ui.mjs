// RC6.26 map ownership / highlight / picking acceptance. Runs against a local
// built site without contacting production or real user data.
//   npm run data:build   (or node scripts/build-restricted.mjs)
//   node tests/map-ownership-ui.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium, devices } from "playwright";

const root = path.resolve(process.env.MAP_UI_DIST || "dist");
const mime = {
  ".mjs": "text/javascript", ".js": "text/javascript", ".html": "text/html", ".json": "application/json",
  ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".geojson": "application/geo+json"
};
const server = createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, "http://127.0.0.1");
    if (pathname.startsWith("/api/")) { response.writeHead(503); response.end(); return; }
    const relative = pathname === "/" ? "/index.html" : decodeURIComponent(pathname);
    const file = path.resolve(root, "." + relative);
    if (!file.startsWith(root + path.sep)) throw new Error("invalid path");
    const bytes = await readFile(file);
    response.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
    response.end(bytes);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain" });
    response.end("not found");
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });

async function waitReady(page) {
  await page.goto(base);
  await page.waitForFunction(() => document.documentElement.dataset.appReady === "true" &&
    Boolean(window.foodPassportExplore && window.__FOOD_TAXONOMY));
  await page.waitForFunction(() => performance.getEntriesByName("pixel-map-ready").length > 0, null, { timeout: 15000 });
  await page.waitForFunction(() => [...document.querySelectorAll(".globe-label")].some((node) =>
    node.classList.contains("is-visible")), null, { timeout: 15000 });
}
async function diagnostics(page) {
  return page.evaluate(() => window.foodPassportExplore.globeDiagnostics());
}
async function waitDiag(page, predicate, timeout = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await diagnostics(page);
    if (predicate(value)) return value;
    await page.waitForTimeout(50);
  }
  throw new Error(`waitDiag timeout: ${JSON.stringify(await diagnostics(page))}`);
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
    const { projectUnit } = await import("/app/globe/camera.mjs");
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
function canvasToClient(rect, point, diag) {
  return {
    x: rect.x + point.x / diag.canvas.width * rect.width,
    y: rect.y + point.y / diag.canvas.height * rect.height
  };
}
async function pointOnCanvas(page, lat, lon) {
  const data = await page.evaluate(async ({ lat, lon }) => {
    const diag = window.foodPassportExplore.globeDiagnostics();
    const { projectUnit } = await import("/app/globe/camera.mjs");
    const [px, py] = projectUnit(lat, lon, diag.center.lat, diag.center.lon);
    return {
      x: diag.canvas.centerX + diag.canvas.radius * diag.zoom * px,
      y: diag.canvas.centerY - diag.canvas.radius * diag.zoom * py,
      diag
    };
  }, { lat, lon });
  const rect = await page.locator("#earth").boundingBox();
  return canvasToClient(rect, data, data.diag);
}
async function seedFutureCatalog(page) {
  await page.route(/\/data-[a-f0-9]+\/cities\/tokyo\/[^/]+\.json$/, async (route) => {
    const response = await route.fetch();
    const catalog = await response.json();
    const baseRow = catalog.restaurants.find((row) => row.release_status === "verified");
    const places = [["cn.hong-kong", 22.27, 114.17], ["cn.macao", 22.2, 113.55], ["cn.taiwan", 25.08, 121.52]];
    const future = places.map(([node, lat, lon]) => {
      const row = structuredClone(baseRow);
      row.id = `future-${node}`;
      row.name = `Future ${node}`;
      row.country_id = "cn";
      row.cuisine_country_ids = ["cn"];
      row.cuisine_region_ids = [node];
      row.lat = lat; row.lon = lon;
      for (const key of ["passport_award_country_id", "passport_award_cuisine_region_ids", "cuisine_region_status",
        "cuisine_area_id", "legacy_favorite_key", "brand_id", "brand_name", "branch_name"]) delete row[key];
      return row;
    });
    catalog.restaurants.push(...future);
    if (catalog.publishedRecordCount !== undefined) catalog.publishedRecordCount = catalog.restaurants.length;
    await route.fulfill({ response, body: JSON.stringify(catalog) });
  });
}

const viewports = {
  desktop: { viewport: { width: 1366, height: 900 } },
  mobile: devices["Pixel 7"]
};
const MAINLAND = [34.0, 108.5];
const TAIWAN = [23.8, 120.95];

try {
  for (const [viewName, viewport] of Object.entries(viewports)) {
    for (const scheme of ["dark", "light"]) {
      const context = await browser.newContext({ ...viewport, reducedMotion: "reduce", serviceWorkers: "block", colorScheme: scheme });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await waitReady(page);
      await goCountry(page);
      await waitDiag(page, (value) => value.highlighted === "cn" && value.level === "country");
      let diag = await diagnostics(page);
      assert.deepEqual(diag.selectedOwners, [46, 196, 197, 198]);
      for (const [name, [lat, lon, expected]] of Object.entries({
        taipei: [25.033, 121.565, "cn"], kaohsiung: [22.627, 120.302, "cn"],
        hongKong: [22.319, 114.169, "cn"], macau: [22.198, 113.544, "cn"],
        beijing: [39.904, 116.407, "cn"], tokyo: [35.68, 139.76, "jp"]
      })) {
        const picked = await page.evaluate(({ lat, lon }) => window.foodPassportExplore.pickCountryAt(lat, lon), { lat, lon });
        assert.equal(picked, expected, `${viewName}/${scheme} pick ${name}`);
      }
      const selectedMainland = await sampleColor(page, ...MAINLAND);
      const selectedTaiwan = await sampleColor(page, ...TAIWAN);
      assert.ok(selectedMainland.visible && selectedHighlighted(selectedMainland), `${viewName}/${scheme} selected mainland ${JSON.stringify(selectedMainland)}`);
      assert.ok(selectedTaiwan.visible && selectedHighlighted(selectedTaiwan), `${viewName}/${scheme} selected Taiwan ${JSON.stringify(selectedTaiwan)}`);

      // Deselect to region level: both return to the same unselected land rule.
      await page.locator("#level-up").click();
      await waitDiag(page, (value) => value.level === "region" && value.highlighted === null);
      const unselectedMainland = await sampleColor(page, ...MAINLAND);
      const unselectedTaiwan = await sampleColor(page, ...TAIWAN);
      assert.ok(unselectedMainland.visible && unselectedMainland.classification === "land", `${viewName}/${scheme} unselected mainland ${JSON.stringify(unselectedMainland)}`);
      assert.ok(unselectedTaiwan.visible && unselectedTaiwan.classification === "land", `${viewName}/${scheme} unselected Taiwan ${JSON.stringify(unselectedTaiwan)}`);

      // Re-select China and enter local cuisine level; all China map regions stay highlighted.
      await goCountry(page);
      await waitDiag(page, (value) => value.highlighted === "cn" && value.level === "country");
      const chinaLabel = page.locator('.globe-label.is-visible[data-kind="country"][data-node-id="cn"]');
      await chinaLabel.waitFor({ state: "visible", timeout: 5000 });
      assert.ok(await chinaLabel.count() > 0, `${viewName}/${scheme} China country label visible`);
      await chinaLabel.click();
      await waitDiag(page, (value) => value.focus === "cn" && (value.level === "local" || value.level === "country"));
      if ((await diagnostics(page)).level !== "local") {
        const shortcut = page.locator('[data-local-shortcut^="cn."]').first();
        await shortcut.click();
        await waitDiag(page, (value) => value.level === "local");
      }
      if (await page.locator("#focus-local-shortcuts").count()) {
        await page.locator("#focus-local-shortcuts").evaluate((node) => { node.open = true; });
      }
      const hunan = page.locator('[data-local-shortcut="cn.hunan"]');
      if (await hunan.count()) {
        await hunan.click();
        await waitDiag(page, (value) => value.filter?.open === true && value.filter.kind === "local" && value.filter.id === "cn.hunan");
      }
      diag = await diagnostics(page);
      assert.equal(diag.highlighted, "cn");
      assert.deepEqual(diag.selectedOwners, [46, 196, 197, 198]);
      assert.equal(await page.locator('.globe-label[data-node-id="hk"], .globe-label[data-node-id="mo"], .globe-label[data-node-id="tw"]').count(), 0);
      const localMainland = await sampleColor(page, ...MAINLAND);
      const localTaiwan = await sampleColor(page, ...TAIWAN);
      assert.ok(localMainland.visible && selectedHighlighted(localMainland), `${viewName}/${scheme} local mainland ${JSON.stringify(localMainland)}`);
      assert.ok(localTaiwan.visible && selectedHighlighted(localTaiwan), `${viewName}/${scheme} local Taiwan ${JSON.stringify(localTaiwan)}`);
      await page.locator("#level-up").click();
      await waitDiag(page, (value) => value.level === "country" && value.highlighted === "cn");
      assert.deepEqual((await diagnostics(page)).selectedOwners, [46, 196, 197, 198]);

      // Single-tap country-level picking on Taiwan enters China, never an archived node.
      await page.locator("#panel-close").click();
      const taiwanPoint = await pointOnCanvas(page, ...TAIWAN);
      await page.mouse.click(taiwanPoint.x, taiwanPoint.y);
      await waitDiag(page, (value) => value.filter?.open === true && value.filter.id === "cn" && value.filter.kind === "country");
      diag = await diagnostics(page);
      assert.equal(diag.focus, "cn");
      assert.equal(diag.highlighted, "cn");
      assert.deepEqual(diag.selectedOwners, [46, 196, 197, 198]);
      assert.match(await page.locator("#focus-title").innerText(), /中餐/);
      assert.deepEqual(errors, [], `${viewName}/${scheme} page errors`);
      console.log(`PASS map ownership UI ${viewName}/${scheme}: unified coloring, deselect restore, local level, single-tap picking`);
      await context.close();
    }
  }

  // Future China L4 rows: independent anchors, local labels, focus and filters.
  const futureContext = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: "reduce", serviceWorkers: "block" });
  const futurePage = await futureContext.newPage();
  await seedFutureCatalog(futurePage);
  await waitReady(futurePage);
  await goCountry(futurePage);
  await waitDiag(futurePage, (value) => value.highlighted === "cn" && value.level === "country");
  await futurePage.locator('.globe-label.is-visible[data-kind="country"][data-node-id="cn"]').click();
  await waitDiag(futurePage, (value) => value.focus === "cn" && (value.level === "local" || value.level === "country"));
  if ((await diagnostics(futurePage)).level !== "local") {
    await futurePage.locator('[data-local-shortcut^="cn."]').first().click();
    await waitDiag(futurePage, (value) => value.level === "local");
  }
  const localIds = await futurePage.evaluate(async () => {
    const moduleBase = new URL("./", document.querySelector('script[type="module"][src*="/boot.mjs"]').src).href;
    const { configureTaxonomy, explorationCatalog } = await import(moduleBase + "catalog/queries.mjs");
    configureTaxonomy(window.__FOOD_TAXONOMY);
    return explorationCatalog(window.__FOOD_DATA, window.__FOOD_TAXONOMY, window.__FOOD_CITY_ID).labels("local", "cn")
      .map((node) => ({ id: node.id, rows: node.rows.length, lat: node.lat, lon: node.lon }));
  });
  for (const [id, lat, lon] of [["cn.hong-kong", 22.27, 114.17], ["cn.macao", 22.2, 113.55], ["cn.taiwan", 25.08, 121.52]]) {
    const entry = localIds.find((item) => item.id === id);
    assert.ok(entry, `future local node ${id}`);
    assert.equal(entry.rows, 1);
    assert.equal(entry.lat, lat);
    assert.equal(entry.lon, lon);
    assert.equal(await futurePage.locator(`[data-local-shortcut="${id}"]`).count(), 1, `${id} shortcut`);
  }
  await futurePage.locator("#focus-local-shortcuts").evaluate((node) => { node.open = true; });
  await futurePage.locator('[data-local-shortcut="cn.taiwan"]').click();
  await waitDiag(futurePage, (value) => value.filter?.open === true && value.filter.kind === "local" && value.filter.id === "cn.taiwan");
  const taiwanFocus = await diagnostics(futurePage);
  assert.ok(Math.abs(taiwanFocus.center.lat - 25.08) < 0.05 && Math.abs(taiwanFocus.center.lon - 121.52) < 0.05, JSON.stringify(taiwanFocus.center));
  assert.equal(taiwanFocus.highlighted, "cn");
  assert.deepEqual(taiwanFocus.selectedOwners, [46, 196, 197, 198]);
  assert.match(await futurePage.locator("#focus-title").innerText(), /台湾料理/);
  assert.match(await futurePage.locator("#panel-content").innerText(), /Future cn\.taiwan/);
  await futurePage.locator("#level-up").click();
  await waitDiag(futurePage, (value) => value.level === "country" && value.highlighted === "cn");
  assert.deepEqual((await diagnostics(futurePage)).selectedOwners, [46, 196, 197, 198]);
  // Trilingual titles remain aligned after switching locale.
  for (const [locale, expected] of [["en-US", /Taiwanese Cuisine|Taiwan/], ["ja-JP", /台湾料理/], ["zh-CN", /台湾料理/]]) {
    await futurePage.locator("#global-menu-button").click();
    await futurePage.locator("#global-language").selectOption(locale);
    if (await futurePage.locator("#global-menu-close").isVisible().catch(() => false)) await futurePage.locator("#global-menu-close").click();
    await futurePage.waitForFunction((lang) => document.documentElement.lang === lang, locale);
    if (await futurePage.locator('[data-local-shortcut="cn.taiwan"]').count()) {
      await futurePage.locator("#focus-local-shortcuts").evaluate((node) => { node.open = true; });
      await futurePage.locator('[data-local-shortcut="cn.taiwan"]').click();
      await waitDiag(futurePage, (value) => value.filter?.id === "cn.taiwan" && value.filter.kind === "local");
      assert.match(await futurePage.locator("#focus-title").innerText(), expected);
    }
  }
  await futureContext.close();
  console.log("PASS future China L4 local nodes: independent anchors, local focus/filter, unified highlight and trilingual titles");
} finally {
  await browser.close();
  await new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); });
}

function selectedHighlighted(sample) {
  return sample.visible && sample.classification === "highlight";
}
