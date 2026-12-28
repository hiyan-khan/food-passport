// Collection objects keep independent namespaces:
//   1. country/region stamp        -> country:<ISO>
//   2. local specialty cuisine     -> cuisine-region:<cuisine-region-id>
//   3. geographic-region memorial  -> geo-region:<stable-region-id>
//   4. continent memorial          -> continent-stamp:<continent-id>
//   5. world explorer              -> world:explorer
//
// This module owns IDs and artwork for the two memorial collections. It does
// not change country placement, restaurant taxonomy or map data. Approved
// threshold rules remain gated off in the production configuration.
import { GEOGRAPHIC_REGIONS } from "../geography/regions.mjs";
import { allGeographicCountryMappings } from "../catalog/archive.mjs";
import { isPublicRestaurant } from "../catalog/eligibility.mjs";
import { starterContinents, themes } from "./themes.mjs";
import { continentCommemorativePath, geographicRegionCommemorativePath, WORLD_EXPLORER_ARTWORK, WORLD_EXPLORER_GOLD_ARTWORK } from "./artwork.mjs";

export const COLLECTION_TYPES = Object.freeze({
  country: "country",
  localCuisine: "cuisine-region",
  geographicRegion: "geographic-region",
  continent: "continent-commemorative",
  world: "world-commemorative"
});

export const COLLECTION_ID_PREFIX = Object.freeze({
  country: "country:",
  localCuisine: "cuisine-region:",
  geographicRegion: "geo-region:",
  continent: "continent-stamp:",
  world: "world:"
});

// Artwork approval is separate from award-policy approval.
export const GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS = Object.freeze(GEOGRAPHIC_REGIONS.map(node => Object.freeze({
  ...node, awardId: 'geo-region:' + node.id, type: COLLECTION_TYPES.geographicRegion,
  subjectId: node.id, artwork: geographicRegionCommemorativePath(node.id),
  artworkStatus: 'final-signoff', mappingStatus: 'directory-registered', approved: false,
  countryIds: ({'northern-south-america':['co','ve'],andes:['ec','pe','bo'],'eastern-south-america':['br'],guianas:['gy','sr','gf'],'southern-cone':['ar','cl','uy','py']})[node.id] || null
})));

// A continent memorial is a separate collectible from the continent passport.
// It never reuses a volume ID.
export const CONTINENT_COMMEMORATIVE_STAMPS = Object.freeze(starterContinents.map((continentId) => Object.freeze({
  id: `${COLLECTION_ID_PREFIX.continent}${continentId}`,
  awardId: `${COLLECTION_ID_PREFIX.continent}${continentId}`,
  type: COLLECTION_TYPES.continent,
  subjectId: continentId,
  names: Object.freeze(Object.fromEntries(themes[continentId].names.map((name, index) =>
    [["zh-CN", "ja-JP", "en-US"][index], name]))),
  artwork: continentCommemorativePath(continentId),
  artworkStatus: "final-signoff",
  rarity: "epic",
  approved: true
})));

export const WORLD_EXPLORER_STAMP = Object.freeze({
  id: "world:explorer", awardId: "world:explorer", type: COLLECTION_TYPES.world,
  subjectId: "explorer", continentId: null,
  names: Object.freeze({ "zh-CN": "全球探索", "ja-JP": "世界探検", "en-US": "WORLD EXPLORER" }),
  artwork: WORLD_EXPLORER_ARTWORK, goldArtwork: WORLD_EXPLORER_GOLD_ARTWORK,
  artworkStatus: "final-signoff", rarity: "legendary", approved: true
});

export const COMMEMORATIVE_STAMPS = Object.freeze([
  ...GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS,
  ...CONTINENT_COMMEMORATIVE_STAMPS,
  WORLD_EXPLORER_STAMP
]);

export function commemorativeStampByAwardId(awardId) {
  return COMMEMORATIVE_STAMPS.find((stamp) => stamp.awardId === awardId) || null;
}

export function commemorativeStampTitle(stamp, locale = "zh-CN") {
  return stamp?.names?.[locale] || stamp?.names?.["zh-CN"] || stamp?.subjectId || "";
}

export const CONTINENT_REGION_THRESHOLDS = Object.freeze(Object.fromEntries(starterContinents.map((id) => {
  const count = GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS.filter((stamp) => stamp.continentId === id).length;
  return [id, Math.ceil(count * .6)];
})));

// Pure eligibility check. A restaurant counts once per distinct brand; its
// geographic assignment comes from the reviewed global directory.
export function commemorativeEligibility(state, { rows = [], taxonomy = {} } = {}) {
  const mappings = new Map(allGeographicCountryMappings(taxonomy).map((item) => [item.countryId, item.regionIds || []]));
  const byId = new Map(rows.filter((row) => row?.id).map((row) => [row.id, row]));
  const countryIds = new Set((state?.awards || []).filter((award) => award.type === "country").map((award) => award.subjectId));
  const brands = new Map();
  for (const visit of state?.visits || []) {
    const row = byId.get(visit.restaurantId);
    if (!row || !isPublicRestaurant(row) || !(row.release_status === "verified" || [row.verification_level, row.status].some((value) => typeof value === "string" && /店铺与菜系已核实/.test(value)))) continue;
    const id = row.passport_award_country_id || row.country_id;
    const brand = String(row.brand_id || row.brand_name || row.name || row.id).trim().toLocaleLowerCase();
    for (const regionId of mappings.get(id) || []) {
      if (!brands.has(regionId)) brands.set(regionId, new Set());
      brands.get(regionId).add(brand);
    }
  }
  const regions = new Set(GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS.filter((stamp) => {
    const countries = [...countryIds].filter((id) => (mappings.get(id) || []).includes(stamp.id));
    return countries.length >= 2 || (brands.get(stamp.id)?.size || 0) >= 3;
  }).map((stamp) => stamp.awardId));
  const regionsEarned = new Set([...regions, ...(state?.awards || []).filter((award) => award.type === COLLECTION_TYPES.geographicRegion).map((award) => award.id)]);
  const continents = new Set(CONTINENT_COMMEMORATIVE_STAMPS.filter((stamp) =>
    GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS.filter((region) => region.continentId === stamp.subjectId && regionsEarned.has(region.awardId)).length >= CONTINENT_REGION_THRESHOLDS[stamp.subjectId]
  ).map((stamp) => stamp.awardId));
  const allContinents = new Set([...continents, ...(state?.awards || []).filter((award) => award.type === COLLECTION_TYPES.continent).map((award) => award.id)]);
  return { regions, continents, world: CONTINENT_COMMEMORATIVE_STAMPS.every((stamp) => allContinents.has(stamp.awardId)) };
}

// Optional predicates support isolated tests; the reviewed directory and
// threshold rules are the default when taxonomy is supplied and flags are on.
export function evaluateCommemorativeAwards(state, { config = {}, rules = {}, rows = [], taxonomy, now = new Date().toISOString() } = {}) {
  const awarded = new Set((state?.awards || []).map((award) => award.id));
  const result = [];
  const eligible = taxonomy ? commemorativeEligibility(state, { rows, taxonomy }) : null;
  const collect = (enabled, list, type, rule) => {
    if (enabled !== true || typeof rule !== "function") return;
    for (const stamp of list) {
      if (awarded.has(stamp.awardId)) continue;
      if (rule(state, stamp) !== true) continue;
      awarded.add(stamp.awardId);
      result.push({
        id: stamp.awardId,
        type,
        subjectId: stamp.subjectId,
        continentId: stamp.type === COLLECTION_TYPES.world ? null : (stamp.continentId || stamp.subjectId),
        title: stamp.names?.[state?.locale] || stamp.names?.["zh-CN"] || stamp.subjectId,
        status: "pending",
        awardedAt: now,
        sourceVisitId: null,
        ruleVersion: 1
      });
    }
  };
  collect(config?.awards?.geographicRegionCommemorativeStamps, GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS,
    COLLECTION_TYPES.geographicRegion, rules.geographicRegion || (eligible && ((_, stamp) => eligible.regions.has(stamp.awardId))));
  collect(config?.awards?.continentCommemorativeStamps, CONTINENT_COMMEMORATIVE_STAMPS,
    COLLECTION_TYPES.continent, rules.continent || (eligible && ((_, stamp) => eligible.continents.has(stamp.awardId))));
  collect(config?.awards?.worldExplorationStamp, [WORLD_EXPLORER_STAMP],
    COLLECTION_TYPES.world, rules.world || (eligible && (() => eligible.world)));
  return result;
}
