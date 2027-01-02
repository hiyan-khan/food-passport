// Preview-only Demo Mode browser acceptance against a local demo build.
//   $env:FOOD_PASSPORT_DEMO_MODE='1'; node scripts/build-restricted.mjs
//   node tests/demo-mode-ui.mjs
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, devices } from "playwright";
import { localBuiltSite } from "./helpers/local-built-site.mjs";

const NAMESPACE = "food-passport-demo-preview";
const screenshots = process.env.DEMO_SCREENSHOTS && resolve(process.env.DEMO_SCREENSHOTS);
if (screenshots) await mkdir(screenshots, { recursive: true });
const site = await localBuiltSite(process.env.DEMO_DIST || "dist");
const PNG_1X1 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X0nL6QAAAABJRU5ErkJggg==";

async function waitReady(page) {
  await page.waitForFunction(() => document.documentElement.dataset.appReady === "true" && Boolean(window.foodPassportExplore));
  await page.waitForFunction(() => document.documentElement.dataset.themePreference === "system" || document.documentElement.dataset.themePreference === "light" || document.documentElement.dataset.themePreference === "dark");
  await page.waitForFunction(() => [...document.querySelectorAll(".globe-label.is-visible")].length > 0);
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
function demoState(page) {
  return page.evaluate(async (namespace) => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    window.__demoTestStore ||= createUserStore({ namespace });
    return window.__demoTestStore.getState();
  }, NAMESPACE);
}
async function waitForState(page, predicate, arg) {
  await page.waitForFunction(async ({ namespace, source, arg }) => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    window.__demoTestStore ||= createUserStore({ namespace });
    const state = await window.__demoTestStore.getState();
    return Function("state", "arg", `return (${source})(state, arg);`)(state, arg);
  }, { namespace: NAMESPACE, source: predicate.toString(), arg });
}
async function openMine(page) {
  await page.locator('[data-tab="mine"]').click();
  await page.locator("#postcard-card").waitFor({ state: "visible" });
  await page.locator("#mine-settings").waitFor({ state: "visible" });
}
async function leavePassport(page) {
  const drawer = page.locator("#v02-stamp-drawer");
  if (await drawer.isVisible().catch(() => false)) {
    await page.locator("[data-stamp-close]").click();
    await drawer.waitFor({ state: "hidden" });
  }
  const dialog = page.locator("#v02-stamp-dialog");
  if (await dialog.isVisible().catch(() => false)) await page.locator("#stamp-preview-cancel").click();
  const close = page.locator("#passport-cover-close");
  if (await close.isVisible().catch(() => false)) {
    await close.click();
    await page.waitForFunction(() => !document.body.classList.contains("passport-immersive"));
  }
}
async function openPassportDrawer(page) {
  const cover = page.locator("#passport-cover-toggle");
  if (await cover.isVisible().catch(() => false)) {
    await cover.click();
    await page.locator("#passport-stamp-open").waitFor({ state: "visible" });
  }
  const drawer = page.locator("#v02-stamp-drawer");
  if (!(await drawer.isVisible().catch(() => false))) {
    await page.locator("#passport-stamp-open").click();
    await drawer.waitFor({ state: "visible" });
  }
  return drawer;
}
async function claimFirstPassport(page, continent = "asia") {
  await page.locator('[data-tab="passport"]').click();
  await page.locator("#passport-starter-title").waitFor({ state: "visible" });
  assert.equal(await page.locator("[data-starter]").count(), 6);
  await page.locator(`[data-starter="${continent}"]`).click();
  await page.locator("#passport-cover-toggle").waitFor({ state: "visible" });
  await waitForState(page, (state, name) => state.volumes.some((volume) => volume.continentId === name), continent);
}
async function placeAward(page, awardSelector) {
  const drawer = await openPassportDrawer(page);
  const button = awardSelector ? drawer.locator(awardSelector) : drawer.locator("[data-stamp-award]").first();
  await button.waitFor({ state: "visible" });
  const awardId = await button.getAttribute("data-stamp-award");
  await button.click();
  const paper = page.locator("#stamp-placement-paper");
  await paper.waitFor({ state: "visible" });
  const box = await paper.boundingBox();
  await paper.click({ position: { x: box.width * 0.3, y: box.height * 0.25 } });
  await page.locator("#stamp-place-confirm").click();
  await page.locator("#v02-stamp-dialog").waitFor({ state: "detached" });
  return awardId;
}
async function openRandomDetail(page) {
  await page.locator('[data-tab="restaurants"]').click();
  await page.locator("#directory-random").click();
  await page.locator("#detail-overlay").waitFor({ state: "visible" });
  await page.locator("#v02-detail-tools").waitFor({ state: "visible" });
}
async function submitCheckIn(page, { note = "", photo = false, doubleSubmit = false } = {}) {
  await page.locator(".v02-checkin summary").click();
  assert.match(await page.locator("#v02-checkin-form p").first().innerText(), /演示模式|デモモード|Demo mode/);
  assert.equal(await page.locator("#v02-checkin-form select").count(), 0, "check-in never asks for a style or photo role");
  await page.locator('#v02-checkin-form textarea[name="note"]').fill(note);
  if (photo) {
    await page.locator('#v02-checkin-form input[name="photo"]').setInputFiles({
      name: "demo-dish.png", mimeType: "image/png", buffer: Buffer.from(PNG_1X1, "base64")
    });
  }
  if (doubleSubmit) {
    await page.locator("#v02-checkin-form").evaluate((form) => { form.requestSubmit(); form.requestSubmit(); });
  } else {
    await page.locator('#v02-checkin-form button[type="submit"]').click();
  }
  const ceremony = page.locator("#v02-checkin-ceremony");
  await ceremony.waitFor({ state: "visible" });
  return ceremony;
}
async function waitPreview(page, visitId, predicate = null) {
  await page.waitForFunction(({ visitId, source }) => {
    const preview = window.__FOOD_PASSPORT_POSTCARD_PREVIEW__;
    if (!preview || preview.visitId !== visitId || !preview.svg) return false;
    return source ? Function("preview", `return (${source})(preview);`)(preview) : true;
  }, { visitId, source: predicate ? predicate.toString() : null });
  return page.evaluate(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__);
}
async function closeCeremony(page, selector = "[data-ceremony-done]") {
  const dialog = page.locator("#v02-checkin-ceremony");
  await dialog.locator(selector).click();
  await dialog.waitFor({ state: "detached" });
}
async function closeDetail(page) {
  if (await page.locator("#detail-overlay").isVisible().catch(() => false)) {
    await page.locator("#detail-close").click();
    await page.locator("#detail-overlay").waitFor({ state: "hidden" });
  }
}
async function resetViaSettings(page, { openMineFirst = true } = {}) {
  if (openMineFirst) await openMine(page);
  await page.locator("#mine-settings").click();
  const dialog = page.locator("#demo-settings-dialog");
  await dialog.waitFor({ state: "visible" });
  await dialog.locator("[data-demo-reset]").click();
  await dialog.locator("[data-demo-reset-confirm-wrap]:not([hidden])").waitFor({ state: "visible" });
  await dialog.locator("[data-demo-reset-cancel]").click();
  await dialog.locator("[data-demo-reset]").waitFor({ state: "visible" });
  await dialog.locator("[data-demo-reset]").click();
  await dialog.locator("[data-demo-reset-confirm-wrap]:not([hidden])").waitFor({ state: "visible" });
  await dialog.locator("[data-demo-reset-confirm]").click();
  await dialog.waitFor({ state: "hidden" });
  await page.locator("#toast.is-visible").waitFor({ state: "visible" });
  return dialog;
}

const browser = await chromium.launch({ headless: true });
try {
  // Desktop full flow in zh-CN with a seeded formal profile proving storage isolation.
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 }, colorScheme: "dark", locale: "zh-CN", reducedMotion: "reduce",
    serviceWorkers: "block", acceptDownloads: true
  });
  await context.addInitScript(() => {
    try {
      if (location.protocol.startsWith("http") && !localStorage.getItem("__demo_test_seeded")) {
        localStorage.setItem("__demo_test_seeded", "1");
        localStorage.setItem("food-passport-user-state-v3", JSON.stringify({
          schemaVersion: 3, locale: "ja-JP", visits: [{ id: "formal-visit" }], favorites: [{ restaurantId: "formal-restaurant" }],
          awards: [], placements: [], volumes: [], visitTombstones: [], settings: {}
        }));
        localStorage.setItem("food-passport-locale", "ja-JP");
        localStorage.setItem("food-passport-theme", "dark");
      }
    } catch { /* storage unavailable before navigation */ }
  });
  const page = await context.newPage();
  const errors = [];
  const apiRequests = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
  page.on("request", (request) => { if (/\/api\/(?:account|v1\/postcards)(?:\/|$)/.test(new URL(request.url()).pathname)) apiRequests.push(`${request.method()} ${new URL(request.url()).pathname}`); });
  await page.goto(site.url);
  await waitReady(page);
  assert.equal(await page.evaluate(() => window.__FOOD_PASSPORT_DEMO_MODE), true);
  assert.equal(await page.locator("html").getAttribute("lang"), "zh-CN", "formal locale preference must not leak into the demo namespace");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.themePreference), "system", "formal theme preference must not leak into the demo namespace");
  assert.deepEqual(apiRequests, []);

  // Mine header shows the local simulated user and settings, never real login or guest backup.
  await openMine(page);
  const mineHeader = await page.locator(".v02-mine-head").innerText();
  assert.match(mineHeader, /演示旅行者/);
  assert.match(mineHeader, /UID DEMO-LOCAL-0001/);
  assert.equal(await page.locator("#mine-account").count(), 0);
  assert.equal(await page.locator("#mine-settings").isVisible(), true);
  assert.equal(await page.locator("#backup-export").count(), 0);
  assert.equal(await page.locator(".v02-stats button strong").innerText(), "0");
  assert.equal(await page.locator("#postcard-card select").count(), 1, "only the saved default style preference is present");
  assert.equal(await page.locator("#postcard-card textarea, #postcard-card input[type=file]").count(), 0, "no standalone complex postcard editor entry");
  await page.locator("#postcard-style-select").selectOption("vintage_engraving");
  await waitForState(page, (state) => state.settings.postcardStyleId === "vintage_engraving");
  if (screenshots) await page.screenshot({ path: resolve(screenshots, "desktop-demo-mine.png"), animations: "disabled" });

  // First-run passport claim works without signing in.
  await claimFirstPassport(page, "asia");
  assert.equal((await demoState(page)).volumes[0].continentId, "asia");
  await leavePassport(page);

  // Explore favorite + check-in from the restaurant detail with photo & note.
  await openRandomDetail(page);
  await page.locator("#v02-favorite-button").click();
  await waitForState(page, (state) => state.favorites.length === 1);
  const ceremony = await submitCheckIn(page, { note: "Demo dinner 🍜", photo: true, doubleSubmit: true });
  assert.match(await ceremony.locator("#postcard-ceremony-title").innerText(), /打卡成功/);
  await waitForState(page, (state) => state.visits.length === 1);
  const visit = (await demoState(page)).visits[0];
  assert.match(visit.photoData || "", /^data:image\//);
  const preview = await waitPreview(page, visit.id, (item) => item.mode === "IMAGE_AND_TEXT" && item.styleId === "vintage_engraving");
  assert.match(preview.svg, /class="postcard-illustration"/);
  assert.match(preview.svg, /class="postcard-brand-overlay"/);
  assert.match(preview.svg, /class="postcard-brand-slogan"/);
  assert.match(preview.svg, /从地球，找到下一餐/);
  const ceremonyText = await ceremony.innerText();
  assert.match(ceremonyText, /演示模式：本地排版模拟生成，未使用真实 AI/);
  assert.doesNotMatch(ceremonyText, /TEXT_ONLY|IMAGE_ONLY|IMAGE_AND_TEXT|1080|1350|gemini|warm_watercolor|vintage_engraving/i, "no debug metadata in the ceremony");
  assert.equal(await ceremony.locator("select, textarea, input[type=file]").count(), 0, "ceremony is finished-product only");
  assert.deepEqual(await ceremony.locator("button:visible").allTextContents(), ["分享", "收藏", "完成", "盖章"], "ceremony keeps only four actions");
  assert.equal(await ceremony.locator("[data-postcard-save], [data-postcard-regenerate], [data-postcard-retry], [data-postcard-skip]").count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem("food-passport-demo-preview:food-passport-user-state-v3")), null,
    "demo state persists in IndexedDB rather than the unprefixed fallback key");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("food-passport-user-state-v3")).visits[0].id), "formal-visit",
    "demo writes must not touch the formal local profile");
  const downloadPromise = page.waitForEvent("download");
  await ceremony.locator("[data-postcard-share]").click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /^culipassia-postcard-.*\.png$/);
  const png = await readFile(await download.path());
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.equal(png.readUInt32BE(16), 1080);
  assert.ok(png.readUInt32BE(20) >= 1350);
  assert.match(await ceremony.locator("[data-postcard-status]").innerText(), /已为你保存图片/);
  await ceremony.locator("[data-postcard-favorite]").click();
  await waitForState(page, (state, id) => state.postcards?.some((item) => item.visitId === id), visit.id);
  if (screenshots) await page.screenshot({ path: resolve(screenshots, "desktop-demo-ceremony.png"), animations: "disabled" });

  // Claim stamp -> immersive passport stamp placement; duplicate confirm cannot duplicate placement.
  await ceremony.locator("[data-ceremony-claim]").click();
  await ceremony.waitFor({ state: "detached" });
  await page.locator("#detail-overlay").waitFor({ state: "hidden" });
  await page.locator("#stamp-placement-paper").waitFor({ state: "visible" });
  const paperBox = await page.locator("#stamp-placement-paper").boundingBox();
  await page.locator("#stamp-placement-paper").click({ position: { x: paperBox.width * 0.3, y: paperBox.height * 0.25 } });
  await page.locator("#stamp-place-confirm").evaluate((button) => { button.click(); button.click(); });
  await page.locator("#v02-stamp-dialog").waitFor({ state: "detached" });
  await waitForState(page, (state) => state.placements.length === 1 && state.awards.some((award) => award.status === "placed"));
  const placed = (await demoState(page)).placements[0];
  assert.match(placed.awardId, /^country:/);
  await leavePassport(page);

  // Mine gallery opens the finished postcard viewer (no editor), and the collection persists.
  await openMine(page);
  assert.equal(await page.locator(".v02-stats button strong").innerText(), "1");
  assert.equal(await page.locator(`[data-postcard-record="${visit.id}"]`).count(), 1);
  await page.locator(`[data-postcard-saved="${visit.id}"]`).click();
  const viewer = page.locator("#postcard-viewer");
  await viewer.waitFor({ state: "visible" });
  await viewer.locator("[data-postcard-actions]").waitFor({ state: "visible" });
  await waitPreview(page, visit.id);
  assert.equal(await viewer.locator("select, textarea, input[type=file]").count(), 0, "viewer shows the finished postcard only");
  assert.equal(await viewer.locator("[data-postcard-save]").isVisible(), true);
  assert.equal(await viewer.locator("[data-postcard-share]").isVisible(), true);
  assert.equal(await viewer.locator("[data-postcard-regenerate]").isVisible(), true);
  assert.match(await viewer.locator("[data-postcard-favorite]").innerText(), /已收藏/);
  const beforeRegenerate = await page.evaluate(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__.svg);
  await viewer.locator("[data-postcard-regenerate]").click();
  await page.waitForFunction((previous) => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__?.generation === 1 && window.__FOOD_PASSPORT_POSTCARD_PREVIEW__.svg !== previous, beforeRegenerate);
  await waitForState(page, (state, id) => state.postcards?.some((item) => item.visitId === id && item.generation === 1), visit.id);
  await viewer.locator("[data-postcard-viewer-close]").click();
  await viewer.waitFor({ state: "detached" });

  // Local feedback does not call /api/account/review.
  await page.locator("#mine-about").click();
  await page.locator("#about-page").waitFor({ state: "visible" });
  await page.locator("#feedback-review").click();
  const review = page.locator(".review-dialog");
  await review.locator("textarea").fill("Demo feedback stays local and is never posted.");
  await review.locator('button[type="submit"]').click();
  assert.match(await review.locator('[role="status"]').innerText(), /演示模式/);
  assert.deepEqual(apiRequests, []);
  await review.getByRole("button", { name: "取消" }).click();
  await page.locator("#about-close").click();

  // Theme/language preferences persist in the demo namespace across reset.
  await chooseTheme(page, "light");
  await switchLanguage(page, "en-US");
  assert.equal(await page.evaluate(() => localStorage.getItem("food-passport-demo-preview:food-passport-theme")), "light");
  assert.equal(await page.evaluate(() => localStorage.getItem("food-passport-theme")), "dark");
  assert.equal(await page.evaluate(() => localStorage.getItem("food-passport-demo-preview:food-passport-locale")), "en-US");
  assert.equal(await page.evaluate(() => localStorage.getItem("food-passport-locale")), "ja-JP");
  assert.match(await page.locator(".v02-mine-head").innerText(), /Demo Traveler/);
  await page.locator("#mine-settings").click();
  const demoDialog = page.locator("#demo-settings-dialog");
  await demoDialog.waitFor({ state: "visible" });
  assert.match(await demoDialog.innerText(), /Demo settings/);
  assert.match(await demoDialog.innerText(), /Reset demo data/);
  await demoDialog.locator("[data-demo-close]").click();
  await demoDialog.waitFor({ state: "hidden" });
  await resetViaSettings(page);
  const toastText = await page.locator("#toast").innerText();
  assert.match(toastText, /Demo data was reset/);
  assert.equal(await page.locator("html").getAttribute("lang"), "en-US", "reset preserves the selected locale");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.themePreference), "light", "reset preserves the selected theme");
  assert.equal(await page.evaluate(() => localStorage.getItem("food-passport-theme")), "dark");
  const cleared = await demoState(page);
  assert.equal(cleared.visits.length, 0);
  assert.equal(cleared.favorites.length, 0);
  assert.equal(cleared.awards.length, 0);
  assert.equal(cleared.placements.length, 0);
  assert.equal(cleared.volumes.length, 0);
  assert.equal(cleared.postcards.length, 0);
  assert.equal(cleared.locale, "en-US");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("food-passport-user-state-v3")).visits[0].id), "formal-visit");
  assert.match(await page.locator(".v02-mine-head").innerText(), /Demo Traveler/);
  assert.equal(await page.locator(".v02-stats button strong").innerText(), "0");

  // Repeat the complete first-run claim + stamp + check-in flow after reset.
  await switchLanguage(page, "zh-CN");
  await claimFirstPassport(page, "europe");
  const journeyAward = await placeAward(page);
  assert.equal(journeyAward, "journey:begins");
  await waitForState(page, (state) => state.placements.length === 1 && !state.placements[0].reprintId);
  await leavePassport(page);
  await openRandomDetail(page);
  const secondCeremony = await submitCheckIn(page, { note: "Reset replay" });
  await waitForState(page, (state, expected) => state.visits.some((visit) => visit.note === expected), "Reset replay");
  const secondVisit = (await demoState(page)).visits.at(-1);
  await waitPreview(page, secondVisit.id, (item) => item.mode === "TEXT_ONLY");
  assert.match(await secondCeremony.locator("[data-postcard-note]").innerText(), /演示模式：本地排版模拟生成，未使用真实 AI/);
  await closeCeremony(page);
  await closeDetail(page);
  await page.locator('[data-tab="passport"]').click();
  await openPassportDrawer(page);
  assert.ok(await page.locator('[data-stamp-award^="country:"]').count() >= 1);
  await leavePassport(page);
  assert.deepEqual(errors, []);
  assert.deepEqual(apiRequests, []);
  await context.close();
  console.log("PASS desktop zh-CN + en-US reset: isolated profile, no-login passport claim, favorite/check-in photo, ceremony, automatic local postcard, save/favorite/regenerate, claim stamp + immersive placement, viewer gallery, local feedback, reset preserves locale/theme, repeat first-run flow, zero account/postcard API requests");

  // Mobile Japanese layout and first-run flow in Pixel 7 emulation (not a physical device test).
  const mobile = await browser.newContext({ ...devices["Pixel 7"], locale: "ja-JP", reducedMotion: "reduce", serviceWorkers: "block" });
  const mpage = await mobile.newPage();
  const mobileErrors = [];
  const mobileApi = [];
  mpage.on("pageerror", (error) => mobileErrors.push(error.message));
  mpage.on("console", (message) => { if (message.type() === "error") mobileErrors.push(`console: ${message.text()}`); });
  mpage.on("request", (request) => { if (/\/api\/(?:account|v1\/postcards)(?:\/|$)/.test(new URL(request.url()).pathname)) mobileApi.push(`${request.method()} ${new URL(request.url()).pathname}`); });
  await mpage.goto(site.url);
  await waitReady(mpage);
  await switchLanguage(mpage, "ja-JP");
  await openMine(mpage);
  assert.match(await mpage.locator(".v02-mine-head").innerText(), /デモ旅行者/);
  assert.match(await mpage.locator(".v02-mine-head").innerText(), /UID DEMO-LOCAL-0001/);
  await claimFirstPassport(mpage, "asia");
  const mJourney = await placeAward(mpage);
  assert.equal(mJourney, "journey:begins");
  await leavePassport(mpage);
  await openRandomDetail(mpage);
  const mCeremony = await submitCheckIn(mpage, { note: "モバイルのデモ記録", photo: true });
  await waitForState(mpage, (state) => state.visits.length === 1);
  const mVisit = (await demoState(mpage)).visits[0];
  const mPreview = await waitPreview(mpage, mVisit.id, (item) => item.mode === "IMAGE_AND_TEXT");
  assert.match(mPreview.svg, /地球から、次の一食へ/);
  assert.match(await mCeremony.innerText(), /チェックイン完了/);
  assert.match(await mCeremony.locator("[data-postcard-note]").innerText(), /デモモード：.*AI/);
  const ceremonyLayout = await mCeremony.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { left: rect.left, right: rect.right, width: innerWidth, overflow: node.scrollWidth > node.clientWidth + 1,
      pageOverflow: document.documentElement.scrollWidth > innerWidth };
  });
  assert.ok(ceremonyLayout.left >= -1 && ceremonyLayout.right <= ceremonyLayout.width + 1);
  assert.equal(ceremonyLayout.overflow, false);
  assert.equal(ceremonyLayout.pageOverflow, false);
  if (screenshots) await mpage.screenshot({ path: resolve(screenshots, "mobile-demo-ceremony-ja.png"), animations: "disabled" });
  await closeCeremony(mpage, "[data-ceremony-done]");
  await closeDetail(mpage);
  await openMine(mpage);
  await mpage.locator("#mine-settings").click();
  const mSettings = mpage.locator("#demo-settings-dialog");
  await mSettings.waitFor({ state: "visible" });
  assert.match(await mSettings.innerText(), /デモ設定/);
  assert.match(await mSettings.innerText(), /デモデータをリセット/);
  const settingsLayout = await mSettings.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { overflow: node.scrollWidth > node.clientWidth + 1, pageOverflow: document.documentElement.scrollWidth > innerWidth,
      left: rect.left, right: rect.right, width: innerWidth };
  });
  assert.ok(settingsLayout.left >= -1 && settingsLayout.right <= settingsLayout.width + 1);
  assert.equal(settingsLayout.overflow, false);
  assert.equal(settingsLayout.pageOverflow, false);
  if (screenshots) await mpage.screenshot({ path: resolve(screenshots, "mobile-demo-settings-ja.png"), animations: "disabled" });
  await mSettings.locator("[data-demo-reset]").click();
  await mSettings.locator("[data-demo-reset-confirm]").click();
  await mSettings.waitFor({ state: "hidden" });
  await mpage.locator("#toast.is-visible").waitFor({ state: "visible" });
  assert.match(await mpage.locator("#toast").innerText(), /デモデータをリセット/);
  assert.equal(await mpage.locator("html").getAttribute("lang"), "ja-JP");
  const mCleared = await demoState(mpage);
  assert.equal(mCleared.visits.length + mCleared.favorites.length + mCleared.awards.length + mCleared.placements.length + mCleared.volumes.length + mCleared.postcards.length, 0);
  await mpage.locator('[data-tab="passport"]').click();
  await mpage.locator("#passport-starter-title").waitFor({ state: "visible" });
  await mpage.locator('[data-starter="asia"]').click();
  await mpage.locator("#passport-cover-toggle").waitFor({ state: "visible" });
  assert.deepEqual(mobileErrors, []);
  assert.deepEqual(mobileApi, []);
  await mobile.close();
  console.log("PASS mobile Pixel 7 emulation ja-JP: simulated identity, claim/stamp, check-in, ceremony/local postcard layout fit, reset and repeat claim, zero API requests");
} finally {
  await browser.close();
  await site.close();
}
