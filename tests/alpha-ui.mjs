import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const source = path.resolve(".");
const dist = path.join(source, "dist");
const mime = { ".mjs":"text/javascript", ".js":"text/javascript", ".html":"text/html", ".json":"application/json", ".css":"text/css", ".png":"image/png", ".webp":"image/webp", ".svg":"image/svg+xml" };
let requestCount = 0;
let stateRequests = 0;
let fixtureCoordinates = false;
const sendJson = (res, status, value) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(value));
};
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/api/account/status" && req.method === "GET") {
      sendJson(res, 200, { available: true, captchaRequired: false, captchaSiteKey: "",
        passwordEnabled: true, googleEnabled: true, emailUiEnabled: false });
      return;
    }
    if (url.pathname === "/api/account/session" && req.method === "GET") {
      sendJson(res, 200, { authenticated: false });
      return;
    }
    if (url.pathname === "/version.json" && req.method === "GET") {
      // The test serves source index.html (build-placeholder) with dist release-mode.
      sendJson(res, 200, { build: "build-placeholder" });
      return;
    }
    if (url.pathname === "/api/account/state") stateRequests++;
    if (url.pathname === "/api/account/review" && req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const input = JSON.parse(body);
      if (input.message.includes("UNAUTHORIZED")) { sendJson(res, 401, { error: "authentication_required" }); return; }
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
  // This fixture toggles coordinates behind an unchanged catalog URL. PWA caching has its own upgrade suite.
  const context = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ["geolocation"], geolocation: { latitude: 35.6812, longitude: 139.7671 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const accountDialog = page.locator("dialog.account-dialog");
  const guestState = () => page.evaluate(async () => {
    const { createUserStore } = await import("/app/passport/store.mjs");
    return createUserStore().getState();
  });
  const closeGuestPrompt = async () => {
    await accountDialog.getByRole("button", { name: /返回探索|Back to explore|探索に戻る/ }).click();
    await accountDialog.waitFor({ state: "hidden" });
  };

  await page.goto(base);
  await page.waitForFunction(() => Boolean(window.foodPassportExplore));
  await page.waitForTimeout(250);
  assert.equal(await accountDialog.evaluate(node => node.open), false, "normal guest browsing never auto-opens the account dialog");
  assert.equal(stateRequests, 0);

  // Public browsing remains open to guests without any account state read or write.
  await page.locator('[data-tab="restaurants"]').click();
  await page.locator("#directory-advanced > summary").click();
  await page.locator("#filter-distance").selectOption("5");
  await page.waitForFunction(() => document.querySelector("#filter-distance").value === "5");
  await page.locator("#all-restaurants").getByText("餐厅坐标尚待核验", { exact:false }).waitFor();
  fixtureCoordinates = true;
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload();
  await page.waitForFunction(() => Boolean(window.foodPassportExplore));
  await page.locator('[data-tab="restaurants"]').click();
  await page.locator("#sort-tabs button").nth(1).click();
  await page.waitForFunction(() => document.querySelector("#sort-tabs .is-selected")?.textContent.includes("在你附近"), { timeout: 5000 });
  assert.match(await page.locator("#sort-note").innerText(), /197\/232.*近似直线距离/);
  assert.ok(await page.locator("#all-restaurants .feed-card").count() > 0);
  assert.match(await page.locator("#all-restaurants").innerText(), /约 [\d.]+ km（直线）/);
  await page.locator("#directory-advanced > summary").click();
  await page.locator("#filter-distance").selectOption("");
  await page.locator("#directory-random").click();
  await page.locator("#detail-overlay").waitFor({ state: "visible" });

  // Guest personal actions open an in-site sign-in prompt and never mutate guest data.
  await page.locator("#v02-favorite-button").click();
  await accountDialog.waitFor({ state: "visible" });
  await accountDialog.getByRole("button", { name: /Google 登录/ }).waitFor();
  const authMark = accountDialog.locator(".account-auth-mark");
  const authLogo = authMark.locator("img.account-auth-logo");
  assert.equal(await authMark.innerText(), "");
  assert.equal(await authLogo.count(), 1);
  assert.match(await authLogo.getAttribute("src"), /01_Standard_Logo\/culipassia_icon_transparent\.svg$/);
  assert.ok(await authLogo.evaluate(async (image) => {
    await image.decode();
    const rect = image.getBoundingClientRect();
    return image.naturalWidth > 0 && rect.width === rect.height && getComputedStyle(image).objectFit === "contain";
  }));
  assert.match(await accountDialog.innerText(), /登录后使用个人功能/);
  assert.match(await accountDialog.innerText(), /游客可以自由探索全球美食/);
  assert.equal((await guestState()).favorites.length, 0);
  await closeGuestPrompt();
  assert.equal((await guestState()).favorites.length, 0);

  // Guest passport tab is a read-only style preview; claiming a passport requires sign-in.
  await page.locator("#detail-close").click();
  await page.locator('[data-tab="passport"]').click();
  await page.locator("#passport-starter-title").waitFor();
  assert.match(await page.locator("#placeholder-view").innerText(), /游客可预览护照与印章样式/);
  assert.ok(await page.locator(".passport-preview-stamps .v02-stamp-preview").count() >= 4);
  await page.locator('[data-starter="asia"]').click();
  await accountDialog.waitFor({ state: "visible" });
  assert.match(await accountDialog.innerText(), /登录后使用个人功能/);
  assert.equal((await guestState()).volumes.length, 0);
  await closeGuestPrompt();
  await page.locator("[data-guest-signin]").click();
  await accountDialog.waitFor({ state: "visible" });
  await closeGuestPrompt();
  await page.locator("#passport-cover-close").click();

  // Detail review: guest gets the in-site prompt with the draft preserved.
  await page.locator('[data-tab="restaurants"]').click();
  await page.locator("#directory-random").click();
  await page.locator("#detail-correction").click();
  const dialog = page.locator(".review-dialog");
  await dialog.locator("textarea").fill("Synthetic correction with public source");
  await dialog.locator('button[type="submit"]').click();
  await accountDialog.waitFor({ state: "visible" });
  assert.match(await accountDialog.innerText(), /登录后使用个人功能/);
  assert.equal(await dialog.locator("textarea").inputValue(), "Synthetic correction with public source");
  assert.equal(requestCount, 0);
  assert.equal(await dialog.getByRole("button", { name: "登录账户" }).isVisible(), true);
  await closeGuestPrompt();
  assert.equal(await dialog.locator("textarea").inputValue(), "Synthetic correction with public source");

  // With an authenticated hook, the existing retry/draft and success flow stays intact.
  await page.evaluate(() => { window.__FOOD_PASSPORT_REQUIRE_ACCOUNT = () => true; });
  await dialog.locator('button[type="submit"]').click();
  await dialog.getByRole("status").getByText("暂时无法提交", { exact:false }).waitFor();
  assert.equal(await dialog.locator("textarea").inputValue(), "Synthetic correction with public source");
  assert.match(await dialog.locator("a").getAttribute("href"), /^mailto:feedback@culipassia\.com/);
  await dialog.locator('button[type="submit"]').click();
  await dialog.getByRole("status").getByText("已提交", { exact:false }).waitFor();
  await dialog.getByRole("button", { name:"取消" }).click();
  await page.locator("#detail-correction").click();
  await dialog.locator("textarea").fill("UNAUTHORIZED synthetic session expiry check");
  await dialog.locator('button[type="submit"]').click();
  await dialog.getByRole("status").getByText("请登录已受邀的账户后提交", { exact:false }).waitFor();
  assert.equal(await dialog.locator("textarea").inputValue(), "UNAUTHORIZED synthetic session expiry check");
  assert.equal(await dialog.getByRole("button", { name: "登录账户" }).isVisible(), true);
  await dialog.getByRole("button", { name:"取消" }).click();
  await page.locator("#detail-merchant").click();
  assert.match(await dialog.innerText(), /人工审核/);
  await dialog.getByRole("button", { name:"取消" }).click();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth), true);

  // Guest language and dietary controls are in-memory only and stay trilingual.
  await page.reload();
  await page.waitForFunction(() => Boolean(window.foodPassportExplore));
  await page.waitForTimeout(200);
  await page.locator("#global-menu-button").click();
  await page.locator("#global-language").selectOption("en-US");
  await page.waitForFunction(() => document.querySelector(".world-label h1")?.textContent === "Find your next meal around the globe");
  assert.equal(await page.evaluate(() => localStorage.getItem("food-passport-locale")), null);
  assert.equal((await guestState()).locale, "zh-CN");
  await page.locator("#global-menu-close").click();
  await page.locator('[data-tab="restaurants"]').click();
  await page.locator("#directory-advanced > summary").click();
  assert.equal(await page.locator("#directory-advanced").evaluate(node => node.open), true);
  await page.locator("#diet-picker > summary").click();
  await page.locator('#diet-options input[value="halal_friendly"]').check();
  assert.match(await page.locator("#filter-status").innerText(), /1 active filters/);
  assert.match(await page.locator("#diet-selection").innerText(), /Halal Friendly/);
  assert.equal((await guestState()).settings.dietaryPreferences.halal, false);
  await page.reload();
  await page.waitForFunction(() => Boolean(window.foodPassportExplore));
  assert.equal(await page.locator(".world-label h1").innerText(), "从地球，找到下一餐");
  await page.locator('[data-tab="restaurants"]').click();
  await page.locator("#directory-advanced > summary").click();
  await page.locator("#diet-picker > summary").click();
  assert.equal(await page.locator('#diet-options input[value="halal_friendly"]').isChecked(), false);

  // Uninvited Google callback landing: trilingual in-site notice with return-to-explore.
  const inviteCases = [
    ["zh-CN", "Culipassia 目前处于 Alpha 内测阶段，暂仅向受邀用户开放注册。你仍然可以自由探索全球美食。", "返回探索"],
    ["ja-JP", "Culipassia は現在 Alpha の限定テスト段階にあり、招待されたユーザーのみ登録できます。世界の美食は引き続き自由に探索できます。", "探索に戻る"],
    ["en-US", "Culipassia is currently in Alpha closed testing and registration is open only to invited users. You can still freely explore global cuisine.", "Back to explore"]
  ];
  for (const [locale, message, action] of inviteCases) {
    await page.evaluate(async nextLocale => {
      const { createUserStore } = await import("/app/passport/store.mjs");
      await createUserStore().mutateState(state => ({ ...state, locale: nextLocale }));
    }, locale);
    await page.goto(base + "/?account_error=invite_required");
    await accountDialog.waitFor({ state: "visible" });
    assert.equal(new URL(page.url()).search, "");
    assert.equal(await accountDialog.getByRole("button", { name: action, exact: true }).count(), 1);
    assert.ok((await accountDialog.innerText()).includes(message), locale);
    await accountDialog.getByRole("button", { name: action, exact: true }).click();
    await accountDialog.waitFor({ state: "hidden" });
  }
  // An uninvited Google visitor who dismisses the notice can still browse publicly as a guest.
  await page.locator('[data-tab="restaurants"]').click();
  await page.locator("#directory-query").waitFor();
  assert.equal(await page.locator("#restaurants-view").isVisible(), true);
  await page.locator("#directory-random").click();
  await page.locator("#v02-favorite-button").click();
  await accountDialog.waitFor({ state: "visible" });
  assert.match(await accountDialog.innerText(), /Sign in to use personal features/);
  assert.equal((await guestState()).favorites.length, 0);
  assert.equal((await guestState()).visits.length, 0);
  await closeGuestPrompt();
  await page.locator("#detail-close").click();
  assert.equal(await page.evaluate(() => document.querySelector("#restaurants-view").hidden), false);

  await page.goto(base + "/?account_error=oauth");
  await page.waitForFunction(() => Boolean(window.foodPassportExplore));
  await page.waitForTimeout(200);
  assert.equal(await accountDialog.evaluate(node => node.open), false);
  await page.goto(base + "/?account=oauth");
  await accountDialog.waitFor({ state: "visible" });
  await accountDialog.getByRole("button", { name: /Sign in with Google/ }).waitFor();
  assert.doesNotMatch(await accountDialog.innerText(), /Alpha closed testing/);
  await accountDialog.getByRole("button", { name: "Close", exact: true }).click();

  assert.deepEqual(errors, []);
  console.log("PASS guest browsing, in-site guest prompt, passport/stamp preview, trilingual in-memory preferences, invite-required notice, review retry + draft, 390px viewport");
} finally { await browser.close(); await new Promise(resolve=>server.close(resolve)); }
