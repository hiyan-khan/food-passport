import { validateAttributes } from "./attributes.mjs";
const SUPPORTED_STATUS = new Set(["confirmed_open", "relocated", "unknown", "permanently_closed"]);
const WEB_PROTOCOLS = new Set(["https:", "http:"]);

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
    for (const countryId of associations) if (!countryIds.has(countryId)) errors.push(`unknown restaurant country id: ${countryId}`);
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
