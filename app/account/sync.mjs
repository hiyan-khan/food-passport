import { createUserState, validateUserState } from "../passport/model.mjs";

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

export function accountSnapshot(state) {
  const projection = createUserState();
  projection.locale = state.locale;
  projection.passport = state.passport ? select(state.passport, fields.passport) : null;
  for (const key of ["volumes", "visits", "awards", "placements", "favorites"]) {
    projection[key] = state[key].map((row) => select(row, fields[key]));
  }
  projection.settings = {
    reminders: state.settings?.reminders === true,
    dietaryPreferences: {
      halal: state.settings?.dietaryPreferences?.halal === true,
      vegetarian: state.settings?.dietaryPreferences?.vegetarian === true
    }
  };
  projection.favoriteTombstones = [...new Set((state.favoriteTombstones || [])
    .filter((id) => typeof id === "string" && id.length > 0 && id.length <= 140))].sort();
  projection.visitTombstones = [...new Set((state.visitTombstones || [])
    .filter((id) => typeof id === "string" && id.length > 0 && id.length <= 140))].sort();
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

export function reconcileAccount(base, local, remote) {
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
  const awards = combineRows(base.awards, local.awards, remote.awards, "id");
  const selected = rowMap(remote.placements, "awardId");
  for (const placement of local.placements) {
    const mapped = volumeMapping.get(placement.volumeId);
    const item = mapped ? { ...placement, volumeId: mapped.id, pageId: mapped.pageIds[placement.pageIndex] } : placement;
    const other = selected.get(item.awardId);
    if (!other) selected.set(item.awardId, item);
    else if (!other.reprintId && item.reprintId && other.volumeId === item.volumeId) {
      selected.set(item.awardId, { ...item, id: other.id, placedAt: other.placedAt });
    }
  }
  const placements = [...selected.values()];
  const syncedAwards = awards.map((award) => {
    const item = selected.get(award.id);
    return item ? { ...award, status: "placed", placementId: item.id } : award;
  });
  const settings = {};
  for (const key of ["reminders", "dietaryPreferences"]) {
    settings[key] = equal(base.settings?.[key], local.settings?.[key]) ? remote.settings?.[key] : local.settings?.[key];
  }
  const passport = !remote.passport || !equal(base.passport, localPassport) && equal(base.passport, remote.passport)
    ? localPassport || remote.passport : remote.passport;
  const locale = base.locale === local.locale ? remote.locale : local.locale;
  const result = { ...remote, passport, volumes, visits, favorites, favoriteTombstones: [...favoriteTombstones].sort(),
    visitTombstones: [...visitTombstones].sort(), awards: syncedAwards, placements, settings, locale };
  if (!validateUserState(result).valid) throw new Error("invalid_merge");
  return result;
}

// Account records arrive without local-only photos. Retain photos for matching
// visits on this device, including an explicitly merged guest copy.
export function attachLocalPhotos(snapshot, ...localStates) {
  const photos = new Map(localStates.flatMap((state) => state.visits)
    .filter((visit) => visit.photoData).map((visit) => [visit.id, visit.photoData]));
  return { ...snapshot, visits: snapshot.visits.map((visit) => photos.has(visit.id)
    ? { ...visit, photoData: photos.get(visit.id) } : visit) };
}

export function mergeGuestIntoAccount(guest, account) {
  const existingVisits = rowMap(account.visits, "id");
  const existingPlacements = rowMap(account.placements, "awardId");
  const removed = new Set(account.favoriteTombstones || []);
  if (guest.visits.some((visit) => existingVisits.has(visit.id) && !equal(visit, existingVisits.get(visit.id))) ||
      guest.favorites.some((favorite) => removed.has(favorite.restaurantId)) ||
      guest.placements.some((placement) => {
        const existing = existingPlacements.get(placement.awardId);
        return existing && ["pageIndex", "x", "y", "reprintId", "reprintedAt"]
          .some((field) => (existing[field] ?? null) !== (placement[field] ?? null));
      })) throw new Error("guest_merge_conflict");
  return reconcileAccount(accountSnapshot(createUserState()), guest, account);
}

export async function syncAccount(read, write, local, baseline, { attempts = 4, guest = null } = {}) {
  const projected = accountSnapshot(local);
  const guestProjection = guest ? accountSnapshot(guest) : null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const remote = await read();
    const remoteState = remote.snapshot || accountSnapshot(createUserState());
    const current = reconcileAccount(baseline, projected, remoteState);
    const snapshot = guestProjection ? mergeGuestIntoAccount(guestProjection, current) : current;
    if (equal(snapshot, remoteState)) return { state: attachLocalPhotos(remoteState, local), baseline: remoteState };
    const result = await write({ expectedRevision: remote.revision, snapshot });
    if (!result.conflict) return { state: attachLocalPhotos(snapshot, local, ...(guest ? [guest] : [])), baseline: snapshot };
  }
  throw new Error("sync_retry");
}
