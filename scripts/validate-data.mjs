import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
import { validateAbout, validateArchivedCountryStamps, validateCityCatalog, validateGlobalTaxonomy, validateManifest } from "../app/catalog/validation.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = async (path) => JSON.parse(await readFile(resolve(root, path), "utf8"));
const manifest = await read("data/manifest.json");
const geography = await read("data/global/geography.json");
const cuisines = await read("data/global/cuisines.json");
const manifestResult = validateManifest(manifest);
const errors = [...manifestResult.errors];
errors.push(...validateGlobalTaxonomy(geography, cuisines).errors);
let archivedStampManifest = null;
try {
  archivedStampManifest = await read("assets/passports/stamps/archive/countries/manifest.json");
} catch (error) {
  errors.push(`archived country stamp manifest load failed (${error.message})`);
}
if (archivedStampManifest) {
  const archivedStampResult = await validateArchivedCountryStamps(archivedStampManifest, {
    readResource: (resource) => readFile(resolve(root, resource))
  });
  errors.push(...archivedStampResult.errors);
}
if (!validateAbout(await read(`data/${manifest.global.aboutUrl}`))) errors.push("Incomplete trilingual About content");
for (const city of manifest.cities || []) {
  if (city.status !== "open" || !city.catalogUrl) continue;
  try {
    const catalog = await read(`data/${city.catalogUrl}`);
    const result = validateCityCatalog(catalog, { expectedCityId: city.id, expectedVersion: city.dataVersion, countries: geography.countries, culturalRegions: geography.culturalRegions, geographicRegions: geography.geographicRegions, cuisineRegions: cuisines.cuisineRegions });
    errors.push(...result.errors.map((error) => `${city.id}: ${error}`));
    console.log(`${city.id}: ${result.uniqueRestaurantCount} unique stable IDs / ${result.restaurantCount} records`);
  } catch (error) {
    errors.push(`${city.id}: catalog load failed (${error.message})`);
  }
}
if (errors.length) {
  for (const error of errors) console.error(`ERROR: ${error}`);
  process.exitCode = 1;
} else {
  console.log(`Valid manifest, ${geography.countries.length} active countries (${geography.archivedCountries.length} archived), ${cuisines.cuisineRegions.length} local cuisine nodes.`);
}
