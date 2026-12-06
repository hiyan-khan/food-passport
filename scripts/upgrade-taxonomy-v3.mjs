import { readFile, writeFile } from "node:fs/promises";

const path = new URL("../taxonomy.json", import.meta.url);
const taxonomy = JSON.parse(await readFile(path, "utf8"));
const restaurantsPath = new URL("../restaurants.json", import.meta.url);
const restaurantGroups = JSON.parse(await readFile(restaurantsPath, "utf8"));

const regionRows = [
  ["东亚", "亚洲", 0], ["东南亚", "亚洲", 1], ["南亚", "亚洲", 2], ["中亚", "亚洲", 3], ["中东", "亚洲", 4], ["高加索", "亚洲", 5],
  ["东欧", "欧洲", 6], ["西欧", "欧洲", 7], ["中欧", "欧洲", 8], ["北欧", "欧洲", 9], ["南欧", "欧洲", 10], ["巴尔干", "欧洲", 11],
  ["北美", "北美洲", 12], ["中美洲", "北美洲", 13], ["加勒比", "北美洲", 14], ["南美", "南美洲", 15],
  ["北非", "非洲", 16], ["东非", "非洲", 17], ["西非", "非洲", 18], ["中非", "非洲", 19], ["南部非洲", "非洲", 20],
  ["澳新", "大洋洲", 21], ["美拉尼西亚", "大洋洲", 22], ["密克罗尼西亚", "大洋洲", 23], ["波利尼西亚", "大洋洲", 24],
];
const parentByRegion = new Map(regionRows.map(([name, parentContinent]) => [name, parentContinent]));
taxonomy.culturalRegions = regionRows.map(([id, parentContinent, order]) => ({ id, name: id, parentContinent, order }));

// UN M49 region/sub-region codes. Product culture classification remains an independent field.
const countryMap = {
  au:["大洋洲","澳新","009","053","Australia and New Zealand"], at:["欧洲","中欧","150","155","Western Europe"], bd:["亚洲","南亚","142","034","Southern Asia"],
  br:["南美洲","南美","019","005","South America"], bt:["亚洲","南亚","142","034","Southern Asia"], cn:["亚洲","东亚","142","030","Eastern Asia"],
  de:["欧洲","中欧","150","155","Western Europe"], eg:["非洲","北非","002","015","Northern Africa"], es:["欧洲","南欧","150","039","Southern Europe"],
  et:["非洲","东非","002","014","Eastern Africa"], fr:["欧洲","西欧","150","155","Western Europe"], ge:["亚洲","高加索","142","145","Western Asia"],
  gr:["欧洲","巴尔干","150","039","Southern Europe"], hr:["欧洲","巴尔干","150","039","Southern Europe"], hu:["欧洲","中欧","150","151","Eastern Europe"],
  id:["亚洲","东南亚","142","035","South-eastern Asia"], in:["亚洲","南亚","142","034","Southern Asia"], ir:["亚洲","中东","142","034","Southern Asia"],
  it:["欧洲","南欧","150","039","Southern Europe"], jm:["北美洲","加勒比","019","029","Caribbean"], jo:["亚洲","中东","142","145","Western Asia"],
  jp:["亚洲","东亚","142","030","Eastern Asia"], kh:["亚洲","东南亚","142","035","South-eastern Asia"], kr:["亚洲","东亚","142","030","Eastern Asia"],
  lb:["亚洲","中东","142","145","Western Asia"], lk:["亚洲","南亚","142","034","Southern Asia"], ma:["非洲","北非","002","015","Northern Africa"],
  mm:["亚洲","东南亚","142","035","South-eastern Asia"], mn:["亚洲","东亚","142","030","Eastern Asia"], mx:["北美洲","中美洲","019","013","Central America"],
  ng:["非洲","西非","002","011","Western Africa"], np:["亚洲","南亚","142","034","Southern Asia"], pe:["南美洲","南美","019","005","South America"],
  pl:["欧洲","中欧","150","151","Eastern Europe"], pt:["欧洲","南欧","150","039","Southern Europe"], ru:["欧洲","东欧","150","151","Eastern Europe"],
  se:["欧洲","北欧","150","154","Northern Europe"], sg:["亚洲","东南亚","142","035","South-eastern Asia"], sy:["亚洲","中东","142","145","Western Asia"],
  th:["亚洲","东南亚","142","035","South-eastern Asia"], tr:["亚洲","中东","142","145","Western Asia"], ua:["欧洲","东欧","150","151","Eastern Europe"],
  us:["北美洲","北美","019","021","Northern America"], uz:["亚洲","中亚","142","143","Central Asia"], vn:["亚洲","东南亚","142","035","South-eastern Asia"],
};
for (const country of taxonomy.countries) {
  const row = countryMap[country.id];
  if (!row) throw new Error(`Missing v3 mapping for country ${country.id}`);
  const [productContinent, regionId, m49RegionCode, m49SubregionCode, m49SubregionName] = row;
  country.continent = productContinent;
  country.regionId = regionId;
  country.productContinent = productContinent;
  country.primaryRegionId = regionId;
  country.culturalTags = [regionId];
  if (country.id === "gr" || country.id === "hr") country.culturalTags.push("南欧");
  country.m49 = {
    regionCode: m49RegionCode,
    regionName: ({ "002": "Africa", "009": "Oceania", "019": "Americas", "142": "Asia", "150": "Europe" })[m49RegionCode],
    subregionCode: m49SubregionCode,
    subregionName: m49SubregionName,
    source: "https://unstats.un.org/unsd/methodology/m49/overview/",
  };
}
taxonomy.version = 3;
taxonomy.regionPolicy = {
  description: "Product cuisine regions are cultural navigation categories, not UN statistical divisions. M49 values are stored separately and follow the UN Statistics Division.",
  m49Source: "https://unstats.un.org/unsd/methodology/m49/overview/",
  activeRestaurantCountryIds: taxonomy.countries.map((country) => country.id),
  countryCatalogScope: "Current restaurant countries only; add further country/area rows from the cited M49 source before treating the country catalog as globally complete.",
};

// Resolve the shared-directory aliases without changing store counts or restaurant IDs.
for (const country of taxonomy.countries) if (country.id === "lb") country.culturalTags = ["中东"];
for (const cuisine of taxonomy.cuisineRegions) cuisine.countryId ||= "";

const countryByName = new Map(taxonomy.countries.flatMap((country) => [country.name, ...(country.aliases || [])].map((name) => [name, country])));
for (const group of restaurantGroups) {
  const country = taxonomy.countries.find((row) => row.id === group.country_id) || countryByName.get(group.country);
  if (!country) throw new Error(`Missing country taxonomy for restaurant group ${group.country}`);
  group.country_id = country.id;
  group.continent = country.productContinent;
  group.region_id = country.primaryRegionId;
}

await writeFile(path, `${JSON.stringify(taxonomy, null, 2)}\n`, "utf8");
await writeFile(restaurantsPath, `${JSON.stringify(restaurantGroups, null, 2)}\n`, "utf8");
console.log(JSON.stringify({ version: taxonomy.version, culturalRegions: taxonomy.culturalRegions.length, countries: taxonomy.countries.length, restaurantCountries: Object.keys(countryMap).length, restaurantGroups: restaurantGroups.length }));

