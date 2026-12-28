// Independent local preview acceptance for the RC6.25 Hong Kong/Macao/Taiwan
// classification migration and historical archived-stamp compatibility.
// Run against a local acceptance build:
//   node scripts/generate-data.mjs --acceptance food-passport-acceptance-rc625-hkmotw-local --offline
//   node tests/archive-compatibility-ui.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium, devices } from "playwright";

const root = path.resolve(process.env.ARCHIVE_UI_DIST || "dist");
const mime = {
  ".mjs": "text/javascript", ".js": "text/javascript", ".html": "text/html", ".json": "application/json",
  ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".geojson": "application/geo+json"
};
const server = createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, "http://127.0.0.1");
    if (pathname.startsWith("/api/")) { response.writeHead(503); response.end(); return; }
    const relative = pathname === "/" ? "/index.html" : decodeURIComponent(pathname);
    const file = path.resolve(root, "." + relative);
    if (!file.startsWith(root + path.sep)) throw new Error("invalid path");
    const bytes = await readFile(file);
    response.writeHead(200, {
      "Content-Type": mime[path.extname(file)] || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    response.end(bytes);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain" });
    response.end("not found");
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });

const localeTitles = {
  "zh-CN": "从地球，找到下一餐",
  "ja-JP": "地球から、次の一食へ",
  "en-US": "Find your next meal around the globe"
};

async function waitReady(page) {
  await page.goto(base);
  await page.waitForFunction(() => document.documentElement.dataset.appReady === "true" &&
    Boolean(window.foodPassportExplore && window.__FOOD_TAXONOMY));
  await page.waitForFunction(() => performance.getEntriesByName("pixel-map-ready").length > 0, null, { timeout: 15000 });
  await page.waitForFunction(() => [...document.querySelectorAll(".globe-label")].some((node) =>
    node.classList.contains("is-visible")), null, { timeout: 15000 });
}

async function setLocale(page, locale) {
  await page.locator("#global-menu-button").click();
  await page.locator("#global-language").selectOption(locale);
  if (await page.locator("#global-menu-close").isVisible().catch(() => false)) {
    await page.locator("#global-menu-close").click();
  }
  await page.waitForFunction((expected) => document.querySelector(".world-label h1")?.textContent === expected,
    localeTitles[locale]);
}

async function diagnostics(page) {
  return page.evaluate(async () => (await import("/app/explore.mjs")).globeDiagnostics());
}

async function runViewport(name, contextOptions) {
  const context = await browser.newContext({ ...contextOptions, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = [], consoleErrors = [], badResponses = [], archiveRequests = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("response", (response) => {
    const url = response.url();
    if (response.status() >= 400) badResponses.push(`${response.status()} ${url}`);
    if (/\/assets\/passports\/stamps\/archive\/countries\/(hk|mo)\.webp$/.test(url)) archiveRequests.push(url);
    if (/\/assets\/passports\/stamps\/countries\/(hk|mo)\.webp$/.test(url)) badResponses.push(`active archived path requested: ${url}`);
  });
  try {
    await waitReady(page);
    await page.waitForFunction(() => document.querySelector(".world-label h1")?.textContent === "从地球，找到下一餐");

    // Map labels never expose archived standalone country categories.
    const labelIds = await page.evaluate(() => [...document.querySelectorAll(".globe-label")].map((node) =>
      ({ kind: node.dataset.kind, id: node.dataset.nodeId })));
    for (const archived of ["hk", "mo", "tw"]) {
      assert.equal(labelIds.some((label) => label.id === archived), false, `${name}: archived label ${archived}`);
    }

    // Map hierarchy opens a continent and returns reversibly to the world.
    assert.equal((await diagnostics(page)).level, "world");
    assert.equal((await diagnostics(page)).zoom, 1);
    await page.locator('.globe-label.is-visible[data-kind="continent"]').first().click();
    await page.waitForFunction(async () => (await import("/app/explore.mjs")).globeDiagnostics().level === "region");
    const regionDiag = await diagnostics(page);
    assert.equal(regionDiag.filter?.open, true);
    await page.locator("#level-up").click();
    await page.waitForFunction(async () => {
      const value = (await import("/app/explore.mjs")).globeDiagnostics();
      return value.level === "world" && Math.abs(value.zoom - 1) < 0.01 && value.filter === null;
    });
    assert.equal(await page.locator("#focus-panel").isHidden(), true);

    // Wheel zoom in/out is reversible across the region threshold and back to world.
    await page.evaluate(() => {
      for (let index = 0; index < 2; index++) document.querySelector("#earth").dispatchEvent(
        new WheelEvent("wheel", { deltaY: -900, bubbles: true, cancelable: true }));
    });
    await page.waitForFunction(async () => {
      const value = (await import("/app/explore.mjs")).globeDiagnostics();
      return value.level === "region" && value.zoom > 1.5;
    });
    await page.evaluate(() => {
      for (let index = 0; index < 2; index++) document.querySelector("#earth").dispatchEvent(
        new WheelEvent("wheel", { deltaY: 900, bubbles: true, cancelable: true }));
    });
    await page.waitForFunction(async () => {
      const value = (await import("/app/explore.mjs")).globeDiagnostics();
      return value.level === "world" && Math.abs(value.zoom - 1) < 0.02;
    });

    // Three-language shell and exploration controls.
    for (const locale of ["en-US", "ja-JP", "zh-CN"]) await setLocale(page, locale);
    assert.equal(await page.evaluate(() => document.documentElement.lang), "zh-CN");

    // Directory search and random detail stay consistent with the filtered list.
    await page.locator('.nav-item[data-tab="restaurants"]').click();
    await page.locator("#directory-query").waitFor({ state: "visible" });
    const total = await page.evaluate(() => window.foodPassportExplore.getDirectoryCounts().shown);
    assert.ok(total > 200, `${name}: expected full directory, got ${total}`);
    await page.locator("#directory-query").fill("POKHARA");
    await page.waitForFunction(() => {
      const count = window.foodPassportExplore.getDirectoryCounts().shown;
      return count > 0 && count < 250;
    });
    const filtered = await page.evaluate(() => window.foodPassportExplore.getDirectoryCounts().shown);
    assert.ok(filtered > 0 && filtered < total);
    assert.match(await page.locator("#all-restaurants").innerText(), /POKHARA/);
    await page.locator("#directory-random").click();
    await page.locator("#detail-overlay").waitFor({ state: "visible" });
    assert.match(await page.locator("#detail-content").innerText(), /POKHARA/i);
    await page.locator("#detail-close").click();
    await page.locator("#detail-overlay").waitFor({ state: "hidden" });
    await page.locator("#directory-query").fill("");
    await page.waitForFunction((expected) => window.foodPassportExplore.getDirectoryCounts().shown === expected, total);
    await page.locator("#directory-query").fill("Hong Kong");
    await page.waitForFunction(() => window.foodPassportExplore.getDirectoryCounts().shown === 0);
    await page.locator("#all-restaurants .empty-state").waitFor({ state: "visible" });
    await page.locator("#directory-query").fill("");
    await page.waitForFunction((expected) => window.foodPassportExplore.getDirectoryCounts().shown === expected, total);
    await page.locator("#directory-random").click();
    await page.locator("#detail-overlay").waitFor({ state: "visible" });
    assert.ok((await page.locator(".detail-title").innerText()).trim().length > 0);
    await page.locator("#detail-close").click();
    await page.locator("#detail-overlay").waitFor({ state: "hidden" });

    // Seed an acceptance user with historical archived Hong Kong/Macao awards,
    // placement and reprint, then verify archived artwork, titles, drawer count,
    // free placement on the passport page and persistence after reload.
    const seeded = await page.evaluate(async () => {
      const { acceptanceNamespace } = await import("/app/release-mode.mjs");
      if (!acceptanceNamespace) throw new Error("archive-compatibility-ui needs an acceptance preview build");
      const { createUserStore } = await import("/app/passport/store.mjs");
      const { claimPassport, createUserState, placeAward, reprintStamp } = await import("/app/passport/model.mjs");
      const config = await (await fetch("/app/passport/config.json")).json();
      const store = createUserStore({ namespace: acceptanceNamespace });
      let state = claimPassport(createUserState(), {
        continentId: "asia", config, now: "2025-01-01T00:00:00.000Z", idFactory: (kind) => `ui-${kind}`
      });
      state.awards.push(
        { id: "country:hk", type: "country", subjectId: "hk", continentId: "asia", title: "香港", status: "pending", awardedAt: "2025-02-01T00:00:00.000Z", sourceVisitId: null },
        { id: "country:mo", type: "country", subjectId: "mo", continentId: "asia", title: "澳门", status: "pending", awardedAt: "2025-02-02T00:00:00.000Z", sourceVisitId: null }
      );
      const hkPlaced = placeAward(state, { awardId: "country:hk", pageIndex: 0, x: .2, y: .3 }, {
        now: "2025-02-03T00:00:00.000Z", idFactory: () => "ui-place-hk"
      });
      state = hkPlaced.state;
      state = reprintStamp(state, {
        placementId: hkPlaced.placement.id, volumeId: state.passport.activeVolumeId,
        pageIndex: 1, x: .6, y: .4, reprintId: "ui-reprint-hk"
      }, { now: "2025-02-04T00:00:00.000Z" }).state;
      await store.saveState(state);
      return { placementId: hkPlaced.placement.id, volumeId: state.passport.activeVolumeId };
    });
    await page.waitForFunction(() => document.documentElement.dataset.appReady === "true");
    await page.reload();
    await waitReady(page);
    await page.locator('.nav-item[data-tab="passport"]').click();
    await page.locator("#passport-cover-toggle").waitFor({ state: "visible" });
    await page.locator("#passport-cover-toggle").click();
    await page.locator("#passport-stamp-open").waitFor({ state: "visible" });
    await page.waitForFunction(() => !document.querySelector(".v02-passport-flip-cover"), null, { timeout: 5000 }).catch(() => {});
    if (await page.locator(".v02-single-page").getAttribute("data-page-index") !== "1") {
      await page.locator("#page-next").click();
      await page.waitForFunction(() => document.querySelector('.v02-single-page')?.dataset.pageIndex === "1");
    }
    await page.waitForTimeout(150);
    const hkPlacement = page.locator(`.v02-stamp-placed[data-placement-id="${seeded.placementId}"]`);
    const hkArt = hkPlacement.locator('.country-stamp-art[data-art-src="./assets/passports/stamps/archive/countries/hk.webp"]');
    await hkArt.waitFor({ state: "attached" });
    await page.waitForFunction((id) => {
      const node = document.querySelector(`.v02-stamp-placed[data-placement-id="${id}"] .country-stamp-art`);
      return node?.classList.contains("is-loaded") &&
        getComputedStyle(node).getPropertyValue("--passport-art").includes("/assets/passports/stamps/archive/countries/hk.webp");
    }, seeded.placementId, { timeout: 15000 });
    await page.locator("#passport-stamp-open").click();
    await page.locator("#v02-stamp-drawer").waitFor({ state: "visible" });
    const expectedHkTitle = await page.evaluate(() =>
      `${new Intl.DisplayNames(["zh-CN"], { type: "region" }).of("HK")}料理`);
    assert.match(await page.locator("#v02-stamp-drawer").innerText(), new RegExp(expectedHkTitle));
    const unearned = page.locator("#v02-stamp-drawer details.stamp-drawer-unearned").last();
    assert.match(await unearned.locator("summary").innerText(), /245/);
    assert.equal(await unearned.locator(".country-stamp-catalog figure").count(), 245);
    assert.equal(await unearned.locator('.country-stamp-catalog [data-art-src*="/archive/"]').count(), 0);
    const unearnedText = await unearned.innerText();
    for (const fragment of ["香港", "澳门", "台湾"]) assert.equal(unearnedText.includes(fragment), false, fragment);

    await page.locator('#v02-stamp-drawer [data-stamp-award="country:mo"]').click();
    const paper = page.locator("#stamp-placement-paper");
    await paper.waitFor({ state: "visible" });
    const bounds = await paper.boundingBox();
    assert.ok(bounds && bounds.width > 0 && bounds.height > 0);
    await paper.click({ position: { x: bounds.width - 16, y: bounds.height - 20 } });
    await page.locator("#stamp-place-confirm:not([disabled])").click();
    await page.locator("#v02-stamp-dialog").waitFor({ state: "detached" });
    const persisted = await page.evaluate(async () => {
      const { acceptanceNamespace } = await import("/app/release-mode.mjs");
      const { createUserStore } = await import("/app/passport/store.mjs");
      const state = await createUserStore({ namespace: acceptanceNamespace }).getState();
      return {
        hk: state.placements.find((placement) => placement.awardId === "country:hk"),
        mo: state.placements.find((placement) => placement.awardId === "country:mo"),
        moStatus: state.awards.find((award) => award.id === "country:mo")?.status
      };
    });
    assert.equal(persisted.hk?.reprintId, "ui-reprint-hk");
    assert.equal(persisted.hk?.pageIndex, 1);
    assert.ok(persisted.mo && persisted.mo.volumeId === seeded.volumeId);
    assert.ok(persisted.mo.x > .5 && persisted.mo.y > .5, JSON.stringify(persisted.mo));
    assert.equal(persisted.moStatus, "placed");
    await page.reload();
    await waitReady(page);
    await page.locator('.nav-item[data-tab="passport"]').click();
    await page.locator("#passport-cover-toggle").click();
    await page.locator("#passport-stamp-open").waitFor({ state: "visible" });
    const moArt = page.locator('.v02-stamp-placed .country-stamp-art[data-art-src="./assets/passports/stamps/archive/countries/mo.webp"]');
    await moArt.waitFor({ state: "attached" });
    await page.waitForFunction(() => document.querySelector('.v02-stamp-placed .country-stamp-art[data-art-src="./assets/passports/stamps/archive/countries/mo.webp"]')?.classList.contains("is-loaded"));

    assert.ok(archiveRequests.length >= 2, `expected archived artwork network requests, got ${archiveRequests.join(", ")}`);
    assert.deepEqual(errors, [], `${name}: page errors`);
    assert.deepEqual(consoleErrors, [], `${name}: console errors`);
    assert.deepEqual(badResponses, [], `${name}: bad responses`);
    console.log(`PASS ${name}: reversible globe hierarchy/zoom, trilingual switch, filtered search/random, archived stamp drawer/245 catalog, free placement/reprint persistence and archived artwork`);
  } finally {
    await context.close();
  }
}

try {
  await runViewport("desktop-1366x900", { viewport: { width: 1366, height: 900 } });
  await runViewport("mobile-pixel7", devices["Pixel 7"]);

  // Loading failure, sessionStorage last-good fallback and manifest update on refresh.
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = [], bad = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => { if (response.status() >= 400) bad.push(`${response.status()} ${response.url()}`); });
  try {
    await waitReady(page);
    const manifest = await page.evaluate(async () => (await fetch("/data/manifest.json")).json());
    assert.equal(await page.locator(".data-load-error").isHidden(), true);
    await page.route("**/data/manifest.json", (route) => route.fulfill({ status: 503, contentType: "application/json", body: "{\"error\":\"offline\"}" }));
    const refreshed = await page.evaluate(() => window.foodPassportData.refresh());
    assert.equal(refreshed, false);
    await page.locator(".data-load-error").waitFor({ state: "visible" });
    await page.locator('.nav-item[data-tab="restaurants"]').click();
    const cachedCount = await page.evaluate(() => window.foodPassportExplore.getDirectoryCounts().shown);
    assert.ok(cachedCount > 200);
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.appReady === "true" && Boolean(window.foodPassportExplore));
    await page.locator(".data-load-error").waitFor({ state: "visible" });
    assert.match(await page.locator(".data-load-error").innerText(), /上次|保存|cached|offline/i);
    await page.locator('.nav-item[data-tab="restaurants"]').click();
    await page.locator("#directory-query").waitFor({ state: "visible" });
    assert.ok(await page.evaluate(() => window.foodPassportExplore.getDirectoryCounts().shown) > 200);
    await page.unroute("**/data/manifest.json");
    await page.route("**/data/manifest.json", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({ response, body: JSON.stringify({ ...body, manifestVersion: `${body.manifestVersion}-cachecheck` }) });
    });
    const updated = await page.evaluate(() => window.foodPassportData.refresh());
    assert.equal(updated, true);
    await page.locator(".data-load-error").waitFor({ state: "hidden" });
    assert.match(await page.evaluate(() => window.foodPassportData.getManifest().manifestVersion), /-cachecheck$/);
    await page.unroute("**/data/manifest.json");
    assert.equal(await page.evaluate(() => window.foodPassportData.refresh()), true);
    assert.equal((await page.evaluate(() => window.foodPassportData.getManifest().manifestVersion)), manifest.manifestVersion);
    assert.deepEqual(errors, []);
    assert.ok(bad.every((item) => item.startsWith("503 ")));
    console.log("PASS data loading failure fallback, cached catalog after reload, manifest refresh cache update");
  } finally {
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); });
}
