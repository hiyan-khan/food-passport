import { cp, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { validateCityCatalog, validateManifest } from "../app/catalog/validation.mjs";
import { isPublicRestaurant } from "../app/catalog/eligibility.mjs";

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
const validation = validateManifest(manifest);
if (!validation.valid) throw new Error(validation.errors.join("; "));

const publishedFields = [
  "id", "name", "name_original", "name_localized", "branch_name", "brand_id", "brand_name", "brand_name_localized",
  "city", "prefecture_id", "prefectureId", "municipality", "area", "address", "address_localized", "station_names", "venue_services",
  "country_id", "cuisine_area_id", "cuisine_country_ids", "cuisine_region_ids", "cuisine_region_status",
  "passport_award_country_id", "passport_award_cuisine_region_ids", "description_localized", "dish", "verified_menu_items",
  "min", "max", "collected_on", "lat", "lon", "price_source", "hours", "closed_days", "seat_count", "english_menu",
  "halal_status", "halal_scope", "halal_source_url", "halal_checked_on", "vegetarian_status", "vegetarian_scope",
  "vegetarian_source_url", "vegetarian_checked_on", "source", "official_source", "source_links", "operating_status",
  "operating_status_sources", "operating_status_checked", "release_status", "map_url", "memorial"
];

await rm(pending, { recursive: true, force: true });
await mkdir(pending, { recursive: true });
for (const path of ["index.html", "manifest.webmanifest", "app/", "assets/"]) {
  await cp(fromSource(path), fromBuild(path), { recursive: true });
}
await writeFile(fromBuild(".nojekyll"), "");
await mkdir(fromBuild("data/global/"), { recursive: true });
await write("data/" + manifest.global.geographyUrl, geography);
await write("data/" + manifest.global.cuisinesUrl, cuisines);
for (const city of manifest.cities.filter((item) => item.status === "open")) {
  const catalog = await read(`data/${city.catalogUrl}`);
  const result = validateCityCatalog(catalog, {
    expectedCityId: city.id, expectedVersion: city.dataVersion,
    countries: geography.countries, culturalRegions: geography.culturalRegions, cuisineRegions: cuisines.cuisineRegions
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
await rm(output, { recursive: true, force: true });
await rename(pending, output);
