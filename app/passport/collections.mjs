// Four collection objects must stay distinct:
//   1. country/region stamp        -> country:<ISO>
//   2. local specialty cuisine     -> cuisine-region:<cuisine-region-id>
//   3. geographic-region memorial  -> geo-region:<stable-region-id>
//   4. continent memorial          -> continent-stamp:<continent-id>
//
// This module owns IDs and artwork for the two memorial collections. It does
// not change country placement, restaurant taxonomy or map data. No award
// thresholds are approved yet, so evaluateCommemorativeAwards returns [] until
// the owner supplies rules and enables the matching feature flag.
import { starterContinents, themes } from "./themes.mjs";
import { continentCommemorativePath, geographicRegionCommemorativePath } from "./artwork.mjs";

export const COLLECTION_TYPES = Object.freeze({
  country: "country",
  localCuisine: "cuisine-region",
  geographicRegion: "geographic-region",
  continent: "continent-commemorative"
});

export const COLLECTION_ID_PREFIX = Object.freeze({
  country: "country:",
  localCuisine: "cuisine-region:",
  geographicRegion: "geo-region:",
  continent: "continent-stamp:"
});

function region(id, names, extra = {}) {
  return Object.freeze({
    id,
    awardId: `${COLLECTION_ID_PREFIX.geographicRegion}${id}`,
    type: COLLECTION_TYPES.geographicRegion,
    subjectId: id,
    names: Object.freeze(names),
    artwork: geographicRegionCommemorativePath(id),
    artworkStatus: "reserved",
    mappingStatus: extra.mappingStatus || "owner-list-pending",
    approved: false,
    countryIds: extra.countryIds ? Object.freeze(extra.countryIds) : null
  });
}

// Explicitly named examples plus the owner's South America / Oceania / Asia
// planning. Country lists below are drafts for artwork planning only and must
// not be read by restaurant resolution or the map. The 25 completed center
// artworks for Asia, Africa, Europe and North America still need the owner's
// final region list before their IDs can be registered.
export const GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS = Object.freeze([
  region("east-asia", { "zh-CN": "东亚", "ja-JP": "東アジア", "en-US": "East Asia" }),
  region("western-europe", { "zh-CN": "西欧", "ja-JP": "西ヨーロッパ", "en-US": "Western Europe" }),
  region("north-africa", { "zh-CN": "北非", "ja-JP": "北アフリカ", "en-US": "North Africa" }),
  region("caribbean", { "zh-CN": "加勒比海", "ja-JP": "カリブ海", "en-US": "Caribbean" }),
  region("caucasus", { "zh-CN": "高加索", "ja-JP": "コーカサス", "en-US": "Caucasus" }),
  region("northern-south-america", { "zh-CN": "北部南美", "ja-JP": "南米北部", "en-US": "Northern South America" },
    { countryIds: ["co", "ve"], mappingStatus: "draft-owner-plan" }),
  region("andes", { "zh-CN": "安第斯地区", "ja-JP": "アンデス", "en-US": "Andes" },
    { countryIds: ["ec", "pe", "bo"], mappingStatus: "draft-owner-plan" }),
  region("eastern-south-america", { "zh-CN": "东部南美", "ja-JP": "南米東部", "en-US": "Eastern South America" },
    { countryIds: ["br"], mappingStatus: "draft-owner-plan" }),
  region("guianas", { "zh-CN": "圭亚那地区", "ja-JP": "ギアナ", "en-US": "Guianas" },
    { countryIds: ["gy", "sr", "gf"], mappingStatus: "draft-owner-plan" }),
  region("southern-cone", { "zh-CN": "南锥体", "ja-JP": "南コーン", "en-US": "Southern Cone" },
    { countryIds: ["ar", "cl", "uy", "py"], mappingStatus: "draft-owner-plan" }),
  region("australia-new-zealand", { "zh-CN": "澳新", "ja-JP": "豪州・ニュージーランド", "en-US": "Australia & New Zealand" }),
  region("melanesia", { "zh-CN": "美拉尼西亚", "ja-JP": "メラネシア", "en-US": "Melanesia" }),
  region("micronesia", { "zh-CN": "密克罗尼西亚", "ja-JP": "ミクロネシア", "en-US": "Micronesia" }),
  region("polynesia", { "zh-CN": "波利尼西亚", "ja-JP": "ポリネシア", "en-US": "Polynesia" })
]);

// A continent memorial is a separate collectible from the continent passport.
// It never reuses a volume ID and is never placed into passport pages by this
// module.
export const CONTINENT_COMMEMORATIVE_STAMPS = Object.freeze(starterContinents.map((continentId) => Object.freeze({
  id: `${COLLECTION_ID_PREFIX.continent}${continentId}`,
  awardId: `${COLLECTION_ID_PREFIX.continent}${continentId}`,
  type: COLLECTION_TYPES.continent,
  subjectId: continentId,
  names: Object.freeze(Object.fromEntries(themes[continentId].names.map((name, index) =>
    [["zh-CN", "ja-JP", "en-US"][index], name]))),
  artwork: continentCommemorativePath(continentId),
  artworkStatus: "reserved",
  approved: false
})));

export const COMMEMORATIVE_STAMPS = Object.freeze([
  ...GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS,
  ...CONTINENT_COMMEMORATIVE_STAMPS
]);

export function commemorativeStampByAwardId(awardId) {
  return COMMEMORATIVE_STAMPS.find((stamp) => stamp.awardId === awardId) || null;
}

export function commemorativeStampTitle(stamp, locale = "zh-CN") {
  return stamp?.names?.[locale] || stamp?.names?.["zh-CN"] || stamp?.subjectId || "";
}

// Reward-rule interface. A rule is a pure predicate supplied by the owner's
// approved policy and receives (state, stamp). With no rule registered, no
// memorial stamp is issued, even if the feature flag is on.
export function evaluateCommemorativeAwards(state, { config = {}, rules = {}, now = new Date().toISOString() } = {}) {
  const awarded = new Set((state?.awards || []).map((award) => award.id));
  const result = [];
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
        title: stamp.names?.[state?.locale] || stamp.names?.["zh-CN"] || stamp.subjectId,
        status: "pending",
        awardedAt: now,
        sourceVisitId: null,
        ruleVersion: 1
      });
    }
  };
  collect(config?.awards?.geographicRegionCommemorativeStamps, GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS,
    COLLECTION_TYPES.geographicRegion, rules.geographicRegion);
  collect(config?.awards?.continentCommemorativeStamps, CONTINENT_COMMEMORATIVE_STAMPS,
    COLLECTION_TYPES.continent, rules.continent);
  return result;
}
