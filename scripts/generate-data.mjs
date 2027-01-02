import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, join, relative as relativePath } from "node:path";
import { fileURLToPath } from "node:url";
import { validateAbout, validateArchivedCountryStamps, validateCityCatalog, validateGlobalTaxonomy, validateManifest } from "../app/catalog/validation.mjs";
import { isPublicRestaurant } from "../app/catalog/eligibility.mjs";
import { mapFeatureCountryId } from "../app/globe/ownership.mjs";
import { DEMO_NAMESPACE } from "./demo-mode-gate.mjs";

const args = process.argv.slice(2);
const offline = args.at(-1) === "--offline";
if (offline) args.pop();
const acceptance = args[0] === "--acceptance" ? args[1] : null;
const brandRoot = "assets/brand/v1.0/";
const favicon = `${brandRoot}03_Web_Favicon/favicon.ico`;
const accountPilot = process.env.FOOD_PASSPORT_ACCOUNT_PILOT === "1";
const demoMode = process.env.FOOD_PASSPORT_DEMO_MODE === "1";
if (demoMode && !accountPilot) throw new Error("Demo Mode requires FOOD_PASSPORT_ACCOUNT_PILOT=1 via scripts/build-restricted.mjs.");
if (accountPilot && acceptance) throw new Error("Account and anonymous acceptance builds must use separate deployments.");
if (demoMode && acceptance) throw new Error("Demo Mode and anonymous acceptance builds must use separate deployments.");
if (args.length && (args.length !== 2 || !/^food-passport-acceptance-[a-z0-9-]+$/.test(acceptance || ""))) {
  throw new Error("Use [--acceptance food-passport-acceptance-<release>] [--offline].");
}

const root = new URL("../", import.meta.url);
const output = new URL("dist/", root);
const pending = new URL(".dist-build/", root);
const fromSource = (path) => new URL(path, root);
const fromBuild = (path) => new URL(path, pending);
const read = (path) => readFile(fromSource(path), "utf8").then(JSON.parse);
const write = (path, value) => writeFile(fromBuild(path), JSON.stringify(value, null, 2) + "\n");
const manifest = await read("data/manifest.json");
const geography = await read("data/" + manifest.global.geographyUrl);
const cuisines = await read("data/" + manifest.global.cuisinesUrl);
const about = await read("data/" + manifest.global.aboutUrl);
const validation = validateManifest(manifest);
if (!validation.valid) throw new Error(validation.errors.join("; "));
const taxonomyValidation = validateGlobalTaxonomy(geography, cuisines);
if (!taxonomyValidation.valid) throw new Error(taxonomyValidation.errors.join("; "));
const archivedStampManifest = await read("assets/passports/stamps/archive/countries/manifest.json");
const archivedStampValidation = await validateArchivedCountryStamps(archivedStampManifest, {
  readResource: (resource) => readFile(fromSource(resource))
});
if (!archivedStampValidation.valid) throw new Error(archivedStampValidation.errors.join("; "));
if (!validateAbout(about)) throw new Error("Incomplete trilingual About content");
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
function legalPage(kind) {
  const index = kind === "privacy" ? 2 : 1;
  const titles = { privacy: "隐私政策 · プライバシー · Privacy", terms: "使用条款 · 利用規約 · Terms" };
  const blocks = ["zh-CN", "ja-JP", "en-US"].map((locale) => {
    const copy = about.locales[locale], section = copy.sections[index];
    return `<section lang="${locale}"><p class="draft">${escapeHtml(copy.draftNotice)}</p>
      <h2>${escapeHtml(section.title)}</h2>
      ${section.paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("\n")}</section>`;
  }).join("\n");
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="robots" content="noindex, nofollow, noarchive">
    <title>Culipassia · ${titles[kind]}</title>
    <link rel="canonical" href="https://culipassia.com/${kind}.html">
    <link rel="icon" type="image/svg+xml" href="./${brandRoot}03_Web_Favicon/favicon.svg">
    <style>body{max-width:760px;margin:0 auto;padding:32px 20px;font:16px/1.7 system-ui,sans-serif;color:#1f2937;background:#faf8f2}section{margin:0 0 32px;padding:20px;background:#fff;border:1px solid #e5e0d5;border-radius:12px}h1,h2{line-height:1.3}.draft{color:#8a5a00;font-weight:600}a{color:#075985}</style>
    </head><body><h1><img src="./${brandRoot}03_Web_Favicon/web_navbar_logo_light.svg" width="160" style="height:auto;display:block" alt="Culipassia"></h1><p><a href="/">返回网站 · サイトへ戻る · Back to site</a></p>${blocks}</body></html>\n`;
}

const publishedFields = [
  "id", "name", "name_original", "name_localized", "branch_name", "brand_id", "brand_name", "brand_name_localized",
  "city", "prefecture_id", "prefectureId", "municipality", "area", "address", "address_localized", "station_names", "venue_services",
  "country_id", "cuisine_area_id", "cuisine_country_ids", "cuisine_region_ids", "cuisine_region_status", "geographic_region_ids",
  "passport_award_country_id", "passport_award_cuisine_region_ids", "description_localized", "dish", "verified_menu_items",
  "dietary_attributes", "cooking_methods", "price_evidence",
  "min", "max", "collected_on", "lat", "lon", "coordinate_provenance", "price_source", "hours", "closed_days", "seat_count", "english_menu",
  "halal_status", "halal_applicable_scope", "halal_scope", "halal_source_url", "halal_checked_on", "halal_conflict",
  "vegetarian_status", "vegetarian_applicable_scope", "vegetarian_scope", "vegetarian_source_url", "vegetarian_checked_on",
  "vegetarian_vegan_options", "source", "official_source", "source_links", "operating_status",
  "operating_status_sources", "operating_status_checked", "release_status", "map_url", "memorial"
];

await rm(pending, { recursive: true, force: true });
await mkdir(pending, { recursive: true });
for (const path of ["index.html", "legacy-migration.html", "sitemap.xml", "manifest.webmanifest", "app/", "assets/"]) {
  await cp(fromSource(path), fromBuild(path), { recursive: true, filter: (source) =>
    (acceptance || basename(source) !== "acceptance.mjs") &&
    (demoMode || !/(^|[\\/])demo([\\/]|$)/.test(source)) &&
    !/[\\/]commemorative[\\/](?:continents|world)[\\/][^\\/]+\.png$/i.test(source) });
}
// Browsers without an explicit icon link fall back to the origin root.
await cp(fromSource(favicon), fromBuild("favicon.ico"));
if (acceptance || offline || accountPilot || demoMode) {
  const module = await readFile(fromSource("app/release-mode.mjs"), "utf8");
  await writeFile(fromBuild("app/release-mode.mjs"), module.replace("acceptanceNamespace = null", `acceptanceNamespace = ${JSON.stringify(acceptance)}`)
    .replace("offlineEnabled = false", `offlineEnabled = ${offline}`)
    .replace("accountPilot = false", `accountPilot = ${accountPilot}`)
    .replace('feedbackEmail = ""', `feedbackEmail = ${JSON.stringify(accountPilot ? "feedback@culipassia.com" : "")}`)
    .replace("demoMode = false", `demoMode = ${demoMode}`)
    .replace("demoModuleUrl = null", `demoModuleUrl = ${demoMode ? 'new URL("./demo/controller.mjs", import.meta.url).href' : "null"}`)
    .replace("demoNamespace = null", `demoNamespace = ${JSON.stringify(demoMode ? DEMO_NAMESPACE : null)}`));
}
if (accountPilot) {
  await writeFile(fromBuild("_headers"), "/*\n  Content-Security-Policy: frame-ancestors 'none'\n  X-Content-Type-Options: nosniff\n  X-Robots-Tag: noindex, nofollow, noarchive\n\n/\n  Cache-Control: no-store\n\n/index.html\n  Cache-Control: no-store\n\n/*.html\n  Cache-Control: no-store\n\n/*.mjs\n  Cache-Control: no-cache\n\n/*.css\n  Cache-Control: no-cache\n\n/manifest.webmanifest\n  Cache-Control: no-cache\n\n/manifest-*.webmanifest\n  Cache-Control: no-cache\n\n/version.json\n  Cache-Control: no-store\n\n/offline-worker.js\n  Cache-Control: no-cache\n\n/offline-worker-*.js\n  Cache-Control: no-cache\n");
  await writeFile(fromBuild("robots.txt"), "User-agent: *\nDisallow: /\nSitemap: https://culipassia.com/sitemap.xml\n");
}
await writeFile(fromBuild("privacy.html"), legalPage("privacy"));
await writeFile(fromBuild("terms.html"), legalPage("terms"));
await writeFile(fromBuild(".nojekyll"), "");
await mkdir(fromBuild("data/global/"), { recursive: true });
// Country outlines for camera framing use a small sample of the full vector
// shapes. Pixel mode uses the raster and this index, while vector mode loads
// the original geometry only when explicitly selected.
const boundaries = await read("assets/maps/ne-50m-admin0.geojson");
for (const iso3 of Object.keys(geography.mapOwnership.featureCountryOverrides)) {
  if (!boundaries.features.some((feature) => feature.properties?.iso3 === iso3)) {
    throw new Error(`Map ownership override references missing Natural Earth feature: ${iso3}`);
  }
}
function outlineArea(points) {
  return Math.abs(points.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = points[(index + 1) % points.length];
    return sum + x * nextY - nextX * y;
  }, 0));
}
const mapIndex = boundaries.features.map(({ properties, geometry }) => {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  const outlines = polygons.map(([points]) => ({ points, area: outlineArea(points) })).sort((a, b) => b.area - a.area);
  const points = outlines.slice(0, 6).filter(({ area }) => area >= outlines[0].area * .025)
    .flatMap(({ points }) => {
      const step = Math.max(1, Math.ceil(points.length / 38));
      return points.filter((_, index) => index % step === 0).map((point) => point.map((n) => Math.round(n * 100) / 100));
    });
  return {
    iso3: properties.iso3,
    owner: properties.rasterId,
    countryId: mapFeatureCountryId(properties.iso3, geography),
    points
  };
});
for (const [key, data] of Object.entries({ geography, cuisines, about, cameraIndex: { mapIndex } })) {
  const contentVersion = createHash("sha256").update(JSON.stringify(data)).digest("hex").slice(0, 16);
  const path = `global/${key}-${contentVersion}.json`;
  manifest.global[`${key}Url`] = path;
  manifest.global[`${key}Version`] = contentVersion;
  await writeFile(fromBuild("data/" + path), JSON.stringify({ ...data, contentVersion }));
}
for (const city of manifest.cities.filter((item) => item.status === "open")) {
  const catalog = await read(`data/${city.catalogUrl}`);
  const result = validateCityCatalog(catalog, {
    expectedCityId: city.id, expectedVersion: city.dataVersion,
    countries: geography.countries, culturalRegions: geography.culturalRegions, geographicRegions: geography.geographicRegions, cuisineRegions: cuisines.cuisineRegions
  });
  if (!result.valid) throw new Error(result.errors.join("; "));
  const restaurants = catalog.restaurants.filter((row) => isPublicRestaurant(row) || row.release_status === "memorial")
    .map((row) => Object.fromEntries(publishedFields.filter((key) => Object.hasOwn(row, key)).map((key) => [key, row[key]])));
  const openCount = restaurants.filter(isPublicRestaurant).length;
  city.catalogUrl = `cities/${city.id}/${city.dataVersion}.json`;
  await mkdir(fromBuild(`data/cities/${city.id}/`), { recursive: true });
  const legacyFavorites = Object.fromEntries(catalog.restaurants.filter((row) => row.legacy_favorite_key).map((row) => [row.legacy_favorite_key, row.id]));
  await write("data/" + city.catalogUrl, { ...catalog, legacyFavorites, publishedRecordCount: restaurants.length, restaurants });
  console.log(`${city.id}: ${openCount} searchable stores, ${restaurants.length - openCount} memorial entries (${city.dataVersion})`);
}
await write("data/manifest.json", manifest);
const pendingRoot = fileURLToPath(pending);
const pendingFiles = async () => (await readdir(pending, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => relativePath(pendingRoot, join(entry.parentPath, entry.name)).replaceAll("\\", "/"));
// Content-addressed namespace. New HTML only references these paths, so older
// service workers (whose allowlists contain only canonical app/, data/ and
// assets/ paths) pass them through to the network instead of serving stale
// cached bytes. The namespace is derived without the build ID or worker itself.
const namespaceInputs = (await pendingFiles())
  .filter((path) => /^(?:app\/|data\/|assets\/|manifest\.webmanifest$|index\.html$|legacy-migration\.html$)/.test(path))
  .sort();
const namespaceHash = createHash("sha256");
for (const path of namespaceInputs) {
  namespaceHash.update(path).update("\0").update(await readFile(fromBuild(path)));
}
const ns = namespaceHash.digest("hex").slice(0, 12);
const versionedGeography = {
  ...geography,
  boundaryResourceUrl: `../../assets-${ns}/maps/ne-50m-admin0.geojson`,
  ownershipResourceUrl: `../../assets-${ns}/maps/country-ownership.png`
};
const versionedGeographyVersion = createHash("sha256").update(JSON.stringify(versionedGeography)).digest("hex").slice(0, 16);
const canonicalGeographyPath = manifest.global.geographyUrl;
await cp(fromBuild("data/"), fromBuild(`data-${ns}/`), { recursive: true });
await rm(fromBuild(`data-${ns}/${canonicalGeographyPath}`), { force: true });
await writeFile(fromBuild(`data-${ns}/global/geography-${versionedGeographyVersion}.json`),
  JSON.stringify({ ...versionedGeography, contentVersion: versionedGeographyVersion }));
const versionedManifest = structuredClone(manifest);
versionedManifest.global.geographyUrl = `global/geography-${versionedGeographyVersion}.json`;
versionedManifest.global.geographyVersion = versionedGeographyVersion;
if (versionedManifest.global.cuisinesUrl !== manifest.global.cuisinesUrl ||
    versionedManifest.global.aboutUrl !== manifest.global.aboutUrl) {
  throw new Error("Versioned manifest unexpectedly changed non-geography resource paths");
}
await writeFile(fromBuild(`data-${ns}/manifest.json`), JSON.stringify(versionedManifest, null, 2) + "\n");

await cp(fromBuild("assets/"), fromBuild(`assets-${ns}/`), { recursive: true });
await cp(fromBuild("app/"), fromBuild(`app-${ns}/`), { recursive: true });
async function rewriteVersionedApp(relative, replacements) {
  const target = fromBuild(`app-${ns}/${relative}`);
  let text = await readFile(target, "utf8");
  for (const [from, to] of replacements) {
    if (!text.includes(from)) throw new Error(`Versioned app/${relative} is missing expected reference: ${from}`);
    text = text.replaceAll(from, to);
  }
  await writeFile(target, text);
}
await rewriteVersionedApp("boot.mjs", [['new URL("../data/manifest.json"', `new URL("../data-${ns}/manifest.json"`]]);
await rewriteVersionedApp("explore.mjs", [
  ['new URL("../data/manifest.json"', `new URL("../data-${ns}/manifest.json"`],
  ['"../../assets/maps/', `"../../assets-${ns}/maps/`]
]);
await rewriteVersionedApp("brand.mjs", [['"../assets/brand/', `"../assets-${ns}/brand/`]]);
await rewriteVersionedApp("passport/artwork.mjs", [['"./assets/passports"', `"./assets-${ns}/passports"`]]);
await rewriteVersionedApp("shell.mjs", [['"./assets/passports/marks.svg#journey"', `"./assets-${ns}/passports/marks.svg#journey"`]]);
await rewriteVersionedApp("legacy-migration.mjs", [
  ['"/data/manifest.json"', `"/data-${ns}/manifest.json"`],
  ['new URL("/data/", location.origin)', `new URL("/data-${ns}/", location.origin)`]
]);

const builtDemoPaths = (await pendingFiles()).filter((path) => /^app(?:-[a-f0-9]{12})?\/demo\//.test(path));
for (const directory of ["app", `app-${ns}`]) {
  const releaseMode = await readFile(fromBuild(`${directory}/release-mode.mjs`), "utf8");
  if (demoMode) {
    if (!builtDemoPaths.includes(`${directory}/demo/controller.mjs`)) {
      throw new Error(`Demo build is missing ${directory}/demo/controller.mjs`);
    }
    if (!releaseMode.includes("demoMode = true") ||
        !releaseMode.includes(`demoNamespace = "${DEMO_NAMESPACE}"`) ||
        !releaseMode.includes('demoModuleUrl = new URL("./demo/controller.mjs", import.meta.url).href')) {
      throw new Error(`Demo build is missing injected flags in ${directory}/release-mode.mjs`);
    }
  } else {
    if (builtDemoPaths.some((path) => path.startsWith(`${directory}/`))) {
      throw new Error(`Non-demo build unexpectedly includes demo files in ${directory}`);
    }
    if (!releaseMode.includes("demoMode = false") ||
        !releaseMode.includes("demoModuleUrl = null") ||
        !releaseMode.includes("demoNamespace = null")) {
      throw new Error(`Non-demo build exposes Demo Mode flags in ${directory}/release-mode.mjs`);
    }
  }
}

const pwaManifest = JSON.parse(await readFile(fromBuild("manifest.webmanifest"), "utf8"));
pwaManifest.icons = pwaManifest.icons.map((icon) => ({ ...icon, src: icon.src.replace("./assets/", `./assets-${ns}/`) }));
if (pwaManifest.icons.some((icon) => !icon.src.startsWith(`./assets-${ns}/`))) {
  throw new Error("Versioned web manifest contains an unversioned icon path");
}
await writeFile(fromBuild(`manifest-${ns}.webmanifest`), JSON.stringify(pwaManifest, null, 2) + "\n");

let home = await readFile(fromBuild("index.html"), "utf8");
home = home
  .replaceAll('"./app/', `"./app-${ns}/`)
  .replaceAll('"./assets/', `"./assets-${ns}/`)
  .replaceAll('"./manifest.webmanifest"', `"./manifest-${ns}.webmanifest"`)
  .replaceAll("https://culipassia.com/assets/", `https://culipassia.com/assets-${ns}/`);
if (/["']\.\/(?:app|assets)\//.test(home) || home.includes('"./manifest.webmanifest"') || !home.includes(`"./app-${ns}/boot.mjs"`)) {
  throw new Error("Built index.html still references canonical app, asset or manifest paths");
}
await writeFile(fromBuild("index.html"), home);
let legacyPage = await readFile(fromBuild("legacy-migration.html"), "utf8");
legacyPage = legacyPage.replace('src="/app/legacy-migration.mjs"', `src="/app-${ns}/legacy-migration.mjs"`);
if (!legacyPage.includes(`src="/app-${ns}/legacy-migration.mjs"`)) {
  throw new Error("Built legacy-migration.html does not reference the versioned migration module");
}
await writeFile(fromBuild("legacy-migration.html"), legacyPage);
for (const page of ["privacy.html", "terms.html"]) {
  const target = fromBuild(page);
  const html = await readFile(target, "utf8");
  await writeFile(target, html.replaceAll('"./assets/', `"./assets-${ns}/`));
}

const versionPaths = (await pendingFiles())
  .filter((path) => /\.(?:html|mjs|css|json|webmanifest|png|svg|webp|geojson|ico)$/.test(path))
  .filter((path) => path !== "version.json" && path !== "offline-worker.js" && !/^offline-worker-[a-f0-9]+\.js$/.test(path))
  .sort();
const versionHashes = await Promise.all(versionPaths.map(async (path) => createHash("sha256").update(path)
  .update(await readFile(fromBuild(path))).digest("hex")));
const worker = offline ? await readFile(fromSource("scripts/offline-worker.js"), "utf8") : "";
const build = createHash("sha256").update(worker).update(versionHashes.join(""))
  .update(accountPilot ? process.env.FOOD_PASSPORT_RESTRICTED_RUNTIME_HASH || "" : "")
  .digest("hex").slice(0, 20);
home = home.replace('content="build-placeholder"', `content="${build}"`);
if (!home.includes(`content="${build}"`)) throw new Error("Built index.html is missing the build marker");
await writeFile(fromBuild("index.html"), home);
await writeFile(fromBuild("version.json"), JSON.stringify({
  build,
  manifestVersion: manifest.manifestVersion
}, null, 2) + "\n");
if (offline) {
  const paths = (await pendingFiles())
    .filter((path) => new RegExp(`^(?:app-${ns}|data-${ns})/.+\\.(?:json|mjs|js|css)$`).test(path) ||
      new RegExp(`^assets-${ns}/passports/.+\\.(?:png|svg|webp)$`).test(path) ||
      new RegExp(`^assets-${ns}/brand/v1\\.0/(?:01_Standard_Logo|03_Web_Favicon|04_App_PWA)/.+\\.(?:png|svg|ico)$`).test(path))
    .filter((path) => !/(^|\/)(?:api|auth|private|backups|staging|profile)(?:\/|$)/.test(path))
    .concat(...(accountPilot ? [] : ["index.html"]), `manifest-${ns}.webmanifest`, "favicon.ico",
      `assets-${ns}/maps/country-ownership.png`, `assets-${ns}/maps/ne-50m-admin0.geojson`).sort();
  const builtWorker = worker.replace("/* offline-files */ []", () => JSON.stringify(paths))
    .replace("/* noindex */ false", String(accountPilot))
    .replace("offline-build-version", build);
  await writeFile(fromBuild("offline-worker.js"), builtWorker);
  await writeFile(fromBuild(`offline-worker-${build}.js`), builtWorker);
}
await rm(output, { recursive: true, force: true });
await rename(pending, output);
