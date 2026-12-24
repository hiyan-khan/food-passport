import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve("dist");
const namespace = "food-passport-account-test-user";
const mime = { ".mjs": "text/javascript", ".js": "text/javascript", ".html": "text/html", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml" };
let signedIn = false;
let remote = { snapshot: null, revision: 0 };
const sendJson = (response, status, value) => {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
};
const readBody = async request => {
  let body = "";
  for await (const chunk of request) body += chunk;
  return body ? JSON.parse(body) : {};
};
const server = createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, "http://localhost");
    if (pathname === "/__test/login") { signedIn = true; response.writeHead(204); response.end(); return; }
    if (pathname === "/api/account/status" && request.method === "GET") {
      sendJson(response, 200, { available: true, captchaRequired: false, captchaSiteKey: "",
        passwordEnabled: true, googleEnabled: true, emailUiEnabled: false });
      return;
    }
    if (pathname === "/api/account/session" && request.method === "GET") {
      sendJson(response, signedIn ? 200 : 200, signedIn ? { authenticated: true, id: "test-user",
        email: "tester@example.invalid", nickname: "Tester", uid: "1234567890", emailLocale: "zh-CN",
        registration: "complete", hasPassword: true, google: true, passwordRequired: false, passwordSetup: false }
        : { authenticated: false });
      return;
    }
    if (pathname === "/api/account/locale" && request.method === "POST") {
      await readBody(request);
      sendJson(response, 200, { emailLocale: "zh-CN" });
      return;
    }
    if (pathname === "/api/account/state" && request.method === "GET") {
      sendJson(response, 200, { nickname: "Tester", uid: "1234567890", snapshot: remote.snapshot, revision: remote.revision });
      return;
    }
    if (pathname === "/api/account/state" && request.method === "POST") {
      const input = await readBody(request);
      if (input.expectedRevision !== remote.revision) {
        sendJson(response, 200, { conflict: true, revision: remote.revision });
        return;
      }
      remote = { snapshot: input.snapshot, revision: remote.revision + 1 };
      sendJson(response, 200, { conflict: false, revision: remote.revision });
      return;
    }
    if (pathname.startsWith("/api/")) { response.writeHead(503); response.end(); return; }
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
  const seeded = await page.evaluate(async () => {
    const { claimPassport, createUserState, recordVisit } = await import("/app/passport/model.mjs");
    const dataset = await (await fetch("/data/manifest.json")).json();
    const catalog = await (await fetch("/data/" + dataset.cities[0].catalogUrl)).json();
    const config = await (await fetch("/app/passport/config.json")).json();
    const taxonomy = window.__FOOD_TAXONOMY;
    let state = claimPassport(createUserState(), { config, continentId: "europe" });
    for (const country of ["jp", "br"]) {
      const row = catalog.restaurants.find(row => row.country_id === country && row.release_status === "verified" && row.operating_status === "confirmed_open");
      state = recordVisit(state, row, {}, { config, taxonomy, rows: catalog.restaurants }).state;
    }
    const write = await fetch("/api/account/state", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expectedRevision: 0, snapshot: state }) });
    if (!write.ok) throw new Error("seed_failed");
    return { europe: state.volumes.find(book => book.continentId === "europe").id, asia: state.volumes.find(book => book.continentId === "asia").id };
  });
  await fetch(base + "/__test/login");
  await page.reload();
  await page.waitForFunction(() => Boolean(window.foodPassportExplore && window.__FOOD_TAXONOMY));
  await page.locator('[data-tab="mine"]').click();
  await page.locator("#mine-settings").waitFor();
  await page.waitForFunction(async namespace => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    const state = await createUserStore({ namespace }).getState();
    return state.visits.length >= 2 && Boolean(state.accountBaseline);
  }, namespace);
  async function openDrawer() {
    await page.locator('[data-tab="passport"]').click();
    const cover = page.locator("#passport-cover-toggle");
    await cover.waitFor();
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
  const placement = await page.evaluate(async namespace => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    return (await createUserStore({ namespace }).getState()).placements[0];
  }, namespace);
  assert.ok(placement);
  assert.equal(placement.volumeId, seeded.europe);
  assert.equal(placement.awardId, "country:br");
  assert.ok(placement.x < 1 && placement.y < 1);
  await page.evaluate(async ({ namespace, asia }) => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    const { selectPassportVolume } = await import("/app/passport/model.mjs");
    await createUserStore({ namespace }).mutateState(state => selectPassportVolume(state, asia));
  }, { namespace, asia: seeded.asia });
  await page.reload();
  await page.waitForFunction(() => Boolean(window.foodPassportExplore && window.__FOOD_TAXONOMY));
  await page.locator('[data-tab="mine"]').click();
  await page.locator("#mine-settings").waitFor();
  await openDrawer();
  await page.locator('[data-stamp-reprint="' + placement.id + '"]').click();
  await page.locator("#stamp-placement-paper").click();
  await page.locator("#stamp-place-confirm").click();
  await page.locator("#v02-stamp-dialog").waitFor({ state: "detached" });
  const moved = await page.evaluate(async namespace => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    return (await createUserStore({ namespace }).getState()).placements[0];
  }, namespace);
  assert.equal(moved.id, placement.id);
  assert.equal(moved.volumeId, seeded.asia);
  assert.ok(moved.reprintId);
  await page.waitForFunction(async placementId => {
    const response = await fetch("/api/account/state");
    const value = await response.json();
    const item = value.snapshot?.placements?.find(entry => entry.id === placementId);
    return Boolean(item && item.volumeId && item.reprintId);
  }, placement.id);
  assert.deepEqual(errors, []);
  console.log("PASS authenticated mobile drawer, global earned stamps, hidden independent pending section, cross-passport placement, reprint and account sync");
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
