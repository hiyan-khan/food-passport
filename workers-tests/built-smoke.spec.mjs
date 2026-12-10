import { SELF } from "cloudflare:test";
import { expect, it } from "vitest";

const password = "a".repeat(36);
const authorization = "Basic " + btoa(`foodpassport:${password}`);

it("built artifact keeps anonymous access protected", async () => {
  const response = await SELF.fetch("https://foodpassport.net/api/account/status");
  expect(response.status).toBe(401);
  expect(response.headers.get("X-Robots-Tag")).toContain("noindex");
  expect(response.headers.get("X-Food-Passport-Build")).toMatch(/^[0-9a-f]{20}$/);
  const callback = await SELF.fetch("https://foodpassport.net/api/account/oauth-callback", { redirect: "manual" });
  expect(callback.status).toBe(302);
  expect(callback.headers.get("Location")).toContain("account_error=oauth");
  const sibling = await SELF.fetch("https://foodpassport.net/api/account/oauth-callbackx");
  expect(sibling.status).toBe(401);
});

it("built artifact reports available account status after Basic Auth", async () => {
  const response = await SELF.fetch("https://foodpassport.net/api/account/status", {
    headers: { Authorization: authorization }
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ available: true, captchaRequired: false, captchaSiteKey: "",
    passwordEnabled: false, googleEnabled: false });
});

it("built artifact exposes only update metadata without Basic Auth and never caches HTML", async () => {
  const version = await SELF.fetch("https://foodpassport.net/version.json");
  expect(version.status).toBe(200);
  expect(version.headers.get("Cache-Control")).toBe("no-store");
  const value = await version.json();
  expect(value.build).toMatch(/^[0-9a-f]{20}$/);
  expect(version.headers.get("X-Food-Passport-Build")).toBe(value.build);

  const page = await SELF.fetch("https://foodpassport.net/", { headers: { Authorization: authorization } });
  expect(page.status).toBe(200);
  expect(page.headers.get("Cache-Control")).toBe("no-store");
  expect(page.headers.get("X-Food-Passport-Build")).toBe(value.build);
  const html = await page.text();
  expect(html).toContain(`meta name="food-passport-build" content="${value.build}"`);
  expect(html).toContain(`./app/boot.mjs?v=${value.build}`);
  expect(html).toContain(`./app/shell.css?v=${value.build}`);

  const script = await SELF.fetch("https://foodpassport.net/app/boot.mjs", { headers: { Authorization: authorization } });
  expect(script.status).toBe(200);
  expect(script.headers.get("Cache-Control")).toBe("no-cache");

  const worker = await SELF.fetch("https://foodpassport.net/offline-worker.js");
  expect(worker.status).toBe(200);
  const workerText = await worker.text();
  expect(workerText).not.toContain("<!doctype html");
  expect(workerText).not.toContain("<html");
  expect(workerText).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY|RESEND_API_KEY|ACCOUNT_RATE_SECRET/);
  expect(workerText).not.toContain("alice@example.invalid");
  const publicFiles = JSON.parse(workerText.match(/const PUBLIC_FILES = (\[.*\]);/)[1]);
  expect(publicFiles).not.toContain("index.html");
});
