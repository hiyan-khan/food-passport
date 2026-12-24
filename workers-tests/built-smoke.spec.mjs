import { SELF } from "cloudflare:test";
import { expect, it } from "vitest";

const password = "a".repeat(36);
const authorization = "Basic " + btoa(`foodpassport:${password}`);

it("built artifact serves the public site while protecting management paths", async () => {
  const page = await SELF.fetch("https://culipassia.com/");
  expect(page.status).toBe(200);
  expect(page.headers.get("X-Robots-Tag")).toContain("noindex");
  expect(page.headers.get("X-Food-Passport-Build")).toMatch(/^[0-9a-f]{20}$/);
  const status = await SELF.fetch("https://culipassia.com/api/account/status");
  expect(status.status).toBe(200);
  expect(status.headers.get("X-Robots-Tag")).toContain("noindex");
  expect(await status.json()).toEqual({ available: true, captchaRequired: false, captchaSiteKey: "",
    passwordEnabled: false, googleEnabled: false, emailUiEnabled: true });
  const callback = await SELF.fetch("https://culipassia.com/api/account/oauth-callback", { redirect: "manual" });
  expect(callback.status).toBe(302);
  expect(callback.headers.get("Location")).toContain("account_error=oauth");
  for (const path of ["/privacy.html", "/terms.html"]) {
    const legal = await SELF.fetch("https://culipassia.com" + path);
    expect(legal.status).toBe(200);
    expect(legal.headers.get("X-Robots-Tag")).toContain("noindex");
    expect(await legal.text()).toContain("Culipassia");
  }
  for (const path of ["/api/admin/users", "/api/internal/status", "/_worker.js"]) {
    const response = await SELF.fetch("https://culipassia.com" + path, { redirect: "manual" });
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain("Basic");
  }
});

it("built artifact exposes only update metadata without Basic Auth and never caches HTML", async () => {
  const version = await SELF.fetch("https://culipassia.com/version.json");
  expect(version.status).toBe(200);
  expect(version.headers.get("Cache-Control")).toBe("no-store");
  const value = await version.json();
  expect(value.build).toMatch(/^[0-9a-f]{20}$/);
  expect(version.headers.get("X-Food-Passport-Build")).toBe(value.build);

  const page = await SELF.fetch("https://culipassia.com/", { headers: { Authorization: authorization } });
  expect(page.status).toBe(200);
  expect(page.headers.get("Cache-Control")).toBe("no-store");
  expect(page.headers.get("X-Food-Passport-Build")).toBe(value.build);
  const html = await page.text();
  expect(html).toContain("<title>Culipassia</title>");
  const manifest = await SELF.fetch("https://culipassia.com/manifest.webmanifest");
  expect(manifest.headers.get("Cache-Control")).toBe("no-cache");
  expect(await manifest.json()).toMatchObject({ name: "Culipassia", short_name: "Culipassia",
    start_url: "./", scope: "./" });
  expect(html).toContain(`meta name="food-passport-build" content="${value.build}"`);
  expect(html).toContain(`./app/boot.mjs?v=${value.build}`);
  expect(html).toContain(`./app/shell.css?v=${value.build}`);

  const script = await SELF.fetch("https://culipassia.com/app/boot.mjs", { headers: { Authorization: authorization } });
  expect(script.status).toBe(200);
  expect(script.headers.get("Cache-Control")).toBe("no-cache");

  const releaseMode = await SELF.fetch("https://culipassia.com/app/release-mode.mjs");
  expect(releaseMode.status).toBe(200);
  expect(await releaseMode.text()).toContain("export const accountPilot = true;");
  const shell = await SELF.fetch("https://culipassia.com/app/shell.mjs");
  expect(shell.status).toBe(200);
  const shellText = await shell.text();
  expect(shellText).toContain("invite_required");
  expect(shellText).toContain("FOOD_PASSPORT_REQUIRE_ACCOUNT");
  const copy = await SELF.fetch("https://culipassia.com/app/account/copy.mjs");
  expect(copy.status).toBe(200);
  const copyText = await copy.text();
  expect(copyText).toContain("Culipassia 目前处于 Alpha 内测阶段，暂仅向受邀用户开放注册。你仍然可以自由探索全球美食。");
  expect(copyText).toContain("Culipassia is currently in Alpha closed testing");
  expect(copyText).toContain("Culipassia は現在 Alpha の限定テスト段階にあり");
  const worker = await SELF.fetch("https://culipassia.com/offline-worker.js");
  expect(worker.status).toBe(200);
  const workerText = await worker.text();
  expect(workerText).not.toContain("<!doctype html");
  expect(workerText).not.toContain("<html");
  expect(workerText).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY|RESEND_API_KEY|ACCOUNT_RATE_SECRET/);
  expect(workerText).not.toContain("alice@example.invalid");
  const publicFiles = JSON.parse(workerText.match(/const PUBLIC_FILES = (\[.*\]);/)[1]);
  expect(publicFiles).not.toContain("index.html");
});
