import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve("dist");
const mime = { ".mjs": "text/javascript", ".js": "text/javascript", ".html": "text/html", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml" };
const server = createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, "http://localhost");
    const filename = path.resolve(root, "." + (pathname === "/" ? "/index.html" : pathname));
    if (!filename.startsWith(root + path.sep)) throw new Error("invalid path");
    const bytes = await readFile(filename);
    response.writeHead(200, { "Content-Type": mime[path.extname(filename)] || "application/octet-stream" });
    response.end(bytes);
  } catch { response.writeHead(404); response.end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(base);
  await page.waitForFunction(() => Boolean(window.__FOOD_TAXONOMY && window.foodPassportExplore));
  const ids = await page.evaluate(async () => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    const { claimPassport, createUserState, recordVisit } = await import("/app/passport/model.mjs");
    const store = createUserStore();
    const dataset = await (await fetch("/data/manifest.json")).json();
    const catalog = await (await fetch("/data/" + dataset.cities[0].catalogUrl)).json();
    const config = await (await fetch("/app/passport/config.json")).json();
    const taxonomy = window.__FOOD_TAXONOMY;
    let state = claimPassport(createUserState(), { config, continentId: "europe" });
    for (const country of ["jp", "br"]) {
      const row = catalog.restaurants.find(row => row.country_id === country && row.release_status === "verified" && row.operating_status === "confirmed_open");
      state = recordVisit(state, row, {}, { config, taxonomy, rows: catalog.restaurants }).state;
    }
    await store.saveState(state);
    return { europe: state.volumes.find(book => book.continentId === "europe").id, asia: state.volumes.find(book => book.continentId === "asia").id };
  });
  await page.reload();
  await page.waitForFunction(() => Boolean(window.foodPassportExplore && window.__FOOD_TAXONOMY));
  async function openDrawer() {
    await page.locator('[data-tab="passport"]').click();
    const cover = page.locator("#passport-cover-toggle");
    const box = await cover.boundingBox();
    const title = await cover.locator(".passport-cover-name").boundingBox();
    assert.ok(Math.abs((box.x + box.width / 2) - (title.x + title.width / 2)) < 3);
    await cover.click();
    await page.locator("#passport-stamp-open").click();
    await page.locator("#v02-stamp-drawer").waitFor();
  }
  await openDrawer();
  assert.equal(await page.locator(".v02-pending").count(), 0);
  assert.deepEqual((await page.locator("[data-stamp-award]").evaluateAll(elements => elements.map(e => e.dataset.stampAward))).sort(), ["country:br", "country:jp", "journey:begins"]);
  await page.locator('[data-stamp-award="country:br"]').click();
  const paper = page.locator("#stamp-placement-paper");
  await paper.waitFor();
  const bounds = await paper.boundingBox();
  await paper.click({ position: { x: bounds.width - 8, y: bounds.height - 8 } });
  await page.locator("#stamp-place-confirm").click();
  await page.locator("#v02-stamp-dialog").waitFor({ state: "detached" });
  const placement = await page.evaluate(async () => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    return (await createUserStore().getState()).placements[0];
  });
  assert.equal(placement.volumeId, ids.europe);
  assert.equal(placement.awardId, "country:br");
  assert.ok(placement.x < 1 && placement.y < 1);
  await page.evaluate(async asia => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    const { selectPassportVolume } = await import("/app/passport/model.mjs");
    await createUserStore().mutateState(state => selectPassportVolume(state, asia));
  }, ids.asia);
  await page.reload();
  await page.waitForFunction(() => Boolean(window.foodPassportExplore && window.__FOOD_TAXONOMY));
  await openDrawer();
  await page.locator('[data-stamp-reprint="' + placement.id + '"]').click();
  await page.locator("#stamp-placement-paper").click();
  await page.locator("#stamp-place-confirm").click();
  await page.locator("#v02-stamp-dialog").waitFor({ state: "detached" });
  const moved = await page.evaluate(async () => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    return (await createUserStore().getState()).placements[0];
  });
  assert.equal(moved.id, placement.id);
  assert.equal(moved.volumeId, ids.asia);
  assert.ok(moved.reprintId);
  assert.deepEqual(errors, []);
  console.log("PASS mobile drawer, global earned stamps, hidden independent pending section, cross-passport placement and reprint");
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
