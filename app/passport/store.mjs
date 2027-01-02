import { clone } from "../catalog/domain.mjs";
import { USER_SCHEMA_VERSION, createUserState, reprintStamp, validateUserState } from "./model.mjs";
import { normalizeStyleId } from "../postcards/contract.mjs";
import { isRevokedMemorial, mergeMemorialRevocations } from "./memorial-revocations.mjs";

export const USER_DB_NAME = "food-passport-private";
export const USER_DB_VERSION = 2;
const PROFILE_KEY = "current-user-state";
const FALLBACK_KEY = "food-passport-user-state-v3";
const PREVIOUS_KEY = "food-passport-user-state-v2";
const LEGACY_KEY = "food-passport-v02-state";
const profileLists = { visits: "id", awards: "id", placements: "id", volumes: "id", favorites: "restaurantId", postcards: "visitId" };

export function migrateUserState(input, fromVersion = Number(input?.schemaVersion) || 1) {
  const state = input && typeof input === "object" && !Array.isArray(input) ? clone(input) : createUserState();
  if (fromVersion > USER_SCHEMA_VERSION) throw new Error("unsupported_schema_version");
  state.schemaVersion = USER_SCHEMA_VERSION;
  state.visits = Array.isArray(state.visits) ? state.visits : [];
  state.awards = Array.isArray(state.awards) ? state.awards : [];
  state.placements = Array.isArray(state.placements) ? state.placements : [];
  state.volumes = Array.isArray(state.volumes) ? state.volumes : [];
  if (fromVersion < 3) {
    state.volumes = state.volumes.map((volume) => {
      const count = volume.pageCount || volume.pageIds?.length || 8;
      const pageIds = volume.pageIds || Array.from({ length: count }, (_, index) =>
        state.placements.find((item) => item.volumeId === volume.id && item.pageIndex === index)?.pageId || `${volume.id}-page-${index + 1}`);
      return { ...volume, themeId: volume.continentId || "archive", pageCount: count, pageIds,
        activePage: Number.isInteger(volume.activePage) ? volume.activePage : 0 };
    });
  }
  state.favorites = Array.isArray(state.favorites) ? state.favorites : [];
  state.postcards = Array.isArray(state.postcards) ? state.postcards.map((record) => record && typeof record === "object" ? { ...record, styleId: normalizeStyleId(record.styleId) } : record) : [];
  state.visitTombstones = Array.isArray(state.visitTombstones) ? state.visitTombstones : [];
  state.locale = ["zh-CN", "ja-JP", "en-US"].includes(state.locale) ? state.locale : "zh-CN";
  state.passport = state.passport && typeof state.passport === "object" ? state.passport : null;
  state.settings = { ...(state.settings || {}), reminders: state.settings?.reminders === true, postcardStyleId: normalizeStyleId(state.settings?.postcardStyleId), dietaryPreferences: { halal: state.settings?.dietaryPreferences?.halal === true, vegetarian: state.settings?.dietaryPreferences?.vegetarian === true } };
  return state;
}

export function importLegacyFavorites(state, keys, index) {
  if (state.settings?.legacyFavoritesImported || !Array.isArray(keys) || !Object.keys(index || {}).length) return state;
  const next = clone(state);
  const saved = new Set(next.favorites.map((item) => item.restaurantId));
  for (const key of keys) {
    if (typeof key !== "string" || !Object.hasOwn(index, key)) continue;
    const restaurantId = index[key];
    if (saved.has(restaurantId)) continue;
    saved.add(restaurantId);
    next.favorites.push({ restaurantId, legacyName: key.split("|")[0] });
  }
  next.settings = { ...next.settings, legacyFavoritesImported: true };
  return next;
}

export function createBackupEnvelope(state, exportedAt = new Date().toISOString()) {
  const validation = validateUserState(state);
  if (!validation.valid) throw new Error("invalid_user_state");
  const { accountBaseline, accountGuestMerged, ...data } = clone(state);
  return { format: "food-passport-user-backup", schemaVersion: USER_SCHEMA_VERSION, exportedAt, data };
}

export function parseBackup(value) {
  let parsed;
  try { parsed = typeof value === "string" ? JSON.parse(value) : value; }
  catch { return { valid: false, errors: ["invalid_json"] }; }
  if (parsed?.format !== "food-passport-user-backup" || !parsed.data || typeof parsed.data !== "object" ||
      Array.isArray(parsed.data)) {
    return { valid: false, errors: ["invalid_backup_format"] };
  }
  const version = Number(parsed.data.schemaVersion);
  if (Number(parsed.schemaVersion) > USER_SCHEMA_VERSION || version > USER_SCHEMA_VERSION) return { valid: false, errors: ["unsupported_schema_version"] };
  if (!Number.isInteger(version) || version < 1 || Object.keys(profileLists).some((key) =>
    (version === USER_SCHEMA_VERSION || Object.hasOwn(parsed.data, key)) && !Array.isArray(parsed.data[key]))) {
    return { valid: false, errors: ["invalid_backup_format"] };
  }
  try {
    const data = migrateUserState(parsed.data, version);
    for (const [key, identity] of Object.entries(profileLists)) {
      const ids = data[key].map((record) => record?.[identity]);
      if (ids.some((id) => typeof id !== "string" || !id) || new Set(ids).size !== ids.length) {
        return { valid: false, errors: [`invalid_${key}_ids`] };
      }
    }
    const validation = validateUserState(data);
    return { ...validation, data: validation.valid ? data : null, exportedAt: parsed.exportedAt || null };
  } catch { return { valid: false, errors: ["invalid_backup_data"] }; }
}

function sameValue(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object" ||
      Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && sameValue(left[key], right[key]));
}

function hasRecords(state) {
  return Boolean(state.passport) || state.visitTombstones.length > 0 ||
    Object.keys(profileLists).some((key) => state[key].length);
}

function mergeProfiles(current, incoming) {
  const visitTombstones = new Set([...current.visitTombstones, ...incoming.visitTombstones]);
  if (current.visits.some(({ id }) => visitTombstones.has(id)) ||
      incoming.visits.some(({ id }) => visitTombstones.has(id))) return null;
  if (!hasRecords(current)) return incoming;
  const next = { ...current, passport: current.passport || incoming.passport,
    visitTombstones: [...visitTombstones].sort() };
  for (const [key, identity] of Object.entries(profileLists)) {
    const records = new Map(current[key].map((record) => [record?.[identity], record]));
    if (records.size !== current[key].length || records.has(undefined)) return null;
    for (const record of incoming[key]) {
      const id = record?.[identity];
      if (typeof id !== "string" || !id) return null;
      const existing = records.get(id);
      if (!existing) { records.set(id, record); continue; }
      if (key === "favorites") continue;
      if (key === "volumes" && sameValue(existing, { ...record, activePage: existing.activePage })) continue;
      if (sameValue(existing, record)) continue;
      // An earned stamp may have been placed since the backup was exported.
      if (key === "awards") {
        const { status: oldStatus, placementId: oldPlacement, ...oldAward } = existing;
        const { status: newStatus, placementId: newPlacement, ...newAward } = record;
        if (sameValue(oldAward, newAward)) {
          if (oldStatus === "placed" && newStatus === "pending" && oldPlacement) continue;
          if (oldStatus === "pending" && newStatus === "placed" && newPlacement) { records.set(id, record); continue; }
        }
      }
      return null;
    }
    next[key] = [...records.values()];
  }
  const memorialRevocations = mergeMemorialRevocations(current.memorialRevocations || [], incoming.memorialRevocations || []);
  if (memorialRevocations.length) {
    if (next.awards.some(award => isRevokedMemorial(award, memorialRevocations))) return null;
    next.memorialRevocations = memorialRevocations;
  }
  return next;
}

function requestValue(request) {
  return new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error || new Error("indexeddb_request_failed")); });
}
function transactionDone(transaction) {
  return new Promise((resolve, reject) => { transaction.oncomplete = () => resolve(); transaction.onabort = transaction.onerror = () => reject(transaction.error || new Error("indexeddb_transaction_failed")); });
}

export function createUserStore({ indexedDB = globalThis.indexedDB, localStorage = globalThis.localStorage, dbName = USER_DB_NAME, namespace = null } = {}) {
  const key = (name) => namespace ? `${namespace}:${name}` : name;
  const fallbackKey = key(FALLBACK_KEY);
  const readLocalRecord = () => localStorage?.getItem(fallbackKey) || localStorage?.getItem(key(PREVIOUS_KEY)) ||
    (!namespace && localStorage?.getItem(LEGACY_KEY));
  let database = null, readyPromise = null;
  let observedImportRevision;
  function readFallback() {
    const value = readLocalRecord();
    return value ? migrateUserState(JSON.parse(value)) : migrateUserState(createUserState());
  }
  function writeFallback(state) {
    const value = JSON.stringify(state); let old = null;
    try { old = localStorage?.getItem(fallbackKey) ?? null; } catch { /* keep fallback readable even when storage access is restricted */ }
    try { if (!localStorage) throw new Error("storage_unavailable"); localStorage.setItem(fallbackKey, value); }
    catch (error) { try { if (old == null) localStorage?.removeItem(fallbackKey); else localStorage?.setItem(fallbackKey, old); } catch { /* original value is best-effort restored */ } throw error; }
    return clone(state);
  }
  async function open() {
    if (!indexedDB) return null;
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(namespace ? `${namespace}:${dbName}` : dbName, USER_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("profile")) db.createObjectStore("profile", { keyPath: "key" });
        if (!db.objectStoreNames.contains("backups")) db.createObjectStore("backups", { keyPath: "id" });
      };
      request.onsuccess = () => { database = request.result; database.onversionchange = () => database.close(); resolve(database); };
      request.onerror = () => reject(request.error || new Error("indexeddb_open_failed"));
      request.onblocked = () => reject(new Error("indexeddb_upgrade_blocked"));
    });
  }
  async function ready() { if (!readyPromise) readyPromise = open().catch(() => null); return readyPromise; }
  async function getState({ strict = false } = {}) {
    try {
      const db = await ready();
      if (db) {
        const tx = db.transaction("profile", "readonly");
        const done = transactionDone(tx);
        const [record] = await Promise.all([requestValue(tx.objectStore("profile").get(PROFILE_KEY)), done]);
        if (!strict) observedImportRevision = record?.importRevision ?? 0;
        if (record?.data) return migrateUserState(record.data);
      }
      return readFallback();
    } catch (error) {
      if (strict) throw error;
      try { return readFallback(); } catch { return createUserState(); }
    }
  }
  function checkedUpdate(previous, update, { enforceSpent = true } = {}) {
    const state = update(previous);
    const validation = validateUserState(state);
    if (!validation.valid) throw new Error("invalid_user_state: " + validation.errors.join(","));
    if (enforceSpent) {
      const old = previous.placements.filter((item) => item.reprintId);
      const next = new Map(state.placements.map((item) => [item.id, item]));
      for (const item of old) {
        const kept = next.get(item.id);
        const same = kept && ["awardId", "volumeId", "pageId", "pageIndex", "x", "y", "placedAt",
          "reprintId", "reprintedAt"].every((key) => kept[key] === item[key]);
        if (!same && !(namespace?.startsWith("food-passport-acceptance-") &&
            !state.awards.some((award) => award.id === item.awardId))) throw new Error("stamp_reprint_conflict");
      }
    }
    return state;
  }
  async function updateState(update, options) {
    const db = await ready();
    if (!db) {
      const write = () => writeFallback(checkedUpdate(readFallback(), update, options));
      const locks = globalThis.window?.navigator?.locks;
      return locks ? locks.request(fallbackKey, write) : write();
    }
    const tx = db.transaction(["profile", "backups"], "readwrite");
    const done = transactionDone(tx);
    const profile = tx.objectStore("profile");
    const previous = profile.get(PROFILE_KEY);
    let state, importRevision, validationError;
    previous.onsuccess = () => {
      const old = previous.result;
      if (Number(old?.data?.schemaVersion) > USER_SCHEMA_VERSION) { tx.abort(); return; }
      try {
        const previousRevision = old?.importRevision ?? 0;
        const imports = options?.importing === true;
        if (!imports && observedImportRevision !== undefined && observedImportRevision !== previousRevision) {
          throw new Error("profile_changed_after_import");
        }
        importRevision = previousRevision + Number(imports);
        state = checkedUpdate(old?.data ? migrateUserState(old.data) : readFallback(), update, options);
      }
      catch (error) { validationError = error; tx.abort(); return; }
      if (old?.data && (Number(old.data.schemaVersion) || 1) < 3) {
        const backups = tx.objectStore("backups");
        const saved = backups.get("before-v03");
        saved.onsuccess = () => {
          if (!saved.result) backups.put({ id: "before-v03", data: old.data, updatedAt: old.updatedAt });
        };
      }
      profile.put({ key: PROFILE_KEY, data: clone(state), importRevision, updatedAt: new Date().toISOString() });
    };
    try { await done; } catch (error) { throw validationError || error; }
    observedImportRevision = importRevision;
    return clone(state);
  }
  async function putState(state) { return updateState(() => state); }
  async function saveAccountState(update) {
    if (!namespace?.startsWith("food-passport-account-")) throw new Error("account_storage_required");
    return updateState(update, { enforceSpent: false });
  }
  async function clearAccountState() {
    if (!namespace?.startsWith("food-passport-account-")) throw new Error("account_storage_required");
    const db = await ready();
    if (db) {
      const tx = db.transaction(["profile", "backups"], "readwrite");
      const done = transactionDone(tx);
      tx.objectStore("profile").clear();
      tx.objectStore("backups").clear();
      await done;
    }
    for (const name of [FALLBACK_KEY, PREVIOUS_KEY]) localStorage?.removeItem(key(name));
  }
  async function clearDemoState() {
    if (!namespace?.startsWith("food-passport-demo-")) throw new Error("demo_storage_required");
    const db = await ready();
    if (db) {
      const tx = db.transaction(["profile", "backups"], "readwrite");
      const done = transactionDone(tx);
      tx.objectStore("profile").clear();
      tx.objectStore("backups").clear();
      await done;
    }
    for (const name of [FALLBACK_KEY, PREVIOUS_KEY]) localStorage?.removeItem(key(name));
    observedImportRevision = 0;
  }
  async function commitReprint(request) {
    let result;
    const state = await updateState((previous) => {
      result = reprintStamp(previous, request);
      return result.state;
    });
    return { ...result, state };
  }
  async function replaceState(state) { return putState(clone(state)); }
  async function exportJson(exportedAt) { return JSON.stringify(createBackupEnvelope(await getState({ strict: true }), exportedAt), null, 2); }
  async function importJson(text, { replace = false, merge = false } = {}) {
    const parsed = parseBackup(text);
    if (!parsed.valid) return { imported: false, errors: parsed.errors };
    if (!replace && !merge) return { imported: false, errors: ["replace_confirmation_required"], data: parsed.data };
    try {
      const state = await updateState((previous) => {
        if (!merge) return parsed.data;
        const combined = mergeProfiles(previous, parsed.data);
        if (!combined) throw new Error("backup_conflict");
        return combined;
      }, { importing: true });
      return { imported: true, errors: [], state };
    } catch (error) {
      const conflict = ["backup_conflict", "stamp_reprint_conflict"].includes(error.message);
      return { imported: false, errors: [conflict ? "backup_conflict" : "storage_write_failed"], error };
    }
  }
  return { ready, getState, saveState: putState, mutateState: updateState, replaceState, exportJson, importJson,
    commitReprint, saveAccountState, clearAccountState, clearDemoState, namespace };
}
