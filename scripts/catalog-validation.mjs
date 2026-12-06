Attempting to perform the InitializeDefaultDrives operation on the 'FileSystem' provider failed.
const SUPPORTED_STATUS = new Set(["confirmed_open", "relocated", "unknown", "permanently_closed"]);
const WEB_PROTOCOLS = new Set(["https:", "http:"]);

export function cityGroups(catalog) {
  if (Array.isArray(catalog)) return catalog;
  return Array.isArray(catalog?.cuisineGroups) ? catalog.cuisineGroups : [];
}

export function cityAvailability(manifest, cityId) {
  return manifest?.cities?.find((city) => city.id === cityId) || null;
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

export function validateCityCatalog(catalog, { expectedCityId, countries = [], cuisineRegions = [] } = {}) {
  const errors = [];
  const groups = cityGroups(catalog);
  if (catalog?.schemaVersion !== "1.0.0") errors.push("catalog schemaVersion must be 1.0.0");
  if (!catalog?.cityId || catalog.cityId !== expectedCityId) errors.push(`catalog cityId must be ${expectedCityId}`);
  if (!catalog?.dataVersion) errors.push("catalog must have dataVersion");
  if (!groups.length) errors.push("catalog must contain cuisineGroups");
  const countryIds = new Set(countries.map((x) => x.id));
  const cuisineIds = new Set(cuisineRegions.map((x) => x.id));
  const restaurantIds = new Set();
  let restaurantCount = 0;
  for (const group of groups) {
    if (!Array.isArray(group.restaurants)) {
      errors.push(`cuisine group ${group.country_id || group.country || "(unknown)"} must contain restaurants`);
      continue;
    }
    const references = [...new Set([group.country_id, ...(group.cuisine_country_ids || [])].filter(Boolean))];
    for (const id of references) if (countryIds.size && !countryIds.has(id)) errors.push(`unknown country id: ${id}`);
    for (const row of group.restaurants) {
      restaurantCount++;
      if (typeof row.id !== "string" || !row.id.trim()) errors.push("every restaurant must have a stable id");
      else if (restaurantIds.has(row.id)) errors.push(`duplicate stable restaurant id: ${row.id}`);
      else restaurantIds.add(row.id);
      // Legacy published rows may not have a verified street address. Keep them
      // usable without inventing data; new imports are separately gated by the
      // staging release policy. A supplied address must still be a string.
      if (!row.name || typeof row.name !== "string") errors.push(`restaurant ${row.id || "(missing id)"} is missing name`);
      if (row.address !== undefined && typeof row.address !== "string") errors.push(`restaurant ${row.id} has an invalid address`);
      if (row.operating_status && !SUPPORTED_STATUS.has(row.operating_status)) errors.push(`unsupported operating status on ${row.id}`);
      for (const id of row.cuisine_country_ids || []) if (countryIds.size && !countryIds.has(id)) errors.push(`unknown restaurant country id: ${id}`);
      for (const id of row.cuisine_region_ids || []) if (cuisineIds.size && !cuisineIds.has(id)) errors.push(`unknown cuisine-region id: ${id}`);
      const links = [...(row.source_links || []), ...(row.operating_status_sources || []), row.official_source, row.source].filter(Boolean);
      for (const href of links) {
        try { if (!WEB_PROTOCOLS.has(new URL(href).protocol)) errors.push(`unsupported source protocol on ${row.id}`); }
        catch { errors.push(`invalid source URL on ${row.id}`); }
      }
    }
  }
  if (catalog?.publishedRecordCount !== undefined && catalog.publishedRecordCount !== restaurantCount) errors.push("publishedRecordCount does not match cuisineGroups");
  return { valid: errors.length === 0, errors, restaurantCount, uniqueRestaurantCount: restaurantIds.size };
}

