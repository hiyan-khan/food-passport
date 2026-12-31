// Account surfaces use the official Culipassia V1.0 standalone icon in
// light, dark and system-follow themes, without old FP placeholders.
// Runs against the restricted build in dist/ without touching production.
//   node scripts/build-restricted.mjs
//   node tests/account-brand-ui.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium, devices } from "playwright";
import { createUserState } from "../app/passport/model.mjs";

const root = path.resolve("dist");
const iconSuffix = /\/assets-[a-f0-9]{12}\/brand\/v1\.0\/01_Standard_Logo\/culipassia_icon_transparent\.svg$/;
const mime = {
  ".css": "text/css", ".html": "text/html", ".ico": "image/x-icon", ".js": "text/javascript",
  ".json": "application/json", ".mjs": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".webp": "image/webp"
};
const snapshot = createUserState();
let signedIn = false;
const sendJson = (response, status, value) => {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
};
const server = createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, "http://127.0.0.1");
    if (pathname === "/api/account/status" && request.method === "GET") {
      return sendJson(response, 200, { available: true, captchaRequired: false, captchaSiteKey: "",
        passwordEnabled: true, googleEnabled: true, emailUiEnabled: false });
    }
    if (pathname === "/api/account/session" && request.method === "GET") {
      return sendJson(response, 200, signedIn ? { authenticated: true, id: "test-user",
        email: "tester@example.invalid", nickname: "Tester", uid: "1234567890", emailLocale: "zh-CN",
        registration: "complete", hasPassword: true, google: true, passwordRequired: false, passwordSetup: false }
        : { authenticated: false });
    }
    if (pathname === "/api/account/state" && request.method === "GET") {
      return sendJson(response, 200, { nickname: "Tester", uid: "1234567890", snapshot, revision: 0 });
    }
    if (pathname === "/api/account/state" && request.method === "POST") {
      for await (const chunk of request) void chunk;
      return sendJson(response, 200, { conflict: false, revision: 1 });
    }
    if (pathname === "/api/account/delete-code" && request.method === "POST") {
      return sendJson(response, 200, { retryAfter: 60 });
    }
    if (pathname === "/api/account/locale" && request.method === "POST") {
      return sendJson(response, 200, { emailLocale: "zh-CN" });
    }
    if (pathname.startsWith("/api/")) { response.writeHead(503); response.end(); return; }
    const filename = path.resolve(root, "." + (pathname === "/" ? "/index.html" : decodeURIComponent(pathname)));
    if (!filename.startsWith(root + path.sep)) { response.writeHead(404); response.end(); return; }
    const bytes = await readFile(filename);
    response.writeHead(200, { "Content-Type": mime[path.extname(filename)] || "application/octet-stream", "Cache-Control": "no-store" });
    response.end(request.method === "HEAD" ? undefined : bytes);
  } catch {
    if (!response.headersSent) response.writeHead(404);
    response.end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port;

async function inspectIcon(page, wrapperSelector, imageSelector) {
  return page.locator(imageSelector).evaluate(async (image, selector) => {
    await image.decode();
    const rect = image.getBoundingClientRect();
    const wrapper = image.closest(selector);
    const wrapperStyle = getComputedStyle(wrapper);
    return {
      source: image.getAttribute("src"),
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
      width: rect.width,
      height: rect.height,
      objectFit: getComputedStyle(image).objectFit,
      wrapperText: wrapper.textContent,
      background: wrapperStyle.backgroundImage,
      border: wrapperStyle.borderColor
    };
  }, wrapperSelector);
}
function assertIcon(info, minWidth) {
  assert.match(info.source, iconSuffix);
  assert.equal(info.wrapperText, "");
  assert.ok(info.naturalWidth > 0 && info.naturalWidth === info.naturalHeight);
  assert.equal(info.width, info.height);
  assert.ok(info.width >= minWidth, `icon width ${info.width} < ${minWidth}`);
  assert.equal(info.objectFit, "contain");
}

const browser = await chromium.launch();
try {
  for (const [name, options] of [
    ["desktop", { viewport: { width: 1366, height: 900 } }],
    ["android", devices["Pixel 7"]]
  ]) {
    signedIn = false;
    const context = await browser.newContext({ ...options, colorScheme: "dark", locale: "zh-CN", serviceWorkers: "block" });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("response", (response) => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });

      await page.goto(base);
      await page.waitForFunction(() => document.documentElement.dataset.appReady === "true");
      await page.locator('[data-tab="mine"]').click();
      await page.locator("#mine-account").click();
      await page.locator(".account-dialog").waitFor({ state: "visible" });
      await page.locator(".account-auth-mark img.account-auth-logo").waitFor({ state: "visible" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");

      const authDark = await inspectIcon(page, ".account-auth-mark", ".account-auth-mark img.account-auth-logo");
      assertIcon(authDark, 48);
      await page.emulateMedia({ colorScheme: "light" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
      const authSystemLight = await inspectIcon(page, ".account-auth-mark", ".account-auth-mark img.account-auth-logo");
      assertIcon(authSystemLight, 48);
      assert.notEqual(authSystemLight.background, authDark.background);
      assert.notEqual(authSystemLight.border, authDark.border);
      await page.emulateMedia({ colorScheme: "dark" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
      const authSystemBack = await inspectIcon(page, ".account-auth-mark", ".account-auth-mark img.account-auth-logo");
      assert.equal(authSystemBack.background, authDark.background);
      await page.evaluate(() => window.FoodPassportTheme.set("light"));
      await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
      const authExplicitLight = await inspectIcon(page, ".account-auth-mark", ".account-auth-mark img.account-auth-logo");
      assert.equal(authExplicitLight.background, authSystemLight.background);
      await page.evaluate(() => window.FoodPassportTheme.set("system"));
      await page.keyboard.press("Escape");
      await page.locator(".account-dialog").waitFor({ state: "hidden" });

      signedIn = true;
      await page.reload();
      await page.waitForFunction(() => document.documentElement.dataset.appReady === "true");
      await page.locator('[data-tab="mine"]').click();
      await page.locator("#mine-settings").waitFor({ state: "visible" });
      await page.locator("#mine-settings").click();
      await page.locator(".account-dialog").waitFor({ state: "visible" });
      await page.locator('[data-account-action="delete-code"]').click();
      await page.locator(".account-hero .account-mark-logo").waitFor({ state: "visible" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
      const heroDark = await inspectIcon(page, ".account-mark", ".account-hero .account-mark-logo");
      assertIcon(heroDark, 36);
      await page.evaluate(() => window.FoodPassportTheme.set("light"));
      await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
      const heroLight = await inspectIcon(page, ".account-mark", ".account-hero .account-mark-logo");
      assertIcon(heroLight, 36);
      assert.notEqual(heroLight.background, heroDark.background);
      assert.notEqual(heroLight.border, heroDark.border);
      await page.keyboard.press("Escape");

      assert.deepEqual(errors, []);
      console.log(`PASS ${name}: official standalone Culipassia icon in login and account hero; no FP placeholders; light/dark/system themes keep aspect ratio and load official asset`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); });
}
