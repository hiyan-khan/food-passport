// Shared archive policy for country-level geography and stamps that are no
// longer active product categories (RC6.25: Hong Kong SAR and Macao SAR).
// Archived records remain queryable for historical awards, placements,
// reprints, account sync, offline rendering and map-ownership lookup, but
// must never enter active directories, labels, new issuance or restaurant
// country validation.
export const ARCHIVED_COUNTRY_IDS = Object.freeze(["hk", "mo"]);

const ARCHIVED_COUNTRY_ID_SET = new Set(ARCHIVED_COUNTRY_IDS);

export const ARCHIVED_COUNTRY_SUCCESSORS = Object.freeze({
  hk: "cn.hong-kong",
  mo: "cn.macao"
});

export function isArchivedCountryId(countryId) {
  return typeof countryId === "string" && ARCHIVED_COUNTRY_ID_SET.has(countryId);
}

export function archivedCountrySuccessor(countryId) {
  return isArchivedCountryId(countryId) ? ARCHIVED_COUNTRY_SUCCESSORS[countryId] : null;
}

export function activeCountries(taxonomy) {
  return Array.isArray(taxonomy?.countries) ? taxonomy.countries : [];
}

export function archivedCountries(taxonomy) {
  return Array.isArray(taxonomy?.archivedCountries) ? taxonomy.archivedCountries : [];
}

export function allCountries(taxonomy) {
  return [...activeCountries(taxonomy), ...archivedCountries(taxonomy)];
}

export function activeGeographicCountryMappings(taxonomy) {
  return Array.isArray(taxonomy?.geographicCountryMappings) ? taxonomy.geographicCountryMappings : [];
}

export function archivedGeographicCountryMappings(taxonomy) {
  return Array.isArray(taxonomy?.archivedGeographicCountryMappings) ? taxonomy.archivedGeographicCountryMappings : [];
}

export function allGeographicCountryMappings(taxonomy) {
  return [...activeGeographicCountryMappings(taxonomy), ...archivedGeographicCountryMappings(taxonomy)];
}
