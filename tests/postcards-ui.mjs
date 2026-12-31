// Food Travel Postcards V1.0 browser acceptance (local built dist only).
//   node scripts/build-restricted.mjs
//   node tests/postcards-ui.mjs
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, devices } from "playwright";
import { localBuiltSite } from "./helpers/local-built-site.mjs";

const screenshots = process.env.POSTCARD_SCREENSHOTS && resolve(process.env.POSTCARD_SCREENSHOTS);
if (screenshots) await mkdir(screenshots, { recursive: true });
const site = await localBuiltSite(process.env.POSTCARD_DIST || "dist");
const PNG_1X1 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X0nL6QAAAABJRU5ErkJggg==";
const SERVER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="1080" height="1350" fill="#F6EFE1"/><text x="64" y="200">SERVER RESULT</text></svg>`;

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
async function openMine(page) {
  await page.locator('[data-tab="mine"]').click();
  await page.locator("#postcard-card").waitFor({ state: "visible" });
  await page.locator("#postcard-demo-open").waitFor({ state: "visible" });
}
async function openSampleStudio(page) {
  await page.locator("#postcard-demo-open").click();
  const dialog = page.locator("dialog.postcard-studio");
  await dialog.waitFor({ state: "visible" });
  await page.waitForFunction(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__?.lines?.length > 0);
  return dialog;
}

const browser = await chromium.launch({ headless: true });
try {
  // Desktop: local preview, style persistence, photo upload, PNG download, disabled-cloud fallback.
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: "dark", locale: "zh-CN", acceptDownloads: true, serviceWorkers: "block" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => { if (response.status() >= 400 && !/\/api\/(?:account|v1\/postcards)\//.test(response.url()) && !/\/favicon\.ico$/.test(response.url())) errors.push(`${response.status()} ${response.url()}`); });
  await page.goto(site.url);
  await waitReady(page);
  await openMine(page);
  const card = await page.locator("#postcard-card").innerText();
  assert.match(card, /美食旅行明信片/);
  assert.match(card, /本地预览|预览/);
  assert.equal(await page.locator("#postcard-style-select").inputValue(), "warm_watercolor");
  await page.locator("#postcard-style-select").selectOption("vintage_engraving");
  await page.waitForFunction(async () => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    return (await createUserStore().getState()).settings.postcardStyleId === "vintage_engraving";
  });

  const dialog = await openSampleStudio(page);
  const initial = await page.evaluate(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__);
  assert.equal(initial.mode, "TEXT_ONLY");
  assert.equal(initial.styleId, "vintage_engraving");
  assert.equal(initial.width, 1080);
  assert.ok(initial.height >= 1350);
  assert.match(initial.svg, /class="postcard-brand-overlay"/);
  assert.match(initial.svg, /示例餐厅|今天的晚餐/);
  assert.match(initial.lines.join(""), /今天的晚餐/);
  assert.ok(await page.locator("[data-pc-preview]").evaluate(async (image) => {
    await image.decode();
    return image.naturalWidth === 1080 && image.naturalHeight >= 1350;
  }));
  assert.equal(await dialog.locator("[data-pc-download]").isVisible(), true);
  if (screenshots) await page.screenshot({ path: resolve(screenshots, "desktop-postcard-studio.png"), animations: "disabled" });

  // Style and original multilingual text update local preview; long text extends height without truncation.
  await dialog.locator("[data-pc-style]").selectOption("japanese_manga");
  const longText = "今天的晚餐很温暖 🍜\nCafé — 東京\nمرحبا بالعالم\n" + Array.from({ length: 24 }, (_, i) => `Line ${i + 1}: keep every character intact.`).join("\n");
  await dialog.locator("[data-pc-text]").fill(longText);
  await page.waitForFunction(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__?.styleId === "japanese_manga" && window.__FOOD_PASSPORT_POSTCARD_PREVIEW__?.lines?.some((line) => line.includes("Line 24")));
  const longPreview = await page.evaluate(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__);
  assert.equal(longPreview.mode, "TEXT_ONLY");
  assert.ok(longPreview.height > 1350);
  assert.match(longPreview.svg, /今天的晚餐很温暖 🍜/);
  assert.match(longPreview.svg, /Café — 東京/);
  assert.match(longPreview.svg, /مرحبا/);
  assert.match(longPreview.svg, /Line 24: keep every character intact\./);
  assert.match(longPreview.svg, /font-size="44"/);

  // Photo upload compresses and switches to local IMAGE_AND_TEXT layout preview.
  await dialog.locator("[data-pc-photos]").setInputFiles({ name: "dish.png", mimeType: "image/png", buffer: Buffer.from(PNG_1X1, "base64") });
  await dialog.locator(".postcard-photo-item").waitFor({ state: "visible" });
  await page.waitForFunction(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__?.mode === "IMAGE_AND_TEXT");
  const mixed = await page.evaluate(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__);
  assert.equal(mixed.mode, "IMAGE_AND_TEXT");
  assert.match(mixed.svg, /class="postcard-illustration"/);
  assert.match(mixed.svg, /class="postcard-user-text"/);
  assert.ok(mixed.textRatio >= 40, "long text uses the long text-ratio tier before overflow extension");
  assert.ok(mixed.height > 1350);
  await dialog.locator("[data-photo-role='0']").selectOption("person_group");
  await page.locator("[data-photo-remove='0']").click();
  await page.waitForFunction(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__?.mode === "TEXT_ONLY");
  assert.ok(!(await page.evaluate(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__.svg)).includes("postcard-illustration"));

  // Download is a real 1080-wide PNG rasterized from the programmatic SVG.
  const downloadPromise = page.waitForEvent("download");
  await dialog.locator("[data-pc-download]").click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /^culipassia-postcard-.*\.png$/);
  const downloadedPath = await download.path();
  const png = await readFile(downloadedPath);
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  assert.equal(width, 1080);
  assert.ok(height > 1350);
  assert.ok(png.length > 5000);

  // Without a configured cloud account/provider, generation falls back to local preview gracefully.
  await dialog.locator("[data-pc-generate]").click();
  await page.waitForFunction(() => {
    const status = document.querySelector("[data-pc-status]")?.textContent || "";
    return /本地|尚未开启|服务/.test(status);
  });
  await page.waitForFunction(() => document.querySelector("[data-pc-generate]")?.disabled === false);
  assert.match(await dialog.locator("[data-pc-note]").innerText(), /本地|ローカル|Local/);
  await dialog.locator("[data-pc-close]").click();
  await dialog.waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  await context.close();
  console.log("PASS desktop: card, style persistence, local text-only/mixed preview, Unicode/overflow, photo compression/role/remove, PNG download, disabled-cloud fallback");

  // Server-result UI path using same-origin API mocks.
  const mocked = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "light", locale: "en-US", serviceWorkers: "block" });
  const mockPage = await mocked.newPage();
  const mockErrors = [];
  mockPage.on("pageerror", (error) => mockErrors.push(error.message));
  let regenerated = 0;
  await mockPage.route("**/api/v1/postcards/generate", async (route) => {
    const body = route.request().postDataJSON();
    assert.equal(body.checkin_id, "demo-postcard");
    assert.equal(body.mode, "TEXT_ONLY");
    assert.equal(body.user_text_raw, "A warm dinner worth remembering.");
    await route.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ job_id: "pc_testjob", status: "PENDING" }) });
  });
  await mockPage.route("**/api/v1/postcards/pc_testjob", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      job_id: "pc_testjob", status: "SUCCEEDED", mode: "TEXT_ONLY", style_id: "warm_watercolor",
      result: { job_id: "pc_testjob", status: "SUCCEEDED", mode: "TEXT_ONLY", style_id: "warm_watercolor",
        image_url: "/api/v1/postcards/pc_testjob/image", image_format: "svg", download_format: "png",
        width: 1080, height: 1350, text_ratio: 24, illust_ratio: 76, line_count: 2, brand_overlay: true, degraded: false }
    }) });
  });
  await mockPage.route("**/api/v1/postcards/pc_testjob/image", async (route) => {
    await route.fulfill({ status: 200, contentType: "image/svg+xml; charset=utf-8", body: SERVER_SVG });
  });
  await mockPage.route("**/api/v1/postcards/pc_testjob/regenerate", async (route) => {
    regenerated++;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      job_id: "pc_regenerated", status: "SUCCEEDED", mode: "TEXT_ONLY", style_id: "modern_storybook",
      regenerated_from: "pc_testjob",
      result: { job_id: "pc_regenerated", status: "SUCCEEDED", mode: "TEXT_ONLY", style_id: "modern_storybook",
        image_url: "/api/v1/postcards/pc_testjob/image", image_format: "svg", download_format: "png",
        width: 1080, height: 1350, text_ratio: 24, illust_ratio: 76, line_count: 2, brand_overlay: true, degraded: false }
    }) });
  });
  await mockPage.goto(site.url);
  await waitReady(mockPage);
  await switchLanguage(mockPage, "en-US");
  await mockPage.locator('[data-tab="mine"]').click();
  await mockPage.locator("#postcard-demo-open").click();
  const mockDialog = mockPage.locator("dialog.postcard-studio");
  await mockDialog.waitFor({ state: "visible" });
  assert.match(await mockDialog.innerText(), /Create a Food Travel Postcard/);
  await mockDialog.locator("[data-pc-generate]").click();
  await mockPage.waitForFunction(() => document.querySelector("[data-pc-preview]")?.src.includes("/api/v1/postcards/pc_testjob/image"));
  assert.equal(await mockDialog.locator("[data-pc-regenerate]").isVisible(), true);
  assert.match(await mockDialog.locator("[data-pc-meta]").innerText(), /Cloud result/);
  await mockDialog.locator("[data-pc-regenerate]").click();
  await mockPage.waitForFunction(() => document.querySelector("[data-pc-meta]")?.textContent?.includes("Modern Storybook"));
  assert.equal(regenerated, 1);
  assert.deepEqual(mockErrors, []);
  await mocked.close();
  console.log("PASS mocked cloud path: submit, poll, authenticated image URL, regenerate; English UI");

  // Mobile layout smoke.
  const mobile = await browser.newContext({ ...devices["Pixel 7"], colorScheme: "light", locale: "ja-JP", serviceWorkers: "block" });
  const mpage = await mobile.newPage();
  const mErrors = [];
  mpage.on("pageerror", (error) => mErrors.push(error.message));
  await mpage.goto(site.url);
  await waitReady(mpage);
  await switchLanguage(mpage, "ja-JP");
  await openMine(mpage);
  assert.match(await mpage.locator("#postcard-card").innerText(), /フードトラベル ポストカード/);
  await mpage.locator("#postcard-demo-open").click();
  const mdialog = mpage.locator("dialog.postcard-studio");
  await mdialog.waitFor({ state: "visible" });
  await mpage.waitForFunction(() => window.__FOOD_PASSPORT_POSTCARD_PREVIEW__?.lines?.length > 0);
  const layout = await mpage.evaluate(() => {
    const node = document.querySelector("dialog.postcard-studio");
    const rect = node.getBoundingClientRect();
    return { left: rect.left, right: rect.right, width: innerWidth, overflow: node.scrollWidth > node.clientWidth + 1, cardOverflow: document.documentElement.scrollWidth > innerWidth };
  });
  assert.ok(layout.left >= 0 && layout.right <= layout.width + 1);
  assert.equal(layout.overflow, false);
  assert.equal(layout.cardOverflow, false);
  assert.deepEqual(mErrors, []);
  if (screenshots) await mpage.screenshot({ path: resolve(screenshots, "mobile-postcard-studio-ja.png"), animations: "disabled" });
  await mobile.close();
  console.log("PASS mobile Japanese: card and studio fit Pixel 7 without overflow");
} finally {
  await browser.close();
  await site.close();
}
