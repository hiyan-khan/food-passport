import { isArchivedCountryId } from "../catalog/archive.mjs";

// Stable artwork locations. Business logic must use these helpers instead of
// constructing asset paths inline, so reviewed artwork can be replaced without
// changing award IDs or user records.
export const PASSPORT_ARTWORK_BASE = "./assets/passports";
export const JOURNEY_BEGINS_ARTWORK = `${PASSPORT_ARTWORK_BASE}/stamps/journey-begins.png`;
export const ARCHIVED_COUNTRY_STAMP_BASE = `${PASSPORT_ARTWORK_BASE}/stamps/archive/countries`;
// Active catalog only: archived country IDs never receive new stamps or enter
// the unearned country-stamp drawer.
export function countryStampPath(countryId) {
  return countryId !== "aq" && !isArchivedCountryId(countryId) && /^[a-z]{2}$/.test(countryId || "")
    ? `${PASSPORT_ARTWORK_BASE}/stamps/countries/${countryId}.webp` : "";
}
// Historical artwork for archived country stamps. It is used only when
// rendering existing awards/placements or validating archived records.
export function archivedCountryStampPath(countryId) {
  return isArchivedCountryId(countryId) ? `${ARCHIVED_COUNTRY_STAMP_BASE}/${countryId}.webp` : "";
}
export function countryStampArtworkPath(countryId) {
  return countryStampPath(countryId) || archivedCountryStampPath(countryId);
}
const CONTINENTS = new Set(["asia", "europe", "africa", "north-america", "south-america", "oceania", "antarctica"]);

export function passportEmblemPath(continentId) {
  return CONTINENTS.has(continentId) ? `${PASSPORT_ARTWORK_BASE}/${continentId}/emblem.webp` : "";
}

export function passportWatermarkPath(continentId, pageIndex, pageCount = 8) {
  if (!CONTINENTS.has(continentId) || !Number.isInteger(pageIndex) || pageIndex < 0) return "";
  const number = String(pageIndex % pageCount + 1).padStart(2, "0");
  return `${PASSPORT_ARTWORK_BASE}/${continentId}/page-${number}.webp`;
}

// Reserved for reviewed stamp frames and commemorative centers. Returning an
// empty path means the current CSS placeholder remains in use.
export function stampFramePath(stampId) {
  return typeof stampId === "string" && stampId ? `${PASSPORT_ARTWORK_BASE}/stamps/${stampId}-frame.webp` : "";
}

export function commemorativeCenterPath(regionId) {
  return geographicRegionCommemorativePath(regionId);
}

// Geographic-region memorial and continent memorial are separate collections
// with separate artwork trees. Neither reuses cuisine-region artwork or IDs.
export function geographicRegionCommemorativePath(regionId) {
  return typeof regionId === "string" && regionId
    ? `${PASSPORT_ARTWORK_BASE}/commemorative/regions/${regionId}.webp` : "";
}

export function continentCommemorativePath(continentId) {
  return CONTINENTS.has(continentId)
    ? `${PASSPORT_ARTWORK_BASE}/commemorative/continents/${continentId}.webp` : "";
}

export const WORLD_EXPLORER_ARTWORK = `${PASSPORT_ARTWORK_BASE}/commemorative/world/world.webp`;
export const WORLD_EXPLORER_GOLD_ARTWORK = `${PASSPORT_ARTWORK_BASE}/commemorative/world/world-antique-gold.webp`;
