import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve("dist");
const mime = { ".mjs": "text/javascript", ".js": "text/javascript", ".html": "text/html", ".json": "application/json",
  ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml" };
let signedIn = false;
let remote = { snapshot: null, revision: 0 };
const json = (route, status, value) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(value) });
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const context = await browser.newContext({ acceptDownloads: true });
  await context.route(/https:\/\/(foodpassport\.net|culipassia\.com)\//, async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === "culipassia.com" && url.pathname.startsWith("/api/account/")) {
      if (url.pathname === "/api/account/status" && request.method() === "GET")
        return json(route, 200, { available: true, captchaRequired: false, captchaSiteKey: "",
          passwordEnabled: true, googleEnabled: true, emailUiEnabled: false });
      if (url.pathname === "/api/account/session" && request.method() === "GET")
        return json(route, 200, signedIn ? { authenticated: true, id: "test-user", email: "tester@example.invalid",
          nickname: "Tester", uid: "1234567890", emailLocale: "zh-CN", registration: "complete",
          hasPassword: true, google: true, passwordRequired: false, passwordSetup: false } : { authenticated: false });
      if (url.pathname === "/api/account/locale" && request.method() === "POST")
        return json(route, 200, { emailLocale: "zh-CN" });
      if (url.pathname === "/api/account/state" && request.method() === "GET")
        return json(route, 200, { nickname: "Tester", uid: "1234567890", snapshot: remote.snapshot, revision: remote.revision });
      if (url.pathname === "/api/account/state" && request.method() === "POST") {
        const input = request.postDataJSON();
        if (input.expectedRevision !== remote.revision) return json(route, 200, { conflict: true, revision: remote.revision });
        remote = { snapshot: input.snapshot, revision: remote.revision + 1 };
        return json(route, 200, { conflict: false, revision: remote.revision });
      }
      return json(route, 503, { error: "unavailable" });
    }
    const pathname = url.pathname === "/" ? "/index.html" : url.pathname === "/legacy-migration" ? "/legacy-migration.html" : url.pathname;
    const resource = path.resolve(root, "." + pathname);
    assert.ok(resource.startsWith(root + path.sep));
    await route.fulfill({ body: await readFile(resource), contentType: mime[path.extname(resource)] || "application/octet-stream" });
  });
  const oldPage = await context.newPage();
  await oldPage.goto("https://foodpassport.net/legacy-migration");
  const original = await oldPage.evaluate(async () => {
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
  const [download] = await Promise.all([oldPage.waitForEvent("download"), oldPage.getByRole("button", { name: /Download JSON/ }).click()]);
  const backup = JSON.parse(await readFile(await download.path(), "utf8"));
  assert.equal(backup.format, "food-passport-user-backup");
  assert.deepEqual(backup.legacyFavoriteKeys, [original.legacyKey]);
  assert.deepEqual(backup.data.favorites.map(item => item.restaurantId).sort(), ["original-favorite", original.mappedId].sort());
  const retained = await oldPage.evaluate(async () => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    return await createUserStore().getState();
  });
  assert.deepEqual(retained.favorites, original.state.favorites);
  await oldPage.goto("https://culipassia.com/legacy-migration");
  await oldPage.waitForFunction(() => document.querySelector("#result").textContent.includes("original old domain"));
  assert.equal(await oldPage.getByRole("button", { name: /Download JSON/ }).isDisabled(), true);

  // New domain: import as a guest into pending local data, then merge on sign-in.
  const page = await context.newPage();
  page.on("dialog", dialog => dialog.accept());
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("https://culipassia.com/");
  await page.waitForFunction(() => Boolean(window.foodPassportExplore));
  await page.locator('[data-tab="mine"]').click();
  await page.locator("#backup-import-file").waitFor({ state: "attached" });
  assert.match(await page.locator(".v02-backup p").innerText(), /暂存在本机.*登录后合并到账户/);
  await page.locator("#backup-import-file").setInputFiles({ name: "culipassia-guest-migration.json",
    mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await page.waitForFunction(() => document.querySelector("#placeholder-view")?.innerText.includes("original-favorite"));
  const pendingLocal = await page.evaluate(async () => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    return await createUserStore().getState();
  });
  assert.deepEqual(pendingLocal.favorites.map(item => item.restaurantId).sort(),
    ["original-favorite", original.mappedId].sort());
  assert.equal(await page.locator("#mine-settings").count(), 0);
  assert.equal(remote.snapshot, null, "guest import never writes cloud data");

  signedIn = true;
  await page.reload();
  await page.waitForFunction(() => Boolean(window.foodPassportExplore));
  await page.locator('[data-tab="mine"]').click();
  await page.locator("#mine-settings").waitFor();
  await page.waitForFunction(async () => {
    const response = await fetch("/api/account/state");
    const value = await response.json();
    return (value.snapshot?.favorites?.length || 0) >= 2;
  });
  const synced = await page.evaluate(async () => (await fetch("/api/account/state")).json());
  assert.deepEqual(synced.snapshot.favorites.map(item => item.restaurantId).sort(),
    ["original-favorite", original.mappedId].sort());
  assert.match(await page.locator("#placeholder-view").innerText(), /original-favorite/);
  assert.equal(await page.locator("dialog.account-dialog").evaluate(node => node.open), false);
  assert.deepEqual(errors, []);
  console.log("PASS old-domain IndexedDB export, legacy favorites mapping, source retention, new-domain guest import as pending local data, sign-in merge");
} finally {
  await browser.close();
}
