import { clone } from "../catalog/domain.mjs";
import { USER_SCHEMA_VERSION, createUserState, reprintStamp, validateUserState } from "./model.mjs";

export const USER_DB_NAME = "food-passport-private";
export const USER_DB_VERSION = 2;
const PROFILE_KEY = "current-user-state";
const FALLBACK_KEY = "food-passport-user-state-v3";
const PREVIOUS_KEY = "food-passport-user-state-v2";
const LEGACY_KEY = "food-passport-v02-state";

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
  state.locale = ["zh-CN", "ja-JP", "en-US"].includes(state.locale) ? state.locale : "zh-CN";
  state.passport = state.passport && typeof state.passport === "object" ? state.passport : null;
  state.settings = { ...(state.settings || {}), reminders: state.settings?.reminders === true, dietaryPreferences: { halal: state.settings?.dietaryPreferences?.halal === true, vegetarian: state.settings?.dietaryPreferences?.vegetarian === true } };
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
  if (parsed?.format !== "food-passport-user-backup" || !parsed.data) return { valid: false, errors: ["invalid_backup_format"] };
  if (Number(parsed.schemaVersion) > USER_SCHEMA_VERSION || Number(parsed.data.schemaVersion) > USER_SCHEMA_VERSION) return { valid: false, errors: ["unsupported_schema_version"] };
  const data = migrateUserState(parsed.data, Number(parsed.data.schemaVersion) || 1);
  const validation = validateUserState(data);
  return { ...validation, data: validation.valid ? data : null, exportedAt: parsed.exportedAt || null };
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
  function readFallback() {
    try { const value = readLocalRecord(); return value ? migrateUserState(JSON.parse(value)) : createUserState(); }
    catch { return createUserState(); }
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
  async function getState() {
    const db = await ready();
    if (!db) return readFallback();
    try {
      const tx = db.transaction("profile", "readonly"), record = await requestValue(tx.objectStore("profile").get(PROFILE_KEY)); await transactionDone(tx);
      if (record?.data) return migrateUserState(record.data, Number(record.data.schemaVersion) || 1);
      let legacy = null;
      try { legacy = readLocalRecord(); } catch { /* ignored */ }
      const legacyData = legacy ? JSON.parse(legacy) : null;
      const state = legacyData ? migrateUserState(legacyData, Number(legacyData.schemaVersion) || 1) : createUserState();
      await putState(state);
      return state;
    } catch { return readFallback(); }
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
      return globalThis.navigator?.locks ? globalThis.navigator.locks.request(fallbackKey, write) : write();
    }
    const tx = db.transaction(["profile", "backups"], "readwrite");
    const done = transactionDone(tx);
    const profile = tx.objectStore("profile");
    const previous = profile.get(PROFILE_KEY);
    let state, validationError;
    previous.onsuccess = () => {
      const old = previous.result;
      if (Number(old?.data?.schemaVersion) > USER_SCHEMA_VERSION) { tx.abort(); return; }
      try { state = checkedUpdate(old?.data ? migrateUserState(old.data) : readFallback(), update, options); }
      catch (error) { validationError = error; tx.abort(); return; }
      if (old?.data && (Number(old.data.schemaVersion) || 1) < 3) {
        const backups = tx.objectStore("backups");
        const saved = backups.get("before-v03");
        saved.onsuccess = () => {
          if (!saved.result) backups.put({ id: "before-v03", data: old.data, updatedAt: old.updatedAt });
        };
      }
      profile.put({ key: PROFILE_KEY, data: clone(state), updatedAt: new Date().toISOString() });
    };
    try { await done; } catch (error) { throw validationError || error; }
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
  async function commitReprint(request) {
    let result;
    const state = await updateState((previous) => {
      result = reprintStamp(previous, request);
      return result.state;
    });
    return { ...result, state };
  }
  async function replaceState(state) { return putState(clone(state)); }
  async function exportJson(exportedAt) { return JSON.stringify(createBackupEnvelope(await getState(), exportedAt), null, 2); }
  async function importJson(text, { replace = false } = {}) {
    const parsed = parseBackup(text);
    if (!parsed.valid) return { imported: false, errors: parsed.errors };
    if (!replace) return { imported: false, errors: ["replace_confirmation_required"], data: parsed.data };
    try { await putState(parsed.data); return { imported: true, errors: [], state: clone(parsed.data) }; }
    catch (error) { return { imported: false, errors: ["storage_write_failed"], error }; }
  }
  return { ready, getState, saveState: putState, replaceState, exportJson, importJson,
    commitReprint, saveAccountState, clearAccountState };
}
