// Product geographic-exploration ownership over raw Natural Earth map
// features. The source polygons, coastlines, rasterId values and ownership
// texture remain untouched; this layer only resolves which product country a
// feature belongs to for coloring, selection, picking, labels and counts.
import { activeCountries, allCountries } from "../catalog/archive.mjs";

export const DEFAULT_MAP_FEATURE_COUNTRY_OVERRIDES = Object.freeze({
  HKG: "cn",
  MAC: "cn",
  TWN: "cn"
});

export const UNIFIED_MAP_COUNTRY_ID = "cn";

export function mapOwnershipOverrides(taxonomy) {
  const configured = taxonomy?.mapOwnership?.featureCountryOverrides;
  return configured && typeof configured === "object" && !Array.isArray(configured)
    ? configured
    : DEFAULT_MAP_FEATURE_COUNTRY_OVERRIDES;
}

export function mapFeatureIso3(featureOrIso3) {
  if (typeof featureOrIso3 === "string") return featureOrIso3.trim().toUpperCase();
  return String(featureOrIso3?.iso3 ?? featureOrIso3?.properties?.iso3 ?? featureOrIso3?.isoAlpha3Code ?? "").trim().toUpperCase();
}

export function mapFeatureOwnerId(feature) {
  const owner = feature?.owner ?? feature?.properties?.rasterId ?? feature?.rasterId;
  return Number.isInteger(owner) ? owner : null;
}

export function mapFeatureCountryId(featureOrIso3, taxonomy) {
  const iso3 = mapFeatureIso3(featureOrIso3);
  if (!/^[A-Z]{3}$/.test(iso3)) return null;
  const overrides = mapOwnershipOverrides(taxonomy);
  const active = activeCountries(taxonomy);
  if (Object.hasOwn(overrides, iso3)) {
    const countryId = overrides[iso3];
    return active.some((country) => country.id === countryId) ? countryId : null;
  }
  const explicit = typeof featureOrIso3 === "object" ? featureOrIso3?.countryId : null;
  if (explicit && active.some((country) => country.id === explicit)) return explicit;
  return active.find((country) => country.isoAlpha3Code === iso3)?.id || null;
}

export const mapCountryIdForFeature = mapFeatureCountryId;

export function mapFeatureCountry(featureOrIso3, taxonomy) {
  const countryId = mapFeatureCountryId(featureOrIso3, taxonomy);
  if (!countryId) return null;
  return activeCountries(taxonomy).find((country) => country.id === countryId) ||
    allCountries(taxonomy).find((country) => country.id === countryId) || null;
}

export function buildMapOwnershipIndex(features = [], taxonomy = {}) {
  const countriesByOwner = new Map();
  const ownersByCountry = new Map();
  const featuresByCountry = new Map();
  const countryIdByOwner = new Map();
  const countryByFeature = new Map();
  for (const feature of features || []) {
    const owner = mapFeatureOwnerId(feature);
    const country = mapFeatureCountry(feature, taxonomy);
    if (owner !== null) {
      countryIdByOwner.set(owner, country?.id || null);
      if (country) countriesByOwner.set(owner, country);
    }
    if (!country) continue;
    countryByFeature.set(feature, country);
    if (!featuresByCountry.has(country.id)) featuresByCountry.set(country.id, []);
    featuresByCountry.get(country.id).push(feature);
    if (owner !== null) {
      if (!ownersByCountry.has(country.id)) ownersByCountry.set(country.id, new Set());
      ownersByCountry.get(country.id).add(owner);
    }
  }
  return {
    countriesByOwner,
    ownersByCountry,
    featuresByCountry,
    countryIdByOwner,
    countryByFeature,
    countryForOwner: (owner) => countriesByOwner.get(owner) || null,
    countryIdForOwner: (owner) => countryIdByOwner.get(owner) ?? null,
    ownersForCountry: (countryId) => ownersByCountry.get(countryId) || new Set(),
    featuresForCountry: (countryId) => featuresByCountry.get(countryId) || []
  };
}

export function selectedOwnersForCountry(ownership, countryId) {
  return countryId ? ownership?.ownersForCountry?.(countryId) || new Set() : new Set();
}

export function mapCountryIdAtOwner(ownership, owner) {
  return ownership?.countryIdForOwner?.(owner) ?? null;
}

export function mapCountryAtOwner(ownership, owner) {
  return ownership?.countryForOwner?.(owner) || null;
}
