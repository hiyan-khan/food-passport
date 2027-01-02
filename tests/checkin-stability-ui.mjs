// Phase 4.1 check-in stability browser regression (local build, mocked account
// cloud + mocked postcard provider; zero real AI calls).
// Covers: periodic account sync (shortened interval), visibility/focus file-picker
// changes, background cloud change, photo picker cancel/batch/remove/reselect,
// draft preservation, scroll preservation, user close/reopen, and submit success.
//   node scripts/build-restricted.mjs
//   node tests/checkin-stability-ui.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, devices, firefox, webkit } from "playwright";
import { localBuiltSite } from "./helpers/local-built-site.mjs";
import { BRAND_OVERLAY_ASSET, POSTCARD_MODES } from "../app/postcards/contract.mjs";
import { createPostcardHandler, createPostcardStore } from "../server/postcards.mjs";
import { accountSnapshot } from "../app/account/sync.mjs";
import { createUserState } from "../app/passport/model.mjs";

const DATA_URL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X0nL6QAAAABJRU5ErkJggg==";
const brandSvg = await readFile(new URL(`../${BRAND_OVERLAY_ASSET}`, import.meta.url), "utf8");
const site = await localBuiltSite("dist");
const providerCalls = [];
const handler = createPostcardHandler({
  env: { POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "ui-test", POSTCARDS_TOTAL_BUDGET_JPY: "100", POSTCARDS_FX_USD_JPY: "150", POSTCARDS_DAILY_LIMIT: "20" },
  brandSvg, store: createPostcardStore(),
  authenticate: async () => ({ id: "user-ui", email: "ui@example.invalid", uid: "10001" }),
  generateImage: async ({ input }) => {
    providerCalls.push(input.mode);
    return { dataUrl: DATA_URL, mimeType: "image/png", base64: DATA_URL.split(",")[1], model: "gemini-nano-banana-2.1" };
  },
  randomUUID: (() => { let n = 0; return () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`; })()
});
const profile = { authenticated: true, id: "user-ui", email: "ui@example.invalid", nickname: "Tester", uid: "10001", emailLocale: "zh-CN", registration: "complete", hasPassword: true, google: false, passwordRequired: false, passwordSetup: false };

function cloudState() {
  const snapshot = accountSnapshot(createUserState());
  return { revision: 1, snapshot, reads: 0, writes: 0 };
}
function attachRoutes(page, cloud) {
  return page.route(/\/api\/(?:account|v1\/postcards)(?:\/|\?|$)/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    if (url.pathname.startsWith("/api/account/")) {
      const action = url.pathname.split("/").pop();
      const json = async (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body), headers: { "Cache-Control": "no-store" } });
      if (action === "status") return json({ available: true, passwordEnabled: true, googleEnabled: false, captchaRequired: false, emailUiEnabled: true });
      if (action === "session") return json(profile);
      if (action === "locale") return json({ ok: true });
      if (action === "state") {
        if (method === "GET") { cloud.reads += 1; return json({ revision: cloud.revision, snapshot: cloud.snapshot }); }
        cloud.writes += 1;
        const body = JSON.parse(request.postData() || "{}");
        if (body.expectedRevision !== cloud.revision) return json({ conflict: true, revision: cloud.revision });
        cloud.snapshot = body.snapshot;
        cloud.revision += 1;
        return json({ conflict: false, revision: cloud.revision });
      }
      return json({ ok: true });
    }
    const headers = new Headers(request.headers());
    headers.set("Origin", site.url);
    const bodyBuffer = method === "GET" || method === "HEAD" || method === "DELETE" ? undefined : request.postDataBuffer();
    const incoming = new Request(url.href, { method, headers, body: bodyBuffer });
    const response = await handler(incoming);
    const responseHeaders = Object.fromEntries(response.headers.entries());
    const bytes = Buffer.from(await response.arrayBuffer());
    return route.fulfill({ status: response.status, headers: responseHeaders, body: bytes });
  });
}
const photoFile = (name) => ({ name, mimeType: "image/png", buffer: Buffer.from(DATA_URL.split(",")[1], "base64") });
async function waitReady(page) {
  await page.waitForFunction(() => document.documentElement.dataset.appReady === "true" && Boolean(window.foodPassportExplore), null, { timeout: 30000 });
  await page.waitForFunction(() => [...document.querySelectorAll(".globe-label.is-visible")].length > 0, null, { timeout: 30000 });
}
async function waitForReads(page, cloud, predicate, timeout = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (predicate(cloud)) return;
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error("sync_timeout reads=" + cloud.reads);
}
async function triggerVisibilityReturn(page) {
  await page.evaluate(() => {
    try {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    } catch { /* fall back to a visible visibilitychange below */ }
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

async function runScenario(browserName, browserType, contextOptions, label) {
  const browser = await browserType.launch({ headless: true });
  const cloud = cloudState();
  try {
    const context = await browser.newContext({ ...contextOptions, reducedMotion: "reduce", serviceWorkers: "block" });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const stage = (name) => console.log(`  [${label}] ${name}`);
    const errors = [];
    page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
    page.on("console", (message) => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
    await page.addInitScript(() => {
      const nativeSetInterval = window.setInterval.bind(window);
      window.setInterval = (fn, ms, ...args) => nativeSetInterval(fn, ms === 30000 ? 900 : ms, ...args);
    });
    await attachRoutes(page, cloud);
    stage("goto");
    await page.goto(site.url);
    await waitReady(page);
    stage("ready");
    await page.locator('[data-tab="mine"]').click();
    await page.locator("#mine-settings").waitFor({ state: "visible", timeout: 20000 });
    await page.locator('[data-tab="restaurants"]').click();
    await page.locator("#directory-random").click();
    await page.locator("#detail-overlay").waitFor({ state: "visible" });
    await page.locator("#v02-detail-tools").waitFor({ state: "visible" });
    await waitForReads(page, cloud, (c) => c.reads >= 2);
    stage("detail-open");

    // Open check-in and fill at a scrolled position.
    const overlay = page.locator("#detail-overlay");
    await page.locator(".v02-checkin summary").click();
    await page.locator(".v02-checkin[open]").waitFor({ state: "visible" });
    await page.evaluate(() => {
      document.querySelector(".v02-checkin").dataset.testMarker = "checkin-open";
      document.querySelector("#v02-checkin-form textarea[name=note]").dataset.testMarker = "note-draft";
      const overlay = document.querySelector("#detail-overlay");
      overlay.scrollTop = Math.max(0, overlay.scrollHeight - overlay.clientHeight - 180);
    });
    const dateValue = "2027-01-01";
    const noteValue = "第一行：今晚的灯光很温暖 🍜\n第二行：Café — 東京\n第三行：keep this draft intact.";
    await page.locator('#v02-checkin-form input[name="visitedOn"]').fill(dateValue);
    await page.locator('#v02-checkin-form textarea[name="note"]').fill(noteValue);
    const scrollBeforeSync = await overlay.evaluate((node) => node.scrollTop);
    assert.ok(scrollBeforeSync > 0, "detail overlay is scrolled away from the top before sync");
    stage("draft-filled scroll=" + scrollBeforeSync);

    // 1) Periodic background sync while idle: DOM node, open state, draft and scroll stay intact.
    const readsBeforeIdle = cloud.reads;
    stage("wait-idle-sync");
    await waitForReads(page, cloud, (c) => c.reads >= readsBeforeIdle + 3);
    stage("idle-sync-ok");
    await page.waitForTimeout(120);
    assert.equal(await page.locator('.v02-checkin[open][data-test-marker="checkin-open"]').count(), 1, `${label}: check-in menu stayed open across periodic sync without DOM rebuild`);
    assert.equal(await page.locator('#v02-checkin-form textarea[data-test-marker="note-draft"]').inputValue(), noteValue);
    assert.equal(await page.locator('#v02-checkin-form input[name="visitedOn"]').inputValue(), dateValue);
    const scrollAfterIdle = await overlay.evaluate((node) => node.scrollTop);
    assert.ok(Math.abs(scrollAfterIdle - scrollBeforeSync) <= 2, `${label}: scroll preserved across periodic sync (${scrollBeforeSync} -> ${scrollAfterIdle})`);

    // 2) File-picker cancel keeps menu open and draft untouched.
    const photoInput = page.locator('#v02-checkin-form input[name="photo"]');
    await photoInput.setInputFiles([]);
    await page.waitForTimeout(150);
    assert.equal(await page.locator(".v02-checkin[open]").count(), 1);
    assert.equal(await page.locator("[data-checkin-photo-count]").innerText(), "0/4");
    assert.equal(await page.locator('#v02-checkin-form textarea[name="note"]').inputValue(), noteValue);

    // 3) File-picker return (visibilitychange/background) + batched photos.
    await triggerVisibilityReturn(page);
    const readsBeforePick = cloud.reads;
    await photoInput.setInputFiles([photoFile("dish-1.png"), photoFile("dish-2.png")]);
    await page.waitForFunction(() => document.querySelector("[data-checkin-photo-count]")?.textContent === "2/4");
    await waitForReads(page, cloud, (c) => c.reads >= readsBeforePick + 2);
    assert.equal(await page.locator(".v02-checkin[open]").count(), 1, `${label}: menu stays open after file picker + sync`);
    assert.equal(await page.locator("[data-checkin-photo-count]").innerText(), "2/4");
    assert.equal(await page.locator(".v02-checkin-photo-item").count(), 2);
    await photoInput.setInputFiles([photoFile("dish-3.png"), photoFile("dish-4.png"), photoFile("dish-5.png")]);
    await page.waitForFunction(() => document.querySelector("[data-checkin-photo-count]")?.textContent === "4/4");
    assert.equal(await page.locator(".v02-checkin-photo-item").count(), 4, `${label}: batch selection caps at 4 photos`);
    assert.match(await page.locator("#toast").innerText(), /4|最多|最大|maximum|limit|上限/i);
    await triggerVisibilityReturn(page);
    const readsBeforeBackground = cloud.reads;
    await waitForReads(page, cloud, (c) => c.reads >= readsBeforeBackground + 2);
    assert.equal(await page.locator(".v02-checkin-photo-item").count(), 4, `${label}: photos survive background/foreground sync`);
    assert.equal(await page.locator('#v02-checkin-form textarea[name="note"]').inputValue(), noteValue);

    // 4) Remove + reselect.
    await page.locator(".v02-checkin-photo-remove").first().click();
    await page.waitForFunction(() => document.querySelector("[data-checkin-photo-count]")?.textContent === "3/4");
    await photoInput.setInputFiles([photoFile("dish-6.png")]);
    await page.waitForFunction(() => document.querySelector("[data-checkin-photo-count]")?.textContent === "4/4");

    // 5) Remote cloud change during check-in must not rebuild the open form or jump scroll.
    await page.evaluate(() => {
      const overlay = document.querySelector("#detail-overlay");
      overlay.scrollTop = Math.max(0, overlay.scrollHeight - overlay.clientHeight - 240);
    });
    const scrollBeforeRemote = await overlay.evaluate((node) => node.scrollTop);
    const previousSnapshot = cloud.snapshot;
    cloud.snapshot = { ...previousSnapshot, favorites: [{ restaurantId: "remote-favorite-id", addedAt: "2027-01-02T00:00:00.000Z" }, ...(previousSnapshot.favorites || [])].slice(0, 100) };
    cloud.revision += 1;
    await triggerVisibilityReturn(page);
    const readsBeforeRemote = cloud.reads;
    await waitForReads(page, cloud, (c) => c.reads >= readsBeforeRemote + 2);
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.v02-checkin[open][data-test-marker="checkin-open"]').count(), 1, `${label}: remote cloud change preserves open check-in`);
    assert.equal(await page.locator('#v02-checkin-form textarea[name="note"]').inputValue(), noteValue);
    assert.equal(await page.locator("[data-checkin-photo-count]").innerText(), "4/4");
    const scrollAfterRemote = await overlay.evaluate((node) => node.scrollTop);
    assert.ok(Math.abs(scrollAfterRemote - scrollBeforeRemote) <= 2, `${label}: scroll preserved across remote cloud change (${scrollBeforeRemote} -> ${scrollAfterRemote})`);

    // 6) User can close and reopen; draft survives user close/reopen.
    await page.locator(".v02-checkin summary").click();
    await page.locator(".v02-checkin[open]").waitFor({ state: "detached" });
    await page.locator(".v02-checkin summary").click();
    await page.locator(".v02-checkin[open]").waitFor({ state: "visible" });
    assert.equal(await page.locator('#v02-checkin-form textarea[name="note"]').inputValue(), noteValue);
    assert.equal(await page.locator('#v02-checkin-form input[name="visitedOn"]').inputValue(), dateValue);
    assert.equal(await page.locator("[data-checkin-photo-count]").innerText(), "4/4");

    // 7) Submit success still works with draft photos and clears the draft.
    const beforeSubmitReads = cloud.reads;
    await page.locator('#v02-checkin-form button[type="submit"]').click();
    await page.locator("#v02-checkin-ceremony").waitFor({ state: "visible", timeout: 30000 });
    await page.locator("#v02-checkin-ceremony [data-ceremony-done]").click();
    await page.locator("#v02-checkin-ceremony").waitFor({ state: "detached" });
    await page.waitForFunction(() => document.querySelector('#v02-checkin-form textarea[name="note"]')?.value === "");
    assert.equal(await page.locator("[data-checkin-photo-count]").innerText(), "0/4");
    assert.equal(providerCalls.filter((mode) => mode === POSTCARD_MODES.IMAGE_AND_TEXT).length >= 1, true);
    await waitForReads(page, cloud, (c) => c.reads >= beforeSubmitReads + 1);
    assert.equal(errors.length, 0, `${label}: browser errors: ${errors.join(" | ")}`);
    console.log(`PASS ${label}: idle sync, file-picker cancel/return, batched photos (4 max), background sync, remote cloud change, scroll & draft retention, close/reopen, submit`);
  } finally {
    await browser.close();
  }
}

const scenarios = [
  ["chromium", chromium, { viewport: { width: 1366, height: 900 }, locale: "zh-CN" }, "Chromium desktop zh-CN"],
  ["webkit", webkit, { viewport: { width: 1366, height: 900 }, locale: "zh-CN" }, "WebKit (Safari engine) desktop zh-CN"],
  ["chromium-mobile", chromium, { ...devices["Pixel 7"], locale: "zh-CN" }, "Chromium Pixel 7 mobile zh-CN"],
  ["webkit-mobile", webkit, { ...devices["iPhone 13"], locale: "ja-JP" }, "WebKit iPhone 13 mobile ja-JP"]
];
const only = process.env.CHECKIN_SCENARIOS ? process.env.CHECKIN_SCENARIOS.split(",") : null;
for (const [name, browserType, options, label] of scenarios) {
  if (only && !only.includes(name)) continue;
  await runScenario(name, browserType, options, label);
}
await site.close();
process.exit(0);
