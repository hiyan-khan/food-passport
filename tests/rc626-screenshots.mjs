// RC6.26 candidate screenshot verification. Uses only local built artifacts
// and a synthetic mock account API; never contacts production or real users.
// Run:
//   node scripts/build-restricted.mjs
//   node tests/rc626-screenshots.mjs
// Optional env: RC626_CANDIDATE_DIST (default dist), RC625_BASELINE_DIST,
// RC626_SCREENSHOT_DIR (default docs/previews/rc6.26).
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, devices } from "playwright";

const candidateDist = path.resolve(process.env.RC626_CANDIDATE_DIST || "dist");
const baselineDist = path.resolve(process.env.RC625_BASELINE_DIST
  || path.join(process.env.TEMP || "/tmp", "opencode", "rc625-baseline", "dist"));
const output = path.resolve(process.env.RC626_SCREENSHOT_DIR || "docs/previews/rc6.26");
await mkdir(output, { recursive: true });
const mime = {
  ".mjs": "text/javascript", ".js": "text/javascript", ".html": "text/html", ".json": "application/json",
  ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".geojson": "application/geo+json"
};
const sendJson = (response, status, value) => {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
};
const readBody = async (request) => {
  let body = "";
  for await (const chunk of request) body += chunk;
  return body ? JSON.parse(body) : {};
};
function createSite(directory) {
  let signedIn = false;
  let remote = { snapshot: null, revision: 0 };
  const server = createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url, "http://127.0.0.1");
      if (pathname === "/__test/login") { signedIn = true; response.writeHead(204); response.end(); return; }
      if (pathname === "/api/account/status" && request.method === "GET") {
        sendJson(response, 200, { available: true, captchaRequired: false, captchaSiteKey: "",
          passwordEnabled: true, googleEnabled: true, emailUiEnabled: false });
        return;
      }
      if (pathname === "/api/account/session" && request.method === "GET") {
        sendJson(response, 200, signedIn ? {
          authenticated: true, id: "test-user", email: "tester@example.invalid", nickname: "Tester",
          uid: "1234567890", emailLocale: "zh-CN", registration: "complete", hasPassword: true,
          google: true, passwordRequired: false, passwordSetup: false
        } : { authenticated: false });
        return;
      }
      if (pathname === "/api/account/state" && request.method === "GET") {
        if (!signedIn) { sendJson(response, 401, { error: "authentication_required" }); return; }
        sendJson(response, 200, { nickname: "Tester", uid: "1234567890", snapshot: remote.snapshot, revision: remote.revision });
        return;
      }
      if (pathname === "/api/account/state" && request.method === "POST") {
        const input = await readBody(request);
        if (input.expectedRevision !== remote.revision) {
          sendJson(response, 200, { conflict: true, revision: remote.revision });
          return;
        }
        remote = { snapshot: input.snapshot, revision: remote.revision + 1 };
        sendJson(response, 200, { conflict: false, revision: remote.revision });
        return;
      }
      if (pathname === "/api/account/locale" && request.method === "POST") {
        await readBody(request);
        sendJson(response, 200, { emailLocale: "zh-CN" });
        return;
      }
      if (pathname.startsWith("/api/")) { response.writeHead(503); response.end(); return; }
      const relative = pathname === "/" ? "/index.html" : decodeURIComponent(pathname);
      const filename = path.resolve(directory, "." + relative);
      if (!filename.startsWith(directory + path.sep)) throw new Error("invalid path");
      const bytes = await readFile(filename);
      response.writeHead(200, {
        "Content-Type": mime[path.extname(filename)] || "application/octet-stream",
        "Cache-Control": "no-cache"
      });
      response.end(bytes);
    } catch {
      response.writeHead(404, { "Content-Type": "text/plain" });
      response.end("not found");
    }
  });
  return {
    start: async () => { await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve)); return `http://127.0.0.1:${server.address().port}`; },
    setSignedIn: (value) => { signedIn = value; },
    setSnapshot: (snapshot) => { remote = { snapshot, revision: remote.revision + 1 }; },
    close: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); })
  };
}

function pageIds(prefix) { return Array.from({ length: 8 }, (_, index) => `${prefix}-page-${index + 1}`); }
function historicalStampSnapshot() {
  return {
    schemaVersion: 3, locale: "zh-CN",
    passport: { id: "passport-fixture", claimedAt: "2025-01-01T00:00:00.000Z", activeVolumeId: "volume-asia", starterContinentId: "asia" },
    volumes: [{
      id: "volume-asia", number: 1, continentId: "asia", themeId: "asia", pageCount: 8,
      pageIds: pageIds("volume-asia"), activePage: 1, createdAt: "2025-01-01T00:00:00.000Z",
      unlockedAt: "2025-01-01T00:00:00.000Z", unlockReason: "starter", sourceVisitId: null
    }],
    visits: [], favorites: [],
    awards: [
      { id: "journey:begins", type: "journey", subjectId: "journey-begins", titleKey: "journeyBegins", status: "pending", awardedAt: "2025-01-01T00:00:00.000Z", sourceVisitId: null },
      { id: "country:hk", type: "country", subjectId: "hk", continentId: "asia", title: "香港", status: "placed", awardedAt: "2025-02-01T00:00:00.000Z", sourceVisitId: null, placementId: "placement-hk" },
      { id: "country:mo", type: "country", subjectId: "mo", continentId: "asia", title: "澳门", status: "placed", awardedAt: "2025-02-02T00:00:00.000Z", sourceVisitId: null, placementId: "placement-mo" }
    ],
    placements: [
      { id: "placement-hk", awardId: "country:hk", volumeId: "volume-asia", pageId: "volume-asia-page-2", pageIndex: 1, x: .62, y: .36, placedAt: "2025-02-03T00:00:00.000Z", reprintId: "reprint-hk-1", reprintedAt: "2025-02-04T00:00:00.000Z" },
      { id: "placement-mo", awardId: "country:mo", volumeId: "volume-asia", pageId: "volume-asia-page-2", pageIndex: 1, x: .28, y: .62, placedAt: "2025-02-05T00:00:00.000Z" }
    ],
    settings: { reminders: false, dietaryPreferences: { halal: false, vegetarian: false } },
    favoriteTombstones: [], visitTombstones: []
  };
}
function emptyStampSnapshot() {
  return {
    schemaVersion: 3, locale: "zh-CN",
    passport: { id: "passport-empty", claimedAt: "2025-01-01T00:00:00.000Z", activeVolumeId: "volume-asia", starterContinentId: "asia" },
    volumes: [{
      id: "volume-asia", number: 1, continentId: "asia", themeId: "asia", pageCount: 8,
      pageIds: pageIds("volume-asia"), activePage: 0, createdAt: "2025-01-01T00:00:00.000Z",
      unlockedAt: "2025-01-01T00:00:00.000Z", unlockReason: "starter", sourceVisitId: null
    }],
    visits: [], favorites: [],
    awards: [{ id: "journey:begins", type: "journey", subjectId: "journey-begins", titleKey: "journeyBegins", status: "pending", awardedAt: "2025-01-01T00:00:00.000Z", sourceVisitId: null }],
    placements: [], settings: { reminders: false, dietaryPreferences: { halal: false, vegetarian: false } },
    favoriteTombstones: [], visitTombstones: []
  };
}

const viewports = {
  desktop: { viewport: { width: 1366, height: 900 } },
  mobile: { ...devices["Pixel 7"] }
};
const locales = ["zh-CN", "en-US", "ja-JP"];
const titles = { "zh-CN": "从地球，找到下一餐", "ja-JP": "地球から、次の一食へ", "en-US": "Find your next meal around the globe" };

async function waitReady(page) {
  await page.waitForFunction(() => document.documentElement.dataset.appReady === "true" &&
    Boolean(window.foodPassportExplore && window.__FOOD_TAXONOMY));
  await page.waitForFunction(() => performance.getEntriesByName("pixel-map-ready").length > 0, null, { timeout: 15000 });
  await page.waitForFunction(() => [...document.querySelectorAll(".globe-label")].some((node) => node.classList.contains("is-visible")), null, { timeout: 15000 });
}
async function setLocale(page, locale) {
  if (await page.evaluate(() => document.documentElement.lang) === locale) return;
  await page.locator("#global-menu-button").click();
  await page.locator("#global-language").selectOption(locale);
  if (await page.locator("#global-menu-close").isVisible().catch(() => false)) await page.locator("#global-menu-close").click();
  await page.waitForFunction((expected) => document.documentElement.lang === expected, locale);
  await page.waitForTimeout(150);
}
async function diag(page) {
  return page.evaluate(async () => (await import("/app/explore.mjs")).globeDiagnostics());
}
async function openPassport(page) {
  await page.locator('.nav-item[data-tab="mine"]').click();
  await page.locator("#mine-settings").waitFor({ state: "visible", timeout: 15000 });
  await page.waitForFunction(async () => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    const state = await createUserStore({ namespace: "food-passport-account-test-user" }).getState();
    return Boolean(state.accountBaseline);
  }, null, { timeout: 15000 });
  await page.locator('.nav-item[data-tab="passport"]').click();
  await page.locator("#passport-cover-toggle").waitFor({ state: "visible" });
  await page.locator("#passport-cover-toggle").click();
  await page.locator("#passport-stamp-open").waitFor({ state: "visible" });
  await page.waitForFunction(() => !document.querySelector(".v02-passport-flip-cover"), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(180);
}
async function signInWithSnapshot(site, context, snapshot) {
  const page = await context.newPage();
  await page.goto(await site.base);
  await waitReady(page);
  site.setSnapshot(snapshot);
  site.setSignedIn(true);
  await page.reload();
  await waitReady(page);
  return page;
}

const browser = await chromium.launch({ headless: true });
const candidateSite = createSite(candidateDist);
candidateSite.base = await candidateSite.start();
const baselineSite = createSite(baselineDist);
baselineSite.base = await baselineSite.start();
const results = { screenshotCount: 0, passport: [], unearned: [], globe: {} };
const converter = await browser.newPage();
async function shot(page, filename) {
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
  const name = filename.replace(/\.png$/, ".webp");
  await writeFile(path.join(output, name), Buffer.from(base64, "base64"));
  results.screenshotCount += 1;
  console.log("captured", name);
}

try {
  // Public candidate screenshots: globe world trilingual/theme, directory filters trilingual/theme, levels, active filter.
  for (const [viewName, viewport] of Object.entries(viewports)) {
    const context = await browser.newContext({ ...viewport, reducedMotion: "reduce", serviceWorkers: "block" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(candidateSite.base);
    await waitReady(page);

    for (const locale of locales) {
      await setLocale(page, locale);
      for (const scheme of ["dark", "light"]) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.waitForTimeout(120);
        await shot(page, `explore-globe-${viewName}-${locale}-${scheme}.png`);
      }
    }

    // Globe hierarchy: world -> continent/region -> country -> local (zh-CN dark).
    await setLocale(page, "zh-CN");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.evaluate(() => window.foodPassportExplore.resetGlobe());
    await page.waitForFunction(async () => (await import("/app/explore.mjs")).globeDiagnostics().level === "world");
    await page.waitForTimeout(150);
    await shot(page, `globe-levels-${viewName}-01-world.png`);
    let asia = page.locator('.globe-label.is-visible[data-kind="continent"][data-node-id="亚洲"]');
    if (!(await asia.count())) asia = page.locator('.globe-label.is-visible[data-kind="continent"]').first();
    await asia.click();
    await page.waitForFunction(async () => (await import("/app/explore.mjs")).globeDiagnostics().level === "region");
    await page.waitForTimeout(150);
    await shot(page, `globe-levels-${viewName}-02-region.png`);
    const eastAsia = page.locator(".region-shortcuts button").filter({ hasText: "东亚" }).first();
    await eastAsia.click();
    await page.waitForFunction(async () => {
      const value = (await import("/app/explore.mjs")).globeDiagnostics();
      return value.level === "country" || value.level === "local";
    });
    await page.waitForTimeout(150);
    await shot(page, `globe-levels-${viewName}-03-country.png`);
    let level = (await diag(page)).level;
    if (level === "country") {
      const priority = ["cn", "jp", "kr", "th", "vn"];
      for (const id of priority) {
        const label = page.locator(`.globe-label.is-visible[data-kind="country"][data-node-id="${id}"]`);
        if (await label.count()) {
          await label.click();
          await page.waitForFunction(async () => {
            const value = (await import("/app/explore.mjs")).globeDiagnostics();
            return value.level === "local" || value.level === "country";
          });
          level = (await diag(page)).level;
          if (level === "local") break;
        }
      }
    }
    if (level !== "local") {
      const shortcut = page.locator("[data-local-shortcut]").first();
      if (await shortcut.count()) {
        await shortcut.click();
        await page.waitForFunction(async () => (await import("/app/explore.mjs")).globeDiagnostics().level === "local");
      }
    }
    const localDiag = await diag(page);
    results.globe[viewName] = localDiag.level;
    assert.equal(localDiag.level, "local", `${viewName}: local level not reached`);
    await page.waitForTimeout(200);
    await shot(page, `globe-levels-${viewName}-04-local.png`);

    // Directory and filters, all languages and both color schemes.
    await page.evaluate(() => window.foodPassportExplore.resetGlobe());
    await page.locator('.nav-item[data-tab="restaurants"]').click();
    await page.locator("#directory-query").waitFor({ state: "visible" });
    await page.locator("#directory-advanced > summary").click();
    await page.waitForFunction(() => document.querySelector("#directory-advanced").open === true);
    for (const locale of locales) {
      await setLocale(page, locale);
      for (const scheme of ["dark", "light"]) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.waitForTimeout(120);
        await shot(page, `directory-filters-${viewName}-${locale}-${scheme}.png`);
      }
    }
    // Active filter example (vegan options).
    await setLocale(page, "zh-CN");
    await page.locator("#diet-picker > summary").click();
    await page.locator('#diet-options input[value="vegan_options"]').check();
    await page.waitForFunction(() => window.foodPassportExplore.getDirectoryCounts().shown > 0);
    const activeCount = await page.evaluate(() => window.foodPassportExplore.getDirectoryCounts().shown);
    assert.ok(activeCount > 0 && activeCount < 232, `unexpected vegan filter count ${activeCount}`);
    for (const scheme of ["dark", "light"]) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.waitForTimeout(120);
      await shot(page, `directory-filter-active-${viewName}-${scheme}.png`);
    }
    await page.locator("#filters-reset").click();
    assert.deepEqual(errors, [], `${viewName}: page errors`);
    await context.close();
  }

  // Passport stamp comparison: baseline RC6.25 vs candidate RC6.26.
  for (const [label, site] of [["RC6.25-before", baselineSite], ["RC6.26-after", candidateSite]]) {
    for (const [viewName, viewport] of Object.entries(viewports)) {
      for (const scheme of ["dark", "light"]) {
        site.setSignedIn(false);
        const context = await browser.newContext({ ...viewport, reducedMotion: "reduce", serviceWorkers: "block", colorScheme: scheme });
        const page = await signInWithSnapshot(site, context, historicalStampSnapshot());
        await openPassport(page);
        await page.waitForFunction(() => document.querySelector('.v02-single-page')?.dataset.pageIndex === "1");
        await page.waitForFunction(() => {
          const arts = [...document.querySelectorAll('.country-stamp-art[data-art-src*="/countries/hk.webp"], .country-stamp-art[data-art-src*="/countries/mo.webp"]')];
          return arts.length === 2 && arts.every((node) => node.classList.contains("is-loaded"));
        });
        const placementState = await page.evaluate(() => [...document.querySelectorAll(".v02-stamp-placed")].map((node) => ({
          award: node.querySelector(".country-stamp-art")?.dataset.artSrc,
          left: node.style.left, top: node.style.top
        })));
        results.passport.push({ label, viewName, scheme, placementState });
        await shot(page, `passport-stamps-${viewName}-${scheme}-${label}.png`);
        await page.locator("#passport-stamp-open").click();
        await page.locator("#v02-stamp-drawer").waitFor({ state: "visible" });
        if (scheme === "dark") await shot(page, `passport-drawer-placed-${viewName}-${label}.png`);
        await context.close();
      }
      for (const scheme of ["dark"]) {
        site.setSignedIn(false);
        const context = await browser.newContext({ ...viewport, reducedMotion: "reduce", serviceWorkers: "block", colorScheme: scheme });
        const page = await signInWithSnapshot(site, context, emptyStampSnapshot());
        await openPassport(page);
        await page.locator("#passport-stamp-open").click();
        await page.locator("#v02-stamp-drawer").waitFor({ state: "visible" });
        const unearned = page.locator("#v02-stamp-drawer details.stamp-drawer-unearned").last();
        const summary = await unearned.locator("summary").innerText();
        const count = await unearned.locator(".country-stamp-catalog figure").count();
        results.unearned.push({ label, viewName, summary, figureCount: count });
        await unearned.locator("summary").click();
        await page.waitForFunction(() => document.querySelector("#v02-stamp-drawer details.stamp-drawer-unearned:last-of-type")?.open === true);
        await page.waitForTimeout(150);
        await unearned.scrollIntoViewIfNeeded();
        await shot(page, `passport-unearned-${viewName}-${label}.png`);
        await context.close();
      }
    }
  }
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
  await candidateSite.close();
  await baselineSite.close();
}
