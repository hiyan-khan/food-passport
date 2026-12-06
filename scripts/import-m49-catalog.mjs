Attempting to perform the InitializeDefaultDrives operation on the 'FileSystem' provider failed.
import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const source = JSON.parse(await readFile(new URL("m49-catalog-source.json", import.meta.url), "utf8"));
const taxonomy = JSON.parse(await readFile(new URL("taxonomy.json", root), "utf8"));
const sourceUrl = "https://unstats.un.org/unsd/methodology/m49/overview/";
const geographicContinents = { "002": "非洲", "019": "美洲", "142": "亚洲", "150": "欧洲", "009": "大洋洲" };
const defaultProductRegion = {
  "015": "北非", "014": "东非", "017": "中非", "018": "南部非洲", "011": "西非",
  "021": "北美", "013": "中美洲", "029": "加勒比", "005": "南美",
  "030": "东亚", "035": "东南亚", "034": "南亚", "143": "中亚", "145": "中东",
  "151": "东欧", "154": "北欧", "039": "南欧", "155": "西欧",
  "053": "澳新", "054": "美拉尼西亚", "057": "密克罗尼西亚", "061": "波利尼西亚",
};
const explicitProductRegion = {
  AM: "高加索", AZ: "高加索", GE: "高加索", IR: "中东", MX: "中美洲",
  CH: "中欧", CZ: "中欧", DE: "中欧", HU: "中欧", LI: "中欧", LU: "中欧", PL: "中欧", SK: "中欧",
  AL: "巴尔干", BA: "巴尔干", BG: "巴尔干", HR: "巴尔干", ME: "巴尔干", MK: "巴尔干", RO: "巴尔干", RS: "巴尔干", SI: "巴尔干",
};
const regionById = new Map(taxonomy.culturalRegions.map((region) => [region.id, region]));
const countriesByIso = new Map(taxonomy.countries.map((country) => [String(country.id).toUpperCase(), country]));

if (source.length !== 248 || new Set(source.map((row) => row.m49)).size !== source.length) {
  throw new Error("The imported M49 catalog must contain 248 unique current country/area codes.");
}

for (const row of source) {
  let country = countriesByIso.get(row.alpha2);
  const mappingCode = row.intermediateCode || row.subregionCode;
  const hasExplicitProductRegion = Boolean(explicitProductRegion[row.alpha2]);
  const primaryRegionId = explicitProductRegion[row.alpha2] || defaultProductRegion[mappingCode] || null;
  if (!country) {
    country = {
      id: row.alpha2.toLowerCase(),
      name: row.name,
      continent: geographicContinents[row.regionCode] || "待核查",
      regionId: primaryRegionId,
      primaryRegionId,
      productContinent: regionById.get(primaryRegionId)?.parentContinent || null,
      culturalTags: primaryRegionId ? [primaryRegionId] : [],
      classificationStatus: primaryRegionId ? (hasExplicitProductRegion ? "curated-region-needs-cuisine-review" : "m49-default-needs-cuisine-review") : "not_applicable",
      mappingBasis: primaryRegionId
        ? (hasExplicitProductRegion ? "Explicit product-region placement; country-level cuisine needs review" : "M49 subregion default; culinary culture needs review before restaurant records are added")
        : "M49 does not assign a culinary region to this area",
      aliases: [],
    };
    taxonomy.countries.push(country);
    countriesByIso.set(row.alpha2, country);
  }
  country.isoAlpha2Code = row.alpha2;
  country.isoAlpha3Code = row.alpha3;
  country.m49Code = row.m49;
  country.m49 = {
    globalCode: "001",
    globalName: "World",
    regionCode: row.regionCode || null,
    regionName: row.regionName || null,
    subregionCode: row.subregionCode || null,
    subregionName: row.subregionName || null,
    intermediateRegionCode: row.intermediateCode || null,
    intermediateRegionName: row.intermediateName || null,
    m49Code: row.m49,
    isoAlpha2Code: row.alpha2,
    isoAlpha3Code: row.alpha3,
    source: sourceUrl,
  };
  if (["m49-default-needs-cuisine-review", "curated-region-needs-cuisine-review", "not_applicable"].includes(country.classificationStatus)) {
    country.regionId = primaryRegionId;
    country.primaryRegionId = primaryRegionId;
    country.productContinent = regionById.get(primaryRegionId)?.parentContinent || null;
    country.culturalTags = primaryRegionId ? [primaryRegionId] : [];
    country.classificationStatus = primaryRegionId ? (hasExplicitProductRegion ? "curated-region-needs-cuisine-review" : "m49-default-needs-cuisine-review") : "not_applicable";
    country.mappingBasis = primaryRegionId
      ? (hasExplicitProductRegion ? "Explicit product-region placement; country-level cuisine needs review" : "M49 subregion default; culinary culture needs review before restaurant records are added")
      : "M49 does not assign a culinary region to this area";
  }
  country.primaryRegionId ??= country.regionId || null;
  country.productContinent ??= regionById.get(country.primaryRegionId)?.parentContinent || null;
  country.culturalTags ??= country.primaryRegionId ? [country.primaryRegionId] : [];
  country.classificationStatus ??= country.primaryRegionId ? "existing-curated-assignment" : "needs_review";
  country.mappingBasis ??= "Existing project cultural taxonomy mapping";
}

taxonomy.countries.sort((a, b) => String(a.m49Code).localeCompare(String(b.m49Code)));
taxonomy.regionPolicy.countryCatalogScope = "Complete current UN M49 country/area list (248 entries). M49 geography is separate from Food Passport's primary culinary region. Fallback culinary placements derived from M49 subregions are marked for culinary review.";
taxonomy.regionPolicy.countryCatalogSource = sourceUrl;
taxonomy.regionPolicy.countryCatalogUpdated = "2026-12-06";
taxonomy.regionPolicy.mappingPolicy = "Restaurant records use an explicit primaryRegionId and optional culturalTags. M49 region fields only describe geographic/statistical affiliation. M49-derived fallback assignments use intermediate regions where available and must be culturally reviewed before being presented as verified cuisine origins.";

await writeFile(new URL("taxonomy.json", root), JSON.stringify(taxonomy, null, 2) + "\n", "utf8");
console.log(`Imported ${source.length} UN M49 areas; taxonomy contains ${taxonomy.countries.length} country/area entries.`);

