export const DATA_SCHEMA_VERSION = 2;
export const METRO_AREAS = [
  { id: "jp-13", key: "tokyo", name: "东京都", localeKey: "prefecture.tokyo", status: "open", legacyCity: "Tokyo" },
  { id: "jp-14", key: "kanagawa", name: "神奈川县", localeKey: "prefecture.kanagawa", status: "planned" },
  { id: "jp-11", key: "saitama", name: "埼玉县", localeKey: "prefecture.saitama", status: "planned" },
  { id: "jp-12", key: "chiba", name: "千叶县", localeKey: "prefecture.chiba", status: "planned" }
];
export const OPERATING_STATES = ["confirmed_open", "temporarily_closed", "permanently_closed", "relocated", "unknown"];

export function clone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
export function stableRestaurantId(row) { return typeof row?.id === "string" && row.id.trim() ? row.id.trim() : null; }

export function locationForRestaurant(row) {
  const id = row?.prefecture_id || row?.prefectureId || (row?.city === "Tokyo" || row?.city === "东京" ? "jp-13" : null);
  const prefecture = METRO_AREAS.find((area) => area.id === id);
  return {
    prefecture_id: prefecture?.id || id || null,
    prefecture_name: prefecture?.name || row?.prefecture_name || null,
    municipality_id: row?.municipality_id || null,
    municipality_name: row?.municipality_name || null,
    station_ids: Array.isArray(row?.station_ids) ? [...new Set(row.station_ids.filter((x) => typeof x === "string"))] : [],
    station_names: Array.isArray(row?.station_names) ? [...new Set(row.station_names.filter((x) => typeof x === "string"))] : [],
    neighborhood: row?.area || null,
    address: row?.address || null,
    lat: Number.isFinite(row?.lat) ? row.lat : null,
    lon: Number.isFinite(row?.lon) ? row.lon : null
  };
}

export function restaurantsForMetro(rows, { prefectureId = null, municipalityId = null, stationId = null, includeInactive = false } = {}) {
  const unique = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = stableRestaurantId(row);
    if (!id || unique.has(id)) continue;
    if (!includeInactive && row.operating_status !== "confirmed_open") continue;
    const location = locationForRestaurant(row);
    if (!METRO_AREAS.some((area) => area.id === location.prefecture_id)) continue;
    if (prefectureId && location.prefecture_id !== prefectureId) continue;
    if (municipalityId && location.municipality_id !== municipalityId) continue;
    if (stationId && !location.station_ids.includes(stationId)) continue;
    unique.set(id, { ...row, ...location });
  }
  return [...unique.values()];
}

export function localizedRecord(record, locale) {
  const normalized = { ...record };
  for (const field of ["name", "description", "address", "dish", "official_name_en", "station_names"]) {
    const translations = record?.localized?.[field] || {};
    if (typeof translations[locale] === "string" && translations[locale].trim()) normalized[`display_${field}`] = translations[locale];
    else if (typeof record?.[field] === "string") normalized[`display_${field}`] = record[field];
  }
  return normalized;
}

export function validateImportRows(inputRows, { existingRows = [], knownCountryIds = [], knownCuisineRegionIds = [] } = {}) {
  const existingById = new Map(existingRows.map((row) => [stableRestaurantId(row), row]).filter(([id]) => id));
  const accepted = [], updates = [], duplicates = [], errors = [];
  const seen = new Set();
  for (const [index, row] of (Array.isArray(inputRows) ? inputRows : []).entries()) {
    const at = index + 1, id = stableRestaurantId(row);
    if (!row || typeof row !== "object" || Array.isArray(row)) { errors.push({ row: at, code: "invalid_row" }); continue; }
    if (!id) { errors.push({ row: at, code: "missing_stable_id" }); continue; }
    if (seen.has(id)) { duplicates.push({ row: at, id, reason: "duplicate_in_import" }); continue; }
    seen.add(id);
    if (typeof row.name !== "string" || !row.name.trim()) errors.push({ row: at, id, code: "missing_name" });
    if (row.operating_status && !OPERATING_STATES.includes(row.operating_status)) errors.push({ row: at, id, code: "invalid_operating_status" });
    const countryIds = new Set([row.country_id, ...(row.cuisine_country_ids || [])].filter(Boolean));
    for (const countryId of countryIds) if (knownCountryIds.length && !knownCountryIds.includes(countryId)) errors.push({ row: at, id, code: "unknown_country_id", value: countryId });
    for (const regionId of row.cuisine_region_ids || []) if (knownCuisineRegionIds.length && !knownCuisineRegionIds.includes(regionId)) errors.push({ row: at, id, code: "unknown_cuisine_region_id", value: regionId });
    const sourceMap = row.field_sources || {};
    const oldRow = existingById.get(id);
    const sourcedFields = ["name", "address", "area", "municipality_name", "station_names", "lat", "lon", "min", "max", "hours", "closed_days", "seats", "verified_menu_items", "website", "menu_url", "booking_url", "social_links", "payment_methods", "english_menu", "dietary_options", "description", "dish", "rating", "count"];
    for (const field of sourcedFields) {
      const changed = JSON.stringify(row[field]) !== JSON.stringify(oldRow?.[field]);
      const hasValue = row[field] !== undefined && row[field] !== null && row[field] !== "";
      const source = sourceMap[field];
      if (changed && hasValue && !(typeof source === "string" && /^https:\/\//.test(source)) && !(source && typeof source.url === "string" && /^https:\/\//.test(source.url))) errors.push({ row: at, id, code: "changed_field_without_source", value: field });
    }
    for (const field of Object.keys(row.localized || {})) {
      if (!sourceMap[field] && !row.source && !row.official_source) errors.push({ row: at, id, code: "localized_field_without_source", value: field });
    }
    if (errors.some((item) => item.row === at)) continue;
    if (oldRow && JSON.stringify(oldRow) === JSON.stringify(row)) duplicates.push({ row: at, id, reason: "unchanged_stable_id" });
    else if (oldRow) updates.push(row);
    else accepted.push(row);
  }
  return { accepted, updates, duplicates, errors, valid: errors.length === 0, inputCount: Array.isArray(inputRows) ? inputRows.length : 0 };
}

export function dryRunImport(existingRows, incomingRows, options = {}) {
  const validation = validateImportRows(incomingRows, { ...options, existingRows });
  const existing = new Map(existingRows.map((row) => [stableRestaurantId(row), row]).filter(([id]) => id));
  for (const row of validation.updates) existing.set(stableRestaurantId(row), row);
  const proposed = [...existing.values(), ...validation.accepted];
  return {
    mode: "dry-run",
    validation,
    summary: { existing: existingRows.length, accepted: validation.accepted.length, updates: validation.updates.length, duplicates: validation.duplicates.length, errors: validation.errors.length, proposed: proposed.length },
    before: clone(existingRows),
    proposed: clone(proposed)
  };
}

export function commitImportPlan(plan) {
  if (!plan || plan.mode !== "dry-run" || !plan.validation?.valid) throw new Error("invalid_import_plan");
  return { mode: "committed", rows: clone(plan.proposed), rollbackSnapshot: clone(plan.before) };
}

export function rollbackImport(commitResult) {
  if (commitResult?.mode !== "committed" || !Array.isArray(commitResult.rollbackSnapshot)) throw new Error("invalid_rollback_snapshot");
  return clone(commitResult.rollbackSnapshot);
}

