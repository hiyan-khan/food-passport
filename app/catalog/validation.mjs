import { validateAttributes } from "./attributes.mjs";
import { ARCHIVED_COUNTRY_IDS, ARCHIVED_COUNTRY_SUCCESSORS, isArchivedCountryId } from "./archive.mjs";
const SUPPORTED_STATUS = new Set(["confirmed_open", "relocated", "unknown", "permanently_closed"]);
const WEB_PROTOCOLS = new Set(["https:", "http:"]);
const HTTPS = /^https:\/\//;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (value) => typeof value === "string" && DATE_PATTERN.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const nonEmptyText = (value) => typeof value === "string" && value.trim().length > 0;
const LOCALES = ["zh-CN", "ja-JP", "en-US"];

export function validAddressCoordinates(row) {
  const provenance = row.coordinate_provenance;
  if (row.lat == null && row.lon == null && provenance == null) return true;
  const date = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  if (!Number.isFinite(row.lat) || !Number.isFinite(row.lon) || Math.abs(row.lat) > 90 ||
      Math.abs(row.lon) > 180 || (row.lat === 0 && row.lon === 0)) return false;
  if (!provenance || typeof row.address !== "string" || provenance.catalog_address !== row.address ||
      typeof provenance.matched_address !== "string" || !provenance.matched_address.trim() || !date(provenance.acquired_on)) return false;
  if (provenance.source === "jageocoder-gsi-frontage") {
    return provenance.license === "Jageocoder-secondary-use" && provenance.license_url === "https://jageocoder.info-proto.com/license" &&
      provenance.datum === "JGD2024" && provenance.match_level === "complete_address" && provenance.coordinate_level === "frontage_reference" &&
      provenance.map_scale === 2500 && /^http:\/\/gi\.gsi\.go\.jp\/jusho\/\d{5}\/.+\/.+\/.+$/.test(provenance.source_record_id || "") &&
      provenance.source_url === `https://saigai.gsi.go.jp/jusho/download/data/${provenance.source_record_id?.split("/")[4]}.zip`;
  }
  if (provenance.source === "overture-maps-places") {
    const licenses = { meta: "CDLA-Permissive-2.0", Foursquare: "Apache-2.0" };
    return Object.hasOwn(licenses, provenance.provider) && licenses[provenance.provider] === provenance.license && provenance.license_url === "https://docs.overturemaps.org/attribution/" &&
      provenance.datum === "OGC:CRS84" && provenance.match_level === "venue_address" && provenance.coordinate_level === "venue_point" &&
      /^\d{4}-\d{2}-\d{2}\.\d+$/.test(provenance.source_release || "") && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(provenance.source_record_id || "") &&
      provenance.source_url?.startsWith(`https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/release/${provenance.source_release}/theme=places/type=place/`) && provenance.source_url.endsWith(".parquet");
  }
  if (!provenance || typeof row.address !== "string" || provenance.source !== "digital-agency-address-base-registry" ||
      provenance.license !== "PDL1.0" || provenance.license_url !== "https://www.digital.go.jp/policies/base_registry_address_tos" ||
      provenance.datum !== "EPSG:6668" || provenance.match_level !== "residential_detail" ||
      provenance.coordinate_level !== "residential_detail" || provenance.catalog_address !== row.address ||
      typeof provenance.matched_address !== "string" || !provenance.matched_address.trim() ||
      typeof provenance.residential_record_id !== "string" || !/^\d{6}\|\d+\|\d+\|\d+\|\d*$/.test(provenance.residential_record_id) ||
      !date(provenance.acquired_on) || !date(provenance.source_modified_on) || !date(provenance.maintained_on)) return false;
  const matchedInput = row.address.normalize("NFKC").replace(/[‐‑‒–—−ー－]/g, "-").trim().split(/\s+/)[0];
  if (matchedInput !== provenance.matched_address) return false;
  const pref = provenance.residential_record_id.slice(0, 2);
  return provenance.source_url === `https://data.address-br.digital.go.jp/mt_rsdtdsp_rsdt_pos/pref/mt_rsdtdsp_rsdt_pos_pref${pref}.csv.zip` &&
    provenance.address_master_url === `https://data.address-br.digital.go.jp/mt_rsdtdsp_rsdt/pref/mt_rsdtdsp_rsdt_pref${pref}.csv.zip`;
}

export function validateAbout(about) {
  if (!about?.version || !["draft", "alpha-approved"].includes(about.status)) return false;
  const text = (value) => typeof value === "string" && Boolean(value.trim());
  const paragraphs = (section) => text(section?.title) && Array.isArray(section.paragraphs) &&
    section.paragraphs.length > 0 && section.paragraphs.every(text);
  const keys = ["repository", "issues", "mapTerms", "githubPrivacy", "codeLicense"];
  if (about.links?.abrSource || about.links?.abrTerms) keys.push("abrSource", "abrTerms");
  if (about.links?.jageocoderTerms || about.links?.overtureTerms) keys.push("jageocoderTerms", "overtureTerms");
  return (!about.links?.coordinateLicenses || about.links.coordinateLicenses === "./assets/licenses/coordinate-sources.html") && keys.every((key) => /^https:\/\//.test(about.links?.[key] || "")) &&
    ["zh-CN", "ja-JP", "en-US"].every((locale) => {
      const copy = about.locales?.[locale];
      return text(copy?.draftNotice) && Array.isArray(copy.sections) && copy.sections.length === 5 &&
        copy.sections.every(paragraphs) && paragraphs(copy.contact) && keys.every((key) => text(copy.linkLabels?.[key]));
    });
}

export function validateManifest(manifest) {
  const errors = [];
  if (manifest?.schemaVersion !== "1.0.0") errors.push("manifest schemaVersion must be 1.0.0");
  if (!manifest?.global?.geographyUrl || !manifest?.global?.cuisinesUrl) errors.push("manifest must reference shared geography and cuisine resources");
  if (!Array.isArray(manifest?.cities) || !manifest.cities.length) errors.push("manifest must list cities");
  const ids = new Set();
  for (const city of manifest?.cities || []) {
    if (!city.id || ids.has(city.id)) errors.push("city IDs must be present and unique");
    ids.add(city.id);
    for (const locale of ["zh-CN", "ja-JP", "en-US"]) {
      if (!city.names?.[locale]) errors.push(`city ${city.id || "(missing id)"} is missing ${locale} name`);
    }
    if (!["open", "unavailable"].includes(city.status)) errors.push(`city ${city.id} has unsupported status`);
    if (city.status === "open" && !city.catalogUrl) errors.push(`open city ${city.id} must have a catalogUrl`);
    if (city.status === "unavailable" && city.catalogUrl) errors.push(`unavailable city ${city.id} must not publish a catalogUrl`);
  }
  return { valid: errors.length === 0, errors };
}

export function validateCityCatalog(catalog, { expectedCityId, expectedVersion, countries = [], culturalRegions = [], cuisineRegions = [], geographicRegions = [] } = {}) {
  const errors = [];
  const rows = Array.isArray(catalog?.restaurants) ? catalog.restaurants : [];
  if (catalog?.schemaVersion !== "2.0.0") errors.push("catalog schemaVersion must be 2.0.0");
  if (!catalog?.cityId || catalog.cityId !== expectedCityId) errors.push(`catalog cityId must be ${expectedCityId}`);
  if (!catalog?.dataVersion || (expectedVersion && catalog.dataVersion !== expectedVersion)) errors.push("catalog dataVersion must match the manifest");
  if (!Array.isArray(catalog?.restaurants)) errors.push("catalog must contain a restaurants array");
  const countryIds = new Set(countries.map((x) => x.id));
  const areaIds = new Set(culturalRegions.map((region) => region.id));
  const geographicIds = new Set(geographicRegions.map(region => region.id));
  const cuisineIds = new Map(cuisineRegions.map((x) => [x.id, x.countryId]));
  const ids = new Set();
  const legacyKeys = new Set();
  for (const row of rows) {
    const id = row.id;
    errors.push(...validateAttributes(row).map(error => `${id}: ${error}`));
    if (typeof id !== "string" || !id.trim() || ids.has(id)) errors.push(`missing or duplicate stable restaurant id: ${id}`);
    ids.add(id);
    if (row.legacy_favorite_key) {
      if (typeof row.legacy_favorite_key !== "string" || legacyKeys.has(row.legacy_favorite_key)) errors.push(`invalid or duplicate legacy favorite key on ${id}`);
      legacyKeys.add(row.legacy_favorite_key);
    }
    if (!row.name || typeof row.name !== "string") errors.push(`restaurant ${id} is missing name`);
    if (row.address !== undefined && typeof row.address !== "string") errors.push(`restaurant ${id} has an invalid address`);
    if (!validAddressCoordinates(row)) errors.push(`invalid address coordinate provenance on ${id}`);
    if (!SUPPORTED_STATUS.has(row.operating_status)) errors.push(`unsupported operating status on ${id}`);
    if (row.release_status && !["verified", "held", "memorial"].includes(row.release_status)) errors.push(`unsupported release status on ${id}`);
    const associations = [row.country_id, ...(row.cuisine_country_ids || [])].filter(Boolean);
    if (row.geographic_region_ids !== undefined && (!Array.isArray(row.geographic_region_ids) ||
        row.geographic_region_ids.some(id => !geographicIds.has(id)))) errors.push(`invalid geographic region on ${id}`);
    if ((!row.country_id && !row.cuisine_area_id) || (row.cuisine_area_id && !areaIds.has(row.cuisine_area_id))) errors.push(`missing or unknown cuisine origin on ${id}`);
    for (const countryId of associations) {
      if (isArchivedCountryId(countryId) || countryId === "tw") errors.push(`inactive restaurant country id: ${countryId}`);
      else if (!countryIds.has(countryId)) errors.push(`unknown restaurant country id: ${countryId}`);
    }
    for (const localId of row.cuisine_region_ids || []) if (!associations.includes(cuisineIds.get(localId))) errors.push(`invalid cuisine-region id for ${id}: ${localId}`);
    const links = [...(row.source_links || []), ...(row.operating_status_sources || []), row.official_source, row.source, row.map_url].filter(Boolean);
    for (const href of links) {
      try { if (!WEB_PROTOCOLS.has(new URL(href).protocol)) errors.push(`unsupported source protocol on ${id}`); }
      catch { errors.push(`invalid source URL on ${id}`); }
    }
    if (row.release_status === "verified" && (!row.address?.trim() || !row.map_url ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.operating_status_checked || "") ||
        !row.operating_status_sources?.length ||
        !["zh-CN", "ja-JP", "en-US"].every((locale) => row.description_localized?.[locale]?.trim()))) {
      errors.push(`incomplete publication evidence on ${id}`);
    }
  }
  if (catalog?.publishedRecordCount !== undefined && catalog.publishedRecordCount !== rows.length) errors.push("publishedRecordCount does not match restaurants");
  return { valid: errors.length === 0, errors, restaurantCount: rows.length, uniqueRestaurantCount: ids.size };
}

function validAnchor(anchor) {
  return Number.isFinite(anchor?.lat) && Number.isFinite(anchor?.lon) &&
    Math.abs(anchor.lat) <= 90 && Math.abs(anchor.lon) <= 180 && !(anchor.lat === 0 && anchor.lon === 0);
}

const CHINA_L4_REQUIRED = Object.freeze([
  {
    id: "cn.hong-kong",
    geographyNames: { "zh-CN": "香港", "ja-JP": "香港", "en-US": "Hong Kong" },
    culinaryNames: { "zh-CN": "香港料理", "ja-JP": "香港料理", "en-US": "Hong Kong Cuisine" },
    anchor: { lat: 22.27, lon: 114.17, cityId: 2089 },
    sourceUrl: "https://www.discoverhongkong.com/eng/food-and-drink.html"
  },
  {
    id: "cn.macao",
    geographyNames: { "zh-CN": "澳门", "ja-JP": "マカオ", "en-US": "Macao" },
    culinaryNames: { "zh-CN": "澳门料理", "ja-JP": "マカオ料理", "en-US": "Macanese Cuisine" },
    anchor: { lat: 22.2, lon: 113.55, cityId: 2240 },
    sourceUrl: "https://www.macaotourism.gov.mo/en/dining/taste-of-macao/local-food"
  },
  {
    id: "cn.taiwan",
    geographyNames: { "zh-CN": "台湾", "ja-JP": "台湾", "en-US": "Taiwan" },
    culinaryNames: { "zh-CN": "台湾料理", "ja-JP": "台湾料理", "en-US": "Taiwanese Cuisine" },
    anchor: { lat: 25.08, lon: 121.52, cityId: 2375 },
    sourceUrl: "https://eng.taiwan.net.tw/m1.aspx?sNo=0002026"
  }
]);

export function validateGlobalTaxonomy(geography, cuisines) {
  const errors = [];
  if (geography?.schemaVersion !== "1.0.0") errors.push("geography schemaVersion must be 1.0.0");
  if (cuisines?.schemaVersion !== "1.0.0") errors.push("cuisines schemaVersion must be 1.0.0");
  for (const key of ["culturalRegions", "countries", "archivedCountries", "geographicRegions", "geographicCountryMappings", "archivedGeographicCountryMappings"]) {
    if (!Array.isArray(geography?.[key])) errors.push(`geography ${key} must be an array`);
  }
  const culturalRegions = Array.isArray(geography?.culturalRegions) ? geography.culturalRegions : [];
  const countries = Array.isArray(geography?.countries) ? geography.countries : [];
  const archivedCountries = Array.isArray(geography?.archivedCountries) ? geography.archivedCountries : [];
  const geographicRegions = Array.isArray(geography?.geographicRegions) ? geography.geographicRegions : [];
  const mappings = Array.isArray(geography?.geographicCountryMappings) ? geography.geographicCountryMappings : [];
  const archivedMappings = Array.isArray(geography?.archivedGeographicCountryMappings) ? geography.archivedGeographicCountryMappings : [];
  const continentIds = geography?.continentIds && typeof geography.continentIds === "object" ? geography.continentIds : {};

  const culturalIds = new Set(culturalRegions.map((region) => region?.id));
  if (culturalIds.size !== culturalRegions.length || culturalIds.has(undefined)) errors.push("culturalRegions IDs must be present and unique");
  const geographicIds = new Set(geographicRegions.map((region) => region?.id));
  if (geographicIds.size !== geographicRegions.length || geographicIds.has(undefined)) errors.push("geographicRegions IDs must be present and unique");
  for (const region of geographicRegions) {
    if (!Object.hasOwn(continentIds, region?.continentId) && !Object.values(continentIds).includes(region?.continentId)) {
      errors.push(`geographic region ${region?.id} has unknown continentId`);
    }
  }

  // Active and archived country catalogs must be complete, disjoint and retain
  // the full UN M49 roster (248 original entries: 246 active + 2 archived).
  if (archivedCountries.length !== ARCHIVED_COUNTRY_IDS.length ||
      archivedCountries.map((country) => country?.id).sort().join(",") !== [...ARCHIVED_COUNTRY_IDS].sort().join(",")) {
    errors.push(`archivedCountries must contain exactly ${ARCHIVED_COUNTRY_IDS.join(", ")}`);
  }
  if (countries.length + archivedCountries.length !== 248) {
    errors.push(`active plus archived country catalog must retain 248 UN M49 entries (got ${countries.length + archivedCountries.length})`);
  }
  const allCountries = [...countries, ...archivedCountries];
  const countryIds = new Set(), iso2 = new Set(), iso3 = new Set(), m49Codes = new Set();
  for (const country of allCountries) {
    if (!/^[a-z]{2}$/.test(country?.id || "")) errors.push(`invalid country id: ${country?.id}`);
    if (countryIds.has(country?.id)) errors.push(`duplicate country id: ${country?.id}`);
    countryIds.add(country?.id);
    if (isArchivedCountryId(country?.id) !== archivedCountries.includes(country)) errors.push(`country archive placement mismatch: ${country?.id}`);
    if (country?.id === "tw" || country?.isoAlpha2Code === "TW" || country?.isoAlpha3Code === "TWN") errors.push("Taiwan must not be a standalone country catalog node");
    if (!/^[A-Z]{2}$/.test(country?.isoAlpha2Code || "")) errors.push(`invalid isoAlpha2Code on ${country?.id}`);
    if (!/^[A-Z]{3}$/.test(country?.isoAlpha3Code || "")) errors.push(`invalid isoAlpha3Code on ${country?.id}`);
    if (iso2.has(country?.isoAlpha2Code)) errors.push(`duplicate isoAlpha2Code: ${country?.isoAlpha2Code}`);
    if (iso3.has(country?.isoAlpha3Code)) errors.push(`duplicate isoAlpha3Code: ${country?.isoAlpha3Code}`);
    iso2.add(country?.isoAlpha2Code); iso3.add(country?.isoAlpha3Code);
    if (typeof country?.m49Code !== "string" || !/^\d{3}$/.test(country.m49Code)) errors.push(`invalid m49Code on ${country?.id}`);
    if (m49Codes.has(country?.m49Code)) errors.push(`duplicate m49Code: ${country?.m49Code}`);
    m49Codes.add(country?.m49Code);
    if (!nonEmptyText(country?.name)) errors.push(`missing country name: ${country?.id}`);
    if (country?.mapAnchor !== undefined && !validAnchor(country.mapAnchor)) errors.push(`invalid mapAnchor on ${country?.id}`);
    if (country?.classificationStatus !== "not_applicable" && !Object.hasOwn(continentIds, country?.productContinent)) {
      errors.push(`unknown productContinent on ${country?.id}`);
    }
    if (country?.m49?.m49Code !== country?.m49Code || country?.m49?.isoAlpha2Code !== country?.isoAlpha2Code ||
        country?.m49?.isoAlpha3Code !== country?.isoAlpha3Code || !String(country?.m49?.source || "").startsWith("https://unstats.un.org/")) {
      errors.push(`incomplete M49 record on ${country?.id}`);
    }
    const primaryRegion = country?.primaryRegionId || country?.regionId;
    if (country?.classificationStatus === "not_applicable") {
      if (primaryRegion) errors.push(`not_applicable country must not have a cultural region: ${country?.id}`);
    } else if (!culturalIds.has(primaryRegion)) {
      errors.push(`unknown cultural region on ${country?.id}: ${primaryRegion}`);
    }
  }
  if (countries.some((country) => isArchivedCountryId(country?.id))) errors.push("archived country IDs must not remain in active countries");

  const validateMappings = (list, expectedCountries, label) => {
    if (list.length !== expectedCountries.length) errors.push(`${label} must have one mapping per country`);
    const seen = new Set();
    for (const mapping of list) {
      if (!seen.add(mapping?.countryId)) errors.push(`duplicate mapping countryId in ${label}: ${mapping?.countryId}`);
      if (!expectedCountries.some((country) => country.id === mapping?.countryId)) errors.push(`orphan mapping in ${label}: ${mapping?.countryId}`);
      for (const field of ["regionIds", "restaurantRegionIds"]) {
        if (!Array.isArray(mapping?.[field]) || mapping[field].some((id) => !geographicIds.has(id))) {
          errors.push(`invalid ${field} on ${label} mapping ${mapping?.countryId}`);
        }
      }
    }
  };
  validateMappings(mappings, countries, "geographicCountryMappings");
  validateMappings(archivedMappings, archivedCountries, "archivedGeographicCountryMappings");
  for (const mapping of archivedMappings) {
    if (mapping?.regionIds?.length && !mapping.regionIds.includes("east-asia")) {
      errors.push(`archived mapping ${mapping?.countryId} must retain east-asia compatibility`);
    }
  }
  const activeRestaurantIds = geography?.regionPolicy?.activeRestaurantCountryIds;
  if (!Array.isArray(activeRestaurantIds) || new Set(activeRestaurantIds).size !== activeRestaurantIds.length) {
    errors.push("regionPolicy.activeRestaurantCountryIds must be a unique array");
  } else {
    for (const id of activeRestaurantIds) {
      if (isArchivedCountryId(id) || id === "tw") errors.push(`inactive country in activeRestaurantCountryIds: ${id}`);
      else if (!countries.some((country) => country.id === id)) errors.push(`unknown country in activeRestaurantCountryIds: ${id}`);
    }
  }
  if (!nonEmptyText(geography?.regionPolicy?.archivedCountryPolicy)) errors.push("regionPolicy.archivedCountryPolicy is required");
  if (geography?.regionPolicy?.archivedOn !== undefined && !validDate(geography.regionPolicy.archivedOn)) errors.push("regionPolicy.archivedOn must be an ISO date");

  // Product map ownership unifies HKG/MAC/TWN with China without altering raw
  // Natural Earth geometry, rasterId values or the ownership texture.
  const mapOwnership = geography?.mapOwnership;
  if (!mapOwnership || typeof mapOwnership !== "object" || Array.isArray(mapOwnership)) {
    errors.push("geography mapOwnership is required");
  } else {
    if (mapOwnership.unifiedCountryId !== "cn") errors.push("mapOwnership.unifiedCountryId must be cn");
    if (!nonEmptyText(mapOwnership.policy)) errors.push("mapOwnership.policy is required");
    const overrides = mapOwnership.featureCountryOverrides;
    if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {
      errors.push("mapOwnership.featureCountryOverrides must be an object");
    } else {
      for (const [iso3, countryId] of Object.entries(overrides)) {
        if (!/^[A-Z]{3}$/.test(iso3)) errors.push(`invalid map ownership feature ISO3: ${iso3}`);
        if (isArchivedCountryId(countryId) || countryId === "tw") errors.push(`map ownership must not target archived/Taiwan country: ${iso3} -> ${countryId}`);
        else if (!countries.some((country) => country.id === countryId)) errors.push(`map ownership references unknown country: ${iso3} -> ${countryId}`);
      }
      for (const [iso3, countryId] of Object.entries({ HKG: "cn", MAC: "cn", TWN: "cn" })) {
        if (overrides[iso3] !== countryId) errors.push(`mapOwnership.featureCountryOverrides.${iso3} must be ${countryId}`);
      }
    }
  }

  const cuisineRegions = cuisines?.cuisineRegions;
  const dishes = cuisines?.dishes;
  const countryCuisines = cuisines?.countryCuisines;
  if (!Array.isArray(cuisineRegions)) errors.push("cuisines cuisineRegions must be an array");
  if (!Array.isArray(dishes)) errors.push("cuisines dishes must be an array");
  if (!countryCuisines || typeof countryCuisines !== "object" || Array.isArray(countryCuisines)) errors.push("cuisines countryCuisines must be an object");
  const activeCountryIds = new Set(countries.map((country) => country.id));
  const cuisineIds = new Set();
  for (const region of Array.isArray(cuisineRegions) ? cuisineRegions : []) {
    if (!nonEmptyText(region?.id) || cuisineIds.has(region.id)) errors.push(`duplicate or missing cuisine region id: ${region?.id}`);
    cuisineIds.add(region?.id);
    if (!activeCountryIds.has(region?.countryId)) errors.push(`cuisine region ${region?.id} must reference an active country`);
    if (isArchivedCountryId(region?.countryId) || region?.countryId === "tw") errors.push(`cuisine region ${region?.id} uses an archived country id`);
    if (!String(region?.id || "").startsWith(`${region?.countryId}.`)) errors.push(`cuisine region id/country mismatch: ${region?.id}`);
    if (ARCHIVED_COUNTRY_IDS.some((id) => region?.id === id || String(region?.id || "").startsWith(`${id}.`)) ||
        /^tw(?:\.|$)/.test(region?.id || "")) errors.push(`archived country must not have an active cuisine region node: ${region?.id}`);
    if (!nonEmptyText(region?.name)) errors.push(`missing cuisine region name: ${region?.id}`);
    if (region?.mapAnchor !== undefined && !validAnchor(region.mapAnchor)) errors.push(`invalid mapAnchor on cuisine region ${region?.id}`);
  }
  for (const key of Object.keys(countryCuisines && typeof countryCuisines === "object" && !Array.isArray(countryCuisines) ? countryCuisines : {})) {
    if (isArchivedCountryId(key) || key === "tw") errors.push(`countryCuisines must not contain archived country: ${key}`);
    else if (!activeCountryIds.has(key)) errors.push(`countryCuisines references unknown country: ${key}`);
  }
  for (const required of CHINA_L4_REQUIRED) {
    const node = (Array.isArray(cuisineRegions) ? cuisineRegions : []).find((region) => region?.id === required.id);
    if (!node) { errors.push(`missing China L4 cuisine region: ${required.id}`); continue; }
    if (node.countryId !== "cn") errors.push(`${required.id} must belong to country cn`);
    if (!nonEmptyText(node.culinaryName)) errors.push(`${required.id} is missing culinaryName`);
    for (const locale of LOCALES) {
      if (node.geographyNames?.[locale] !== required.geographyNames[locale]) errors.push(`${required.id} has wrong ${locale} geographyName`);
      if (node.culinaryNames?.[locale] !== required.culinaryNames[locale]) errors.push(`${required.id} has wrong ${locale} culinaryName`);
    }
    if (!validDate(node.reviewedOn)) errors.push(`${required.id} is missing reviewedOn`);
    if (!Array.isArray(node.sources) || !node.sources.some((source) => source?.url === required.sourceUrl && HTTPS.test(source.url) && nonEmptyText(source.label))) {
      errors.push(`${required.id} is missing the reviewed official source`);
    }
    const anchor = node.mapAnchor;
    if (!validAnchor(anchor) || anchor.lat !== required.anchor.lat || anchor.lon !== required.anchor.lon) {
      errors.push(`${required.id} has an incorrect mapAnchor`);
    }
    if (anchor?.type !== "representative-city-center" || anchor?.coordinateSystem !== "WGS-84" ||
        anchor?.source !== `https://ungegn.un.org/dashboard/cities/details?id=${required.anchor.cityId}` || !nonEmptyText(anchor?.note)) {
      errors.push(`${required.id} mapAnchor provenance must follow the UNGEGN representative city standard`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function webpDimensions(bytes) {
  if (!bytes || bytes.length < 30) return null;
  const uint8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const text = (start, length) => String.fromCharCode(...uint8.subarray(start, start + length));
  if (text(0, 4) !== "RIFF" || text(8, 4) !== "WEBP") return null;
  let offset = 12;
  while (offset + 8 <= uint8.length) {
    const type = text(offset, 4);
    const size = uint8[offset + 4] | (uint8[offset + 5] << 8) | (uint8[offset + 6] << 16) | (uint8[offset + 7] * 0x1000000);
    const data = offset + 8;
    if (type === "VP8X" && data + 10 <= uint8.length) {
      return {
        width: 1 + (uint8[data + 4] | (uint8[data + 5] << 8) | (uint8[data + 6] << 16)),
        height: 1 + (uint8[data + 7] | (uint8[data + 8] << 8) | (uint8[data + 9] << 16))
      };
    }
    if (type === "VP8L" && data + 5 <= uint8.length && uint8[data] === 0x2f) {
      const bits = (uint8[data + 1] | (uint8[data + 2] << 8) | (uint8[data + 3] << 16) | (uint8[data + 4] * 0x1000000)) >>> 0;
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    if (type === "VP8 " && data + 10 <= uint8.length && uint8[data + 3] === 0x9d && uint8[data + 4] === 0x01 && uint8[data + 5] === 0x2a) {
      return {
        width: (uint8[data + 6] | (uint8[data + 7] << 8)) & 0x3fff,
        height: (uint8[data + 8] | (uint8[data + 9] << 8)) & 0x3fff
      };
    }
    offset = data + size + (size % 2);
  }
  return null;
}

export async function validateArchivedCountryStamps(manifest, { readResource = null } = {}) {
  const errors = [];
  if (manifest?.version !== 1) errors.push("archived country stamp manifest version must be 1");
  if (!nonEmptyText(manifest?.status)) errors.push("archived country stamp manifest status is required");
  if (!validDate(manifest?.archivedOn)) errors.push("archived country stamp manifest archivedOn must be an ISO date");
  if (!nonEmptyText(manifest?.policy)) errors.push("archived country stamp manifest policy is required");
  const stamps = Array.isArray(manifest?.stamps) ? manifest.stamps : null;
  if (!stamps) errors.push("archived country stamp manifest stamps must be an array");
  const list = stamps || [];
  if (list.length !== ARCHIVED_COUNTRY_IDS.length ||
      list.map((stamp) => stamp?.id).sort().join(",") !== [...ARCHIVED_COUNTRY_IDS].sort().join(",")) {
    errors.push(`archived country stamp manifest must list exactly ${ARCHIVED_COUNTRY_IDS.join(", ")}`);
  }
  const seen = new Set();
  for (const stamp of list) {
    const id = stamp?.id;
    if (!isArchivedCountryId(id) || seen.has(id)) errors.push(`invalid or duplicate archived stamp id: ${id}`);
    seen.add(id);
    if (stamp?.awardId !== `country:${id}` || stamp?.type !== "country") errors.push(`archived stamp ${id} must map to country:${id}`);
    for (const locale of LOCALES) if (!nonEmptyText(stamp?.names?.[locale])) errors.push(`archived stamp ${id} is missing ${locale} name`);
    if (stamp?.successorCuisineRegionId !== ARCHIVED_COUNTRY_SUCCESSORS[id]) errors.push(`archived stamp ${id} has wrong successorCuisineRegionId`);
    const expectedResource = `assets/passports/stamps/archive/countries/${id}.webp`;
    if (stamp?.displayResource !== expectedResource) errors.push(`archived stamp ${id} must use ${expectedResource}`);
    if (!/^[0-9a-f]{64}$/.test(stamp?.sha256 || "")) errors.push(`archived stamp ${id} sha256 must be lowercase hex`);
    if (!Number.isInteger(stamp?.width) || !Number.isInteger(stamp?.height) || stamp.width <= 0 || stamp.height <= 0) errors.push(`archived stamp ${id} has invalid dimensions`);
    if (stamp?.historicalOnly !== true || stamp?.newIssuance !== false) errors.push(`archived stamp ${id} must be historicalOnly with newIssuance false`);
    if (typeof readResource === "function" && stamp?.displayResource) {
      let bytes = null;
      try { bytes = await readResource(stamp.displayResource); } catch { bytes = null; }
      if (!bytes) { errors.push(`missing archived stamp artwork: ${expectedResource}`); continue; }
      const uint8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      const digest = await globalThis.crypto.subtle.digest("SHA-256", uint8);
      const hash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
      if (hash !== stamp.sha256) errors.push(`archived stamp ${id} sha256 mismatch`);
      const dimensions = webpDimensions(uint8);
      if (!dimensions) errors.push(`archived stamp ${id} is not a readable WebP`);
      else if (dimensions.width !== stamp.width || dimensions.height !== stamp.height) errors.push(`archived stamp ${id} dimension mismatch`);
    }
  }
  return { valid: errors.length === 0, errors };
}
