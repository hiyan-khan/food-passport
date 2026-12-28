// Before/after screenshots for the RC6.26 globe ownership fix.
// Uses the previous candidate build (a226739035610f80fbfc) and the fixed build
// from local artifacts only; no production or real user data is touched.
//   RC626_FIX_BEFORE_DIST=... RC626_FIX_AFTER_DIST=dist node tests/rc626-map-fix-screenshots.mjs
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, devices } from "playwright";

const beforeDist = path.resolve(process.env.RC626_FIX_BEFORE_DIST ||
  path.join(process.env.TEMP || "/tmp", "opencode", "rc626-final-lf", "dist"));
const afterDist = path.resolve(process.env.RC626_FIX_AFTER_DIST || "dist");
const output = path.resolve(process.env.RC626_FIX_SCREENSHOT_DIR || "docs/previews/rc6.26/map-fix");
await mkdir(output, { recursive: true });
const mime = {
  ".mjs": "text/javascript", ".js": "text/javascript", ".html": "text/html", ".json": "application/json",
  ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".geojson": "application/geo+json"
};
function createSite(directory) {
  const server = createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url, "http://127.0.0.1");
      if (pathname.startsWith("/api/")) { response.writeHead(503); response.end(); return; }
      const relative = pathname === "/" ? "/index.html" : decodeURIComponent(pathname);
      const file = path.resolve(directory, "." + relative);
      if (!file.startsWith(directory + path.sep)) throw new Error("invalid path");
      const bytes = await readFile(file);
      response.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
      response.end(bytes);
    } catch {
      response.writeHead(404, { "Content-Type": "text/plain" });
      response.end("not found");
    }
  });
  return {
    start: async () => { await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve)); return `http://127.0.0.1:${server.address().port}`; },
    close: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); })
  };
}
const browser = await chromium.launch({ headless: true });
const converter = await browser.newPage();
async function capture(page, name) {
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
  await writeFile(path.join(output, name), Buffer.from(base64, "base64"));
  console.log("captured", name);
}
async function waitReady(page) {
  await page.waitForFunction(() => document.documentElement.dataset.appReady === "true" &&
    Boolean(window.foodPassportExplore && window.__FOOD_TAXONOMY));
  await page.waitForFunction(() => performance.getEntriesByName("pixel-map-ready").length > 0, null, { timeout: 15000 });
  await page.waitForFunction(() => [...document.querySelectorAll(".globe-label")].some((node) => node.classList.contains("is-visible")), null, { timeout: 15000 });
}
async function diag(page) { return page.evaluate(async () => (await import("/app/explore.mjs")).globeDiagnostics()); }
async function waitDiag(page, predicate, timeout = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await diag(page);
    if (predicate(value)) return value;
    await page.waitForTimeout(50);
  }
  throw new Error(`waitDiag timeout: ${JSON.stringify(await diag(page))}`);
}
const viewports = { desktop: { viewport: { width: 1366, height: 900 } }, mobile: devices["Pixel 7"] };
try {
  for (const [label, directory] of [["before", beforeDist], ["after", afterDist]]) {
    const site = createSite(directory);
    const url = await site.start();
    try {
      for (const [viewName, viewport] of Object.entries(viewports)) {
        for (const scheme of ["dark", "light"]) {
          const context = await browser.newContext({ ...viewport, reducedMotion: "reduce", serviceWorkers: "block", colorScheme: scheme });
          const page = await context.newPage();
          await page.goto(url);
          await waitReady(page);
          await capture(page, `map-fix-${label}-${viewName}-${scheme}-01-world.webp`);

          await page.evaluate(() => window.foodPassportExplore.resetGlobe());
          await waitDiag(page, (value) => value.level === "world");
          let asia = page.locator('.globe-label.is-visible[data-kind="continent"][data-node-id="亚洲"]');
          if (!(await asia.count())) asia = page.locator('.globe-label.is-visible[data-kind="continent"]').first();
          await asia.click();
          await waitDiag(page, (value) => value.level === "region");
          await page.locator(".region-shortcuts button").filter({ hasText: "东亚" }).first().click();
          await waitDiag(page, (value) => value.level === "country" || value.level === "local");
          await page.waitForTimeout(150);
          await capture(page, `map-fix-${label}-${viewName}-${scheme}-02-east-asia.webp`);

          const chinaLabel = page.locator('.globe-label.is-visible[data-kind="country"][data-node-id="cn"]');
          if (!(await chinaLabel.count())) {
            await page.locator('[data-local-shortcut^="cn."], .region-shortcuts button').first().click().catch(() => {});
          } else {
            await chinaLabel.click();
            await waitDiag(page, (value) => value.focus === "cn" && (value.level === "local" || value.level === "country"));
          }
          if (await page.locator("#focus-local-shortcuts").count()) {
            await page.locator("#focus-local-shortcuts").evaluate((node) => { node.open = true; });
          }
          const hunan = page.locator('[data-local-shortcut="cn.hunan"]');
          if (await hunan.count()) {
            await hunan.click();
            await waitDiag(page, (value) => value.filter?.kind === "local" && value.filter.id === "cn.hunan");
          }
          await page.waitForTimeout(200);
          await capture(page, `map-fix-${label}-${viewName}-${scheme}-03-china-local.webp`);
          await context.close();
        }
      }
    } finally {
      await site.close();
    }
  }
} finally {
  await converter.close();
  await browser.close();
}
