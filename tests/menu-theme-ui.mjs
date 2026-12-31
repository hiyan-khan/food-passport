// Global menu (language + appearance) and light/dark theme acceptance.
// Runs against the restricted build in dist/ without touching production.
//   node scripts/build-restricted.mjs
//   node tests/menu-theme-ui.mjs
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, devices } from "playwright";
import { localBuiltSite } from "./helpers/local-built-site.mjs";

const screenshots = process.env.MENU_THEME_SCREENSHOTS && resolve(process.env.MENU_THEME_SCREENSHOTS);
const site = await localBuiltSite(process.env.MENU_THEME_DIST || "dist");
const cases = [
  ["desktop", { viewport: { width: 1366, height: 900 } }],
  ["android", devices["Pixel 7"]]
];

async function capture(page, name) {
  if (screenshots) await page.screenshot({ path: resolve(screenshots, name + ".png"), animations: "disabled" });
}

try {
  if (screenshots) await mkdir(screenshots, { recursive: true });
  for (const [name, options] of cases) {
    const browser = await chromium.launch();
    try {
      const context = await browser.newContext({ ...options, colorScheme: "dark", locale: "zh-CN" });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("response", (response) => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
      await page.goto(site.url);
      await page.waitForFunction(() => document.documentElement.dataset.appReady === "true");

      // The globe reset stays reachable on the explore page and does not cover its title.
      const world = await page.locator("#world-view").evaluate((node) => {
        const rect = node.getBoundingClientRect();
        const label = document.querySelector(".world-label").getBoundingClientRect();
        return {
          display: getComputedStyle(node).display,
          width: rect.width,
          overlap: !(rect.right <= label.left || rect.left >= label.right || rect.bottom <= label.top || rect.top >= label.bottom),
          overflow: document.documentElement.scrollWidth > innerWidth
        };
      });
      assert.equal(world.display, "grid");
      assert.ok(world.width >= 30);
      assert.equal(world.overlap, false);
      assert.equal(world.overflow, false);

      // The Android-style two-row menu keeps only language and appearance.
      await page.locator("#global-menu-button").click();
      await page.waitForFunction(() => document.querySelector("#global-menu-backdrop").hidden === false);
      const menu = await page.locator("#global-menu").evaluate((node) => ({
        text: node.innerText,
        oldIds: ["global-exploration-filters", "global-locate", "global-reset-globe", "global-about-open"].filter((id) => document.getElementById(id)),
        rows: [...node.querySelectorAll(".global-menu-row")].map((row) => [row.querySelector("span")?.textContent, row.querySelector("select")?.value]),
        options: [...node.querySelectorAll("#global-theme option")].map((option) => [option.value, option.textContent]),
        width: node.getBoundingClientRect().width,
        overflow: node.scrollWidth > node.clientWidth + 1
      }));
      assert.deepEqual(menu.oldIds, []);
      assert.deepEqual(menu.rows, [["界面语言", "zh-CN"], ["外观主题", "system"]]);
      assert.deepEqual(menu.options, [["system", "跟随系统"], ["light", "浅色"], ["dark", "深色"]]);
      assert.match(menu.text, /CULIPASSIA/);
      assert.match(menu.text, /全局菜单/);
      assert.match(await page.locator("#app-version").textContent(), /\S/);
      assert.equal(menu.overflow, false);
      await capture(page, `${name}-menu-dark`);

      // Explicit light appearance updates theme tokens, meta and the existing brand artwork.
      await page.locator("#global-theme").selectOption("light");
      await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
      assert.equal(await page.evaluate(() => document.querySelector('meta[name="theme-color"]').content), "#f4efe3");
      await capture(page, `${name}-menu-light`);
      await page.locator("#global-menu-close").click();
      await capture(page, `${name}-explore-light`);
      assert.match(await page.locator(".brand-logo").getAttribute("src"), /web_navbar_logo_light\.svg/);

      // The selection persists across reloads.
      await page.reload();
      await page.waitForFunction(() => document.documentElement.dataset.appReady === "true");
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");
      assert.equal(await page.evaluate(() => localStorage.getItem("food-passport-theme")), "light");

      // Restaurant filters, detail and personal pages stay readable without horizontal overflow.
      await page.locator('.nav-item[data-tab="restaurants"]').click();
      await page.locator("#directory-advanced > summary").click();
      await page.locator("#diet-picker > summary").click();
      await capture(page, `${name}-restaurants-light`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.locator("#all-restaurants .feed-card").first().click();
      await page.locator("#detail-overlay").waitFor({ state: "visible" });
      await capture(page, `${name}-detail-light`);
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#detail-overlay")).backgroundColor), "rgb(250, 247, 239)");
      await page.locator("#detail-close").click();

      // "About Culipassia" now lives under Mine, and dynamically rendered brand lockups follow the theme.
      await page.locator('.nav-item[data-tab="mine"]').click();
      await page.locator("#mine-about").waitFor({ state: "visible" });
      await page.locator("#mine-about").click();
      await page.locator("#about-page").waitFor({ state: "visible" });
      assert.equal(await page.locator("#about-page .brand-lockup").getAttribute("src").then((src) => /web_navbar_logo_light\.svg$/.test(src)), true);
      assert.ok(await page.locator("#about-page .brand-lockup").evaluate(async (image) => { await image.decode(); return image.naturalWidth > 0; }));
      await page.locator("#about-close").click();
      await page.locator("#mine-account").click();
      await page.locator(".account-dialog").waitFor({ state: "visible" });
      assert.match(await page.locator(".account-dialog .brand-lockup").getAttribute("src"), /web_navbar_logo_light\.svg$/);
      assert.ok(await page.locator(".account-dialog .brand-lockup").evaluate(async (image) => { await image.decode(); return image.naturalWidth > 0; }));
      await page.keyboard.press("Escape");

      // Trilingual labels stay in sync with the menu.
      await page.locator("#global-menu-button").click();
      for (const [locale, expected] of [["en-US", ["Menu", "Interface language", "Appearance", ["System", "Light", "Dark"]]], ["ja-JP", ["メニュー", "表示言語", "外観テーマ", ["システムに従う", "ライト", "ダーク"]]], ["zh-CN", ["全局菜单", "界面语言", "外观主题", ["跟随系统", "浅色", "深色"]]]]) {
        await page.locator("#global-language").selectOption(locale);
        const copy = await page.locator("#global-menu").evaluate(() => ({
          title: document.querySelector("#global-menu-title").textContent,
          language: document.querySelector("#global-language-label").textContent,
          appearance: document.querySelector("#global-theme-label").textContent,
          options: [...document.querySelectorAll("#global-theme option")].map((option) => option.textContent)
        }));
        assert.deepEqual([copy.title, copy.language, copy.appearance], expected.slice(0, 3));
        assert.deepEqual(copy.options, expected[3]);
      }

      // "System" follows the device after switching back.
      await page.locator("#global-theme").selectOption("system");
      await page.locator("#global-menu-close").click();
      await page.emulateMedia({ colorScheme: "light" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
      await page.emulateMedia({ colorScheme: "dark" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
      assert.deepEqual(errors, []);
      console.log(`PASS ${name}: two-row global menu, globe reset entry, themes follow/persist, trilingual copy, About under Mine, dynamic brand lockups`);
    } finally {
      await browser.close();
    }
  }
} finally {
  await site.close();
}
