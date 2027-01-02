import { createUserState, validateUserState } from "../passport/model.mjs";
import { normalizeStyleId } from "../postcards/contract.mjs";
import { isRevokedMemorial, mergeMemorialRevocations, validMemorialRevocation } from "../passport/memorial-revocations.mjs";
import { reconcileMemorialEligibility } from "./memorial-reconciliation.mjs";

const fields = {
  passport: ["id", "claimedAt", "activeVolumeId", "starterContinentId"],
  volumes: ["id", "number", "continentId", "themeId", "theme", "themeStatus", "pageCount", "pageIds", "activePage",
    "createdAt", "unlockedAt", "unlockReason", "sourceVisitId"],
  visits: ["id", "restaurantId", "visitedOn", "note", "createdAt"],
  awards: ["id", "type", "subjectId", "continentId", "title", "titleKey", "status", "placementId", "sourceVisitId", "awardedAt"],
  placements: ["id", "awardId", "volumeId", "pageId", "pageIndex", "x", "y", "placedAt", "reprintId", "reprintedAt"],
  favorites: ["restaurantId", "addedAt", "legacyName"]
};
const numericFields = new Set(["number", "pageCount", "activePage", "pageIndex", "x", "y"]);
function select(record, keys) {
  return Object.fromEntries(keys.filter((key) => Object.hasOwn(record || {}, key)).map((key) => {
    const value = record[key];
    if (value == null) return [key, null];
    if (numericFields.has(key) && Number.isFinite(value)) return [key, value];
    if (key === "pageIds" && Array.isArray(value) && value.length <= 64 &&
        value.every((id) => typeof id === "string" && id.length <= 200)) return [key, value];
    if (!numericFields.has(key) && key !== "pageIds" && typeof value === "string" && value.length <= (key === "note" ? 2000 : 256)) {
      return [key, value];
    }
    throw new Error("invalid_snapshot_field");
  }));
}
const rowMap = (list, key) => new Map(list.map((row) => [row[key], row]));
function orderedJson(value) {
  if (Array.isArray(value)) return value.map(orderedJson);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, orderedJson(value[key])]));
}

export function sameAccountSnapshot(a, b) {
  return JSON.stringify(orderedJson(a)) === JSON.stringify(orderedJson(b));
}

const equal = sameAccountSnapshot;

export function hasAccountData(snapshot) {
  if (!snapshot) return false;
  const awards = (snapshot.awards || []).filter((award) =>
    award.type !== "journey" || award.subjectId !== "journey-begins" || award.status === "placed");
  const volumes = (snapshot.volumes || []).filter((volume) => volume.sourceVisitId || (volume.unlockReason && volume.unlockReason !== "starter"));
  return Boolean(snapshot.visits?.length || snapshot.favorites?.length ||
    snapshot.placements?.length || awards.length || volumes.length ||
    snapshot.visitTombstones?.length || snapshot.favoriteTombstones?.length || snapshot.memorialRevocations?.length);
}

export function accountSnapshot(state) {
  const projection = createUserState();
  // Collected postcard references are device-local (like visit photos) and
  // are intentionally excluded from the cloud snapshot size/schema contract.
  delete projection.postcards;
  projection.locale = state.locale;
  projection.passport = state.passport ? select(state.passport, fields.passport) : null;
  for (const key of ["volumes", "visits", "awards", "placements", "favorites"]) {
    projection[key] = state[key].map((row) => select(row, fields[key]));
  }
  projection.settings = {
    reminders: state.settings?.reminders === true,
    postcardStyleId: normalizeStyleId(state.settings?.postcardStyleId),
    dietaryPreferences: {
      halal: state.settings?.dietaryPreferences?.halal === true,
      vegetarian: state.settings?.dietaryPreferences?.vegetarian === true
    }
  };
  projection.favoriteTombstones = [...new Set((state.favoriteTombstones || [])
    .filter((id) => typeof id === "string" && id.length > 0 && id.length <= 140))].sort();
  projection.visitTombstones = [...new Set((state.visitTombstones || [])
    .filter((id) => typeof id === "string" && id.length > 0 && id.length <= 140))].sort();
  if (state.memorialRevocations !== undefined) {
    if (!Array.isArray(state.memorialRevocations) || state.memorialRevocations.some(record => !validMemorialRevocation(record, projection.visitTombstones))) throw new Error("invalid_snapshot");
    projection.memorialRevocations = mergeMemorialRevocations(state.memorialRevocations);
  }
  if (!validateUserState(projection).valid) throw new Error("invalid_snapshot");
  return projection;
}

function combineRows(base, local, remote, key, { allowDeletion = false } = {}) {
  const initial = rowMap(base, key), proposed = rowMap(local, key), current = rowMap(remote, key);
  for (const [id, row] of proposed) {
    if (!current.has(id) && initial.has(id) && allowDeletion) continue;
    if (!current.has(id) || !equal(initial.get(id), row) && equal(initial.get(id), current.get(id))) {
      current.set(id, row);
    }
  }
  if (allowDeletion) {
    for (const [id, row] of initial) {
      if (!proposed.has(id) && equal(row, current.get(id))) current.delete(id);
    }
  }
  return [...current.values()];
}

export function reconcileAccount(base, local, remote, context) {
  const volumeMapping = new Map();
  const remoteBooks = new Map(remote.volumes.filter((volume) => volume.continentId)
    .map((volume) => [`${volume.continentId}/${volume.number}/${volume.pageCount}`, volume]));
  const remappedVolumes = local.volumes.map((volume) => {
    const same = remoteBooks.get(`${volume.continentId}/${volume.number}/${volume.pageCount}`);
    if (!same || same.id === volume.id) return volume;
    volumeMapping.set(volume.id, same);
    return same;
  });
  const localPassport = local.passport && volumeMapping.has(local.passport.activeVolumeId)
    ? { ...local.passport, activeVolumeId: volumeMapping.get(local.passport.activeVolumeId).id } : local.passport;
  const volumes = combineRows(base.volumes, remappedVolumes, remote.volumes, "id");
  const visitTombstones = new Set([...(remote.visitTombstones || []), ...(local.visitTombstones || [])]);
  const visits = combineRows(base.visits, local.visits, remote.visits, "id", { allowDeletion: true })
    .filter((visit) => !visitTombstones.has(visit.id));
  const favoriteTombstones = new Set([...(remote.favoriteTombstones || []), ...(local.favoriteTombstones || [])]);
  const proposedFavorites = rowMap(local.favorites, "restaurantId");
  for (const favorite of base.favorites) {
    if (!proposedFavorites.has(favorite.restaurantId)) favoriteTombstones.add(favorite.restaurantId);
  }
  for (const id of base.favoriteTombstones || []) {
    if (proposedFavorites.has(id)) favoriteTombstones.delete(id);
  }
  const favorites = combineRows(base.favorites, local.favorites, remote.favorites, "restaurantId", { allowDeletion: true })
    .filter((row) => !favoriteTombstones.has(row.restaurantId));
  const memorialRevocations = mergeMemorialRevocations(base.memorialRevocations || [], local.memorialRevocations || [], remote.memorialRevocations || []);
  const activeAwards = state => state.awards.filter(award =>
    !isRevokedMemorial(award, memorialRevocations) &&
    (!(award.type === "country" || award.type === "cuisine-region") ||
      !visitTombstones.has(award.sourceVisitId) ||
      (local.awards.some(a => a.id === award.id && a.sourceVisitId === award.sourceVisitId) &&
      remote.awards.some(a => a.id === award.id && a.sourceVisitId === award.sourceVisitId))));
  const localAwards = activeAwards(local), remoteAwards = activeAwards(remote);
  const awards = combineRows(activeAwards(base), localAwards, remoteAwards, "id");
  const chosenAwards = rowMap(awards, "id");
  const placementMatchesAward = (placement, stateAwards) => {
    const earned = stateAwards.find(award => award.id === placement.awardId);
    const chosen = chosenAwards.get(placement.awardId);
    return earned && chosen && (["country", "cuisine-region", "journey"].includes(chosen.type) ||
      ((earned.sourceVisitId ?? null) === (chosen.sourceVisitId ?? null) && (earned.awardedAt ?? null) === (chosen.awardedAt ?? null)));
  };
  const selected = rowMap(remote.placements.filter(placement => placementMatchesAward(placement, remoteAwards)), "awardId");
  for (const placement of local.placements.filter(placement => placementMatchesAward(placement, localAwards))) {
    const mapped = volumeMapping.get(placement.volumeId);
    const item = mapped ? { ...placement, volumeId: mapped.id, pageId: mapped.pageIds[placement.pageIndex] } : placement;
    const other = selected.get(item.awardId);
    if (!other) selected.set(item.awardId, item);
    else if (!other.reprintId && item.reprintId && volumes.some(volume => volume.id === item.volumeId)) {
      selected.set(item.awardId, { ...item, id: other.id, placedAt: other.placedAt });
    }
  }
  const placements = [...selected.values()];
  const syncedAwards = awards.map((award) => {
    const item = selected.get(award.id);
    if (item) return { ...award, status: "placed", placementId: item.id };
    if (award.status === "placed") {
      const { placementId, ...pending } = award;
      return { ...pending, status: "pending" };
    }
    return award;
  });
  const settings = {};
  for (const key of ["reminders", "postcardStyleId", "dietaryPreferences"]) {
    settings[key] = equal(base.settings?.[key], local.settings?.[key]) ? remote.settings?.[key] : local.settings?.[key];
  }
  settings.postcardStyleId = normalizeStyleId(settings.postcardStyleId);
  const passport = !remote.passport || !equal(base.passport, localPassport) && equal(base.passport, remote.passport)
    ? localPassport || remote.passport : remote.passport;
  const locale = base.locale === local.locale ? remote.locale : local.locale;
  const result = { ...remote, passport, volumes, visits, favorites, favoriteTombstones: [...favoriteTombstones].sort(),
    visitTombstones: [...visitTombstones].sort(), awards: syncedAwards, placements, settings, locale };
  if (memorialRevocations.length) result.memorialRevocations = memorialRevocations;
  const reconciled = reconcileMemorialEligibility(result, remote, context);
  if (!validateUserState(reconciled).valid) throw new Error("invalid_merge");
  return reconciled;
}

// Account records arrive without local-only photos. Retain photos for matching
// visits on this device, including an explicitly merged guest copy.
export function attachLocalPhotos(snapshot, ...localStates) {
  const photos = new Map();
  for (const state of localStates) for (const visit of state.visits || []) {
    if (!visit?.id || photos.has(visit.id)) continue;
    const list = Array.isArray(visit.photos)
      ? visit.photos.filter((photo) => typeof photo === "string" && photo.startsWith("data:image/"))
      : [];
    if (!list.length && typeof visit.photoData === "string" && visit.photoData.startsWith("data:image/")) list.push(visit.photoData);
    if (list.length) photos.set(visit.id, { list, hadPhotos: Array.isArray(visit.photos) || list.length > 1 });
  }
  const postcards = new Map();
  for (const state of localStates) for (const item of state.postcards || []) {
    if (item?.visitId && !postcards.has(item.visitId)) postcards.set(item.visitId, item);
  }
  const next = { ...snapshot, visits: snapshot.visits.map((visit) => {
    const entry = photos.get(visit.id);
    if (!entry) return visit;
    const restored = { ...visit, photoData: entry.list[0] };
    if (entry.hadPhotos) restored.photos = entry.list;
    return restored;
  }) };
  if (postcards.size) next.postcards = [...postcards.values()];
  else if (Array.isArray(snapshot.postcards)) next.postcards = snapshot.postcards;
  return next;
}

function placementPositionDiffers(guestPlacement, accountPlacement, guest, account) {
  const guestBook = guest.volumes.find(volume => volume.id === guestPlacement.volumeId);
  const accountBook = account.volumes.find(volume => volume.id === accountPlacement.volumeId);
  const sameBook = guestBook && accountBook
    ? guestBook.continentId === accountBook.continentId && guestBook.number === accountBook.number && guestBook.pageCount === accountBook.pageCount
    : guestPlacement.volumeId === accountPlacement.volumeId;
  return !sameBook || ["pageIndex", "x", "y", "reprintId", "reprintedAt"].some(
    field => (accountPlacement[field] ?? null) !== (guestPlacement[field] ?? null));
}

export function mergeGuestIntoAccount(guest, account, context) {
  const existingVisits = rowMap(account.visits, "id");
  const existingPlacements = rowMap(account.placements, "awardId");
  const specialAwards = new Set(account.awards
    .filter((award) => award.type !== "country" && award.type !== "cuisine-region")
    .map((award) => award.id));
  const removed = new Set(account.favoriteTombstones || []);
  if (guest.visits.some((visit) => existingVisits.has(visit.id) && !equal(visit, existingVisits.get(visit.id))) ||
      guest.favorites.some((favorite) => removed.has(favorite.restaurantId)) ||
      guest.placements.some((placement) => {
        if (specialAwards.has(placement.awardId)) return false;
        const existing = existingPlacements.get(placement.awardId);
        return existing && placementPositionDiffers(placement, existing, guest, account);
      })) throw new Error("guest_merge_conflict");
  return reconcileAccount(accountSnapshot(createUserState()), guest, account, context);
}

export async function syncAccount(read, write, local, baseline, { attempts = 4, guest = null, context } = {}) {
  const projected = accountSnapshot(local);
  const guestProjection = guest ? accountSnapshot(guest) : null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const remote = await read();
    const remoteState = remote.snapshot || accountSnapshot(createUserState());
    const current = reconcileAccount(baseline, projected, remoteState, context);
    const snapshot = guestProjection ? mergeGuestIntoAccount(guestProjection, current, context) : current;
    if (equal(snapshot, remoteState)) return { state: attachLocalPhotos(remoteState, local), baseline: remoteState };
    const result = await write({ expectedRevision: remote.revision, snapshot });
    if (!result.conflict) return { state: attachLocalPhotos(snapshot, local, ...(guest ? [guest] : [])), baseline: snapshot };
  }
  throw new Error("sync_retry");
}
// Replace the cloud's ordinary visits/favorites with the guest copy while
// preserving account-level data that must never be overwritten: special awards,
// their placements, and any remote country/cuisine award the database cannot
// revoke without a matching visit tombstone.
export function replaceAccountWithGuest(remote, guest) {
  const remoteVisits = rowMap(remote.visits, "id");
  const guestVisits = rowMap(guest.visits, "id");
  const visitTombstones = new Set([...(remote.visitTombstones || []), ...(guest.visitTombstones || [])]);
  for (const id of remoteVisits.keys()) if (!guestVisits.has(id)) visitTombstones.add(id);
  const visits = [...guestVisits.values()].filter((visit) => !visitTombstones.has(visit.id));

  const remoteFavorites = rowMap(remote.favorites, "restaurantId");
  const guestFavorites = rowMap(guest.favorites, "restaurantId");
  const favoriteTombstones = new Set([...(remote.favoriteTombstones || []), ...(guest.favoriteTombstones || [])]);
  for (const id of remoteFavorites.keys()) if (!guestFavorites.has(id)) favoriteTombstones.add(id);
  const favorites = [...guestFavorites.values()].filter((favorite) => !favoriteTombstones.has(favorite.restaurantId));

  const volumes = new Map(remote.volumes.map((volume) => [volume.id, volume]));
  for (const volume of guest.volumes) if (!volumes.has(volume.id)) volumes.set(volume.id, volume);
  const passport = guest.passport && volumes.has(guest.passport.activeVolumeId) ? guest.passport : remote.passport;

  const memorialRevocations = mergeMemorialRevocations(remote.memorialRevocations || [], guest.memorialRevocations || []);
  const ordinary = new Set(["country", "cuisine-region"]);
  const awards = new Map();
  const specialIds = new Set();
  for (const award of remote.awards) if (!ordinary.has(award.type) && !isRevokedMemorial(award, memorialRevocations)) { awards.set(award.id, award); specialIds.add(award.id); }
  for (const award of guest.awards) {
    if (specialIds.has(award.id) || isRevokedMemorial(award, memorialRevocations)) continue;
    if (award.sourceVisitId && visitTombstones.has(award.sourceVisitId)) continue;
    awards.set(award.id, award);
  }
  for (const award of remote.awards) {
    if (!ordinary.has(award.type) || awards.has(award.id)) continue;
    // Keep an old ordinary award only when its source visit is not being
    // revoked; the database rejects deleting awards without a tombstone.
    if (!award.sourceVisitId || !visitTombstones.has(award.sourceVisitId)) awards.set(award.id, award);
  }

  const remotePlacements = rowMap(remote.placements, "awardId");
  const guestPlacements = rowMap(guest.placements, "awardId");
  const placements = [];
  for (const award of awards.values()) {
    const placement = remotePlacements.get(award.id) || guestPlacements.get(award.id);
    if (placement) placements.push(placement);
  }
  const byPlacement = rowMap(placements, "awardId");
  const syncedAwards = [...awards.values()].map((award) => {
    const placement = byPlacement.get(award.id);
    return placement ? { ...award, status: "placed", placementId: placement.id } : award;
  });
  const result = {
    ...remote, passport, volumes: [...volumes.values()], visits, favorites,
    awards: syncedAwards, placements,
    visitTombstones: [...visitTombstones].sort(),
    favoriteTombstones: [...favoriteTombstones].sort(),
    settings: guest.settings || remote.settings, locale: guest.locale || remote.locale
  };
  if (memorialRevocations.length) result.memorialRevocations = memorialRevocations;
  if (!validateUserState(result).valid) throw new Error("invalid_merge");
  return result;
}
export function guestMergeConflicts(guest, account) {
  const conflicts = [];
  const visits = rowMap(account.visits, "id");
  for (const visit of guest.visits) {
    const existing = visits.get(visit.id);
    if (existing && !equal(visit, existing)) conflicts.push({ kind: "visit", key: `visit:${visit.id}`, id: visit.id,
      label: visit.restaurantId || visit.id });
  }
  const placements = rowMap(account.placements, "awardId");
  for (const placement of guest.placements) {
    const existing = placements.get(placement.awardId);
    if (existing && placementPositionDiffers(placement, existing, guest, account)) {
      conflicts.push({ kind: "placement", key: `placement:${placement.awardId}`, id: placement.awardId,
        label: placement.awardId, locked: Boolean(existing.reprintId) });
    }
  }
  const removed = new Set(account.favoriteTombstones || []);
  for (const favorite of guest.favorites) {
    if (removed.has(favorite.restaurantId)) conflicts.push({ kind: "favorite", key: `favorite:${favorite.restaurantId}`,
      id: favorite.restaurantId, label: favorite.restaurantId });
  }
  return conflicts;
}

export function resolveGuestMerge(guest, account, choices = {}) {
  const nextGuest = JSON.parse(JSON.stringify(guest));
  const nextAccount = JSON.parse(JSON.stringify(account));
  const visitMap = rowMap(nextAccount.visits, "id");
  const guestVisits = rowMap(nextGuest.visits, "id");
  for (const visit of [...nextGuest.visits]) {
    const existing = visitMap.get(visit.id);
    if (!existing || equal(visit, existing)) continue;
    if (choices[`visit:${visit.id}`] === "local") {
      visitMap.set(visit.id, visit);
    } else {
      guestVisits.delete(visit.id);
    }
  }
  nextAccount.visits = [...visitMap.values()];
  nextGuest.visits = [...guestVisits.values()];
  const removedVisits = new Set(guest.visits.map((visit) => visit.id).filter((id) => !guestVisits.has(id)));
  const removedAwards = new Set(nextGuest.awards.filter((award) => removedVisits.has(award.sourceVisitId)).map((award) => award.id));
  nextGuest.awards = nextGuest.awards.filter((award) => !removedAwards.has(award.id));
  nextGuest.placements = nextGuest.placements.filter((placement) => !removedAwards.has(placement.awardId));

  const favoriteTombstones = new Set(nextAccount.favoriteTombstones || []);
  const guestFavorites = rowMap(nextGuest.favorites, "restaurantId");
  for (const favorite of nextGuest.favorites) {
    if (!favoriteTombstones.has(favorite.restaurantId)) continue;
    if (choices[`favorite:${favorite.restaurantId}`] === "local") favoriteTombstones.delete(favorite.restaurantId);
    else guestFavorites.delete(favorite.restaurantId);
  }
  nextAccount.favoriteTombstones = [...favoriteTombstones].sort();
  nextGuest.favorites = [...guestFavorites.values()];

  const accountPlacements = rowMap(nextAccount.placements, "awardId");
  const guestPlacements = rowMap(nextGuest.placements, "awardId");
  const guestVolumes = rowMap(nextGuest.volumes, "id");
  const accountVolumes = rowMap(nextAccount.volumes, "id");
  const mappedVolume = (volumeId) => {
    const volume = guestVolumes.get(volumeId);
    if (!volume) return null;
    return [...accountVolumes.values()].find((candidate) => candidate.continentId === volume.continentId &&
      candidate.number === volume.number && candidate.pageCount === volume.pageCount) || null;
  };
  const specialAwards = new Set(nextAccount.awards
    .filter((award) => award.type !== "country" && award.type !== "cuisine-region")
    .map((award) => award.id));
  for (const placement of [...nextGuest.placements]) {
    const existing = accountPlacements.get(placement.awardId);
    if (!existing) continue;
    const differs = placementPositionDiffers(placement, existing, nextGuest, nextAccount);
    if (!differs || specialAwards.has(placement.awardId) || existing.reprintId) { guestPlacements.delete(placement.awardId); continue; }
    const target = mappedVolume(placement.volumeId) || guestVolumes.get(placement.volumeId) || accountVolumes.get(existing.volumeId);
    if (choices[`placement:${placement.awardId}`] === "local" && target &&
        Number.isInteger(placement.pageIndex) && placement.pageIndex >= 0 &&
        placement.pageIndex < target.pageCount) {
      if (!accountVolumes.has(target.id)) {
        nextAccount.volumes.push(target);
        accountVolumes.set(target.id, target);
      }
      const replacement = { ...placement, id: existing.id, volumeId: target.id,
        pageId: target.pageIds[placement.pageIndex], placedAt: existing.placedAt,
        reprintId: placement.reprintId || `resolve-${placement.awardId}`,
        reprintedAt: placement.reprintedAt || new Date().toISOString() };
      accountPlacements.set(placement.awardId, replacement);
      guestPlacements.delete(placement.awardId);
    } else {
      guestPlacements.delete(placement.awardId);
    }
  }
  nextAccount.placements = [...accountPlacements.values()];
  nextGuest.placements = [...guestPlacements.values()];
  return mergeGuestIntoAccount(nextGuest, nextAccount);
}
