// Food Travel Postcards V1.0 – check-in integrated flow browser acceptance.
// Runs against an isolated local Demo build so the entire flow starts from the
// restaurant detail without calling account or postcard APIs, and no real AI is used.
//   $env:FOOD_PASSPORT_DEMO_MODE='1'; node scripts/build-restricted.mjs
//   node tests/postcards-ui.mjs
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, devices } from "playwright";
import { localBuiltSite } from "./helpers/local-built-site.mjs";

const NAMESPACE = "food-passport-demo-preview";
const screenshots = process.env.POSTCARD_SCREENSHOTS && resolve(process.env.POSTCARD_SCREENSHOTS);
if (screenshots) await mkdir(screenshots, { recursive: true });
const site = await localBuiltSite(process.env.POSTCARD_DIST || "dist");
const PNG_1X1 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X0nL6QAAAABJRU5ErkJggg==";
const photoFile = (name) => ({ name, mimeType: "image/png", buffer: Buffer.from(PNG_1X1, "base64") });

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
    window.__postcardTestStore ||= createUserStore({ namespace });
    return window.__postcardTestStore.getState();
  }, NAMESPACE);
}
async function waitForState(page, predicate, arg) {
  await page.waitForFunction(async ({ namespace, source, arg }) => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    window.__postcardTestStore ||= createUserStore({ namespace });
    const state = await window.__postcardTestStore.getState();
    return Function("state", "arg", `return (${source})(state, arg);`)(state, arg);
  }, { namespace: NAMESPACE, source: predicate.toString(), arg });
}
function watchPage(page) {
  const errors = [];
  const api = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
  page.on("request", (request) => {
    if (/\/api\/(?:account|v1\/postcards)(?:\/|$)/.test(new URL(request.url()).pathname)) api.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });
  return { errors, api };
}
async function openMine(page) {
  await page.locator('[data-tab="mine"]').click();
  await page.locator("#postcard-card").waitFor({ state: "visible" });
  await page.locator("#mine-settings").waitFor({ state: "visible" });
}
async function openRandomDetail(page) {
  await page.locator('[data-tab="restaurants"]').click();
  await page.locator("#directory-random").click();
  await page.locator("#detail-overlay").waitFor({ state: "visible" });
  await page.locator("#v02-detail-tools").waitFor({ state: "visible" });
}
async function openDetailBySearch(page, title) {
  await page.locator('[data-tab="restaurants"]').click();
  await page.locator("#directory-query").fill(title);
  const row = page.locator("#all-restaurants .feed-card, #all-restaurants .restaurant-row").first();
  await row.waitFor({ state: "visible" });
  await row.click();
  await page.locator("#detail-overlay").waitFor({ state: "visible" });
  await page.locator("#v02-detail-tools").waitFor({ state: "visible" });
}
async function closeDetail(page) {
  if (await page.locator("#detail-overlay").isVisible().catch(() => false)) {
    await page.locator("#detail-close").click();
    await page.locator("#detail-overlay").waitFor({ state: "hidden" });
  }
}
async function submitCheckIn(page, { note = "", photo = false, photos = null, doubleSubmit = false, prepare = null } = {}) {
  await page.locator(".v02-checkin summary").click();
  const form = page.locator("#v02-checkin-form");
  assert.equal(await form.locator("select").count(), 0, "check-in has no style selector or manual photo-role classification");
  assert.equal(await form.locator("textarea[name=note]").count(), 1);
  assert.equal(await form.locator("input[name=photo]").count(), 1);
  assert.equal(await form.locator("input[name=photo]").getAttribute("multiple"), "", "photo input supports multi-select");
  assert.equal((await form.locator("[data-checkin-photo-count]").innerText()).trim(), "0/4");
  await form.locator("textarea[name=note]").fill(note);
  if (photos) await form.locator("input[name=photo]").setInputFiles(photos);
  if (photo) await form.locator("input[name=photo]").setInputFiles(photoFile("dish.png"));
  if (prepare) await prepare(form);
  if (doubleSubmit) {
    await form.evaluate((node) => { node.requestSubmit(); node.requestSubmit(); });
  } else {
    await form.locator('button[type="submit"]').click();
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
async function closeCeremony(page) {
  const dialog = page.locator("#v02-checkin-ceremony");
  await dialog.locator("[data-ceremony-done]").click();
  await dialog.waitFor({ state: "detached" });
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
async function placePendingAwardFromPassport(page, selector = "[data-stamp-award]") {
  await page.locator('[data-tab="passport"]').click();
  if (await page.locator("#passport-cover-toggle").isVisible().catch(() => false)) {
    await page.locator("#passport-cover-toggle").click();
  }
  await page.locator("#passport-stamp-open").waitFor({ state: "visible" });
  await page.locator("#passport-stamp-open").click();
  const drawer = page.locator("#v02-stamp-drawer");
  await drawer.waitFor({ state: "visible" });
  const button = drawer.locator(selector).first();
  await button.waitFor({ state: "visible" });
  const awardId = await button.getAttribute("data-stamp-award");
  await button.click();
  const paper = page.locator("#stamp-placement-paper");
  await paper.waitFor({ state: "visible" });
  const box = await paper.boundingBox();
  await paper.click({ position: { x: box.width * 0.32, y: box.height * 0.28 } });
  await page.locator("#stamp-place-confirm").click();
  await page.locator("#v02-stamp-dialog").waitFor({ state: "detached" });
  return awardId;
}
async function assertDialogFits(page, selector) {
  const layout = await page.locator(selector).evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { left: rect.left, right: rect.right, width: innerWidth, overflow: node.scrollWidth > node.clientWidth + 1,
      pageOverflow: document.documentElement.scrollWidth > innerWidth };
  });
  assert.ok(layout.left >= -1 && layout.right <= layout.width + 1, `${selector} stays in viewport`);
  assert.equal(layout.overflow, false, `${selector} has no horizontal overflow`);
  assert.equal(layout.pageOverflow, false, "page has no horizontal overflow");
}
async function downloadPng(page, button) {
  const promise = page.waitForEvent("download");
  await button.click();
  const download = await promise;
  assert.match(download.suggestedFilename(), /^culipassia-postcard-.*\.png$/);
  const png = await readFile(await download.path());
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), bytes: png.length, filename: download.suggestedFilename() };
}
function assertNoDebugInfo(text) {
  assert.doesNotMatch(text, /TEXT_ONLY|IMAGE_ONLY|IMAGE_AND_TEXT|warm_watercolor|japanese_manga|vintage_engraving|modern_storybook|gemini|1080|1350|\bpx\b/i);
}
async function visibleButtons(dialog) {
  return (await dialog.locator("button:visible").allTextContents()).map((text) => text.trim());
}
async function assertCeremonyButtonLayout(dialog, { hasStamp = true } = {}) {
  const boxes = {};
  for (const [key, selector] of [["share", "[data-postcard-share]"], ["favorite", "[data-postcard-favorite]"],
    ["done", "[data-ceremony-done]"], ["claim", "[data-ceremony-claim]"]]) {
    boxes[key] = await dialog.locator(selector).isVisible() ? await dialog.locator(selector).boundingBox() : null;
  }
  if (boxes.share && boxes.favorite) {
    assert.ok(Math.abs(boxes.share.y - boxes.favorite.y) < 4, "share and favorite sit side by side");
    assert.ok(boxes.share.x < boxes.favorite.x, "share is left of favorite");
  }
  if (hasStamp) {
    assert.ok(boxes.done && boxes.claim, "done and stamp footer buttons exist");
    assert.ok(Math.abs(boxes.done.y - boxes.claim.y) < 4, "done and stamp share the bottom row");
    assert.ok(boxes.done.x < boxes.claim.x, "done is left of stamp");
    if (boxes.share) assert.ok(boxes.done.y >= boxes.share.y + boxes.share.height, "footer row sits below the postcard actions");
  }
}

const browser = await chromium.launch({ headless: true });
try {
  // -------- Desktop zh-CN dark: full ceremony + all modes + errors + gallery --------
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 }, colorScheme: "dark", locale: "zh-CN", reducedMotion: "reduce",
    serviceWorkers: "block", acceptDownloads: true
  });
  await context.addInitScript(() => {
    window.__sharedPostcard = null;
    try {
      Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
      Object.defineProperty(navigator, "share", { configurable: true, value: async (data) => {
        const file = data.files?.[0];
        window.__sharedPostcard = { count: data.files?.length || 0, type: file?.type || "", size: file?.size || 0, title: data.title || "", text: data.text || "" };
      } });
    } catch { /* optional share stub */ }
  });
  const page = await context.newPage();
  const zh = watchPage(page);
  await page.goto(site.url);
  await waitReady(page);
  assert.equal(await page.evaluate(() => window.__FOOD_PASSPORT_DEMO_MODE), true);

  await openMine(page);
  assert.equal(await page.locator("#postcard-demo-open").count(), 0, "standalone studio entry is removed");
  assert.equal(await page.locator("[data-postcard-open]").count(), 0);
  assert.match(await page.locator("#postcard-card").innerText(), /收藏的明信片/);
  assert.equal(await page.locator("#postcard-style-select").inputValue(), "warm_watercolor");
  await page.locator("#postcard-style-select").selectOption("vintage_engraving");
  await waitForState(page, (state) => state.settings.postcardStyleId === "vintage_engraving");

  // A. Four-photo picker (multi-select, batch add, remove, count) + note, auto style, idempotent submit.
  await openRandomDetail(page);
  const mixedNote = "今天的晚餐很温暖 🍜\nCafé — 東京\nمرحبا بالعالم";
  const ceremony = await submitCheckIn(page, {
    note: mixedNote, doubleSubmit: true,
    prepare: async (form) => {
      const input = form.locator('input[name="photo"]');
      const count = form.locator("[data-checkin-photo-count]");
      const list = form.locator("[data-checkin-photo-list] li");
      await input.setInputFiles([photoFile("a.png"), photoFile("b.png")]);
      await page.waitForFunction(() => document.querySelectorAll("[data-checkin-photo-list] li").length === 2);
      assert.equal((await count.innerText()).trim(), "2/4");
      await input.setInputFiles([photoFile("c.png")]);
      await page.waitForFunction(() => document.querySelectorAll("[data-checkin-photo-list] li").length === 3);
      assert.equal((await count.innerText()).trim(), "3/4");
      await list.nth(1).locator("[data-checkin-photo-remove]").click();
      await page.waitForFunction(() => document.querySelectorAll("[data-checkin-photo-list] li").length === 2);
      assert.equal((await count.innerText()).trim(), "2/4", "single photo removal updates the count");
      await input.setInputFiles([photoFile("d.png"), photoFile("e.png"), photoFile("f.png")]);
      await page.waitForFunction(() => document.querySelectorAll("[data-checkin-photo-list] li").length === 4);
      assert.equal((await count.innerText()).trim(), "4/4");
      await page.waitForFunction(() => /最多可添加 4 张照片/.test(document.querySelector("#toast")?.textContent || ""));
      assert.equal(await list.count(), 4);
      assert.equal(await list.locator("img").count(), 4, "thumbnails preview the selected photos");
      assert.match(await list.first().locator("img").getAttribute("src"), /^data:image\//);
      await list.nth(0).locator("[data-checkin-photo-remove]").click();
      await page.waitForFunction(() => document.querySelectorAll("[data-checkin-photo-list] li").length === 3);
      await input.setInputFiles([photoFile("g.png")]);
      await page.waitForFunction(() => document.querySelectorAll("[data-checkin-photo-list] li").length === 4);
      assert.equal((await count.innerText()).trim(), "4/4", "batch adding stops at four photos");
    }
  });
  await waitForState(page, (state) => state.visits.length === 1);
  const mixedVisit = (await demoState(page)).visits[0];
  assert.equal(mixedVisit.photos.length, 4, "all four photos are saved on the visit");
  assert.match(mixedVisit.photos[0], /^data:image\//);
  assert.match(mixedVisit.photoData || "", /^data:image\//);
  const mixedPreview = await waitPreview(page, mixedVisit.id, (item) => item.mode === "IMAGE_AND_TEXT" && item.styleId === "vintage_engraving");
  assert.equal(mixedPreview.photoCount, 4);
  assert.equal((mixedPreview.svg.match(/class="postcard-illustration"/g) || []).length, 4, "the local postcard uses all four photos");
  assert.match(mixedPreview.svg, /data-photo-count="4"/);
  assert.match(mixedPreview.svg, /class="postcard-local-simulation"/);
  assert.match(mixedPreview.svg, /class="postcard-user-text"/);
  assert.match(mixedPreview.svg, /今天的晚餐很温暖 🍜/);
  assert.match(mixedPreview.svg, /Café — 東京/);
  assert.match(mixedPreview.svg, /مرحبا/);
  assert.match(mixedPreview.svg, /class="postcard-brand-overlay"/);
  assert.match(mixedPreview.svg, /class="postcard-brand-slogan"/);
  assert.match(mixedPreview.svg, /从地球，找到下一餐/);
  assert.equal(mixedPreview.width, 1080);
  assert.ok(mixedPreview.height >= 1350);
  await ceremony.locator("[data-postcard-actions]").waitFor({ state: "visible" });
  assert.ok(await ceremony.locator("[data-postcard-preview]").evaluate(async (image) => {
    await image.decode();
    return image.naturalWidth === 1080 && image.naturalHeight >= 1350;
  }));
  const ceremonyText = await ceremony.innerText();
  assert.match(ceremonyText, /打卡成功/);
  assert.match(ceremonyText, /本地排版模拟生成，未使用真实 AI/);
  assertNoDebugInfo(ceremonyText);
  assert.equal(await ceremony.locator("select, textarea, input[type=file]").count(), 0);
  assert.deepEqual(await visibleButtons(ceremony), ["分享", "收藏", "完成", "盖章"], "ceremony exposes only four actions");
  assert.equal(await ceremony.locator("[data-postcard-save], [data-postcard-regenerate], [data-postcard-skip], [data-postcard-retry], [data-ceremony-close]").count(), 0);
  await assertCeremonyButtonLayout(ceremony);
  if (screenshots) await page.screenshot({ path: resolve(screenshots, "desktop-ceremony-mixed-zh.png"), animations: "disabled" });

  // Share: system share (stubbed) then unsupported fallback auto-saves the PNG.
  await ceremony.locator("[data-postcard-share]").click();
  await page.waitForFunction(() => window.__sharedPostcard?.size > 5000);
  const shared = await page.evaluate(() => window.__sharedPostcard);
  assert.equal(shared.count, 1);
  assert.equal(shared.type, "image/png");
  assert.match(shared.title, /Culipassia/);
  assert.match(await ceremony.locator("[data-postcard-status]").innerText(), /已打开系统分享/);
  await page.evaluate(() => { Object.defineProperty(navigator, "share", { configurable: true, value: undefined }); });
  const mixedPng = await downloadPng(page, ceremony.locator("[data-postcard-share]"));
  assert.equal(mixedPng.width, 1080);
  assert.ok(mixedPng.height >= 1350 && mixedPng.bytes > 5000);
  assert.match(await ceremony.locator("[data-postcard-status]").innerText(), /已为你保存图片/);

  // Favorite (no regenerate button in the ceremony).
  await ceremony.locator("[data-postcard-favorite]").click();
  await waitForState(page, (state, id) => state.postcards?.length === 1 && state.postcards[0].visitId === id && state.postcards[0].generation === 0, mixedVisit.id);
  assert.equal(await ceremony.locator("[data-postcard-favorite]").getAttribute("aria-pressed"), "true");

  // Claim stamp -> immersive passport placement; double confirmation stays single.
  await ceremony.locator("[data-ceremony-claim]").click();
  await ceremony.waitFor({ state: "detached" });
  await page.locator("#detail-overlay").waitFor({ state: "hidden" });
  const paper = page.locator("#stamp-placement-paper");
  await paper.waitFor({ state: "visible" });
  const paperBox = await paper.boundingBox();
  await paper.click({ position: { x: paperBox.width * 0.3, y: paperBox.height * 0.25 } });
  await page.locator("#stamp-place-confirm").evaluate((button) => { button.click(); button.click(); });
  await page.locator("#v02-stamp-dialog").waitFor({ state: "detached" });
  await waitForState(page, (state) => state.placements.length === 1 && state.awards.some((award) => award.status === "placed"));
  await leavePassport(page);

  // Collection gallery + finished-product viewer (viewer keeps save/share/favorite/regenerate).
  await openMine(page);
  assert.equal(await page.locator(`[data-postcard-record="${mixedVisit.id}"]`).count(), 1);
  await page.locator(`[data-postcard-saved="${mixedVisit.id}"]`).click();
  const viewer = page.locator("#postcard-viewer");
  await viewer.waitFor({ state: "visible" });
  await viewer.locator("[data-postcard-actions]").waitFor({ state: "visible" });
  assert.equal(await viewer.locator("select, textarea, input[type=file]").count(), 0, "viewer is finished-product only");
  assert.equal(await viewer.locator("[data-postcard-favorite]").getAttribute("aria-pressed"), "true");
  const viewerBefore = await page.evaluate(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__.svg);
  await viewer.locator("[data-postcard-regenerate]").click();
  await page.waitForFunction((previous) => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__?.generation === 1 && window.__FOOD_PASSPORT_POSTCARD_PREVIEW__.svg !== previous, viewerBefore);
  await waitForState(page, (state, id) => state.postcards?.some((item) => item.visitId === id && item.generation === 1), mixedVisit.id);
  await viewer.locator("[data-postcard-favorite]").click();
  await waitForState(page, (state) => (state.postcards || []).length === 0);
  assert.equal(await viewer.locator("[data-postcard-favorite]").getAttribute("aria-pressed"), "false");
  await viewer.locator("[data-postcard-favorite]").click();
  await waitForState(page, (state, id) => state.postcards?.some((item) => item.visitId === id && item.generation === 1), mixedVisit.id);
  assert.equal(await viewer.locator("[data-postcard-favorite]").getAttribute("aria-pressed"), "true");
  if (screenshots) await page.screenshot({ path: resolve(screenshots, "desktop-viewer-zh.png"), animations: "disabled" });
  await viewer.locator("[data-postcard-viewer-close]").click();
  await viewer.waitFor({ state: "detached" });
  await page.locator("#mine-visits-open").click();
  await page.locator(`#mine-visits [data-postcard-visit="${mixedVisit.id}"]`).click();
  await viewer.waitFor({ state: "visible" });
  await viewer.locator("[data-postcard-actions]").waitFor({ state: "visible" });
  assert.equal(await viewer.locator("[data-postcard-favorite]").getAttribute("aria-pressed"), "true");
  await viewer.locator("[data-postcard-viewer-close]").click();
  await viewer.waitFor({ state: "detached" });
  await page.locator("#mine-visits-close").click();

  // B. Text-only check-in with long multilingual text: unchanged mode, no AI illustration, no truncation.
  await page.locator("#postcard-style-select").selectOption("modern_storybook");
  await waitForState(page, (state) => state.settings.postcardStyleId === "modern_storybook");
  await openRandomDetail(page);
  const longNote = "今天的晚餐很温暖 🍜\nCafé — 東京\nمرحبا بالعالم\n" + Array.from({ length: 18 }, (_, i) => `Line ${i + 1}: keep every character intact.`).join("\n");
  const textCeremony = await submitCheckIn(page, { note: longNote });
  const textVisitId = (await demoState(page)).visits.at(-1).id;
  const textPreview = await waitPreview(page, textVisitId, (item) => item.mode === "TEXT_ONLY" && item.styleId === "modern_storybook");
  assert.equal(textPreview.mode, "TEXT_ONLY");
  assert.ok(!textPreview.svg.includes("postcard-illustration"));
  assert.ok(!textPreview.svg.includes("postcard-local-simulation"));
  assert.match(textPreview.svg, /postcard-user-text/);
  assert.match(textPreview.svg, /Line 18: keep every character intact\./);
  assert.match(textPreview.svg, /مرحبا/);
  assert.match(textPreview.svg, /class="postcard-brand-overlay"/);
  assert.match(textPreview.svg, /class="postcard-brand-slogan"/);
  assert.ok(textPreview.height > 1350, "long text extends paper height without truncation");
  await textCeremony.locator("[data-postcard-actions]").waitFor({ state: "visible" });
  assert.equal(await textCeremony.locator("[data-postcard-save], [data-postcard-regenerate]").count(), 0);
  const textPng = await downloadPng(page, textCeremony.locator("[data-postcard-share]"));
  assert.equal(textPng.width, 1080);
  assert.ok(textPng.height > 1350);
  assertNoDebugInfo(await textCeremony.innerText());
  await closeCeremony(page);
  await closeDetail(page);

  // C. Photo-only check-in with two photos: pure illustration layout, all photos used.
  await openRandomDetail(page);
  const imageCeremony = await submitCheckIn(page, { photos: [photoFile("one.png"), photoFile("two.png")] });
  const imageVisitId = (await demoState(page)).visits.at(-1).id;
  const imageVisit = (await demoState(page)).visits.at(-1);
  assert.equal(imageVisit.photos.length, 2);
  const imagePreview = await waitPreview(page, imageVisitId, (item) => item.mode === "IMAGE_ONLY");
  assert.equal(imagePreview.photoCount, 2);
  assert.equal((imagePreview.svg.match(/class="postcard-illustration"/g) || []).length, 2);
  assert.match(imagePreview.svg, /class="postcard-local-simulation"/);
  assert.ok(!imagePreview.svg.includes("postcard-user-text"));
  assert.match(imagePreview.svg, /class="postcard-brand-overlay"/);
  assert.match(imagePreview.svg, /class="postcard-brand-slogan"/);
  await imageCeremony.locator("[data-postcard-actions]").waitFor({ state: "visible" });
  assert.deepEqual(await visibleButtons(imageCeremony), ["分享", "收藏", "完成", "盖章"]);
  await closeCeremony(page);
  await closeDetail(page);

  // D. Empty check-in: normal success, no empty postcard generated, no API calls.
  const beforeEmptyCount = (await demoState(page)).visits.length;
  await openRandomDetail(page);
  await page.evaluate(() => { window.__FOOD_PASSPORT_POSTCARD_PREVIEW__ = null; });
  const emptyCeremony = await submitCheckIn(page);
  await waitForState(page, (state, count) => state.visits.length === count + 1, beforeEmptyCount);
  const emptyVisit = (await demoState(page)).visits.at(-1);
  assert.equal(emptyVisit.note, "");
  assert.equal(emptyVisit.photoData, null);
  assert.equal(await emptyCeremony.locator("[data-ceremony-empty]").isVisible(), true);
  assert.equal(await emptyCeremony.locator("[data-postcard-pane]").count(), 0);
  assert.equal(await emptyCeremony.locator("[data-postcard-share], [data-postcard-favorite], [data-postcard-save]").count(), 0);
  const emptyButtons = await visibleButtons(emptyCeremony);
  assert.ok(emptyButtons.includes("完成"));
  assert.ok(emptyButtons.every((label) => ["完成", "盖章"].includes(label)), "empty ceremony only offers done and optional stamp");
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__), null, "EMPTY mode never generates a postcard");
  assertNoDebugInfo(await emptyCeremony.innerText());
  await closeCeremony(page);
  await closeDetail(page);

  assert.deepEqual(zh.errors, []);
  assert.deepEqual(zh.api, []);
  await context.close();
  console.log("PASS desktop zh-CN: 4-photo multi-select/batch/thumbnails/delete/count, all four photos in local postcard, four-button ceremony layout, share + save fallback, favorite, stamp placement, viewer gallery, no-stamp hidden, zero API requests");

  // -------- Empty check-in on a fresh profile: only done + stamp; no invalid stamp after reuse --------
  const edgeContext = await browser.newContext({
    viewport: { width: 1280, height: 860 }, colorScheme: "light", locale: "zh-CN", reducedMotion: "reduce",
    serviceWorkers: "block"
  });
  const epage = await edgeContext.newPage();
  const ewatch = watchPage(epage);
  await epage.goto(site.url);
  await waitReady(epage);
  await openRandomDetail(epage);
  const edgeRestaurantId = await epage.evaluate(() => window.__FOOD_ACTIVE_RESTAURANT.id);
  const edgeRestaurantTitle = (await epage.locator(".detail-title").innerText()).trim();
  const edgeCeremony = await submitCheckIn(epage);
  await edgeCeremony.locator("[data-ceremony-empty]").waitFor({ state: "visible" });
  assert.deepEqual(await visibleButtons(edgeCeremony), ["完成", "盖章"], "no postcard shows only done + stamp");
  assert.equal(await edgeCeremony.locator("[data-postcard-share], [data-postcard-favorite], [data-postcard-actions]").count(), 0);
  await assertCeremonyButtonLayout(edgeCeremony);
  await edgeCeremony.locator("[data-ceremony-claim]").click();
  await edgeCeremony.waitFor({ state: "detached" });
  await epage.locator("#stamp-placement-paper").waitFor({ state: "visible" });
  const edgeBox = await epage.locator("#stamp-placement-paper").boundingBox();
  await epage.locator("#stamp-placement-paper").click({ position: { x: edgeBox.width * 0.4, y: edgeBox.height * 0.4 } });
  await epage.locator("#stamp-place-confirm").click();
  await epage.locator("#v02-stamp-dialog").waitFor({ state: "detached" });
  await waitForState(epage, (state) => state.placements.length === 1);
  await leavePassport(epage);
  await openDetailBySearch(epage, edgeRestaurantTitle);
  assert.equal(await epage.evaluate(() => window.__FOOD_ACTIVE_RESTAURANT.id), edgeRestaurantId);
  const noStampEmpty = await submitCheckIn(epage);
  await noStampEmpty.locator("[data-ceremony-empty]").waitFor({ state: "visible" });
  assert.deepEqual(await visibleButtons(noStampEmpty), ["完成"], "no stamp to claim hides the stamp button");
  assert.equal(await noStampEmpty.locator("[data-ceremony-claim]").count(), 0);
  await closeCeremony(epage);
  await closeDetail(epage);
  assert.deepEqual(ewatch.errors, []);
  assert.deepEqual(ewatch.api, []);
  await edgeContext.close();
  console.log("PASS empty ceremony: only done + stamp with pending stamp, only done when no stamp can be claimed, zero API requests");

  // -------- Desktop zh-CN: generation failure, close during loading, closed page --------
  const failureContext = await browser.newContext({
    viewport: { width: 1280, height: 860 }, colorScheme: "light", locale: "zh-CN", reducedMotion: "reduce",
    serviceWorkers: "block"
  });
  const fpage = await failureContext.newPage();
  const fwatch = watchPage(fpage);
  await fpage.goto(site.url);
  await waitReady(fpage);
  await openRandomDetail(fpage);
  await fpage.evaluate(() => { window.__FOOD_PASSPORT_POSTCARD_FORCE_ERROR__ = true; });
  await submitCheckIn(fpage, { note: "Failure flow" });
  const fCeremony = fpage.locator("#v02-checkin-ceremony");
  await fCeremony.locator("[data-postcard-error]").waitFor({ state: "visible" });
  await waitForState(fpage, (state) => state.visits.length === 1);
  assert.match(await fCeremony.locator("#postcard-ceremony-title").innerText(), /打卡成功/);
  assert.match(await fCeremony.locator("[data-postcard-error]").innerText(), /打卡与印章权益已保存/);
  assert.deepEqual(await visibleButtons(fCeremony), ["完成", "盖章"], "failed generation still keeps done + stamp");
  assert.equal(await fCeremony.locator("[data-postcard-save], [data-postcard-regenerate], [data-postcard-retry], [data-postcard-skip]").count(), 0);
  const failureState = await demoState(fpage);
  assert.ok(failureState.awards.some((award) => award.status === "pending"));
  // Claiming from the failed-generation ceremony still opens immersive stamp placement.
  await fCeremony.locator("[data-ceremony-claim]").click();
  await fCeremony.waitFor({ state: "detached" });
  await fpage.locator("#stamp-placement-paper").waitFor({ state: "visible" });
  const fBox = await fpage.locator("#stamp-placement-paper").boundingBox();
  await fpage.locator("#stamp-placement-paper").click({ position: { x: fBox.width * 0.3, y: fBox.height * 0.3 } });
  await fpage.locator("#stamp-place-confirm").click();
  await fpage.locator("#v02-stamp-dialog").waitFor({ state: "detached" });
  await waitForState(fpage, (state) => state.placements.length === 1);
  await leavePassport(fpage);
  await fpage.evaluate(() => { window.__FOOD_PASSPORT_POSTCARD_FORCE_ERROR__ = false; });

  // Closing the ceremony during loading keeps the saved check-in and does not error.
  await openRandomDetail(fpage);
  await fpage.evaluate(() => { window.__FOOD_PASSPORT_POSTCARD_TEST_DELAY__ = 800; });
  const closeCeremonyDialog = await submitCheckIn(fpage, { note: "Close dialog flow" });
  await closeCeremonyDialog.locator("[data-postcard-loading]").waitFor({ state: "visible" });
  assert.deepEqual(await visibleButtons(closeCeremonyDialog), ["完成", "盖章"]);
  await closeCeremony(fpage);
  await waitForState(fpage, (state) => state.visits.some((visit) => visit.note === "Close dialog flow"));
  await closeDetail(fpage);
  await fpage.evaluate(() => { window.__FOOD_PASSPORT_POSTCARD_TEST_DELAY__ = 0; });
  await fpage.waitForTimeout(900);
  assert.deepEqual(fwatch.errors, []);
  assert.deepEqual(fwatch.api, []);

  // Closing the whole page during generation still preserves check-in + stamp eligibility.
  const closePage = await failureContext.newPage();
  watchPage(closePage);
  await closePage.goto(site.url);
  await waitReady(closePage);
  await openRandomDetail(closePage);
  await closePage.evaluate(() => { window.__FOOD_PASSPORT_POSTCARD_TEST_DELAY__ = 1200; });
  await submitCheckIn(closePage, { note: "Closed page flow", photo: true });
  await waitForState(closePage, (state) => state.visits.some((visit) => visit.note === "Closed page flow"));
  await closePage.close();
  const reopened = await failureContext.newPage();
  const reopenedWatch = watchPage(reopened);
  await reopened.goto(site.url);
  await waitReady(reopened);
  const persisted = await demoState(reopened);
  assert.ok(persisted.visits.some((visit) => visit.note === "Closed page flow"));
  assert.ok(persisted.awards.some((award) => award.status === "pending"));
  assert.deepEqual(reopenedWatch.errors, []);
  assert.deepEqual(reopenedWatch.api, []);
  await failureContext.close();
  console.log("PASS failure/close: generation error keeps check-in + stamp, close during loading and closing the page never lose visit/stamp rights, zero API requests");

  // -------- Desktop en-US light: English ceremony, light theme, share fallback saves image --------
  const enContext = await browser.newContext({
    viewport: { width: 1280, height: 860 }, colorScheme: "light", locale: "en-US", reducedMotion: "reduce",
    serviceWorkers: "block", acceptDownloads: true
  });
  const enPage = await enContext.newPage();
  const enWatch = watchPage(enPage);
  await enPage.goto(site.url);
  await waitReady(enPage);
  await switchLanguage(enPage, "en-US");
  await chooseTheme(enPage, "light");
  await openMine(enPage);
  await enPage.locator("#postcard-style-select").selectOption("japanese_manga");
  await waitForState(enPage, (state) => state.settings.postcardStyleId === "japanese_manga");
  await openRandomDetail(enPage);
  const enCeremony = await submitCheckIn(enPage, { note: "A quiet supper in Tokyo", photo: true });
  const enVisitId = (await demoState(enPage)).visits.at(-1).id;
  const enPreview = await waitPreview(enPage, enVisitId, (item) => item.mode === "IMAGE_AND_TEXT" && item.styleId === "japanese_manga");
  assert.match(enPreview.svg, /Find your next meal around the globe/);
  assert.match(enPreview.svg, /A quiet supper in Tokyo/);
  assert.match(await enCeremony.locator("#postcard-ceremony-title").innerText(), /Check-in complete!/);
  assert.match(await enCeremony.locator("[data-postcard-note]").innerText(), /Demo mode: simulated with local layout; no real AI was used\./);
  assert.match(await enCeremony.locator("[data-ceremony-claim]").innerText(), /Stamp/);
  assertNoDebugInfo(await enCeremony.innerText());
  const lightBackground = await enCeremony.evaluate((node) => getComputedStyle(node).backgroundImage);
  assert.match(lightBackground, /255, 253, 247|244, 238, 226/, "light dialog uses the light themed surface");
  await assertDialogFits(enPage, "#v02-checkin-ceremony");
  await enCeremony.locator("[data-postcard-actions]").waitFor({ state: "visible" });
  assert.deepEqual(await visibleButtons(enCeremony), ["Share", "Save", "Done", "Stamp"]);
  await assertCeremonyButtonLayout(enCeremony);
  await enCeremony.locator("[data-postcard-favorite]").click();
  await waitForState(enPage, (state, id) => state.postcards?.some((item) => item.visitId === id), enVisitId);
  const enPng = await downloadPng(enPage, enCeremony.locator("[data-postcard-share]"));
  assert.equal(enPng.width, 1080);
  assert.ok(enPng.height >= 1350 && enPng.bytes > 5000);
  await enPage.waitForFunction(() => /saved for you to share/i.test(document.querySelector("#v02-checkin-ceremony [data-postcard-status]")?.textContent || ""));
  if (screenshots) await enPage.screenshot({ path: resolve(screenshots, "desktop-ceremony-en-light.png"), animations: "disabled" });
  await enCeremony.locator("[data-ceremony-claim]").click();
  await enCeremony.waitFor({ state: "detached" });
  await enPage.locator("#stamp-placement-paper").waitFor({ state: "visible" });
  const enBox = await enPage.locator("#stamp-placement-paper").boundingBox();
  await enPage.locator("#stamp-placement-paper").click({ position: { x: enBox.width * 0.5, y: enBox.height * 0.5 } });
  await enPage.locator("#stamp-place-confirm").click();
  await enPage.locator("#v02-stamp-dialog").waitFor({ state: "detached" });
  await waitForState(enPage, (state) => state.placements.length === 1);
  await leavePassport(enPage);
  await openMine(enPage);
  await enPage.locator(`[data-postcard-saved="${enVisitId}"]`).click();
  await enPage.locator("#postcard-viewer [data-postcard-actions]").waitFor({ state: "visible" });
  await assertDialogFits(enPage, "#postcard-viewer");
  assert.match(await enPage.locator("#postcard-viewer").innerText(), /Saved postcards|My Food Travel Postcard/);
  await enPage.locator("[data-postcard-viewer-close]").click();
  await enPage.locator("#postcard-viewer").waitFor({ state: "detached" });
  assert.deepEqual(enWatch.errors, []);
  assert.deepEqual(enWatch.api, []);
  await enContext.close();
  console.log("PASS desktop en-US light: localized slogan/ceremony, Stamp label, share fallback saves PNG, stamp placement, saved viewer, zero API requests");

  // -------- Mobile Pixel 7 emulation ja-JP dark (not a physical device test) --------
  const mobile = await browser.newContext({ ...devices["Pixel 7"], colorScheme: "dark", locale: "ja-JP", reducedMotion: "reduce", serviceWorkers: "block", acceptDownloads: true });
  const mpage = await mobile.newPage();
  const mwatch = watchPage(mpage);
  await mpage.goto(site.url);
  await waitReady(mpage);
  await switchLanguage(mpage, "ja-JP");
  await chooseTheme(mpage, "dark");
  await openRandomDetail(mpage);
  const mCeremony = await submitCheckIn(mpage, {
    note: "モバイルの夕食 🍜",
    prepare: async (form) => {
      await form.locator('input[name="photo"]').setInputFiles([photoFile("m1.png"), photoFile("m2.png")]);
      await mpage.waitForFunction(() => document.querySelectorAll("[data-checkin-photo-list] li").length === 2);
      assert.equal((await form.locator("[data-checkin-photo-count]").innerText()).trim(), "2/4");
      assert.equal(await mpage.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, "mobile check-in with thumbnails has no horizontal overflow");
    }
  });
  const mVisitId = (await demoState(mpage)).visits.at(-1).id;
  const mPreview = await waitPreview(mpage, mVisitId, (item) => item.mode === "IMAGE_AND_TEXT");
  assert.equal(mPreview.photoCount, 2);
  assert.equal((mPreview.svg.match(/class="postcard-illustration"/g) || []).length, 2);
  assert.match(mPreview.svg, /地球から、次の一食へ/);
  assert.match(mPreview.svg, /モバイルの夕食 🍜/);
  assert.match(await mCeremony.locator("#postcard-ceremony-title").innerText(), /チェックイン完了/);
  assert.match(await mCeremony.locator("[data-postcard-note]").innerText(), /デモモード：ローカルレイアウトで模擬生成しており、実際の AI は使用していません。/);
  assertNoDebugInfo(await mCeremony.innerText());
  await mCeremony.locator("[data-postcard-actions]").waitFor({ state: "visible" });
  assert.deepEqual(await visibleButtons(mCeremony), ["共有", "お気に入り", "完了", "押印"]);
  await assertDialogFits(mpage, "#v02-checkin-ceremony");
  await assertCeremonyButtonLayout(mCeremony);
  if (screenshots) await mpage.screenshot({ path: resolve(screenshots, "mobile-ceremony-ja-dark.png"), animations: "disabled" });
  await mCeremony.locator("[data-postcard-favorite]").click();
  await waitForState(mpage, (state, id) => state.postcards?.some((item) => item.visitId === id), mVisitId);
  const mPng = await downloadPng(mpage, mCeremony.locator("[data-postcard-share]"));
  assert.equal(mPng.width, 1080);
  assert.ok(mPng.height >= 1350 && mPng.bytes > 5000);
  await mpage.waitForFunction(() => /画像を保存しました/.test(document.querySelector("#v02-checkin-ceremony [data-postcard-status]")?.textContent || ""));
  await mCeremony.locator("[data-ceremony-claim]").click();
  await mCeremony.waitFor({ state: "detached" });
  await mpage.locator("#stamp-placement-paper").waitFor({ state: "visible" });
  await assertDialogFits(mpage, "#v02-stamp-dialog");
  const mBox = await mpage.locator("#stamp-placement-paper").boundingBox();
  await mpage.locator("#stamp-placement-paper").click({ position: { x: mBox.width * 0.5, y: mBox.height * 0.55 } });
  await mpage.locator("#stamp-place-confirm").click();
  await mpage.locator("#v02-stamp-dialog").waitFor({ state: "detached" });
  await waitForState(mpage, (state) => state.placements.length === 1);
  await leavePassport(mpage);
  await openMine(mpage);
  await assertDialogFits(mpage, "#placeholder-view");
  await mpage.locator(`[data-postcard-saved="${mVisitId}"]`).click();
  await mpage.locator("#postcard-viewer").waitFor({ state: "visible" });
  await mpage.locator("#postcard-viewer [data-postcard-actions]").waitFor({ state: "visible" });
  await assertDialogFits(mpage, "#postcard-viewer");
  assert.equal(await mpage.locator("#postcard-viewer select, #postcard-viewer textarea, #postcard-viewer input[type=file]").count(), 0);
  if (screenshots) await mpage.screenshot({ path: resolve(screenshots, "mobile-viewer-ja-dark.png"), animations: "disabled" });
  await mpage.locator("[data-postcard-viewer-close]").click();
  await mpage.locator("#postcard-viewer").waitFor({ state: "detached" });
  assert.deepEqual(mwatch.errors, []);
  assert.deepEqual(mwatch.api, []);
  await mobile.close();
  console.log("PASS mobile Pixel 7 emulation ja-JP dark: 2-photo count/thumbnails, 4-button ceremony layout, share fallback saves PNG, Stamp label, viewer, no overflow, zero API requests");
} finally {
  await browser.close();
  await site.close();
}
