// Phase 3 protected service-flow browser acceptance (local build + in-process
// Postcard BFF + mocked image provider). Verifies real UI -> HTTP API flow with
// no paid network calls: zh-CN/ja-JP/en-US, dark/light, mobile/desktop,
// IMAGE_AND_TEXT / IMAGE_ONLY / TEXT_ONLY, privacy notice, cloud favorite sync
// across devices, reconnect recovery and deletion.
//   node scripts/build-restricted.mjs   (non-demo build)
//   node tests/postcards-phase3-ui.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, devices } from "playwright";
import { localBuiltSite } from "./helpers/local-built-site.mjs";
import { BRAND_OVERLAY_ASSET } from "../app/postcards/contract.mjs";
import { createPostcardHandler, createPostcardStore } from "../server/postcards.mjs";
import { accountSnapshot } from "../app/account/sync.mjs";
import { createUserState } from "../app/passport/model.mjs";

const DATA_URL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X0nL6QAAAABJRU5ErkJggg==";
const brandSvg = await readFile(new URL(`../${BRAND_OVERLAY_ASSET}`, import.meta.url), "utf8");
const site = await localBuiltSite("dist");
const store = createPostcardStore();
const providerCalls = [];
const handler = createPostcardHandler({
  env: { POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "ui-test", POSTCARDS_TOTAL_BUDGET_JPY: "100", POSTCARDS_FX_USD_JPY: "150", POSTCARDS_DAILY_LIMIT: "20" },
  brandSvg, store,
  authenticate: async () => ({ id: "user-ui", email: "ui@example.invalid", uid: "10001" }),
  generateImage: async ({ input }) => {
    providerCalls.push({ mode: input.mode, style_id: input.style_id, text: input.user_text_raw });
    await new Promise((resolve) => setTimeout(resolve, 50));
    return { dataUrl: DATA_URL, mimeType: "image/png", base64: DATA_URL.split(",")[1], model: "gemini-nano-banana-2.1", usage: { promptTokenCount: 100 } };
  },
  randomUUID: (() => { let n = 0; return () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`; })()
});
const cloud = { revision: 1, snapshot: accountSnapshot(createUserState()) };
const favorites = () => [...store.favorites.values()];
const profile = { authenticated: true, id: "user-ui", email: "ui@example.invalid", nickname: "Tester", uid: "10001", emailLocale: "zh-CN", registration: "complete", hasPassword: true, google: false, passwordRequired: false, passwordSetup: false };

function attachRoutes(page) {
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
        if (method === "GET") return json({ revision: cloud.revision, snapshot: cloud.snapshot });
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

async function waitUntil(predicate, timeoutMs = 8000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("waitUntil_timeout");
}
async function waitReady(page) {
  await page.waitForFunction(() => document.documentElement.dataset.appReady === "true" && Boolean(window.foodPassportExplore), null, { timeout: 30000 });
  await page.waitForFunction(() => [...document.querySelectorAll(".globe-label.is-visible")].length > 0, null, { timeout: 30000 });
}
async function switchLanguage(page, locale) {
  await page.locator("#global-menu-button").click();
  await page.locator("#global-language").selectOption(locale);
  await page.waitForFunction((value) => document.documentElement.lang === value, locale);
  if (await page.locator("#global-menu-close").isVisible().catch(() => false)) await page.locator("#global-menu-close").click();
}
async function chooseTheme(page, theme) {
  await page.locator("#global-menu-button").click();
  await page.locator("#global-theme").selectOption(theme);
  await page.waitForFunction((value) => document.documentElement.dataset.themePreference === value, theme);
  if (await page.locator("#global-menu-close").isVisible().catch(() => false)) await page.locator("#global-menu-close").click();
}
async function accountReady(page) {
  await page.goto(site.url);
  await waitReady(page);
  await page.locator('[data-tab="mine"]').click();
  await page.locator("#mine-settings").waitFor({ state: "visible", timeout: 20000 });
  await page.locator('[data-tab="restaurants"]').click();
}
async function openRandomDetail(page) {
  await page.locator("#directory-random").click();
  await page.locator("#detail-overlay").waitFor({ state: "visible" });
  await page.locator("#v02-detail-tools").waitFor({ state: "visible" });
}
async function closeDetail(page) {
  if (await page.locator("#detail-overlay").isVisible().catch(() => false)) {
    await page.locator("#detail-close").click();
    await page.locator("#detail-overlay").waitFor({ state: "hidden" });
  }
}
async function submitCheckIn(page, { note = "", photos = 0 } = {}) {
  await page.locator(".v02-checkin summary").click();
  const form = page.locator("#v02-checkin-form");
  await form.locator("textarea[name=note]").fill(note);
  if (photos > 0) {
    const files = Array.from({ length: photos }, (_, i) => ({ name: `dish-${i + 1}.png`, mimeType: "image/png", buffer: Buffer.from(DATA_URL.split(",")[1], "base64") }));
    await form.locator("input[name=photo]").setInputFiles(files);
  }
  await form.locator('button[type="submit"]').click();
  const ceremony = page.locator("#v02-checkin-ceremony");
  await ceremony.waitFor({ state: "visible", timeout: 15000 });
  return ceremony;
}
async function waitCloudPreview(page, visitId = null) {
  await page.waitForFunction(({ visitId }) => {
    const preview = window.__FOOD_PASSPORT_POSTCARD_PREVIEW__;
    if (!preview || preview.source !== "cloud") return false;
    if (visitId && preview.visitId !== visitId) return false;
    const img = document.querySelector("dialog[open] [data-postcard-preview], dialog[open] [data-postcard-preview]");
    return Boolean(img && !img.hidden && img.src.includes("/api/v1/postcards/"));
  }, { visitId }, { timeout: 20000 });
  return page.evaluate(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__);
}
async function closeCeremony(page) {
  const dialog = page.locator("#v02-checkin-ceremony");
  await dialog.locator("[data-ceremony-done]").click();
  await dialog.waitFor({ state: "detached" });
}
async function openMine(page) {
  await page.locator('[data-tab="mine"]').click();
  await page.locator("#postcard-card").waitFor({ state: "visible" });
}

const browser = await chromium.launch({ headless: true });
try {
  // 1) Desktop zh-CN dark: IMAGE_AND_TEXT, privacy notice, favorite, cross-device sync, recovery, delete.
  const context1 = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: "dark", locale: "zh-CN", reducedMotion: "reduce", serviceWorkers: "block" });
  const page1 = await context1.newPage();
  const errors1 = [];
  page1.on("pageerror", (error) => errors1.push(`pageerror: ${error.message}`));
  page1.on("console", (message) => { if (message.type() === "error") errors1.push(`console: ${message.text()}`); });
  await attachRoutes(page1);
  await accountReady(page1);
  await chooseTheme(page1, "dark");
  await switchLanguage(page1, "zh-CN");
  await openRandomDetail(page1);
  await page1.locator(".v02-checkin summary").click();
  const form1 = page1.locator("#v02-checkin-form");
  assert.match(await form1.locator(".postcard-photo-privacy").innerText(), /照片仅保存在本设备/);
  assert.equal(await form1.locator(".postcard-photo-privacy a").getAttribute("href"), "./privacy.html");
  await page1.locator(".v02-checkin summary").click();
  const ceremony1 = await submitCheckIn(page1, { note: "今天的晚餐很温暖 🍜\nCafé — 東京", photos: 2 });
  const preview1 = await waitCloudPreview(page1);
  assert.equal(preview1.mode, "IMAGE_AND_TEXT");
  assert.equal(preview1.photoCount, 2);
  assert.equal(providerCalls.length, 1);
  assert.equal(await ceremony1.locator("[data-postcard-note]").innerText(), "你的美食旅行明信片已完成。");
  await ceremony1.locator("[data-postcard-favorite]").click();
  await page1.waitForFunction(() => document.querySelector("dialog[open] [data-postcard-favorite]")?.getAttribute("aria-pressed") === "true");
  assert.equal(favorites().length, 1);
  const savedVisitId = preview1.visitId;
  await closeCeremony(page1);
  await closeDetail(page1);
  await openMine(page1);
  await page1.locator(`[data-postcard-record="${savedVisitId}"]`).waitFor({ state: "visible" });
  assert.equal(await page1.locator(`[data-postcard-record="${savedVisitId}"] [data-postcard-delete]`).count(), 1);
  await waitUntil(() => (cloud.snapshot.visits || []).some((visit) => visit.id === savedVisitId));
  await context1.close();
  assert.deepEqual(errors1, []);

  // 2) A second device (fresh local store) sees the cloud favorite, opens it without a new AI call, and deletes it.
  const context2 = await browser.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: "light", locale: "zh-CN", reducedMotion: "reduce", serviceWorkers: "block" });
  const page2 = await context2.newPage();
  const errors2 = [];
  page2.on("pageerror", (error) => errors2.push(`pageerror: ${error.message}`));
  page2.on("console", (message) => { if (message.type() === "error") errors2.push(`console: ${message.text()}`); });
  page2.on("dialog", (dialog) => void dialog.accept());
  await attachRoutes(page2);
  await accountReady(page2);
  await openMine(page2);
  const record2 = page2.locator(`[data-postcard-record="${savedVisitId}"]`);
  await record2.waitFor({ state: "visible", timeout: 20000 });
  await record2.locator("[data-postcard-saved]").click();
  await waitCloudPreview(page2, savedVisitId);
  assert.equal(providerCalls.length, 1, "opening a synced saved postcard does not call the provider again");
  await page2.locator("#postcard-viewer [data-postcard-viewer-close]").click();
  await page2.locator("#postcard-viewer").waitFor({ state: "detached" });
  await record2.locator("[data-postcard-delete]").click();
  await page2.locator(`[data-postcard-record="${savedVisitId}"]`).waitFor({ state: "detached", timeout: 10000 });
  assert.equal(favorites().length, 0);
  await context2.close();
  assert.deepEqual(errors2, []);

  // 3) Mobile ja-JP dark IMAGE_ONLY generation and layout fit.
  const mobile = await browser.newContext({ ...devices["Pixel 7"], colorScheme: "dark", locale: "ja-JP", reducedMotion: "reduce", serviceWorkers: "block" });
  const page3 = await mobile.newPage();
  const errors3 = [];
  page3.on("pageerror", (error) => errors3.push(`pageerror: ${error.message}`));
  page3.on("console", (message) => { if (message.type() === "error") errors3.push(`console: ${message.text()}`); });
  await attachRoutes(page3);
  await accountReady(page3);
  await chooseTheme(page3, "dark");
  await switchLanguage(page3, "ja-JP");
  await openRandomDetail(page3);
  await page3.locator(".v02-checkin summary").click();
  assert.match(await page3.locator("#v02-checkin-form .postcard-photo-privacy").innerText(), /写真はこの端末にのみ保存/);
  await page3.locator(".v02-checkin summary").click();
  const ceremony3 = await submitCheckIn(page3, { note: "", photos: 1 });
  const preview3 = await waitCloudPreview(page3);
  assert.equal(preview3.mode, "IMAGE_ONLY");
  assert.equal(providerCalls.length, 2);
  const layout3 = await ceremony3.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { left: rect.left, right: rect.right, width: innerWidth, overflow: node.scrollWidth > node.clientWidth + 1, pageOverflow: document.documentElement.scrollWidth > innerWidth + 1 };
  });
  assert.ok(layout3.left >= -1 && layout3.right <= layout3.width + 1);
  assert.equal(layout3.pageOverflow, false);
  await closeCeremony(page3);
  await closeDetail(page3);
  await mobile.close();
  assert.deepEqual(errors3, []);

  // 4) Desktop en-US light TEXT_ONLY: zero AI provider calls and no fabricated illustration.
  const context4 = await browser.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: "light", locale: "en-US", reducedMotion: "reduce", serviceWorkers: "block" });
  const page4 = await context4.newPage();
  const errors4 = [];
  page4.on("pageerror", (error) => errors4.push(`pageerror: ${error.message}`));
  page4.on("console", (message) => { if (message.type() === "error") errors4.push(`console: ${message.text()}`); });
  await attachRoutes(page4);
  await accountReady(page4);
  await chooseTheme(page4, "light");
  await switchLanguage(page4, "en-US");
  await openRandomDetail(page4);
  await page4.locator(".v02-checkin summary").click();
  assert.match(await page4.locator("#v02-checkin-form .postcard-photo-privacy").innerText(), /Photos stay on this device/);
  await page4.locator(".v02-checkin summary").click();
  await submitCheckIn(page4, { note: "A quiet supper — 東京 🍜", photos: 0 });
  const preview4 = await waitCloudPreview(page4);
  assert.equal(preview4.mode, "TEXT_ONLY");
  assert.equal(providerCalls.length, 2, "TEXT_ONLY never calls the AI image provider");
  const lastJob = [...store.jobs.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  assert.equal(lastJob.mode, "TEXT_ONLY");
  assert.equal(lastJob.svg.includes("postcard-illustration"), false);
  assert.equal(lastJob.svg.includes("A quiet supper — 東京 🍜"), true);
  await context4.close();
  assert.deepEqual(errors4, []);

  console.log(`PASS Phase 3 service UI flow: zh-CN desktop dark mixed/favorite/cross-device/delete; ja-JP Pixel 7 dark image-only; en-US light text-only; AI provider calls=${providerCalls.length}`);
} finally {
  await browser.close();
  await site.close();
}
