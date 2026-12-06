import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  METRO_AREAS, locationForRestaurant, restaurantsForMetro, validateImportRows,
  dryRunImport, commitImportPlan, rollbackImport
} from "../v0.2-domain.mjs";
import {
  claimPassport, createPassportVolume, setActivePage, recordVisit, pendingAwards,
  placeAward, movePlacement, explorationSummary, validateUserState, createUserState
} from "../v0.2-passport.mjs";
import { migrateUserState, createBackupEnvelope, parseBackup, createUserStore } from "../v0.2-store.mjs";
import { SUPPORTED_LOCALES, translate, localizedField, saveLocalePreference, localePreference } from "../v0.2-i18n.mjs";
import { parseCsv, normalizeImportInput, planRestaurantImport } from "../v0.2-import.mjs";

const config = JSON.parse(fs.readFileSync(new URL("../passport.config.json", import.meta.url), "utf8"));
const stableIds = (() => { let index = 0; return (prefix) => `${prefix}-test-${++index}`; })();

test("metro catalog keeps four prefectures distinct from culinary origin", () => {
  assert.deepEqual(METRO_AREAS.map((area) => area.id), ["jp-13", "jp-14", "jp-11", "jp-12"]);
  const tokyo = locationForRestaurant({ city: "Tokyo", country_id: "us", cuisine_region_ids: ["north-american"] });
  assert.equal(tokyo.prefecture_id, "jp-13");
  assert.equal(tokyo.country_id, undefined);
  assert.equal(locationForRestaurant({ country_id: "jp", cuisine_region_ids: ["jp-kansai"] }).prefecture_id, null);
  const rows = [
    { id: "tokyo", city: "Tokyo", operating_status: "confirmed_open" },
    { id: "kanagawa", prefecture_id: "jp-14", operating_status: "confirmed_open" },
    { id: "closed", prefecture_id: "jp-13", operating_status: "permanently_closed" }
  ];
  assert.deepEqual(restaurantsForMetro(rows).map((row) => row.id), ["tokyo", "kanagawa"]);
  assert.deepEqual(restaurantsForMetro(rows, { prefectureId: "jp-14" }).map((row) => row.id), ["kanagawa"]);
  assert.deepEqual(restaurantsForMetro(rows, { prefectureId: "jp-13" }).map((row) => row.id), ["tokyo"]);
});

test("three locales translate UI labels and fall back to source facts without fabricated translations", () => {
  assert.deepEqual(SUPPORTED_LOCALES, ["zh-CN", "ja-JP", "en-US"]);
  assert.equal(translate("ja-JP", "passport"), "パスポート");
  assert.equal(translate("en-US", "claimPassport"), "Claim your first passport");
  assert.deepEqual(localizedField({ name: "原文店名", localized: { name: { "ja-JP": "日本語店名" } } }, "name", "en-US"), { text: "日本語店名", locale: "ja-JP", fallback: true });
  const memory = new Map(); const storage = { getItem: (key) => memory.get(key), setItem: (key, value) => memory.set(key, value) };
  saveLocalePreference("ja-JP", storage);
  assert.equal(localePreference(storage), "ja-JP");
  assert.equal(localePreference({ getItem: () => "unknown" }), "zh-CN");
});

test("passport claim and journey award are idempotent and use provisional configuration", () => {
  const first = claimPassport(createUserState(), { config, now: "2026-12-06T00:00:00.000Z", idFactory: stableIds });
  const again = claimPassport(first, { config, idFactory: stableIds });
  assert.equal(first.passport.id, again.passport.id);
  assert.equal(first.volumes[0].pageCount, config.prototype.pageCount);
  assert.equal(first.volumes[0].themeStatus, "prototype");
  assert.equal(first.awards.filter((award) => award.type === "journey").length, 1);
  assert.equal(pendingAwards(first).length, 1);
  assert.equal(validateUserState(first).valid, true);
});

test("check-ins stay device-local, award only verified single cuisines, and never repeat an award", () => {
  const state = createUserState();
  const row = { id: "r-1", operating_status: "confirmed_open", verification_level: "店铺与菜系已核实", country_id: "jp", cuisine_region_ids: ["jp-kansai"], cuisine: "关西料理" };
  const first = recordVisit(state, row, { visitedOn: "2026-12-01", note: "再来店", photoData: "data:image/png;base64,AA==" }, { now: "2026-12-06T00:00:00.000Z", idFactory: stableIds, config });
  const second = recordVisit(first.state, row, {}, { now: "2026-12-07T00:00:00.000Z", idFactory: stableIds, config });
  assert.equal(first.visit.storage, "device-only");
  assert.equal(first.visit.photoData.startsWith("data:image/"), true);
  assert.equal(first.newAwards.length, 2);
  assert.equal(second.newAwards.length, 0);
  assert.equal(second.state.visits.length, 2);
  assert.equal(explorationSummary(second.state).countries, 1);
  assert.throws(() => recordVisit(state, { ...row, operating_status: "unknown" }), /restaurant_not_eligible/);
});

test("closed or ambiguous restaurants cannot create visit records or exploration awards", () => {
  const base = { id: "r-2", operating_status: "confirmed_open", verification_level: "店铺与菜系已核实", country_id: "jp", cuisine_country_ids: ["jp", "kr"], cuisine_region_ids: ["jp-kansai", "korean"] };
  assert.throws(() => recordVisit(createUserState(), { ...base, operating_status: "permanently_closed" }), /restaurant_not_eligible/);
  const result = recordVisit(createUserState(), base, {}, { config });
  assert.equal(result.newAwards.length, 0);
  assert.equal(result.state.visits.length, 1);
});

test("passport pages, pending stamps, placement and normalized free movement work", () => {
  let state = claimPassport(createUserState(), { config, idFactory: stableIds });
  state = setActivePage(state, 999);
  assert.equal(state.volumes[0].activePage, state.volumes[0].pageCount - 1);
  const second = createPassportVolume(state, { config, idFactory: stableIds });
  state = second.state;
  assert.equal(second.volume.number, 2);
  const award = pendingAwards(state)[0];
  const placed = placeAward(state, { awardId: award.id, pageIndex: 1, x: 2, y: -.5 }, { idFactory: stableIds });
  assert.equal(placed.placed, true);
  assert.equal(placed.placement.x, 1);
  assert.equal(placed.placement.y, 0);
  assert.equal(placed.state.awards.find((item) => item.id === award.id).status, "placed");
  const moved = movePlacement(placed.state, placed.placement.id, .25, .75);
  assert.equal(moved.placements[0].x, .25);
  assert.equal(moved.placements[0].y, .75);
  assert.equal(validateUserState(moved).valid, true);
});

test("CSV/JSON importer supports quoted cells, dry-run, de-duplication, source checks and rollback", () => {
  const csv = 'id,name,field_sources\n"r-1","Shop, Tokyo",""';
  assert.equal(parseCsv(csv)[0].name, "Shop, Tokyo");
  assert.deepEqual(normalizeImportInput('{"restaurants":[{"id":"r-1"}]}').length, 1);
  assert.throws(() => normalizeImportInput("binary", "xlsx"), /excel_parser_adapter_required/);
  const incoming = [{ id: "r-new", name: "Verified Shop", operating_status: "confirmed_open", field_sources: { name: "https://example.com/shop" } }];
  const plan = planRestaurantImport([], incoming, "json");
  assert.equal(plan.mode, "dry-run");
  assert.equal(plan.validation.valid, true);
  assert.equal(plan.summary.accepted, 1);
  const committed = commitImportPlan(plan);
  assert.equal(committed.rows.length, 1);
  assert.deepEqual(rollbackImport(committed), []);
  assert.equal(validateImportRows([{ ...incoming[0], id: "r-no-source", field_sources: {} }]).valid, false);
  const duplicatePlan = dryRunImport([incoming[0]], [incoming[0]]);
  assert.equal(duplicatePlan.summary.duplicates, 1);
});

test("schema migration retains old user records and normalizes missing V2 fields", () => {
  const old = { schemaVersion: 1, visits: [{ id: "v1" }], favorites: [{ restaurantId: "r1" }], volumes: [{ id: "b1" }] };
  const migrated = migrateUserState(old, 1);
  assert.equal(migrated.schemaVersion, 2);
  assert.deepEqual(migrated.visits, old.visits);
  assert.deepEqual(migrated.favorites, old.favorites);
  assert.equal(migrated.passport, null);
  assert.equal(migrated.volumes[0].activePage, 0);
  assert.equal(migrated.settings.reminders, false);
  assert.equal(validateUserState(migrated).valid, true);
});

test("JSON backup round-trip validates; rejected restoration preserves existing local state", async () => {
  const state = claimPassport(createUserState(), { config, idFactory: stableIds });
  const envelope = createBackupEnvelope(state, "2026-12-06T01:00:00.000Z");
  assert.equal(parseBackup(JSON.stringify(envelope)).valid, true);
  assert.equal(parseBackup("not json").valid, false);
  assert.deepEqual(parseBackup({ ...envelope, schemaVersion: 99 }).errors, ["unsupported_schema_version"]);
  const storageMap = new Map();
  const localStorage = { getItem: (key) => storageMap.get(key) ?? null, setItem: (key, value) => storageMap.set(key, value), removeItem: (key) => storageMap.delete(key) };
  const store = createUserStore({ indexedDB: null, localStorage });
  const existing = createUserState(); existing.favorites.push({ restaurantId: "keep-me", addedAt: "2026-12-06" });
  await store.saveState(existing);
  assert.equal((await store.importJson("bad json", { replace: true })).imported, false);
  assert.equal((await store.importJson(JSON.stringify(envelope))).errors[0], "replace_confirmation_required");
  assert.equal((await store.getState()).favorites[0].restaurantId, "keep-me");
  const restored = await store.importJson(JSON.stringify(envelope), { replace: true });
  assert.equal(restored.imported, true);
  assert.ok(restored.state.passport);
  assert.equal((await store.getState()).passport.id, state.passport.id);
});

test("V0.2 keeps the existing five-tab shell and does not add community features", () => {
  const html = fs.readFileSync(new URL("../v0.2.html", import.meta.url), "utf8");
  const scripts = fs.readFileSync(new URL("../v0.2.mjs", import.meta.url), "utf8");
  assert.match(html, /data-tab="explore"[\s\S]*data-tab="restaurants"[\s\S]*data-tab="passport"[\s\S]*data-tab="community"[\s\S]*data-tab="mine"/);
  assert.match(html, /神奈川县/); assert.match(html, /埼玉县/); assert.match(html, /千叶县/);
  assert.match(scripts, /communityUnavailable/);
  assert.doesNotMatch(scripts, /signIn|cloudSync|merchantOnboarding|publicProfile/i);
});

