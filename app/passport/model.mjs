import { clone } from "../catalog/domain.mjs";
import { LEGACY_POSTCARD_STYLE_IDS, POSTCARD_DEFAULT_STYLE, POSTCARD_MAX_IMAGES, POSTCARD_MODES, POSTCARD_STYLE_IDS } from "../postcards/contract.mjs";
import { allCountries, allGeographicCountryMappings, isArchivedCountryId } from "../catalog/archive.mjs";
import { isPublicRestaurant } from "../catalog/eligibility.mjs";

import { continents, starterContinents } from "./themes.mjs";
import { COLLECTION_TYPES, evaluateCommemorativeAwards } from "./collections.mjs";
import { memorialRevocation, mergeMemorialRevocations, validMemorialRevocation } from "./memorial-revocations.mjs";

export const USER_SCHEMA_VERSION = 3;

export function createUserState() {
  return { schemaVersion: USER_SCHEMA_VERSION, locale: "zh-CN", passport: null, volumes: [], visits: [], awards: [], placements: [], favorites: [], postcards: [], visitTombstones: [], settings: { reminders: false, postcardStyleId: POSTCARD_DEFAULT_STYLE } };
}

function defaultId(prefix) {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID()}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
function bounded(value) { return Math.max(0, Math.min(1, Number.isFinite(Number(value)) ? Number(value) : .5)); }
function pageCount(config) {
  const range = config?.prototype?.pageCountRange || [1, 64];
  const value = Number(config?.prototype?.pageCount);
  if (!Number.isInteger(value)) return 8;
  return Math.max(range[0], Math.min(range[1], value));
}
function awardId(type, subject) { return `${type}:${subject}`; }
function awardExists(state, id) { return state.awards.some((award) => award.id === id); }

function ensurePassport(state, now, idFactory) {
  state.passport ??= { id: idFactory("passport"), claimedAt: now, activeVolumeId: null, starterContinentId: null };
  return state.passport;
}

function unlockContinent(state, continentId, { config, now, idFactory, reason, sourceVisitId = null }) {
  const owned = state.volumes.find((volume) => volume.continentId === continentId);
  if (owned) return owned;
  const passport = ensurePassport(state, now, idFactory);
  const id = idFactory("volume"), count = pageCount(config);
  const volume = { id, number: 1, continentId, themeId: continentId, pageCount: count,
    pageIds: Array.from({ length: count }, (_, index) => `${id}-page-${index + 1}`), activePage: 0,
    createdAt: now, unlockedAt: now, unlockReason: reason, sourceVisitId };
  state.volumes.push(volume);
  // A first visit can unlock a continent before the user has chosen a starter
  // passport. Make the newly unlocked volume active so the passport reader
  // opens it instead of showing the starter picker again.
  if (!passport.activeVolumeId) passport.activeVolumeId = id;
  return volume;
}

function unlockCommemorative(state, options) {
  if (starterContinents.every((id) => state.volumes.some((volume) => volume.continentId === id))) {
    unlockContinent(state, "antarctica", { ...options, reason: "commemorative" });
  }
}

function continentResolver(taxonomy = {}) {
  const countries = new Map(allCountries(taxonomy).map(({ id, productContinent }) => [id, taxonomy.continentIds?.[productContinent]]));
  const regions = new Map((taxonomy.cuisineRegions || []).map(({ id, countryId }) => [id, countryId]));
  return ({ type, subjectId }) => {
    const country = type === "country" ? subjectId : type === "cuisine-region" ? regions.get(subjectId) : null;
    const id = countries.get(country);
    return starterContinents.includes(id) ? id : null;
  };
}

export function claimPassport(state, { continentId, config, now = new Date().toISOString(), idFactory = defaultId } = {}) {
  if (!starterContinents.includes(continentId) || state.passport?.starterContinentId) return state;
  const next = clone(state);
  const volume = unlockContinent(next, continentId, { config, now, idFactory, reason: "starter" });
  Object.assign(next.passport, { activeVolumeId: volume.id, starterContinentId: continentId });
  const id = awardId("journey", "begins");
  const existing = next.awards.find((award) => award.id === id);
  if (existing?.status === "pending") existing.continentId = continentId;
  if (!existing && config?.awards?.journeyBegins !== false) {
    next.awards.push({ id, type: "journey", subjectId: "journey-begins", continentId, titleKey: "journeyBegins", status: "pending", awardedAt: now, sourceVisitId: null });
  }
  unlockCommemorative(next, { config, now, idFactory });
  return next;
}

export function completePassportMigration(state, taxonomy, { config, now = new Date().toISOString(), idFactory = defaultId, rows = [] } = {}) {
  if (!taxonomy?.continentIds) return state;
  const resolve = continentResolver(taxonomy);
  const routes = state.awards.filter((award) => !award.continentId && resolve(award));
  const byAward = new Map(state.awards.map((award) => [award.id, award]));
  const rowsById = new Map((rows || []).filter((row) => row?.id).map((row) => [row.id, row]));
  const missing = [];
  const continents = new Set();
  for (const award of state.awards || []) {
    if (award.continentId && !state.volumes.some((volume) => volume.continentId === award.continentId)) {
      continents.add(award.continentId);
    }
  }
  for (const visit of state.visits || []) {
    const row = rowsById.get(visit.restaurantId);
    if (!row) continue;
    for (const item of enabledAwardCandidates(row, config)) {
      const id = awardId(item.type, item.subjectId), continentId = resolve(item);
      if (!continentId) continue;
      if (!state.volumes.some((volume) => volume.continentId === continentId)) continents.add(continentId);
      if (!byAward.has(id)) missing.push({ id, ...item, continentId, title: row.localized?.cuisine?.[state.locale] || row.cuisine || row.country || item.subjectId, status: "pending", awardedAt: now, sourceVisitId: visit.id });
    }
  }
  if (!routes.length && !missing.length && !continents.size) return state;
  const next = clone(state);
  const nextByAward = new Map(next.awards.map((award) => [award.id, award]));
  for (const award of routes) {
    const continentId = resolve(award);
    nextByAward.get(award.id).continentId = continentId;
    unlockContinent(next, continentId, { config, now, idFactory, reason: "legacy" });
  }
  for (const continentId of continents) unlockContinent(next, continentId, { config, now, idFactory, reason: "backfill" });
  for (const award of missing) {
    if (!awardExists(next, award.id)) next.awards.push(award);
  }
  unlockCommemorative(next, { config, now, idFactory });
  return next;
}

export function awardCandidatesForRestaurant(row) {
  if (!isPublicRestaurant(row)) return [];
  const verified = row.release_status === "verified" || [row.verification_level, row.status].some((value) => typeof value === "string" && /店铺与菜系已核实/.test(value));
  if (!verified) return [];
  const countries = new Set((row.cuisine_country_ids || []).filter(Boolean));
  if (row.country_id) countries.add(row.country_id);
  const countryId = row.passport_award_country_id || row.country_id || (countries.size === 1 ? [...countries][0] : null);
  const ids = (row.passport_award_cuisine_region_ids || row.cuisine_region_ids || []).filter((id) => typeof id === "string" && id.trim());
  const regionIds = [...new Set(ids)];
  const candidates = [];
  if (countryId && countryId !== "tw" && !isArchivedCountryId(countryId)) candidates.push({ type: "country", subjectId: countryId });
  if (regionIds.length === 1 && (countries.size <= 1 || row.passport_award_cuisine_region_ids?.length) && row.cuisine_region_status !== "unverified") candidates.push({ type: "cuisine-region", subjectId: regionIds[0] });
  return candidates;
}

export function localCuisineStampsEnabled(config = {}) {
  return config?.awards?.localCuisineStampsEnabled === true;
}

export function enabledAwardCandidates(row, config = {}) {
  return awardCandidatesForRestaurant(row).filter((item) => {
    // Archived country IDs (and Taiwan, which uses China L4 nodes) must never
    // receive new country stamps; historical records remain readable.
    if (item.type === "country" && (isArchivedCountryId(item.subjectId) || item.subjectId === "tw")) return false;
    // The product is hiding local-cuisine collection for now. Keep the award
    // algorithm intact and gate only new issuance/backfill behind this flag.
    if (item.type === "cuisine-region" && !localCuisineStampsEnabled(config)) return false;
    return config.awards?.[item.type === "country" ? "firstCountryVisit" : "firstVerifiedLocalCuisineVisit"] !== false;
  });
}

function visitPhotos(details = {}) {
  const raw = Array.isArray(details.photos) ? details.photos : (typeof details.photoData === "string" ? [details.photoData] : []);
  return raw.filter((value) => typeof value === "string" && value.startsWith("data:image/")).slice(0, POSTCARD_MAX_IMAGES);
}

export function recordVisit(state, row, details = {}, { now = new Date().toISOString(), idFactory = defaultId, config = {}, taxonomy, rows = [] } = {}) {
  if (!isPublicRestaurant(row) || typeof row.id !== "string" || !row.id) throw new Error("restaurant_not_eligible_for_checkin");
  const base = state || createUserState();
  const requestId = typeof details.requestId === "string" && /^[A-Za-z0-9._:-]{1,140}$/.test(details.requestId) ? details.requestId : null;
  if (requestId) {
    const existing = (base.visits || []).find((item) => item?.clientRequestId === requestId);
    if (existing) return { state: clone(base), visit: existing, newAwards: [], unlocked: [], duplicate: true };
  }
  const next = clone(base);
  next.postcards = Array.isArray(next.postcards) ? next.postcards : [];
  const visitId = idFactory("visit"), date = /^\d{4}-\d{2}-\d{2}$/.test(details.visitedOn || "") ? details.visitedOn : now.slice(0, 10);
  const photos = visitPhotos(details);
  const visit = { id: visitId, restaurantId: row.id, visitedOn: date, note: typeof details.note === "string" ? details.note.trim().slice(0, 2000) : "", photoData: photos[0] || null, createdAt: now, storage: "device-only" };
  if (photos.length) visit.photos = photos;
  if (requestId) visit.clientRequestId = requestId;
  next.visits.push(visit);
  const resolve = continentResolver(taxonomy);
  const before = next.volumes.length;
  for (const item of enabledAwardCandidates(row, config)) {
    const id = awardId(item.type, item.subjectId), continentId = resolve(item);
    if (taxonomy?.continentIds && !continentId) continue;
    if (continentId) unlockContinent(next, continentId, { config, now, idFactory, reason: "visit", sourceVisitId: visitId });
    if (!awardExists(next, id)) next.awards.push({ id, ...item, continentId,
      title: row.localized?.cuisine?.[next.locale] || row.cuisine || row.country || item.subjectId,
      status: "pending", awardedAt: now, sourceVisitId: visitId });
  }
  const catalog = rows.length ? rows : [row];
  for (let stage = 0; stage < 3; stage++) {
    const additions = evaluateCommemorativeAwards(next, { config, taxonomy, rows: catalog, now });
    if (!additions.length) break;
    next.awards.push(...additions.map((award) => ({ ...award, sourceVisitId: visitId })));
  }
  unlockCommemorative(next, { config, now, idFactory });
  return { state: next, visit, newAwards: next.awards.filter((award) => award.sourceVisitId === visitId), unlocked: next.volumes.slice(before) };
}

export function removeVisit(state, visitId, { rows = [], config = {}, taxonomy } = {}) {
  const current = state || createUserState();
  const visit = (current.visits || []).find((item) => item?.id === visitId);
  if (!visit) return { state: current, removed: false, removedAwards: [], removedVolumes: [] };
  const next = clone(current);
  next.visits = next.visits.filter((item) => item.id !== visitId);
  next.postcards = (next.postcards || []).filter((item) => item?.visitId !== visitId);
  next.visitTombstones = [...new Set([...(next.visitTombstones || []), visitId])].sort();
  const rowsById = new Map((rows || []).filter((row) => row?.id).map((row) => [row.id, row]));
  const resolve = continentResolver(taxonomy);
  const supported = new Set(), neededContinents = new Set();
  for (const remaining of next.visits) {
    const row = rowsById.get(remaining.restaurantId);
    if (!row) continue;
    for (const item of awardCandidatesForRestaurant(row)) {
      supported.add(awardId(item.type, item.subjectId));
      const continentId = resolve(item);
      if (continentId) neededContinents.add(continentId);
    }
  }
  // Revoke unsupported country/region awards. If a remaining visit has no
  // catalog row, only awards explicitly sourced by the deleted visit are safe
  // to revoke; initial, memorial and otherwise sourced awards stay untouched.
  const unresolvedVisit = next.visits.some((remaining) => !rowsById.has(remaining.restaurantId));
  const removedAwards = next.awards.filter((award) =>
    ["country", "cuisine-region"].includes(award.type) && !supported.has(award.id) &&
    // Archived country awards are historical records. They are not supported
    // by current visits, but deleting an unrelated visit must not purge them;
    // only deleting the visit explicitly linked as their source may revoke one.
    !(award.type === "country" && isArchivedCountryId(award.subjectId) && award.sourceVisitId !== visitId) &&
    (award.sourceVisitId === visitId || !unresolvedVisit));
  const removedAwardIds = new Set(removedAwards.map((award) => award.id));
  next.awards = next.awards.filter((award) => !removedAwardIds.has(award.id));
  const mappingList = allGeographicCountryMappings(taxonomy);
  const mappings = new Set(mappingList.filter(item => item.regionIds?.length).map(item => item.countryId));
  const completeMemorialCatalog = !unresolvedVisit && rowsById.has(visit.restaurantId) && current.awards.filter(award => award.type === "country").every(award => mappings.has(award.subjectId));
  if (completeMemorialCatalog && mappingList.length && ["geographicRegionCommemorativeStamps", "continentCommemorativeStamps", "worldExplorationStamp"].some((key) => config?.awards?.[key] === true)) {
    const memorialTypes = new Set([COLLECTION_TYPES.geographicRegion, COLLECTION_TYPES.continent, COLLECTION_TYPES.world]);
    const base = { ...next, awards: next.awards.filter((award) => !memorialTypes.has(award.type)) };
    const allMemorials = { ...config, awards: { ...config.awards, geographicRegionCommemorativeStamps: true, continentCommemorativeStamps: true, worldExplorationStamp: true } };
    for (let stage = 0; stage < 3; stage++) {
      const additions = evaluateCommemorativeAwards(base, { config: allMemorials, taxonomy, rows });
      if (!additions.length) break;
      base.awards.push(...additions);
    }
    const valid = new Set(base.awards.map((award) => award.id));
    for (const award of next.awards.filter((award) => memorialTypes.has(award.type) && !valid.has(award.id))) {
      removedAwards.push(award);
      next.memorialRevocations = mergeMemorialRevocations(next.memorialRevocations || [], [memorialRevocation(award, visitId)]);
      removedAwardIds.add(award.id);
    }
    next.awards = next.awards.filter((award) => !removedAwardIds.has(award.id));
  }
  next.placements = next.placements.filter((placement) => !removedAwardIds.has(placement.awardId));
  for (const award of next.awards) if (award.continentId) neededContinents.add(award.continentId);
  const removableReasons = new Set(["visit", "legacy", "backfill", "commemorative"]);
  const removedVolumes = next.volumes.filter((volume) =>
    volume.unlockReason !== "starter" && removableReasons.has(volume.unlockReason) &&
    !neededContinents.has(volume.continentId) && !next.placements.some(placement => placement.volumeId === volume.id));
  const keptVolumes = next.volumes.filter((volume) => !removedVolumes.includes(volume));
  const keptVolumeIds = new Set(keptVolumes.map((volume) => volume.id));
  next.volumes = keptVolumes;
  next.placements = next.placements.filter((placement) => keptVolumeIds.has(placement.volumeId));
  if (next.passport && !keptVolumeIds.has(next.passport.activeVolumeId))
    next.passport = { ...next.passport, activeVolumeId: keptVolumes[0]?.id || null };
  return { state: next, removed: true, removedAwards, removedVolumes };
}

export function pendingAwards(state) {
  return (state?.awards || []).filter(award => award.status === "pending");
}
export function activeVolume(state) { return (state?.volumes || []).find((volume) => volume.id === state?.passport?.activeVolumeId) || null; }

export function selectPassportVolume(state, volumeId) {
  if (!state.passport || !state.volumes.some((volume) => volume.id === volumeId && volume.continentId) ||
      state.passport.activeVolumeId === volumeId) return state;
  return { ...state, passport: { ...state.passport, activeVolumeId: volumeId } };
}

export function setActivePage(state, pageIndex, volumeId = state?.passport?.activeVolumeId) {
  const volume = state.volumes.find((item) => item.id === volumeId);
  if (!volume || !Number.isInteger(pageIndex)) return state;
  const activePage = Math.max(0, Math.min(volume.pageCount - 1, pageIndex));
  if (activePage === volume.activePage) return state;
  return { ...state, volumes: state.volumes.map((book) => book === volume ? { ...book, activePage } : book) };
}

export function placeAward(state, { awardId: id, volumeId = state?.passport?.activeVolumeId, pageIndex, x = .5, y = .5 }, { now = new Date().toISOString(), idFactory = defaultId } = {}) {
  const next = clone(state), award = next.awards.find((item) => item.id === id), volume = next.volumes.find((item) => item.id === volumeId);
  if (!award || award.status !== "pending" || !volume?.continentId || !Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= volume.pageCount) return { state: next, placement: null, placed: false };
  const placement = { id: idFactory("placement"), awardId: award.id, volumeId, pageId: volume.pageIds[pageIndex], pageIndex, x: bounded(x), y: bounded(y), placedAt: now };
  next.placements.push(placement);
  award.status = "placed";
  award.placementId = placement.id;
  volume.activePage = pageIndex;
  return { state: next, placement, placed: true };
}

export function stampReprintAvailable(state, placement) {
  if (!placement || placement.reprintId) return false;
  const award = state.awards.find((item) => item.id === placement.awardId);
  return award?.status === "placed" && award.placementId === placement.id;
}

export function reprintStamp(state, { placementId, volumeId, pageIndex, x, y, reprintId },
  { now = new Date().toISOString() } = {}) {
  const previous = state.placements.find((item) => item.id === placementId);
  if (previous?.reprintId) {
    return { state, placement: previous, placed: previous.reprintId === reprintId };
  }
  const volume = state.volumes.find((item) => item.id === volumeId);
  if (!stampReprintAvailable(state, previous) || !volume?.continentId ||
      !Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= volume.pageCount ||
      ![x, y].every((point) => Number.isFinite(point) && point >= 0 && point <= 1) ||
      typeof reprintId !== "string" || !reprintId || reprintId.length > 100) {
    return { state, placement: null, placed: false };
  }
  const placement = { ...previous, volumeId, pageIndex, pageId: volume.pageIds[pageIndex], x, y, reprintId, reprintedAt: now };
  const next = {
    ...state,
    placements: state.placements.map((item) => item === previous ? placement : item),
    volumes: state.volumes.map((item) => item === volume ? { ...item, activePage: pageIndex } : item)
  };
  return { state: next, placement, placed: true };
}

export function toggleFavorite(state, restaurantId, { now = new Date().toISOString() } = {}) {
  const next = clone(state), index = next.favorites.findIndex((item) => item.restaurantId === restaurantId);
  if (index >= 0) next.favorites.splice(index, 1);
  else if (restaurantId) next.favorites.push({ restaurantId, addedAt: now });
  return next;
}

function postcardRecord(entry, { now, idFactory, existing = null }) {
  const styleId = POSTCARD_STYLE_IDS.includes(entry?.styleId) || LEGACY_POSTCARD_STYLE_IDS.includes(entry?.styleId) ? POSTCARD_DEFAULT_STYLE : POSTCARD_DEFAULT_STYLE;
  const mode = entry?.mode === POSTCARD_MODES.IMAGE_ONLY || entry?.mode === POSTCARD_MODES.IMAGE_AND_TEXT || entry?.mode === POSTCARD_MODES.TEXT_ONLY
    ? entry.mode : POSTCARD_MODES.TEXT_ONLY;
  const generation = Number.isInteger(entry?.generation) && entry.generation >= 0 ? entry.generation : 0;
  const requestedJobId = typeof entry.jobId === "string" && /^[A-Za-z0-9._:-]{1,140}$/.test(entry.jobId) ? entry.jobId : null;
  const jobId = requestedJobId || (typeof existing?.jobId === "string" && /^[A-Za-z0-9._:-]{1,140}$/.test(existing.jobId) ? existing.jobId : null);
  return {
    id: existing?.id || idFactory("postcard"),
    visitId: String(entry.visitId),
    restaurantId: typeof entry.restaurantId === "string" && entry.restaurantId ? entry.restaurantId.slice(0, 140) : null,
    styleId, mode, generation,
    ...(jobId ? { jobId } : {}),
    createdAt: existing?.createdAt || now
  };
}

export function upsertPostcardFavorite(state, entry, { now = new Date().toISOString(), idFactory = defaultId } = {}) {
  if (!entry || typeof entry.visitId !== "string" || !entry.visitId || entry.visitId.length > 140) return clone(state);
  if (!state || typeof state !== "object") return state;
  const next = clone(state);
  const list = Array.isArray(next.postcards) ? next.postcards : [];
  const index = list.findIndex((item) => item?.visitId === entry.visitId);
  const record = postcardRecord(entry, { now, idFactory, existing: index >= 0 ? list[index] : null });
  if (index >= 0) list[index] = record; else list.push(record);
  next.postcards = list;
  return next;
}

export function removePostcardFavorite(state, visitId) {
  if (!state || typeof state !== "object" || !Array.isArray(state.postcards)) return state;
  const next = clone(state);
  next.postcards = next.postcards.filter((item) => item?.visitId !== visitId);
  return next;
}

export function explorationSummary(state, { rows = [], taxonomy } = {}) {
  const unique = (type) => new Set((state?.awards || []).filter((award) => award.type === type).map((award) => award.subjectId));
  const countries = unique("country"), cuisineRegions = unique("cuisine-region");
  const rowsById = new Map((rows || []).filter((row) => row?.id).map((row) => [row.id, row]));
  const countriesById = new Map(allCountries(taxonomy).filter((country) => country?.id).map((country) => [country.id, country]));
  const exploredCountries = new Set(), geographicRegions = new Set();
  for (const visit of state?.visits || []) {
    const row = rowsById.get(visit.restaurantId);
    if (!row) continue;
    const countryId = row.passport_award_country_id || row.country_id;
    if (countryId) {
      countries.add(countryId);
      exploredCountries.add(countryId);
    }
    const regionId = countriesById.get(countryId)?.regionId || countriesById.get(countryId)?.primaryRegionId;
    if (regionId) geographicRegions.add(regionId);
    const regionIds = [...new Set(row.passport_award_cuisine_region_ids || row.cuisine_region_ids || [])].filter(Boolean);
    if (regionIds.length === 1 && row.cuisine_region_status !== "unverified") cuisineRegions.add(regionIds[0]);
  }
  return { countries: countries.size, exploredCountries: exploredCountries.size,
    geographicRegions: geographicRegions.size, cuisineRegions: cuisineRegions.size,
    visits: state?.visits?.length || 0, stamps: state?.awards?.length || 0 };
}

export function validateUserState(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { valid: false, errors: ["not_an_object"] };
  const errors = [];
  if (value.schemaVersion !== USER_SCHEMA_VERSION) errors.push("unsupported_schema_version");
  for (const key of ["volumes", "visits", "awards", "placements", "favorites"]) if (!Array.isArray(value[key])) errors.push(`invalid_${key}`);
  if (value.visitTombstones !== undefined && (!Array.isArray(value.visitTombstones) ||
      value.visitTombstones.some((id) => typeof id !== "string" || !id || id.length > 140))) errors.push("invalid_visit_tombstones");
  if (value.memorialRevocations !== undefined && (!Array.isArray(value.memorialRevocations) ||
      value.memorialRevocations.some(record => !validMemorialRevocation(record, value.visitTombstones || [])))) errors.push("invalid_memorial_revocations");
  if (value.visits.some((visit) => visit?.photos !== undefined && (!Array.isArray(visit.photos) ||
      visit.photos.length > POSTCARD_MAX_IMAGES ||
      visit.photos.some((photo) => typeof photo !== "string" || !photo.startsWith("data:image/"))))) errors.push("invalid_visit_photos");
  if (value.postcards !== undefined && (!Array.isArray(value.postcards) ||
      value.postcards.some((record) => !record || typeof record !== "object" ||
        typeof record.id !== "string" || !record.id || record.id.length > 140 ||
        typeof record.visitId !== "string" || !record.visitId || record.visitId.length > 140 ||
        (record.restaurantId != null && (typeof record.restaurantId !== "string" || record.restaurantId.length > 140)) ||
        !(POSTCARD_STYLE_IDS.includes(record.styleId) || LEGACY_POSTCARD_STYLE_IDS.includes(record.styleId)) ||
        ![POSTCARD_MODES.TEXT_ONLY, POSTCARD_MODES.IMAGE_ONLY, POSTCARD_MODES.IMAGE_AND_TEXT].includes(record.mode) ||
        !Number.isInteger(record.generation) || record.generation < 0 || record.generation > 100000 ||
        (record.jobId !== undefined && (typeof record.jobId !== "string" || !/^[A-Za-z0-9._:-]{1,140}$/.test(record.jobId))) ||
        typeof record.createdAt !== "string" || !Number.isFinite(Date.parse(record.createdAt))))) errors.push("invalid_postcards");
  if (errors.length) return { valid: false, errors };
  const volumes = new Map(value.volumes.map((item) => [item?.id, item]));
  if (volumes.size !== value.volumes.length || volumes.has(undefined)) errors.push("invalid_volume_ids");
  for (const volume of volumes.values()) {
    if (!volume || !Array.isArray(volume.pageIds) || !Number.isInteger(volume.pageCount) || volume.pageCount < 1 ||
        volume.pageIds.length !== volume.pageCount || new Set(volume.pageIds).size !== volume.pageCount ||
        !Number.isInteger(volume.activePage) || volume.activePage < 0 || volume.activePage >= volume.pageCount ||
        (volume.continentId ? !continents.includes(volume.continentId) || volume.themeId !== volume.continentId : volume.themeId !== "archive")) {
      errors.push("invalid_volume");
    }
  }
  if (value.passport?.activeVolumeId && !volumes.has(value.passport.activeVolumeId)) errors.push("active_volume_missing");
  for (const placement of value.placements) {
    const volume = volumes.get(placement?.volumeId);
    if (!volume) { errors.push("placement_volume_missing"); continue; }
    if (volume.pageIds?.[placement.pageIndex] !== placement.pageId) errors.push("placement_page_missing");
    if (![placement.x, placement.y].every((point) => Number.isFinite(point) && point >= 0 && point <= 1)) errors.push("placement_out_of_bounds");
    if (placement.reprintId !== undefined || placement.reprintedAt !== undefined) {
      if (typeof placement.reprintId !== "string" || !placement.reprintId || placement.reprintId.length > 100 ||
          typeof placement.reprintedAt !== "string" || !Number.isFinite(Date.parse(placement.reprintedAt))) errors.push("invalid_stamp_reprint");
    }
  }
  if (value.locale && !["zh-CN", "ja-JP", "en-US"].includes(value.locale)) errors.push("unsupported_locale");
  return { valid: errors.length === 0, errors };
}
