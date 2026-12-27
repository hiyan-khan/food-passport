import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, firefox, webkit, devices } from "playwright";
import { localBuiltSite } from "./helpers/local-built-site.mjs";
const output = resolve(process.env.EXPLORATION_SCREENSHOTS || "../rc625-screenshots"); await mkdir(output, { recursive: true });
const site = await localBuiltSite(process.env.EXPLORATION_DIST || "dist");
const baseline = process.env.EXPLORATION_BASELINE === "1";
async function init(context, mode = "granted") {
  await context.addInitScript(mode => {
    window.__geoCalls = 0;
    Object.defineProperty(navigator, "permissions", { value: { query: async () => ({ state: mode === "denied" ? "denied" : mode === "granted" ? "granted" : "prompt" }) } });
    Object.defineProperty(navigator, "geolocation", { value: { getCurrentPosition(success, failure) { window.__geoCalls++; setTimeout(() => mode === "timeout" ? failure({ code: 3 }) : mode === "restricted" ? failure({ code: 1 }) : success({ coords: { latitude: 35.6812345, longitude: 139.7612345 } }), 10); } } });
  }, mode);
}
async function ready(page) { await page.goto(site.url); await page.waitForFunction(() => document.documentElement.dataset.appReady === "true"); await page.locator('.nav-item[data-tab="restaurants"]').click(); }
const count = page => page.evaluate(() => window.foodPassportExplore.getDirectoryCounts().shown);
try {
  for (const [name, engine, options] of [["desktop", chromium, { viewport: { width: 1366, height: 900 } }], ["android", chromium, devices["Pixel 7"]], ["firefox", firefox, { viewport: { width: 1280, height: 800 } }], ["webkit", webkit, { viewport: { width: 1280, height: 800 } }], ["iphone", webkit, devices["iPhone 13"]]]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext(options); await init(context);
      const page = await context.newPage(), errors = []; page.on("pageerror", error => errors.push(error.message));
      await ready(page);
      await page.screenshot({ path: resolve(output, `${baseline ? "before" : "after"}-${name}-collapsed.png`) });
      if (baseline) { await page.locator("#directory-advanced summary").click(); await page.screenshot({ path: resolve(output, `before-${name}-filters.png`) }); continue; }
      await page.waitForFunction(() => window.__geoCalls === 1);
      const total = await count(page); assert.ok(total > 0);
      assert.equal(await page.locator("#directory-nearby,#filter-local,#filter-dish,#global-halal,#global-vegetarian").count(), 0);
      assert.equal(await page.locator(".advanced-filters > *").count(), 4);
      assert.deepEqual(await page.locator("#sort-tabs button").allTextContents(), ["推荐", "在你附近", "评分", "价格"]);
      assert.equal(await page.locator("#sort-tabs button").nth(2).isDisabled(), true);
      await page.locator("#sort-tabs button").nth(1).click(); assert.equal(await page.locator("#filter-distance").inputValue(), ""); assert.ok(await count(page) > 0);
      await page.locator("#sort-tabs button").nth(0).click(); assert.equal(await count(page), total);
      await page.locator("#sort-tabs button").nth(1).click(); await page.locator("#sort-tabs button").nth(3).click(); assert.equal(await count(page), total);
      await page.locator("#sort-tabs button").nth(1).click();
      const nearbyCount = await count(page), nearbyFirst = page.locator("#all-restaurants .feed-card").first(), nearbyId = await nearbyFirst.getAttribute("data-restaurant-id");
      await nearbyFirst.click(); await page.locator("#detail-overlay").waitFor({ state: "visible" });
      assert.match(await page.locator(".detail-facts").innerText(), /距离/); assert.ok((await page.locator(".detail-title").innerText()).length > 0);
      await page.locator("#detail-close").click(); await page.locator("#detail-overlay").waitFor({ state: "hidden" }); await page.waitForFunction(() => location.hash === "");
      assert.equal(await page.locator("#sort-tabs button.is-selected").innerText(), "在你附近"); assert.equal(await count(page), nearbyCount);
      assert.equal(await page.locator("#all-restaurants .feed-card").first().getAttribute("data-restaurant-id"), nearbyId);
      await page.locator("#sort-tabs button").nth(0).click(); assert.equal(await count(page), total);
      await page.locator("#directory-advanced > summary").click();
      await page.locator("#filter-distance").selectOption("1"); assert.ok(await count(page) < total);
      await page.locator("#region-tabs button").nth(1).click(); assert.equal(await page.locator("#filter-distance").inputValue(), "");
      await page.locator("#region-tabs button").first().click(); assert.equal(await count(page), total);
      await page.locator("#diet-picker > summary").click(); await page.locator('input[value="vegan_options"]').check();
      const vegan = await count(page); assert.ok(vegan > 0 && vegan < total);
      await page.locator("#method-picker > summary").click(); await page.locator('input[value="steamed"]').check(); assert.ok(await count(page) > 0);
      await page.locator('input[value="fried"]').check(); assert.ok(await count(page) > 0);
      await page.locator("#directory-random").click(); await page.locator("#detail-overlay").waitFor({ state: "visible" }); assert.match(await page.locator("#detail-content").textContent(), /提供纯素选项/); await page.locator("#detail-close").click();
      await page.locator('input[value="halal_certified"]').check(); assert.equal(await count(page), 0); assert.ok(await page.locator("#all-restaurants .empty-state").isVisible());
      await page.locator("#filters-reset").click(); assert.equal(await count(page), total);
      await page.locator("#filter-budget").selectOption("2000"); assert.ok(await count(page) > 0 && await count(page) < total);
      await page.locator("#directory-advanced > summary").click(); assert.match(await page.locator("#filter-status").textContent(), /1/);
      await page.locator("#directory-advanced > summary").click(); await page.locator("#filters-reset").click();
      await page.evaluate(() => { document.querySelector("#diet-picker").open=false; document.querySelector("#method-picker").open=false; });
      for (const locale of ["zh-CN", "en-US", "ja-JP"]) {
        await page.locator("#global-menu-button").click(); await page.locator("#global-language").selectOption(locale); await page.locator("#global-menu-close").click();
        const expected = {"zh-CN":["推荐","在你附近","评分","价格"],"en-US":["Recommended","Near You","Rating","Price"],"ja-JP":["おすすめ","近くのお店","評価","価格"]};
        assert.deepEqual(await page.locator("#sort-tabs button").allTextContents(), expected[locale]);
        for (const colorScheme of ["dark", "light"]) { await page.emulateMedia({ colorScheme }); await page.locator("#restaurants-view").evaluate(element => { element.scrollTop=0; }); await page.waitForTimeout(100); await page.screenshot({ path: resolve(output, `after-${name}-${locale}-${colorScheme}.png`) }); }
      }
      const saved = await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage)))); assert.ok(!saved.includes("35.6812345") && !saved.includes("139.7612345"));
      assert.deepEqual(errors, []); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      console.log(`PASS ${name}: sorts, strict combined filters, geography reset, random, three languages, two color schemes, no coordinate persistence`);
    } finally { await browser.close(); }
  }
  if (!baseline) {
    const browser = await chromium.launch();
    try { for (const mode of ["denied", "timeout", "restricted"]) {
      const context = await browser.newContext(); await init(context, mode); const page = await context.newPage(); await ready(page); const total = await count(page); assert.ok(total > 0);
      await page.locator("#sort-tabs button").nth(3).click(); assert.equal(await count(page), total);
      await page.locator("#directory-advanced > summary").click(); await page.locator("#filter-distance").selectOption("5"); await page.waitForFunction(() => document.querySelector("#filter-distance").value === "");
      assert.equal(await count(page), total); await page.reload(); await page.waitForFunction(() => document.documentElement.dataset.appReady === "true"); assert.equal(await page.evaluate(() => window.__geoCalls), 0);
      await context.close(); console.log(`PASS ${mode}: normal browsing, no hidden radius, no repeated automatic request`);
    } } finally { await browser.close(); }
  }
} finally { await site.close(); }
