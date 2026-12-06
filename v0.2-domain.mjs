import { isPublicRestaurant } from "./restaurant-eligibility.mjs";

export const DATA_SCHEMA_VERSION = 2;
export const METRO_AREAS = [
  { id: "jp-13", key: "tokyo", name: "东京都", localeKey: "prefecture.tokyo", status: "open", legacyCity: "Tokyo" },
  { id: "jp-14", key: "kanagawa", name: "神奈川县", localeKey: "prefecture.kanagawa", status: "planned" },
  { id: "jp-11", key: "saitama", name: "埼玉县", localeKey: "prefecture.saitama", status: "planned" },
  { id: "jp-12", key: "chiba", name: "千叶县", localeKey: "prefecture.chiba", status: "planned" }
];
export const OPERATING_STATES = ["confirmed_open", "temporarily_closed", "permanently_closed", "relocated", "unknown"];

function evidenceUrl(value) { return typeof value === "string" && /^https:\/\//.test(value); }
function checkedDate(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value); }

export function dietaryEligible(row, preferences = {}) {
  if (!isPublicRestaurant(row)) return false;
  if (preferences.halal) {
    const status = typeof row.halal_status === "object" ? row.halal_status?.status : row.halal_status;
    const scope = row.halal_applicable_scope || row.halal_status?.scope;
    const source = row.halal_source_url || row.halal_status?.source_url;
    const checked = row.halal_checked_on || row.halal_status?.checked_on;
    if (!( ["certified", "whole_store_claim"].includes(status) && scope === "whole_store" && evidenceUrl(source) && checkedDate(checked) && row.halal_conflict !== true )) return false;
  }
  if (preferences.vegetarian) {
    const status = row.vegetarian_friendly?.status || row.vegetarian_status || (row.vegetarian_friendly === true ? "verified_friendly" : "unknown");
    const scope = row.vegetarian_applicable_scope || row.vegetarian_friendly?.scope;
    const source = row.vegetarian_source_url || row.vegetarian_friendly?.source_url;
    const checked = row.vegetarian_checked_on || row.vegetarian_friendly?.checked_on;
    if (!(status === "verified_friendly" && ["menu_options", "whole_store"].includes(scope) && evidenceUrl(source) && checkedDate(checked))) return false;
  }
  return true;
}

export function groupRestaurantsByBrand(rows = []) {
  const groups = new Map();
  for (const row of rows) {
    const key = row?.brand_id ? `brand:${row.brand_id}` : `restaurant:${row?.id || row?.name || groups.size}`;
    if (!groups.has(key)) groups.set(key, { key, brandId: row?.brand_id || null, rows: [] });
    groups.get(key).rows.push(row);
  }
  return [...groups.values()];
}

export function explorationAnchorPoints(awards = [], taxonomy = {}, data = []) {
  const countries = new Map((taxonomy?.countries || []).map((item) => [item.id, item]));
  const regions = new Map((taxonomy?.cuisineRegions || []).map((item) => [item.id, item]));
  const countryAnchors = new Map();
  for (const item of data || []) {
    if (item?.country_id && Number.isFinite(item.lat) && Number.isFinite(item.lon) && !(item.lat === 0 && item.lon === 0)) countryAnchors.set(item.country_id, item);
    for (const row of item?.restaurants || []) {
      if (!row?.country_id || countryAnchors.has(row.country_id)) continue;
      const anchor = Number.isFinite(item.lat) && Number.isFinite(item.lon) && !(item.lat === 0 && item.lon === 0) ? item : row;
      if (Number.isFinite(anchor.lat) && Number.isFinite(anchor.lon) && !(anchor.lat === 0 && anchor.lon === 0)) countryAnchors.set(row.country_id, anchor);
    }
  }
  const points = new Map();
  for (const award of awards || []) {
    const catalog = award?.type === "country" ? countries : award?.type === "cuisine-region" ? regions : null;
    const item = catalog?.get(award.subjectId);
    const anchor = item?.mapAnchor || item;
    const fallbackCountryId = award?.type === "country" ? award.subjectId : item?.countryId;
    const countryAnchor = countryAnchors.get(fallbackCountryId);
    const point = Number.isFinite(anchor?.lat) && Number.isFinite(anchor?.lon) && !(anchor.lat === 0 && anchor.lon === 0) ? anchor : countryAnchor;
    if (!item || !Number.isFinite(point?.lat) || !Number.isFinite(point?.lon)) continue;
    const key = `${award.type}:${award.subjectId}`;
    if (!points.has(key)) points.set(key, { id: key, type: award.type, subjectId: award.subjectId, name: item.name, lat: point.lat, lon: point.lon });
  }
  return [...points.values()];
}

export function clone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
export function stableRestaurantId(row) { return typeof row?.id === "string" && row.id.trim() ? row.id.trim() : null; }

export function locationForRestaurant(row) {
  const id = row?.prefecture_id || row?.prefectureId || (row?.city === "Tokyo" || row?.city === "东京" ? "jp-13" : null);
  const prefecture = METRO_AREAS.find((area) => area.id === id);
  return {
    prefecture_id: prefecture?.id || id || null,
    prefecture_name: prefecture?.name || row?.prefecture_name || null,
    municipality_id: row?.municipality_id || null,
    municipality_name: row?.municipality_name || null,
    station_ids: Array.isArray(row?.station_ids) ? [...new Set(row.station_ids.filter((x) => typeof x === "string"))] : [],
    station_names: Array.isArray(row?.station_names) ? [...new Set(row.station_names.filter((x) => typeof x === "string"))] : [],
    neighborhood: row?.area || null,
    address: row?.address || null,
    lat: Number.isFinite(row?.lat) ? row.lat : null,
    lon: Number.isFinite(row?.lon) ? row.lon : null
  };
}

export function restaurantsForMetro(rows, { prefectureId = null, municipalityId = null, stationId = null, includeInactive = false } = {}) {
  const unique = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = stableRestaurantId(row);
    if (!id || unique.has(id)) continue;
    if (!includeInactive && !isPublicRestaurant(row)) continue;
    const location = locationForRestaurant(row);
    if (!METRO_AREAS.some((area) => area.id === location.prefecture_id)) continue;
    if (prefectureId && location.prefecture_id !== prefectureId) continue;
    if (municipalityId && location.municipality_id !== municipalityId) continue;
    if (stationId && !location.station_ids.includes(stationId)) continue;
    unique.set(id, { ...row, ...location });
  }
  return [...unique.values()];
}

export function localizedRecord(record, locale) {
  const normalized = { ...record };
  for (const field of ["name", "description", "address", "dish", "official_name_en", "station_names"]) {
    const translations = record?.localized?.[field] || {};
    if (typeof translations[locale] === "string" && translations[locale].trim()) normalized[`display_${field}`] = translations[locale];
    else if (typeof record?.[field] === "string") normalized[`display_${field}`] = record[field];
  }
  return normalized;
}

export function validateImportRows(inputRows, { existingRows = [], kn…11978 tokens truncated…eeps four prefectures distinct from culinary origin", () => {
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

test("explicitly unresolved candidates are hidden from discovery, dietary filters, and check-ins", () => {
  const unresolved = { id: "unresolved", city: "Tokyo", operating_status: "confirmed_open", status: "旧目录待复核", verification_note: "候选记录：尚未完成当前营业状态、店址及菜系来源核查，不计入已核查数量。" };
  assert.equal(isPublicRestaurant(unresolved), false);
  assert.deepEqual(restaurantsForMetro([unresolved]), []);
  assert.equal(dietaryEligible(unresolved), false);
  assert.throws(() => recordVisit(createUserState(), unresolved), /restaurant_not_eligible/);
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
  assert.equal(moved.placements[0].x, placed.placement.x);
  assert.equal(moved.placements[0].y, placed.placement.y);
  assert.equal(validateUserState(moved).valid, true);
});

test("global dietary filters require source, check date, scope, and affirmative whole-store/menu evidence", () => {
  const base = { operating_status: "confirmed_open" };
  const halal = { halal_status: "certified", halal_applicable_scope: "whole_store", halal_source_url: "https://example.com/halal", halal_checked_on: "2026-12-06" };
  const vegetarian = { vegetarian_status: "verified_friendly", vegetarian_applicable_scope: "menu_options", vegetarian_source_url: "https://example.com/menu", vegetarian_checked_on: "2026-12-06" };
  assert.equal(dietaryEligible({ ...base, ...halal }, { halal: true }), true);
  assert.equal(dietaryEligible({ ...base, halal_status: "partial_menu", halal_applicable_scope: "selected_items", halal_source_url: "https://example.com", halal_checked_on: "2026-12-06" }, { halal: true }), false);
  assert.equal(dietaryEligible({ ...base, ...halal, halal_conflict: true }, { halal: true }), false);
  assert.equal(dietaryEligible({ ...base, halal_status: "whole_store_claim", halal_applicable_scope: "whole_store" }, { halal: true }), false);
  assert.equal(dietaryEligible({ ...base, ...vegetarian }, { vegetarian: true }), true);
  assert.equal(dietaryEligible({ ...base, vegetarian_status: "verified_friendly", vegetarian_applicable_scope: "menu_options" }, { vegetarian: true }), false);
  assert.equal(dietaryEligible({ ...base, ...halal, ...vegetarian }, { halal: true, vegetarian: true }), true);
  assert.equal(dietaryEligible({ ...base, ...halal, vegetarian_status: "unknown" }, { halal: true, vegetarian: true }), false);
  assert.equal(dietaryEligible({ ...base, ...halal, operating_status: "temporarily_closed" }, { halal: true }), false);
});

test("brand folding requires an explicit shared brand id and keeps branches independent", () => {
  const rows = [{ id: "a", name: "Saigon Restaurant", cuisine: "越南料理", brand_id: "brand-saigon", brand_name: "Saigon Restaurant" }, { id: "b", name: "Saigon Restaurant 新宿店", cuisine: "越南料理", brand_id: "brand-saigon", brand_name: "Saigon Restaurant", branch_name: "新宿店" }, { id: "c", name: "Saigon Restaurant", cuisine: "越南料理" }];
  const groups = groupRestaurantsByBrand(rows);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups.find((group) => group.brandId === "brand-saigon").rows.map((row) => row.id), ["a", "b"]);
  assert.equal(groups.find((group) => !group.brandId).rows[0].id, "c");
});

test("exploration awards resolve to unique verified taxonomy anchors for gold globe lights", () => {
  const taxonomy = {
    countries: [{ id: "ir", name: "Iran" }],
    cuisineRegions: [{ id: "persian", name: "Persian cuisine", mapAnchor: { lat: 30, lon: 52 } }, { id: "unknown", name: "Unknown", mapAnchor: { lat: 0, lon: 0 } }]
  };
  const awards = [
    { id: "country:ir", type: "country", subjectId: "ir", status: "placed" },
    { id: "country:ir:duplicate", type: "country", subjectId: "ir", status: "pending" },
    { id: "cuisine:persian", type: "cuisine-region", subjectId: "persian", status: "pending" },
    { id: "bad:unknown", type: "cuisine-region", subjectId: "unknown", status: "pending" },
    { id: "bad:id", type: "country", subjectId: "missing", status: "placed" }
  ];
  assert.deepEqual(explorationAnchorPoints(awards, taxonomy, [{ country: "伊朗", lat: 32, lon: 53, restaurants: [{ country_id: "ir" }] }]), [
    { id: "country:ir", type: "country", subjectId: "ir", name: "Iran", lat: 32, lon: 53 },
    { id: "cuisine-region:persian", type: "cuisine-region", subjectId: "persian", name: "Persian cuisine", lat: 30, lon: 52 }
  ]);
});

test("check-in to stamp placement to exploration history survives save, refresh hydration, and backup restore", async () => {
  const restaurant = { id: "branch-a", name: "Verified restaurant", operating_status: "confirmed_open", verification_level: "店铺与菜系已核实", country_id: "jp", cuisine_region_ids: ["jp-kansai"], brand_id: "verified-brand", brand_name: "Verified Brand" };
  let state = createUserState();
  const first = recordVisit(state, restaurant, { visitedOn: "2026-12-06", note: "test visit" }, { idFactory: stableIds, config });
  state = claimPassport(first.state, { idFactory: stableIds, config });
  assert.equal(pendingAwards(state).length, 3);
  const awards = [...pendingAwards(state)];
  for (let index = 0; index < awards.length; index++) state = placeAward(state, { awardId: awards[index].id, pageIndex: index }, { idFactory: stableIds }).state;
  assert.equal(pendingAwards(state).length, 0);
  assert.equal(explorationSummary(state).countries, 1);
  assert.equal(explorationSummary(state).cuisineRegions, 1);
  const repeat = recordVisit(state, { ...restaurant, id: "branch-b" }, { visitedOn: "2026-12-07" }, { idFactory: stableIds, config });
  assert.equal(repeat.newAwards.length, 0);
  state = toggleFavorite(repeat.state, "branch-a", { now: "2026-12-06T00:00:00.000Z" });
  const map = new Map();
  const localStorage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: (key) => map.delete(key) };
  const store = createUserStore({ indexedDB: null, localStorage });
  await store.saveState(state);
  const refreshed = await store.getState();
  assert.equal(refreshed.visits.length, 2);
  assert.equal(refreshed.placements.length, 3);
  assert.equal(refreshed.favorites[0].restaurantId, "branch-a");
  assert.equal(explorationSummary(refreshed).countries, 1);
  assert.equal(dietaryEligible(restaurant, { halal: true }), false);
  assert.equal(explorationSummary(refreshed).countries, 1, "diet filters do not revoke the gold exploration record");
  const envelope = await store.exportJson("2026-12-07T00:00:00.000Z");
  const restoredMap = new Map();
  const restoredStore = createUserStore({ indexedDB: null, localStorage: { getItem: (key) => restoredMap.get(key) ?? null, setItem: (key, value) => restoredMap.set(key, value), removeItem: (key) => restoredMap.delete(key) } });
  const restored = await restoredStore.importJson(envelope, { replace: true });
  assert.equal(restored.imported, true);
  assert.deepEqual(restored.state.placements.map((item) => [item.x, item.y]), state.placements.map((item) => [item.x, item.y]));
  assert.equal(explorationSummary(restored.state).visits, 2);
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
  assert.deepEqual(migrated.settings.dietaryPreferences, { halal: false, vegetarian: false });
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

test("V0.2 keeps the five-tab shell, Tokyo entry, Osaka unavailable, and the four-prefecture data model", () => {
  const html = fs.readFileSync(new URL("../v0.2.html", import.meta.url), "utf8");
  const scripts = fs.readFileSync(new URL("../v0.2.mjs", import.meta.url), "utf8");
  const domain = fs.readFileSync(new URL("../v0.2-domain.mjs", import.meta.url), "utf8");
  for (const tab of ["explore","restaurants","passport","community","mine"]) assert.ok(html.includes(`data-tab="${tab}"`), tab);
  assert.match(html, /value="tokyo"/);assert.match(html, /value="osaka" disabled/);
  for (const id of ["jp-13","jp-14","jp-11","jp-12"]) assert.ok(domain.includes(id), id);
  assert.match(scripts, /communityUnavailable/);
  assert.doesNotMatch(scripts, /signIn|cloudSync|merchantOnboarding|publicProfile/i);
});
test("global menu is the shared language and dietary preference entry with intentional location/reset actions", () => {
  const html = fs.readFileSync(new URL("../v0.2.html", import.meta.url), "utf8");
  const scripts = fs.readFileSync(new URL("../v0.2.mjs", import.meta.url), "utf8");
  const v1 = fs.readFileSync(new URL("../v0.1.mjs", import.meta.url), "utf8");
  for (const id of ["global-menu-button", "global-language", "global-halal", "global-vegetarian", "global-locate", "global-reset-globe", "global-about-open"]) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(scripts, /foodPassportV01\?\.setDietaryFilters/);
  assert.match(scripts, /foodPassportV01\.locate\(\)/);
  assert.match(scripts, /foodPassportV01\?\.resetGlobe\(\)/);
  assert.match(scripts, /foodPassportMenu/);
  assert.match(v1, /function currentData\(\)/);
  assert.match(v1, /groupRestaurantsByBrand\(ordered\)/);
});

test("V0.2 enrichment schema reserves brand and evidence-backed dietary fields", () => {
  const schema = JSON.parse(fs.readFileSync(new URL("../schema/restaurant-enrichment-v0.2.schema.json", import.meta.url), "utf8"));
  for (const field of ["brand_id", "brand_name", "brand_name_localized", "branch_name", "halal_status", "halal_source_url", "halal_checked_on", "vegetarian_status", "vegetarian_source_url", "vegetarian_checked_on"]) assert.ok(schema.properties[field], field);
  const template = fs.readFileSync(new URL("../schema/restaurant-enrichment-v0.2.csv", import.meta.url), "utf8");
  assert.match(template, /brand_id,brand_name,brand_name_localized,branch_name,halal_status/);
});



test("geographic tags keep cuisine origin layers, recursively aggregate active city records, and deduplicate stable store IDs", () => {
  const taxonomy = {
    countries: [
      { id: "cn", name: "中国", isoAlpha2Code: "CN", isoAlpha3Code: "CHN", primaryRegionId: "east", productContinent: "亚洲", mapAnchor: { lat: 35, lon: 105 } },
      { id: "vn", name: "越南", isoAlpha2Code: "VN", isoAlpha3Code: "VNM", primaryRegionId: "southeast", productContinent: "亚洲", mapAnchor: { lat: 16, lon: 107 } }
    ],
    culturalRegions: [
      { id: "east", name: "东亚", parentContinent: "亚洲" },
      { id: "southeast", name: "东南亚", parentContinent: "亚洲" }
    ],
    cuisineRegions: [
      { id: "cn.inner-mongolia", countryId: "cn", name: "内蒙古料理", geographyName: "内蒙古", culinaryName: "蒙餐", mapAnchor: { lat: 42, lon: 112 } },
      { id: "cn.shaanxi", countryId: "cn", name: "陕西", geographyName: "陕西", culinaryName: "陕西菜", mapAnchor: { lat: 34, lon: 109 } },
      { id: "vn.north", countryId: "vn", name: "北部", geographyName: "越南北部", culinaryName: "北越料理", mapAnchor: { lat: 21, lon: 105 } }
    ]
  };
  configureTaxonomy(taxonomy);
  const restaurant = (id, ids = []) => ({ id, city: "Tokyo", prefecture_id: "jp-13", operating_status: "confirmed_open", cuisine_region_ids: ids, name: id });
  const data = [
    { country: "中国", country_id: "cn", product_continent: "亚洲", product_region_id: "east", lat: 35, lon: 105, restaurants: [restaurant("store-shared", ["cn.inner-mongolia"]), restaurant("national-only")] },
    { country: "中国", country_id: "cn", product_continent: "亚洲", product_region_id: "east", lat: 34, lon: 109, restaurants: [restaurant("store-shared", ["cn.inner-mongolia"]), restaurant("shaanxi-only", ["cn.shaanxi"])] },
    { country: "越南", country_id: "vn", product_continent: "亚洲", product_region_id: "southeast", lat: 16, lon: 107, restaurants: [restaurant("vn-only", ["vn.north"])] }
  ];
  const east = globeEntities(data, taxonomy, "东京", "region", { continent: "亚洲" }).find(x => x.id === "east");
  assert.equal(east.rows.length, 3);
  const china = globeEntities(data, taxonomy, "东京", "country", { regionId: "east" }).find(x => x.id === "cn");
  assert.equal(china.rows.length, 3);
  const local = globeEntities(data, taxonomy, "东京", "local", { countryId: "cn" });
  assert.deepEqual(local.map(x => x.geographyName).sort(), ["内蒙古", "陕西"]);
  assert.equal(local.find(x => x.id === "cn.inner-mongolia").rows.length, 1);
  assert.ok(local.every(x => x.countryId === "cn"));
  assert.equal(globeEntities(data, taxonomy, "大阪", "country", { regionId: "east" }).length, 0);
});

test("geographic place labels and culinary titles are independent and translated in all supported locales", () => {
  assert.equal(localizedTaxonomyLabel("zh-CN", "geography", "cn.inner-mongolia", "Inner Mongolia"), "内蒙古");
  assert.equal(localizedTaxonomyLabel("ja-JP", "geography", "cn.inner-mongolia", "Inner Mongolia"), "内モンゴル");
  assert.equal(localizedTaxonomyLabel("en-US", "continent", "亚洲", "亚洲"), "Asia");
  assert.equal(localizedTaxonomyLabel("ja-JP", "region", "东亚", "东亚"), "東アジア");
  assert.equal(localizedTaxonomyLabel("en-US", "geography", "cn.inner-mongolia", "Inner Mongolia"), "Inner Mongolia");
  assert.equal(localizedTaxonomyLabel("zh-CN", "cuisines", "cn.inner-mongolia", "cuisine"), "蒙餐");
  assert.equal(localizedTaxonomyLabel("ja-JP", "country", "vn", "Vietnam", { isoAlpha2Code: "VN" }), "ベトナム");
});

test("passport experience has a closed cover, one paper page, and no default stamp coordinates", () => {
  const scripts = fs.readFileSync(new URL("../v0.2.mjs", import.meta.url), "utf8");
  const styles = fs.readFileSync(new URL("../v0.2.css", import.meta.url), "utf8");
  assert.match(scripts, /passportOpen=false/);
  assert.match(scripts, /v02-single-page/);
  assert.match(scripts, /stamp-placement-paper/);
  assert.match(scripts, /placeAward\(user,\{awardId,volumeId:volume\.id,pageIndex,x:placementDraft\.x,y:placementDraft\.y\}/);
  assert.doesNotMatch(scripts, /v02-book-spread/);
  assert.match(styles, /passport-cover-open/);
});
