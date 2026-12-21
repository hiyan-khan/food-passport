import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve("dist");
const mime = { ".mjs": "text/javascript", ".html": "text/html", ".json": "application/json" };
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const context = await browser.newContext({ acceptDownloads: true });
  await context.route(/https:\/\/(foodpassport\.net|culipassia\.com)\//, async route => {
    const url = new URL(route.request().url());
    const resource = path.resolve(root, "." + (url.pathname === "/legacy-migration" ? "/legacy-migration.html" : url.pathname));
    assert.ok(resource.startsWith(root + path.sep));
    await route.fulfill({ body: await readFile(resource), contentType: mime[path.extname(resource)] || "application/octet-stream" });
  });
  const page = await context.newPage();
  await page.goto("https://foodpassport.net/legacy-migration");
  const original = await page.evaluate(async () => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    const store = createUserStore();
    const state = await store.getState();
    state.favorites.push({ restaurantId: "original-favorite" });
    await store.saveState(state);
    const manifest = await (await fetch("/data/manifest.json")).json();
    const catalog = await (await fetch("/data/" + manifest.cities[0].catalogUrl)).json();
    const [legacyKey, mappedId] = Object.entries(catalog.legacyFavorites)[0];
    localStorage.setItem("tokyo-food-fav", JSON.stringify([legacyKey]));
    return { legacyKey, mappedId, state };
  });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download JSON/ }).click()]);
  const backup = JSON.parse(await readFile(await download.path(), "utf8"));
  assert.equal(backup.format, "food-passport-user-backup");
  assert.deepEqual(backup.legacyFavoriteKeys, [original.legacyKey]);
  assert.deepEqual(backup.data.favorites.map(item => item.restaurantId).sort(), ["original-favorite", original.mappedId].sort());
  const retained = await page.evaluate(async () => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    return await createUserStore().getState();
  });
  assert.deepEqual(retained.favorites, original.state.favorites);
  await page.goto("https://culipassia.com/legacy-migration");
  await page.waitForFunction(() => document.querySelector("#result").textContent.includes("original old domain"));
  assert.equal(await page.getByRole("button", { name: /Download JSON/ }).isDisabled(), true);
  const imported = await page.evaluate(async text => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    const store = createUserStore();
    await store.importJson(text, { merge: true });
    return await store.getState();
  }, JSON.stringify(backup));
  assert.deepEqual(imported.favorites.map(item => item.restaurantId).sort(), backup.data.favorites.map(item => item.restaurantId).sort());
  console.log("PASS old-domain IndexedDB export, legacy favorites mapping, source retention, new-domain import");
} finally {
  await browser.close();
}
