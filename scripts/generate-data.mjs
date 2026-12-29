import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { validateAbout, validateArchivedCountryStamps, validateCityCatalog, validateGlobalTaxonomy, validateManifest } from "../app/catalog/validation.mjs";
import { isPublicRestaurant } from "../app/catalog/eligibility.mjs";
import { mapFeatureCountryId } from "../app/globe/ownership.mjs";

const args = process.argv.slice(2);
const offline = args.at(-1) === "--offline";
if (offline) args.pop();
const acceptance = args[0] === "--acceptance" ? args[1] : null;
const brandRoot = "assets/brand/v1.0/";
const favicon = `${brandRoot}03_Web_Favicon/favicon.ico`;
const accountPilot = process.env.FOOD_PASSPORT_ACCOUNT_PILOT === "1";
if (accountPilot && acceptance) throw new Error("Account and anonymous acceptance builds must use separate deployments.");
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
    !/[\\/]commemorative[\\/](?:continents|world)[\\/][^\\/]+\.png$/i.test(source) });
}
// Browsers without an explicit icon link fall back to the origin root.
await cp(fromSource(favicon), fromBuild("favicon.ico"));
if (acceptance || offline || accountPilot) {
  const module = await readFile(fromSource("app/release-mode.mjs"), "utf8");
  await writeFile(fromBuild("app/release-mode.mjs"), module.replace("acceptanceNamespace = null", `acceptanceNamespace = ${JSON.stringify(acceptance)}`)
    .replace("offlineEnabled = false", `offlineEnabled = ${offline}`)
    .replace("accountPilot = false", `accountPilot = ${accountPilot}`)
    .replace('feedbackEmail = ""', `feedbackEmail = ${JSON.stringify(accountPilot ? "feedback@culipassia.com" : "")}`));
}
if (accountPilot) {
  await writeFile(fromBuild("_headers"), "/*\n  Content-Security-Policy: frame-ancestors 'none'\n  X-Content-Type-Options: nosniff\n  X-Robots-Tag: noindex, nofollow, noarchive\n\n/\n  Cache-Control: no-store\n\n/index.html\n  Cache-Control: no-store\n\n/*.mjs\n  Cache-Control: no-cache\n\n/*.css\n  Cache-Control: no-cache\n\n/manifest.webmanifest\n  Cache-Control: no-cache\n\n/version.json\n  Cache-Control: no-store\n\n/offline-worker.js\n  Cache-Control: no-cache\n");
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
const versionPaths = (await readdir(pending, { recursive: true }))
  .map((path) => path.replaceAll("\\", "/"))
  .filter((path) => /\.(?:html|mjs|css|json|webmanifest|png|svg|webp|geojson|ico)$/.test(path))
  .filter((path) => path !== "version.json" && path !== "offline-worker.js")
  .sort();
const versionHashes = await Promise.all(versionPaths.map(async (path) => createHash("sha256").update(path)
  .update(await readFile(fromBuild(path))).digest("hex")));
const worker = offline ? await readFile(fromSource("scripts/offline-worker.js"), "utf8") : "";
const build = createHash("sha256").update(worker).update(versionHashes.join(""))
  .update(accountPilot || process.env.FOOD_PASSPORT_ADMIN_PREVIEW === "1"
    ? process.env.FOOD_PASSPORT_RESTRICTED_RUNTIME_HASH || "" : "")
  .digest("hex").slice(0, 20);
let home = await readFile(fromBuild("index.html"), "utf8");
home = home.replace('content="build-placeholder"', `content="${build}"`)
  .replace('src="./app/boot.mjs"', `src="./app/boot.mjs?v=${build}"`)
  .replace('href="./app/explore.css"', `href="./app/explore.css?v=${build}"`)
  .replace('href="./app/shell.css"', `href="./app/shell.css?v=${build}"`)
  .replace('href="./app/passport/reader.css"', `href="./app/passport/reader.css?v=${build}"`);
await writeFile(fromBuild("index.html"), home);
await writeFile(fromBuild("version.json"), JSON.stringify({
  build,
  manifestVersion: manifest.manifestVersion
}, null, 2) + "\n");
if (offline) {
  const paths = (await readdir(pending, { recursive: true })).map((path) => path.replaceAll("\\", "/"))
    .filter((path) => /^(?:app\/|data\/).+\.(?:json|mjs|css)$/.test(path) ||
      /^assets\/passports\/.+\.(?:png|svg|webp)$/.test(path) ||
      /^assets\/brand\/v1\.0\/(?:01_Standard_Logo|03_Web_Favicon|04_App_PWA)\/.+\.(?:png|svg|ico)$/.test(path))
    .filter((path) => !/(^|\/)(?:api|auth|private|backups|staging|profile)(?:\/|$)/.test(path))
    .concat(...(accountPilot ? [] : ["index.html"]), "manifest.webmanifest", "favicon.ico",
      "assets/maps/country-ownership.png", "assets/maps/ne-50m-admin0.geojson").sort();
  await writeFile(fromBuild("offline-worker.js"), worker.replace("/* offline-files */ []", () => JSON.stringify(paths))
    .replace("/* noindex */ false", String(accountPilot))
    .replace("offline-build-version", build));
}
await rm(output, { recursive: true, force: true });
await rename(pending, output);
