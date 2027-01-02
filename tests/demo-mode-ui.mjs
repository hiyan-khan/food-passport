// Preview-only Demo Mode browser acceptance against a local demo build.
//   FOOD_PASSPORT_DEMO_MODE=1 node scripts/build-restricted.mjs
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
  await waitForState(page, (state) => state.volumes.some((volume) => volume.continentId === "asia"));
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
async function favoriteAndCheckIn(page, { note, photo = false }) {
  await page.locator("#v02-favorite-button").click();
  await waitForState(page, (state) => state.favorites.length === 1);
  await page.locator(".v02-checkin summary").click();
  assert.match(await page.locator("#v02-checkin-form p").first().innerText(), /演示模式|デモモード|Demo mode/);
  await page.locator('#v02-checkin-form textarea[name="note"]').fill(note);
  if (photo) {
    await page.locator('#v02-checkin-form input[name="photo"]').setInputFiles({
      name: "demo-dish.png", mimeType: "image/png", buffer: Buffer.from(PNG_1X1, "base64")
    });
  }
  await page.locator('#v02-checkin-form button[type="submit"]').click();
  await waitForState(page, (state, expected) => state.visits.some((visit) => visit.note === expected), note);
  const visits = (await demoState(page)).visits;
  assert.equal(visits.length, 1);
  if (photo) assert.match(visits[0].photoData || "", /^data:image\//);
  await page.locator("#detail-close").click();
  await page.locator("#detail-overlay").waitFor({ state: "hidden" });
  return visits[0];
}
async function openSampleStudio(page) {
  await page.locator('[data-tab="mine"]').click();
  await page.locator("#postcard-demo-open").waitFor({ state: "visible" });
  await page.locator("#postcard-demo-open").click();
  const dialog = page.locator("dialog.postcard-studio");
  await dialog.waitFor({ state: "visible" });
  await page.waitForFunction(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__?.lines?.length > 0);
  return dialog;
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
  if (screenshots) await page.screenshot({ path: resolve(screenshots, "desktop-demo-mine.png"), animations: "disabled" });

  // First-run passport claim works without signing in.
  await claimFirstPassport(page, "asia");
  assert.equal((await demoState(page)).volumes[0].continentId, "asia");
  await leavePassport(page);

  // Explore favorite + check-in with photo persists only in the demo namespace.
  await openRandomDetail(page);
  const visit = await favoriteAndCheckIn(page, { note: "Demo dinner 🍜", photo: true });
  assert.ok(visit.restaurantId);
  assert.equal(await page.evaluate(() => localStorage.getItem("food-passport-demo-preview:food-passport-user-state-v3")), null,
    "demo state persists in IndexedDB rather than the unprefixed fallback key");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("food-passport-user-state-v3")).visits[0].id), "formal-visit",
    "demo writes must not touch the formal local profile");

  // Stamp collection: place the visited-country stamp, then reprint it once.
  await page.locator('[data-tab="passport"]').click();
  const placedAward = await placeAward(page, '[data-stamp-award^="country:"]');
  assert.match(placedAward, /^country:/);
  await waitForState(page, (state) => state.placements.length === 1);
  const placed = (await demoState(page)).placements[0];
  const asiaVolumeId = (await demoState(page)).volumes.find((volume) => volume.continentId === "asia").id;
  assert.equal(placed.awardId, placedAward);
  assert.equal(placed.volumeId, asiaVolumeId);
  assert.ok(placed.x >= 0 && placed.x <= 1 && placed.y >= 0 && placed.y <= 1);
  let drawer = await openPassportDrawer(page);
  await drawer.locator(`[data-stamp-reprint="${placed.id}"]`).click();
  await page.locator("#stamp-placement-paper").waitFor({ state: "visible" });
  const paperBox = await page.locator("#stamp-placement-paper").boundingBox();
  await page.locator("#stamp-placement-paper").click({ position: { x: paperBox.width * 0.72, y: paperBox.height * 0.68 } });
  await page.locator("#stamp-place-confirm").click();
  await page.locator("#v02-stamp-dialog").waitFor({ state: "detached" });
  await waitForState(page, (state, id) => state.placements[0].id === id && Boolean(state.placements[0].reprintId), placed.id);
  const reprinted = (await demoState(page)).placements[0];
  assert.equal(reprinted.id, placed.id);
  assert.notEqual(reprinted.x, placed.x);
  assert.notEqual(reprinted.y, placed.y);
  await leavePassport(page);

  // Mine + local-only postcard studio (text, photo, layout, download; no cloud requests).
  await openMine(page);
  assert.equal(await page.locator(".v02-stats button strong").innerText(), "1");
  await page.locator("#postcard-demo-open").click();
  const studio = page.locator("dialog.postcard-studio");
  await studio.waitFor({ state: "visible" });
  await page.waitForFunction(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__?.lines?.length > 0);
  assert.equal(await studio.locator("[data-pc-regenerate]").isVisible(), false, "cloud regenerate stays hidden in demo mode");
  assert.match(await studio.locator("[data-pc-note]").innerText(), /本地|ローカル|Local/);
  const multiline = "演示明信片 · Demo Postcard\nCafé — 東京 🍜\n" + "Keep every character intact. ".repeat(3).trim();
  await studio.locator("[data-pc-style]").selectOption("japanese_manga");
  await studio.locator("[data-pc-text]").fill(multiline);
  await page.waitForFunction(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__?.styleId === "japanese_manga" &&
    window.__FOOD_PASSPORT_POSTCARD_PREVIEW__?.lines?.some((line) => line.includes("Keep every character")));
  let preview = await page.evaluate(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__);
  assert.equal(preview.mode, "TEXT_ONLY");
  assert.match(preview.svg, /演示明信片/);
  assert.match(preview.svg, /Café — 東京/);
  const beforeGenerate = JSON.stringify(preview.lines);
  await studio.locator("[data-pc-generate]").click();
  await page.waitForTimeout(150);
  assert.equal(JSON.stringify((await page.evaluate(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__)).lines), beforeGenerate);
  assert.deepEqual(apiRequests, [], "demo generate must stay local");
  await studio.locator("[data-pc-photos]").setInputFiles({ name: "dish.png", mimeType: "image/png", buffer: Buffer.from(PNG_1X1, "base64") });
  await studio.locator(".postcard-photo-item").waitFor({ state: "visible" });
  await page.waitForFunction(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__?.mode === "IMAGE_AND_TEXT");
  preview = await page.evaluate(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__);
  assert.match(preview.svg, /class="postcard-illustration"/);
  assert.match(preview.svg, /class="postcard-brand-overlay"/);
  const downloadPromise = page.waitForEvent("download");
  await studio.locator("[data-pc-download]").click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /^culipassia-postcard-.*\.png$/);
  const png = await readFile(await download.path());
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.equal(png.readUInt32BE(16), 1080);
  assert.ok(png.readUInt32BE(20) >= 1350);
  if (screenshots) await page.screenshot({ path: resolve(screenshots, "desktop-demo-postcard.png"), animations: "disabled" });
  await studio.locator("[data-pc-close]").click();
  await studio.waitFor({ state: "detached" });

  // Visit history postcard opens with the saved note and stays local.
  await page.locator("#mine-visits-open").click();
  await page.locator(`#mine-visits [data-postcard-visit="${visit.id}"]`).click();
  await studio.waitFor({ state: "visible" });
  await page.waitForFunction((note) => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__?.lines?.some((line) => line.includes(note)),
    visit.note.split(" ")[0]);
  await studio.locator("[data-pc-close]").click();
  await studio.waitFor({ state: "detached" });
  await page.locator("#mine-visits-close").click();

  // Demo feedback does not call /api/account/review.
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
  assert.equal(cleared.locale, "en-US");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("food-passport-user-state-v3")).visits[0].id), "formal-visit");
  assert.match(await page.locator(".v02-mine-head").innerText(), /Demo Traveler/);
  assert.equal(await page.locator(".v02-stats button strong").innerText(), "0");

  // Repeat the complete first-run claim + stamp flow after reset.
  await switchLanguage(page, "zh-CN");
  await claimFirstPassport(page, "europe");
  const journeyAward = await placeAward(page);
  assert.equal(journeyAward, "journey:begins");
  await waitForState(page, (state) => state.placements.length === 1 && !state.placements[0].reprintId);
  await leavePassport(page);
  await openRandomDetail(page);
  const secondVisit = await favoriteAndCheckIn(page, { note: "Reset replay" });
  assert.ok(secondVisit.restaurantId);
  await page.locator('[data-tab="passport"]').click();
  await openPassportDrawer(page);
  assert.ok(await page.locator('[data-stamp-award^="country:"]').count() >= 1);
  await leavePassport(page);
  assert.deepEqual(errors, []);
  assert.deepEqual(apiRequests, []);
  await context.close();
  console.log("PASS desktop zh-CN + en-US reset: isolated profile, no-login passport claim, favorite/check-in photo, stamp place/reprint, local postcard text/photo/download, local feedback, reset preserves locale/theme, repeat first-run flow, zero account/postcard API requests");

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
  await favoriteAndCheckIn(mpage, { note: "モバイルのデモ記録" });
  await openMine(mpage);
  await mpage.locator("#postcard-demo-open").click();
  const mStudio = mpage.locator("dialog.postcard-studio");
  await mStudio.waitFor({ state: "visible" });
  await mpage.waitForFunction(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__?.lines?.length > 0);
  const studioLayout = await mStudio.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { left: rect.left, right: rect.right, width: innerWidth, overflow: node.scrollWidth > node.clientWidth + 1,
      pageOverflow: document.documentElement.scrollWidth > innerWidth };
  });
  assert.ok(studioLayout.left >= -1 && studioLayout.right <= studioLayout.width + 1);
  assert.equal(studioLayout.overflow, false);
  assert.equal(studioLayout.pageOverflow, false);
  if (screenshots) await mpage.screenshot({ path: resolve(screenshots, "mobile-demo-postcard-ja.png"), animations: "disabled" });
  await mStudio.locator("[data-pc-close]").click();
  await mStudio.waitFor({ state: "detached" });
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
  assert.equal(mCleared.visits.length + mCleared.favorites.length + mCleared.awards.length + mCleared.placements.length + mCleared.volumes.length, 0);
  await mpage.locator('[data-tab="passport"]').click();
  await mpage.locator("#passport-starter-title").waitFor({ state: "visible" });
  await mpage.locator('[data-starter="asia"]').click();
  await mpage.locator("#passport-cover-toggle").waitFor({ state: "visible" });
  assert.deepEqual(mobileErrors, []);
  assert.deepEqual(mobileApi, []);
  await mobile.close();
  console.log("PASS mobile Pixel 7 emulation ja-JP: simulated identity, claim/stamp, check-in, local postcard layout fit, reset and repeat claim, zero API requests");
} finally {
  await browser.close();
  await site.close();
}
