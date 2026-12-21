import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const source = path.resolve(".");
const dist = path.join(source, "dist");
const mime = { ".mjs":"text/javascript", ".js":"text/javascript", ".html":"text/html", ".json":"application/json", ".css":"text/css", ".png":"image/png", ".webp":"image/webp", ".svg":"image/svg+xml" };
let requestCount = 0;
let fixtureCoordinates = false;
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/api/account/review" && req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const input = JSON.parse(body);
      requestCount++;
      if (requestCount === 1) { res.writeHead(503); res.end(); return; }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ requestId: input.requestId, status: "pending" }));
      return;
    }
    if (url.pathname.startsWith("/api/")) { res.writeHead(503); res.end(); return; }
    const requestPath = url.pathname === "/" ? "/index.html" : url.pathname;
    const root = requestPath === "/index.html" || (requestPath.startsWith("/app/") && requestPath !== "/app/release-mode.mjs") ? source : dist;
    const file = path.resolve(root, "." + decodeURIComponent(requestPath));
    if (!file.startsWith(root + path.sep)) { res.writeHead(404); res.end(); return; }
    let data = await readFile(file);
    if (!fixtureCoordinates && requestPath.startsWith("/data/cities/tokyo/") && file.endsWith(".json")) {
      const catalog = JSON.parse(data);
      for (const row of catalog.restaurants) { delete row.lat; delete row.lon; delete row.coordinate_provenance; }
      data = Buffer.from(JSON.stringify(catalog));
    }
    res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(data);
  } catch { if (!res.headersSent) res.writeHead(404); res.end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ["geolocation"], geolocation: { latitude: 35.6812, longitude: 139.7671 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(base);
  await page.waitForFunction(() => Boolean(window.foodPassportExplore));
  await page.locator('[data-tab="restaurants"]').click();
  await page.locator("#directory-nearby").click();
  await page.waitForFunction(() => document.querySelector("#filter-distance").value === "5");
  await page.locator("#all-restaurants").getByText("餐厅坐标尚待核验", { exact:false }).waitFor();
  fixtureCoordinates = true;
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload();
  await page.waitForFunction(() => Boolean(window.foodPassportExplore));
  await page.locator('[data-tab="restaurants"]').click();
  await page.locator("#directory-nearby").click();
  await page.waitForFunction(() => document.querySelector("#sort-tabs .is-selected")?.textContent.includes("距离最近"), { timeout: 5000 });
  assert.match(await page.locator("#sort-note").innerText(), /197\/232.*近似直线距离/);
  assert.ok(await page.locator("#all-restaurants .feed-card").count() > 0);
  assert.match(await page.locator("#all-restaurants").innerText(), /约 [\d.]+ km（直线）/);
  await page.locator("#directory-advanced summary").click();
  await page.locator("#filter-distance").selectOption("");
  await page.locator("#directory-random").click();
  await page.locator("#detail-correction").click();
  const dialog = page.locator(".review-dialog");
  await dialog.locator("textarea").fill("Synthetic correction with public source");
  await dialog.locator('button[type="submit"]').click();
  await dialog.getByRole("status").getByText("暂时无法提交", { exact:false }).waitFor();
  assert.equal(await dialog.locator("textarea").inputValue(), "Synthetic correction with public source");
  assert.match(await dialog.locator("a").getAttribute("href"), /^mailto:feedback@culipassia\.com/);
  await dialog.locator('button[type="submit"]').click();
  await dialog.getByRole("status").getByText("已提交", { exact:false }).waitFor();
  await dialog.getByRole("button", { name:"取消" }).click();
  await page.locator("#detail-merchant").click();
  assert.match(await dialog.innerText(), /人工审核/);
  await dialog.getByRole("button", { name:"取消" }).click();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth), true);
  assert.deepEqual(errors, []);
  console.log("PASS nearby permission, 5km nearest sort, today recommendation, correction retry + draft, merchant manual review, 390px viewport");
} finally { await browser.close(); await new Promise(resolve=>server.close(resolve)); }
