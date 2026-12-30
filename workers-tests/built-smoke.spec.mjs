import { SELF } from "cloudflare:test";
import { expect, it } from "vitest";

const password = "a".repeat(36);
const authorization = "Basic " + btoa(`foodpassport:${password}`);

it('built V2 console is public password UI with independently protected APIs',async()=>{
 const page=await SELF.fetch('https://culipassia.com/admin/');expect(page.status).toBe(200);
 expect(page.headers.get('Cache-Control')).toContain('no-store');expect(await page.text()).toContain('V2.0');
 for(const path of ['operations','bootstrap','session']){
 const r=await SELF.fetch('https://culipassia.com/admin/api/'+path);expect(r.status).toBe(401);expect(r.headers.get('Cache-Control')).toContain('no-store');
 }
 for(const path of ['ui.mjs','operations-ui.mjs','i18n.mjs','ui.css'])expect((await SELF.fetch('https://culipassia.com/admin/'+path)).status).toBe(200);
 expect((await SELF.fetch('https://random.food-passport-dyk.pages.dev/admin/api/operations',{redirect:'manual'})).status).not.toBe(200);
});

it("built artifact serves the public site while protecting management paths", async () => {
  const page = await SELF.fetch("https://culipassia.com/");
  expect(page.status).toBe(200);
  expect(page.headers.get("X-Robots-Tag")).toContain("noindex");
  expect(page.headers.get("X-Food-Passport-Build")).toMatch(/^[0-9a-f]{20}$/);
  const status = await SELF.fetch("https://culipassia.com/api/account/status");
  expect(status.status).toBe(200);
  expect(status.headers.get("X-Robots-Tag")).toContain("noindex");
  expect(await status.json()).toEqual({ available: true, captchaRequired: false, captchaSiteKey: "",
    passwordEnabled: false, googleEnabled: false, emailUiEnabled: true,
    nativeBearerEnabled: false, nativeGoogleIdTokenEnabled: false });
  const callback = await SELF.fetch("https://culipassia.com/api/account/oauth-callback", { redirect: "manual" });
  expect(callback.status).toBe(302);
  expect(callback.headers.get("Location")).toContain("account_error=oauth");
  for (const request of [
    new Request("https://culipassia.com/api/account/google-id-token", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
    }),
    new Request("https://culipassia.com/api/account/token-refresh", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
    }),
    new Request("https://culipassia.com/api/account/session", {
      headers: { Authorization: "Bearer access-initial" }
    })
  ]) {
    const nativeDisabled = await SELF.fetch(request);
    expect(nativeDisabled.status).toBe(503);
    expect(await nativeDisabled.json()).toEqual({ error: "account_unavailable" });
    expect(nativeDisabled.headers.getSetCookie()).toEqual([]);
  }
  for (const path of ["/privacy.html", "/terms.html"]) {
    const legal = await SELF.fetch("https://culipassia.com" + path);
    expect(legal.status).toBe(200);
    expect(legal.headers.get("X-Robots-Tag")).toContain("noindex");
    expect(await legal.text()).toContain("Culipassia");
  }
  for (const path of ["/api/admin/users", "/api/internal/status", "/_worker.js"]) {
    const response = await SELF.fetch("https://culipassia.com" + path, { redirect: "manual" });
    expect(response.status).toBe(404);
    expect(response.headers.get("X-Robots-Tag")).toContain("noindex");
  }
});

it("built artifact exposes update metadata and never caches HTML", async () => {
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

it("built artifact serves official logo assets and current PWA icons", async () => {
  const origin = "https://culipassia.com";
  const versioned = "/assets/brand/v1.0/";
  const rootIcon = await SELF.fetch(origin + "/favicon.ico");
  const releaseIcon = await SELF.fetch(origin + versioned + "03_Web_Favicon/favicon.ico");
  expect(rootIcon.status).toBe(200);
  expect(await rootIcon.arrayBuffer()).toEqual(await releaseIcon.arrayBuffer());

  const logo = await SELF.fetch(origin + versioned + "03_Web_Favicon/web_navbar_logo_dark.svg");
  expect(logo.status).toBe(200);
  expect(logo.headers.get("Content-Type")).toContain("image/svg+xml");
  expect(await logo.text()).toContain('viewBox="0 0 1000 310"');

  const manifest = await (await SELF.fetch(origin + "/manifest.webmanifest")).json();
  expect(manifest.id).toBe("./");
  expect(manifest.icons.map(icon => icon.purpose)).toEqual(["any", "any", "maskable", "maskable"]);
  for (const icon of manifest.icons) {
    const url = new URL(icon.src, origin);
    expect(url.pathname).toMatch(/^\/assets\/brand\/v1\.0\//);
    const response = await SELF.fetch(url);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("image/png");
  }

  const script = await (await SELF.fetch(origin + "/offline-worker.js")).text();
  expect(script).toContain('"assets/brand/v1.0/03_Web_Favicon/web_navbar_logo_dark.svg"');
  expect(script).not.toMatch(/brand-preview\/|assets\/icons\//);
  expect(script).toContain('"assets/passports/stamps/archive/countries/hk.webp"');
  expect(script).toContain('"assets/passports/stamps/archive/countries/mo.webp"');
  expect(script).not.toContain('"assets/passports/stamps/countries/hk.webp"');
  expect(script).not.toContain('"assets/passports/stamps/countries/mo.webp"');
  for (const archived of ["hk", "mo"]) {
    const response = await SELF.fetch(origin + `/assets/passports/stamps/archive/countries/${archived}.webp`);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("image/webp");
  }
  const dataManifest = await (await SELF.fetch(origin + "/data/manifest.json")).json();
  const geography = await (await SELF.fetch(origin + "/data/" + dataManifest.global.geographyUrl)).json();
  const cuisines = await (await SELF.fetch(origin + "/data/" + dataManifest.global.cuisinesUrl)).json();
  expect(geography.countries).toHaveLength(246);
  expect(geography.archivedCountries.map((country) => country.id).sort()).toEqual(["hk", "mo"]);
  expect(geography.archivedGeographicCountryMappings).toHaveLength(2);
  expect(cuisines.cuisineRegions).toHaveLength(42);
  expect(cuisines.cuisineRegions.filter((region) => region.countryId === "cn")).toHaveLength(17);
});
