Attempting to perform the InitializeDefaultDrives operation on the 'FileSystem' provider failed.
import { readFile, writeFile } from "node:fs/promises";

const read = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const write = (path, value) => writeFile(new URL(path, import.meta.url), JSON.stringify(value, null, 2) + "\n", "utf8");

// Shared taxonomy and city catalogs are the sources of truth. The root files
// remain generated compatibility artifacts for the V0.1 site and existing CI.
const [manifest, geography, cuisines] = await Promise.all([
  read("../data/manifest.json"),
  read("../data/global/geography.json"),
  read("../data/global/cuisines.json")
]);
const city = manifest.cities.find((item) => item.id === "tokyo" && item.status === "open");
if (!city?.catalogUrl) throw new Error("Tokyo open catalog is missing from data/manifest.json");
const catalog = await read(`../data/${city.catalogUrl}`);
if (catalog.cityId !== city.id || !Array.isArray(catalog.cuisineGroups)) throw new Error("Tokyo catalog does not match the manifest");
const data = structuredClone(catalog.cuisineGroups);
const taxonomy = {
  version: manifest.taxonomyVersion,
  culturalRegions: geography.culturalRegions,
  countries: geography.countries,
  cuisineRegions: cuisines.cuisineRegions,
  dishes: cuisines.dishes,
  regionPolicy: geography.regionPolicy
};
const regionNames = new Map((taxonomy.culturalRegions || []).map((region) => [region.id, region.name]));
const countries = new Map((taxonomy.countries || []).map((country) => [country.id, country]));
for (const group of data) {
  const primaryCountryId = group.country_id || group.cuisine_country_ids?.[0] || null;
  const primaryCountry = countries.get(primaryCountryId);
  const geographyIds = [...new Set([group.country_id, ...(group.cuisine_country_ids || [])].filter(Boolean))];
  group.product_region_id = group.region_id || primaryCountry?.primaryRegionId || null;
  group.product_continent = primaryCountry?.productContinent || group.continent;
  group.geographic_affiliations = geographyIds.map((id) => {
    const country = countries.get(id);
    if (!country?.m49) return null;
    return { country_id: id, m49_code: country.m49.m49Code, iso_alpha2: country.m49.isoAlpha2Code, iso_alpha3: country.m49.isoAlpha3Code, region_code: country.m49.regionCode, region_name: country.m49.regionName, subregion_code: country.m49.subregionCode, subregion_name: country.m49.subregionName };
  }).filter(Boolean);
  group.culture_tags = [...new Set(geographyIds.flatMap((id) => countries.get(id)?.culturalTags || []))];
  group.region_name = regionNames.get(group.product_region_id) || "待核查";
}
await Promise.all([
  write("../restaurants.json", data),
  write("../taxonomy.json", taxonomy),
  writeFile(new URL("../data.js", import.meta.url), "const D=" + JSON.stringify(data) + ";const T=" + JSON.stringify(taxonomy) + ";", "utf8")
]);
console.log(`Generated compatibility artifacts from ${city.catalogUrl} (${catalog.dataVersion}).`);

