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
  const postcards = await SELF.fetch(new Request("https://culipassia.com/api/v1/postcards/generate", {
    method: "POST", headers: { Origin: "https://culipassia.com", "Content-Type": "application/json" },
    body: JSON.stringify({ checkin_id: "chk_built", style_id: "warm_watercolor", user_text_raw: "built smoke" })
  }));
  expect(postcards.status).toBe(401);
  expect(postcards.headers.get("Cache-Control")).toContain("no-store");
  expect(await postcards.json()).toEqual({ error: "authentication_required" });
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

it("built artifact exposes only update metadata without Basic Auth and never caches HTML", async () => {
  const legacyVersion = await SELF.fetch("https://culipassia.com/version.json");
  expect(legacyVersion.status).toBe(200);
  expect(legacyVersion.headers.get("Cache-Control")).toBe("no-store");
  const value = await legacyVersion.json();
  expect(value.build).toMatch(/^[0-9a-f]{20}$/);
  expect(legacyVersion.headers.get("X-Food-Passport-Build")).toBe(value.build);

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
  const bootMatch = html.match(/src="\.\/app-([a-f0-9]{12})\/boot\.mjs"/);
  expect(bootMatch).not.toBeNull();
  const namespace = bootMatch[1];
  expect(html).toContain(`meta name="food-passport-build" content="${value.build}"`);
  expect(html).toContain(`./app-${namespace}/shell.css`);
  expect(html).toContain(`./manifest-${namespace}.webmanifest`);
  expect(html).not.toContain("./app/boot.mjs");
  expect(html).not.toContain("./assets/brand/");
  expect(html).not.toContain("./assets/maps/");

  const versionedManifestResponse = await SELF.fetch(`https://culipassia.com/manifest-${namespace}.webmanifest`);
  expect(versionedManifestResponse.status).toBe(200);
  expect(versionedManifestResponse.headers.get("Cache-Control")).toBe("no-cache");
  const versionedManifest = await versionedManifestResponse.json();
  expect(versionedManifest.icons.every((icon) => icon.src.startsWith(`./assets-${namespace}/brand/v1.0/`))).toBe(true);

  const script = await SELF.fetch(`https://culipassia.com/app-${namespace}/boot.mjs`, { headers: { Authorization: authorization } });
  expect(script.status).toBe(200);
  expect(script.headers.get("Cache-Control")).toBe("no-cache");
  const bootText = await script.text();
  expect(bootText).toContain(`../data-${namespace}/manifest.json`);
  expect(bootText).not.toContain('"../data/manifest.json"');

  const releaseMode = await SELF.fetch(`https://culipassia.com/app-${namespace}/release-mode.mjs`);
  expect(releaseMode.status).toBe(200);
  const releaseModeText = await releaseMode.text();
  expect(releaseModeText).toContain("export const accountPilot = true;");
  expect(releaseModeText).toContain("export const demoMode = false;");
  expect(releaseModeText).toContain("export const demoModuleUrl = null;");
  expect(releaseModeText).toContain("export const demoNamespace = null;");
  expect(releaseModeText).not.toContain("food-passport-demo-preview");
  const demoModule = await SELF.fetch(`https://culipassia.com/app-${namespace}/demo/controller.mjs`);
  expect(demoModule.status).toBe(404);
  const shell = await SELF.fetch(`https://culipassia.com/app-${namespace}/shell.mjs`);
  expect(shell.status).toBe(200);
  const shellText = await shell.text();
  expect(shellText).toContain("invite_required");
  expect(shellText).toContain("FOOD_PASSPORT_REQUIRE_ACCOUNT");
  expect(shellText).toContain(`./assets-${namespace}/passports/marks.svg#journey`);
  const copy = await SELF.fetch(`https://culipassia.com/app-${namespace}/account/copy.mjs`);
  expect(copy.status).toBe(200);
  const copyText = await copy.text();
  expect(copyText).toContain("Culipassia 目前处于 Alpha 内测阶段，暂仅向受邀用户开放注册。你仍然可以自由探索全球美食。");
  expect(copyText).toContain("Culipassia is currently in Alpha closed testing");
  expect(copyText).toContain("Culipassia は現在 Alpha の限定テスト段階にあり");

  const worker = await SELF.fetch("https://culipassia.com/offline-worker.js");
  expect(worker.status).toBe(200);
  expect(worker.headers.get("Cache-Control")).toBe("no-cache");
  const versionedWorker = await SELF.fetch(`https://culipassia.com/offline-worker-${value.build}.js`);
  expect(versionedWorker.status).toBe(200);
  expect(versionedWorker.headers.get("Cache-Control")).toBe("no-cache");
  expect(versionedWorker.headers.get("Vary")).toBeNull();
  const workerText = await worker.text();
  expect(await versionedWorker.text()).toBe(workerText);
  expect(workerText).toContain(`const BUILD = "${value.build}";`);
  expect(workerText).not.toContain("<!doctype html");
  expect(workerText).not.toContain("<html");
  expect(workerText).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY|RESEND_API_KEY|ACCOUNT_RATE_SECRET/);
  expect(workerText).not.toContain("alice@example.invalid");
  const publicFiles = JSON.parse(workerText.match(/const PUBLIC_FILES = (\[.*\]);/)[1]);
  expect(publicFiles).not.toContain("index.html");
  expect(publicFiles).toContain(`app-${namespace}/passport/reader.css`);
  expect(publicFiles.some((path) => /(?:^|\/)demo\//.test(path))).toBe(false);
  expect(publicFiles).toContain(`manifest-${namespace}.webmanifest`);
  expect(publicFiles).toContain(`assets-${namespace}/maps/country-ownership.png`);
  expect(publicFiles.some((path) => path.startsWith(`data-${namespace}/cities/tokyo/`))).toBe(true);
  expect(publicFiles.some((path) => /^(?:(?:app|data|assets)\/|manifest\.webmanifest$)/.test(path))).toBe(false);
  expect(publicFiles.some((path) => /offline-worker(?:-[a-f0-9]+)?\.js$/.test(path))).toBe(false);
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

  const html = await (await SELF.fetch(origin + "/")).text();
  const namespace = html.match(/src="\.\/app-([a-f0-9]{12})\/boot\.mjs"/)[1];
  const versionedManifest = await (await SELF.fetch(origin + `/manifest-${namespace}.webmanifest`)).json();
  expect(versionedManifest.id).toBe("./");
  expect(versionedManifest.icons.map(icon => icon.purpose)).toEqual(["any", "any", "maskable", "maskable"]);
  for (const icon of versionedManifest.icons) {
    const url = new URL(icon.src, origin);
    expect(url.pathname).toMatch(new RegExp(`^/assets-${namespace}/brand/v1\\.0/`));
    const response = await SELF.fetch(url);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("image/png");
  }

  const script = await (await SELF.fetch(origin + "/offline-worker.js")).text();
  expect(script).toContain(`"assets-${namespace}/brand/v1.0/03_Web_Favicon/web_navbar_logo_dark.svg"`);
  expect(script).not.toMatch(/brand-preview\/|assets\/icons\//);
  expect(script).toContain(`"assets-${namespace}/passports/stamps/archive/countries/hk.webp"`);
  expect(script).toContain(`"assets-${namespace}/passports/stamps/archive/countries/mo.webp"`);
  expect(script).not.toContain('"assets/passports/stamps/countries/hk.webp"');
  expect(script).not.toContain('"assets/passports/stamps/countries/mo.webp"');
  expect(script).toContain(`"assets-${namespace}/passports/stamps/archive/countries/hk.webp"`);
  for (const archived of ["hk", "mo"]) {
    const response = await SELF.fetch(origin + `/assets-${namespace}/passports/stamps/archive/countries/${archived}.webp`);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("image/webp");
    const canonical = await SELF.fetch(origin + `/assets/passports/stamps/archive/countries/${archived}.webp`);
    expect(canonical.status).toBe(200);
  }
  const dataManifest = await (await SELF.fetch(origin + "/data/manifest.json")).json();
  const geography = await (await SELF.fetch(origin + "/data/" + dataManifest.global.geographyUrl)).json();
  const cuisines = await (await SELF.fetch(origin + "/data/" + dataManifest.global.cuisinesUrl)).json();
  expect(geography.countries).toHaveLength(246);
  expect(geography.archivedCountries.map((country) => country.id).sort()).toEqual(["hk", "mo"]);
  expect(geography.archivedGeographicCountryMappings).toHaveLength(2);
  expect(geography.ownershipResourceUrl).toBe("../../assets/maps/country-ownership.png");
  expect(geography.boundaryResourceUrl).toBe("../../assets/maps/ne-50m-admin0.geojson");
  expect(cuisines.cuisineRegions).toHaveLength(42);
  expect(cuisines.cuisineRegions.filter((region) => region.countryId === "cn")).toHaveLength(17);

  const versionedDataManifest = await (await SELF.fetch(origin + `/data-${namespace}/manifest.json`)).json();
  const versionedGeography = await (await SELF.fetch(origin + `/data-${namespace}/` + versionedDataManifest.global.geographyUrl)).json();
  const versionedCuisines = await (await SELF.fetch(origin + `/data-${namespace}/` + versionedDataManifest.global.cuisinesUrl)).json();
  expect(versionedGeography.countries).toHaveLength(246);
  expect(versionedGeography.archivedCountries.map((country) => country.id).sort()).toEqual(["hk", "mo"]);
  expect(versionedGeography.contentVersion).toBe(versionedDataManifest.global.geographyVersion);
  expect(versionedGeography.ownershipResourceUrl).toBe(`../../assets-${namespace}/maps/country-ownership.png`);
  expect(versionedGeography.boundaryResourceUrl).toBe(`../../assets-${namespace}/maps/ne-50m-admin0.geojson`);
  expect(versionedGeography.contentVersion).not.toBe(dataManifest.global.geographyVersion);
  expect(versionedCuisines.cuisineRegions).toHaveLength(42);
  expect(versionedCuisines.cuisineRegions.filter((region) => region.countryId === "cn")).toHaveLength(17);
  expect(versionedDataManifest.manifestVersion).toBe(dataManifest.manifestVersion);
  expect(versionedDataManifest.global.cuisinesVersion).toBe(dataManifest.global.cuisinesVersion);
  expect(versionedDataManifest.global.cameraIndexVersion).toBe(dataManifest.global.cameraIndexVersion);
});
