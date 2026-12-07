import { DATA_SCHEMA_VERSION, clone } from "../catalog/domain.mjs";
import { isPublicRestaurant } from "../catalog/eligibility.mjs";

export function createUserState() {
  return { schemaVersion: DATA_SCHEMA_VERSION, locale: "zh-CN", passport: null, volumes: [], visits: [], awards: [], placements: [], favorites: [], settings: { reminders: false } };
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

export function claimPassport(state, { config, now = new Date().toISOString(), idFactory = defaultId } = {}) {
  const next = clone(state || createUserState());
  if (next.passport) return next;
  const volumeId = idFactory("volume"), pageTotal = pageCount(config);
  next.passport = { id: idFactory("passport"), claimedAt: now, activeVolumeId: volumeId };
  next.volumes.push({ id: volumeId, number: 1, pageCount: pageTotal, pageIds: Array.from({ length: pageTotal }, (_, index) => `${volumeId}-page-${index + 1}`), activePage: 0, theme: config?.prototype?.coverTheme || "forest-green-gold-paper", themeStatus: "prototype", createdAt: now });
  const id = awardId("journey", "begins");
  if (config?.awards?.journeyBegins !== false && !awardExists(next, id)) next.awards.push({ id, type: "journey", subjectId: "journey-begins", titleKey: "journeyBegins", status: "pending", awardedAt: now, sourceVisitId: null });
  return next;
}

export function awardCandidatesForRestaurant(row) {
  if (!isPublicRestaurant(row)) return [];
  const verified = row.release_status === "verified" || [row.verification_level, row.status].some((value) => typeof value === "string" && /店铺与菜系已核实/.test(value));
  if (!verified) return [];
  const countries = new Set((row.cuisine_country_ids || []).filter(Boolean));
  if (row.country_id) countries.add(row.country_id);
  const countryId = row.passport_award_country_id || (countries.size === 1 ? [...countries][0] : null);
  const ids = (row.passport_award_cuisine_region_ids || row.cuisine_region_ids || []).filter((id) => typeof id === "string" && id.trim());
  const regionIds = [...new Set(ids)];
  const candidates = [];
  if (countryId && countries.size <= 1) candidates.push({ type: "country", subjectId: countryId });
  if (regionIds.length === 1 && row.cuisine_region_status !== "unverified") candidates.push({ type: "cuisine-region", subjectId: regionIds[0] });
  return candidates;
}

export function enabledAwardCandidates(row, config = {}) {
  return awardCandidatesForRestaurant(row).filter((item) =>
    config.awards?.[item.type === "country" ? "firstCountryVisit" : "firstVerifiedLocalCuisineVisit"] !== false);
}

export function recordVisit(state, row, details = {}, { now = new Date().toISOString(), idFactory = defaultId, config = {} } = {}) {
  if (!isPublicRestaurant(row) || typeof row.id !== "string" || !row.id) throw new Error("restaurant_not_eligible_for_checkin");
  const next = clone(state || createUserState());
  const visitId = idFactory("visit"), date = /^\d{4}-\d{2}-\d{2}$/.test(details.visitedOn || "") ? details.visitedOn : now.slice(0, 10);
  const visit = { id: visitId, restaurantId: row.id, visitedOn: date, note: typeof details.note === "string" ? details.note.trim().slice(0, 2000) : "", photoData: typeof details.photoData === "string" && details.photoData.startsWith("data:image/") ? details.photoData : null, createdAt: now, storage: "device-only" };
  next.visits.push(visit);
  for (const item of enabledAwardCandidates(row, config)) {
    const id = awardId(item.type, item.subjectId);
    if (!awardExists(next, id)) next.awards.push({ id, ...item, title: row.localized?.cuisine?.[next.locale] || row.cuisine || row.country || item.subjectId, status: "pending", awardedAt: now, sourceVisitId: visitId });
  }
  return { state: next, visit, newAwards: next.awards.filter((award) => award.sourceVisitId === visitId) };
}

export function pendingAwards(state) { return (state?.awards || []).filter((award) => award.status === "pending"); }
export function activeVolume(state) { return (state?.volumes || []).find((volume) => volume.id === state?.passport?.activeVolumeId) || null; }

export function createPassportVolume(state, { config, now = new Date().toISOString(), idFactory = defaultId } = {}) {
  const next = clone(state || createUserState());
  const id = idFactory("volume"), number = next.volumes.length + 1, count = pageCount(config);
  const volume = { id, number, pageCount: count, pageIds: Array.from({ length: count }, (_, index) => `${id}-page-${index + 1}`), activePage: 0, theme: config?.prototype?.coverTheme || "forest-green-gold-paper", themeStatus: "prototype", createdAt: now };
  next.volumes.push(volume);
  if (!next.passport) next.passport = { id: idFactory("passport"), claimedAt: now, activeVolumeId: id };
  else next.passport.activeVolumeId = id;
  return { state: next, volume };
}

export function setActivePage(state, pageIndex, volumeId = state?.passport?.activeVolumeId) {
  const next = clone(state), volume = next.volumes.find((item) => item.id === volumeId);
  if (!volume || !Number.isInteger(pageIndex)) return next;
  volume.activePage = Math.max(0, Math.min(volume.pageCount - 1, pageIndex));
  return next;
}

export function placeAward(state, { awardId: id, volumeId = state?.passport?.activeVolumeId, pageIndex, x = .5, y = .5 }, { now = new Date().toISOString(), idFactory = defaultId } = {}) {
  const next = clone(state), award = next.awards.find((item) => item.id === id), volume = next.volumes.find((item) => item.id === volumeId);
  if (!award || award.status !== "pending" || !volume || !Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= volume.pageCount) return { state: next, placement: null, placed: false };
  const placement = { id: idFactory("placement"), awardId: award.id, volumeId, pageId: volume.pageIds[pageIndex], pageIndex, x: bounded(x), y: bounded(y), placedAt: now };
  next.placements.push(placement);
  award.status = "placed";
  award.placementId = placement.id;
  volume.activePage = pageIndex;
  return { state: next, placement, placed: true };
}

export function movePlacement(state, placementId, x, y) {
  // A placed stamp is fixed in this prototype; future repositioning needs product approval.
  return clone(state);
}

export function toggleFavorite(state, restaurantId, { now = new Date().toISOString() } = {}) {
  const next = clone(state), index = next.favorites.findIndex((item) => item.restaurantId === restaurantId);
  if (index >= 0) next.favorites.splice(index, 1);
  else if (restaurantId) next.favorites.push({ restaurantId, addedAt: now });
  return next;
}

export function explorationSummary(state) {
  const unique = (type) => new Set((state?.awards || []).filter((award) => award.type === type).map((award) => award.subjectId)).size;
  return { countries: unique("country"), cuisineRegions: unique("cuisine-region"), visits: state?.visits?.length || 0, stamps: state?.awards?.length || 0 };
}

export function validateUserState(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { valid: false, errors: ["not_an_object"] };
  const errors = [];
  if (value.schemaVersion !== DATA_SCHEMA_VERSION) errors.push("unsupported_schema_version");
  for (const key of ["volumes", "visits", "awards", "placements", "favorites"]) if (!Array.isArray(value[key])) errors.push(`invalid_${key}`);
  const volumeIds = new Set((value.volumes || []).map((item) => item.id));
  for (const placement of value.placements || []) {
    if (!volumeIds.has(placement.volumeId)) errors.push("placement_volume_missing");
    if (![placement.x, placement.y].every((point) => Number.isFinite(point) && point >= 0 && point <= 1)) errors.push("placement_out_of_bounds");
  }
  if (value.locale && !["zh-CN", "ja-JP", "en-US"].includes(value.locale)) errors.push("unsupported_locale");
  return { valid: errors.length === 0, errors };
}
