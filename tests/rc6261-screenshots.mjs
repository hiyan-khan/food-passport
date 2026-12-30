// RC6.26.1 before/after upgrade screenshots in desktop Chromium and mobile
// WebKit (Safari engine), dark and light schemes. Uses local official old
// package bytes and a local candidate build; never contacts production.
//
//   RC6261_SCREENSHOTS_OLD_DIST=<extracted rc6.25 package> \
//   RC6261_SCREENSHOTS_DIST=dist \
//   node tests/rc6261-screenshots.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, devices, webkit } from "playwright";

const oldDist = path.resolve(process.env.RC6261_SCREENSHOTS_OLD_DIST || process.env.RC6261_OLD_625_DIST || "");
const candidateDist = path.resolve(process.env.RC6261_SCREENSHOTS_DIST || "dist");
if (!process.env.RC6261_SCREENSHOTS_OLD_DIST && !process.env.RC6261_OLD_625_DIST) {
  throw new Error("Set RC6261_SCREENSHOTS_OLD_DIST to an extracted RC6.25 release package.");
}
const output = path.resolve(process.env.RC6261_SCREENSHOT_DIR || "docs/previews/rc6.26.1");
await mkdir(output, { recursive: true });
const candidateBuild = JSON.parse(await readFile(path.join(candidateDist, "version.json"), "utf8")).build;
const mime = {
  ".mjs": "text/javascript", ".js": "text/javascript", ".html": "text/html", ".json": "application/json",
  ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".geojson": "application/geo+json",
  ".txt": "text/plain", ".xml": "application/xml"
};
let activeDirectory = oldDist;
const sendJson = (response, status, value) => {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
};
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/api/account/status" && request.method === "GET") {
      sendJson(response, 200, { available: true, captchaRequired: false, captchaSiteKey: "",
        passwordEnabled: true, googleEnabled: true, emailUiEnabled: false });
      return;
    }
    if (url.pathname === "/api/account/session" && request.method === "GET") {
      sendJson(response, 200, { authenticated: false });
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      response.writeHead(503, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
      response.end("unavailable");
      return;
    }
    const relative = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
    const filename = path.resolve(activeDirectory, "." + relative);
    if (!filename.startsWith(activeDirectory + path.sep)) throw new Error("invalid path");
    const bytes = await readFile(filename);
    response.writeHead(200, {
      "Content-Type": mime[path.extname(filename)] || "application/octet-stream",
      "Cache-Control": url.pathname === "/version.json" ? "no-store" :
        filename.endsWith(".html") ? "no-store" : /\.(?:mjs|js|css|webmanifest)$/.test(filename) ? "no-cache" : "private, max-age=0, must-revalidate"
    });
    response.end(bytes);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
    response.end("not found");
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ headless: true });
const converter = await browser.newPage();
async function capture(page, filename) {
  const png = await page.screenshot({ animations: "disabled" });
  const base64 = await converter.evaluate(async ({ data }) => {
    const image = new Image();
    image.src = "data:image/png;base64," + data;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    canvas.getContext("2d").drawImage(image, 0, 0);
    return canvas.toDataURL("image/webp", 0.92).split(",")[1];
  }, { data: png.toString("base64") });
  await writeFile(path.join(output, filename), Buffer.from(base64, "base64"));
  console.log("captured", filename);
}
async function diagnostics(page) {
  return page.evaluate(async () => window.foodPassportExplore.globeDiagnostics
    ? window.foodPassportExplore.globeDiagnostics()
    : (await import("/app/explore.mjs")).globeDiagnostics());
}
async function waitDiag(page, predicate, timeout = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await diagnostics(page);
    if (predicate(value)) return value;
    await page.waitForTimeout(60);
  }
  throw new Error(`waitDiag timeout: ${JSON.stringify(await diagnostics(page))}`);
}
async function waitReady(page) {
  await page.waitForFunction(() => document.documentElement.dataset.appReady === "true" &&
    Boolean(window.foodPassportExplore && window.__FOOD_TAXONOMY));
  await page.waitForFunction(() => performance.getEntriesByName("pixel-map-ready").length > 0, null, { timeout: 20000 });
  await page.waitForFunction(() => [...document.querySelectorAll(".globe-label")].some((node) =>
    node.classList.contains("is-visible")), null, { timeout: 20000 });
}
async function goChinaLocal(page, prefix, label) {
  // 01: world
  await page.evaluate(() => window.foodPassportExplore.resetGlobe());
  await waitDiag(page, (value) => value.level === "world" && Math.abs(value.zoom - 1) < 0.01);
  await page.waitForTimeout(150);
  await capture(page, `upgrade-${label}-${prefix}-01-world.webp`);
  // 02: East Asia region
  let asia = page.locator('.globe-label.is-visible[data-kind="continent"][data-node-id="亚洲"]');
  if (!(await asia.count())) asia = page.locator('.globe-label.is-visible[data-kind="continent"]').first();
  await asia.click();
  await waitDiag(page, (value) => value.level === "region");
  await page.locator(".region-shortcuts button").filter({ hasText: "东亚" }).first().click();
  await waitDiag(page, (value) => value.level === "country" || value.level === "local");
  await page.waitForTimeout(150);
  await capture(page, `upgrade-${label}-${prefix}-02-east-asia.webp`);
  // 03: China selected at country level with the panel hidden so Taiwan and
  // the mainland are both visible in full.
  if (await page.locator("#panel-close").isVisible().catch(() => false)) {
    await page.locator("#panel-close").click();
    await page.waitForTimeout(150);
  }
  await capture(page, `upgrade-${label}-${prefix}-03-china-selected.webp`);
  // 04: China local (Hunan anchors the view near Taiwan), panel hidden.
  const chinaLabel = page.locator('.globe-label.is-visible[data-kind="country"][data-node-id="cn"]');
  if (await chinaLabel.count()) {
    await chinaLabel.click();
    await waitDiag(page, (value) => value.focus === "cn" && (value.level === "local" || value.level === "country"));
  }
  if (await page.locator("#focus-local-shortcuts").count()) {
    await page.locator("#focus-local-shortcuts").evaluate((node) => { node.open = true; });
  }
  const hunan = page.locator('[data-local-shortcut="cn.hunan"]');
  const shortcut = await hunan.count() ? hunan : page.locator('[data-local-shortcut^="cn."]').first();
  if (await shortcut.count()) {
    await shortcut.click();
    await waitDiag(page, (value) => value.filter?.kind === "local" && value.filter.id.startsWith("cn."));
  }
  if (await page.locator("#panel-close").isVisible().catch(() => false)) {
    await page.locator("#panel-close").click();
  }
  await page.waitForTimeout(200);
  await capture(page, `upgrade-${label}-${prefix}-04-china-local.webp`);
}

const cases = [
  { name: "desktop", engine: chromium, options: { viewport: { width: 1366, height: 900 } } },
  { name: "mobile", engine: webkit, options: { ...devices["iPhone 13"] } }
];
try {
  for (const { name, engine, options } of cases) {
    for (const scheme of ["dark", "light"]) {
      const browserInstance = await engine.launch({ headless: true });
      const context = await browserInstance.newContext({ ...options, reducedMotion: "reduce", colorScheme: scheme });
      const page = await context.newPage();
      try {
        activeDirectory = oldDist;
        await page.goto(base);
        await waitReady(page);
        await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 30000 });
        await page.waitForFunction(async () => {
          const names = await caches.keys();
          let count = 0;
          for (const name of names.filter((item) => item.startsWith("food-passport-public:"))) {
            count += (await (await caches.open(name)).keys()).length;
          }
          return count >= 100;
        }, null, { timeout: 25000 });
        await goChinaLocal(page, `${name}-${scheme}`, "before");

        activeDirectory = candidateDist;
        await page.reload();
        await waitReady(page);
        await page.waitForFunction(async (build) => {
          const controller = navigator.serviceWorker.controller;
          const registration = await navigator.serviceWorker.getRegistration();
          return Boolean(controller && registration?.active &&
            new URL(controller.scriptURL).pathname === `/offline-worker-${build}.js` &&
            registration.active.scriptURL === controller.scriptURL && !registration.waiting);
        }, candidateBuild, { timeout: 40000 });
        assert.equal(await page.locator(".app-update").isVisible(), false);
        await goChinaLocal(page, `${name}-${scheme}`, "after");
        console.log(`PASS upgrade screenshots ${name}/${scheme}`);
      } finally {
        await context.close();
        await browserInstance.close();
      }
    }
  }
} finally {
  await converter.close();
  await browser.close();
  await new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); });
}
