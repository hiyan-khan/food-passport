import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  ARCHIVED_COUNTRY_IDS, allCountries, allGeographicCountryMappings, archivedCountrySuccessor,
  archivedGeographicCountryMappings, isArchivedCountryId
} from "../app/catalog/archive.mjs";
import { explorationAnchorPoints } from "../app/catalog/domain.mjs";
import { configureTaxonomy, directorySearchResults, explorationCatalog, regionForCountry } from "../app/catalog/queries.mjs";
import { prepareCityCatalog } from "../app/catalog/runtime.mjs";
import { validateArchivedCountryStamps, validateCityCatalog } from "../app/catalog/validation.mjs";
import { localizedTaxonomyLabel } from "../app/i18n.mjs";
import { accountSnapshot, mergeGuestIntoAccount, reconcileAccount, replaceAccountWithGuest, syncAccount } from "../app/account/sync.mjs";
import { reconcileMemorialEligibility } from "../app/account/memorial-reconciliation.mjs";
import { commemorativeEligibility } from "../app/passport/collections.mjs";
import { archivedCountryStampPath, countryStampArtworkPath, countryStampPath } from "../app/passport/artwork.mjs";
import {
  awardCandidatesForRestaurant, claimPassport, completePassportMigration, createUserState, enabledAwardCandidates,
  explorationSummary, placeAward, recordVisit, removeVisit, reprintStamp, validateUserState
} from "../app/passport/model.mjs";
import { createBackupEnvelope, parseBackup } from "../app/passport/store.mjs";
import { city, cuisines, data, geography, taxonomy, tokyo } from "./fixtures/current-catalog.mjs";

const config = JSON.parse(await readFile(new URL("../app/passport/config.json", import.meta.url), "utf8"));
const memorialConfig = { ...config, awards: { ...config.awards, geographicRegionCommemorativeStamps: true } };
const archivedHk = geography.archivedCountries.find((country) => country.id === "hk");
const archivedMo = geography.archivedCountries.find((country) => country.id === "mo");
const baseVerifiedRow = tokyo.restaurants.find((row) => row.release_status === "verified");

function verifiedRow(id, countryId, cuisineRegionIds = []) {
  const row = {
    ...structuredClone(baseVerifiedRow),
    id,
    name: `Fixture ${id}`,
    country_id: countryId,
    cuisine_country_ids: [countryId],
    cuisine_region_ids: [...cuisineRegionIds],
    release_status: "verified",
    operating_status: "confirmed_open",
    verification_level: "店铺与菜系已核实"
  };
  delete row.passport_award_country_id;
  delete row.passport_award_cuisine_region_ids;
  delete row.cuisine_region_status;
  delete row.cuisine_area_id;
  return row;
}

function archivedHistoricalState() {
  const created = claimPassport(createUserState(), {
    continentId: "asia", config, now: "2025-01-01T00:00:00.000Z", idFactory: (kind) => `legacy-${kind}`
  });
  const state = structuredClone(created);
  state.awards.push(
    { id: "country:hk", type: "country", subjectId: "hk", continentId: "asia", title: "香港", status: "pending", awardedAt: "2025-02-01T00:00:00.000Z", sourceVisitId: null },
    { id: "country:mo", type: "country", subjectId: "mo", continentId: "asia", title: "澳门", status: "pending", awardedAt: "2025-02-02T00:00:00.000Z", sourceVisitId: null }
  );
  const hkPlaced = placeAward(state, { awardId: "country:hk", pageIndex: 0, x: .2, y: .3 }, {
    now: "2025-02-03T00:00:00.000Z", idFactory: (kind) => `legacy-${kind}-hk`
  });
  assert.equal(hkPlaced.placed, true);
  const hkReprinted = reprintStamp(hkPlaced.state, {
    placementId: hkPlaced.placement.id, volumeId: hkPlaced.state.passport.activeVolumeId,
    pageIndex: 1, x: .6, y: .4, reprintId: "legacy-reprint-hk"
  }, { now: "2025-02-04T00:00:00.000Z" });
  assert.equal(hkReprinted.placed, true);
  const moPlaced = placeAward(hkReprinted.state, { awardId: "country:mo", pageIndex: 2, x: .7, y: .6 }, {
    now: "2025-02-05T00:00:00.000Z", idFactory: (kind) => `legacy-${kind}-mo`
  });
  assert.equal(moPlaced.placed, true);
  return moPlaced.state;
}

function revocableMemorialState() {
  const state = structuredClone(claimPassport(createUserState(), {
    continentId: "europe", config, now: "2025-01-01T00:00:00.000Z", idFactory: (kind) => `rev-${kind}`
  }));
  state.visits.push(
    { id: "v-fr", restaurantId: "row-fr", visitedOn: "2025-01-02", note: "", createdAt: "2025-01-02T00:00:00.000Z" },
    { id: "v-be", restaurantId: "row-be", visitedOn: "2025-01-03", note: "", createdAt: "2025-01-03T00:00:00.000Z" }
  );
  state.awards.push(
    { id: "country:fr", type: "country", subjectId: "fr", continentId: "europe", status: "pending", awardedAt: "2025-01-02T00:00:00.000Z", sourceVisitId: "v-fr" },
    { id: "country:be", type: "country", subjectId: "be", continentId: "europe", status: "pending", awardedAt: "2025-01-03T00:00:00.000Z", sourceVisitId: "v-be" },
    { id: "country:hk", type: "country", subjectId: "hk", continentId: "asia", title: "香港", status: "pending", awardedAt: "2025-01-01T00:00:00.000Z", sourceVisitId: null },
    { id: "country:mo", type: "country", subjectId: "mo", continentId: "asia", title: "澳门", status: "pending", awardedAt: "2025-01-01T00:00:00.000Z", sourceVisitId: null },
    { id: "geo-region:western-europe", type: "geographic-region", subjectId: "western-europe", continentId: "europe", title: "西欧", status: "pending", awardedAt: "2025-01-03T00:00:00.000Z", sourceVisitId: "v-be" }
  );
  return state;
}

function activeMemorialState() {
  const state = structuredClone(claimPassport(createUserState(), {
    continentId: "asia", config, now: "2025-01-01T00:00:00.000Z", idFactory: (kind) => `mem-${kind}`
  }));
  state.visits.push(
    { id: "v-cn", restaurantId: "row-cn", visitedOn: "2025-01-02", note: "", createdAt: "2025-01-02T00:00:00.000Z" },
    { id: "v-jp", restaurantId: "row-jp", visitedOn: "2025-01-03", note: "", createdAt: "2025-01-03T00:00:00.000Z" },
    { id: "v-cn-2", restaurantId: "row-cn-2", visitedOn: "2025-01-04", note: "", createdAt: "2025-01-04T00:00:00.000Z" }
  );
  state.awards.push(
    { id: "country:cn", type: "country", subjectId: "cn", continentId: "asia", status: "pending", awardedAt: "2025-01-02T00:00:00.000Z", sourceVisitId: "v-cn" },
    { id: "country:jp", type: "country", subjectId: "jp", continentId: "asia", status: "pending", awardedAt: "2025-01-03T00:00:00.000Z", sourceVisitId: "v-jp" },
    { id: "country:hk", type: "country", subjectId: "hk", continentId: "asia", title: "香港", status: "pending", awardedAt: "2025-01-01T00:00:00.000Z", sourceVisitId: null },
    { id: "country:mo", type: "country", subjectId: "mo", continentId: "asia", title: "澳门", status: "pending", awardedAt: "2025-01-01T00:00:00.000Z", sourceVisitId: null }
  );
  return state;
}

test("production config keeps local-cuisine and memorial issuance switches off", () => {
  assert.equal(config.awards.localCuisineStampsEnabled, false);
  assert.equal(config.awards.geographicRegionCommemorativeStamps, false);
  assert.equal(config.awards.continentCommemorativeStamps, false);
  assert.equal(config.awards.worldExplorationStamp, false);
  assert.equal(config.awards.firstCountryVisit, true);
  assert.equal(config.awards.firstVerifiedLocalCuisineVisit, true);
});

test("archived countries stay queryable for history but out of active labels, directory and new issuance catalogs", () => {
  assert.deepEqual([...ARCHIVED_COUNTRY_IDS].sort(), ["hk", "mo"]);
  assert.deepEqual(allCountries(taxonomy).map((country) => country.id).sort(), [...geography.countries, ...geography.archivedCountries].map((country) => country.id).sort());
  assert.equal(allCountries(taxonomy).length, 248);
  assert.equal(allGeographicCountryMappings(taxonomy).length, 248);
  assert.deepEqual(archivedGeographicCountryMappings(taxonomy).map((mapping) => mapping.countryId).sort(), ["hk", "mo"]);
  assert.equal(archivedCountrySuccessor("hk"), "cn.hong-kong");
  assert.equal(archivedCountrySuccessor("mo"), "cn.macao");
  assert.equal(archivedCountrySuccessor("jp"), null);
  assert.equal(isArchivedCountryId("hk"), true);
  assert.equal(isArchivedCountryId("mo"), true);
  assert.equal(isArchivedCountryId("cn"), false);
  for (const [id, iso3] of [["hk", "HKG"], ["mo", "MAC"]]) {
    assert.equal(allCountries(taxonomy).find((country) => country.isoAlpha3Code === iso3)?.id, id);
  }
  configureTaxonomy(taxonomy);
  const index = explorationCatalog(data, taxonomy, "tokyo");
  const countryNodes = new Set(index.entities("country").map((node) => node.id));
  const countryLabels = new Set(index.labels("country").map((node) => node.id));
  for (const id of ["hk", "mo", "tw"]) {
    assert.equal(countryNodes.has(id), false, id);
    assert.equal(countryLabels.has(id), false, id);
  }
  assert.equal(regionForCountry(geography.archivedCountries.find((country) => country.id === "hk").name, "", taxonomy), "待核查");
  assert.equal(directorySearchResults(tokyo.restaurants, "Hong Kong", taxonomy).rows.length, 0);
  assert.equal(directorySearchResults(tokyo.restaurants, "Macao", taxonomy).rows.length, 0);
  for (const [locale, id, meta] of [["zh-CN", "hk", archivedHk], ["ja-JP", "hk", archivedHk], ["en-US", "hk", archivedHk], ["zh-CN", "mo", archivedMo], ["en-US", "mo", archivedMo]]) {
    const expected = new Intl.DisplayNames([locale], { type: "region" }).of(meta.isoAlpha2Code);
    assert.ok(expected && expected !== "fallback");
    assert.equal(localizedTaxonomyLabel(locale, "country", id, "fallback", meta), expected);
  }
  assert.equal(countryStampPath("hk"), "");
  assert.equal(countryStampPath("mo"), "");
  assert.equal(archivedCountryStampPath("hk"), "./assets/passports/stamps/archive/countries/hk.webp");
  assert.equal(archivedCountryStampPath("mo"), "./assets/passports/stamps/archive/countries/mo.webp");
  assert.equal(countryStampArtworkPath("hk"), archivedCountryStampPath("hk"));
  assert.equal(countryStampArtworkPath("jp"), countryStampPath("jp"));
  assert.equal(countryStampArtworkPath("aq"), "");
});

test("historical archived country awards keep verified map anchors and archived stamp artwork", () => {
  const points = explorationAnchorPoints([
    { type: "country", subjectId: "hk" },
    { type: "country", subjectId: "mo" }
  ], taxonomy, []);
  const byId = new Map(points.map((point) => [point.subjectId, point]));
  assert.deepEqual(byId.get("hk"), {
    id: "country:hk", type: "country", subjectId: "hk",
    name: "China, Hong Kong Special Administrative Region", lat: 22.449, lon: 114.098
  });
  assert.deepEqual(byId.get("mo"), {
    id: "country:mo", type: "country", subjectId: "mo",
    name: "China, Macao Special Administrative Region", lat: 22.13, lon: 113.556
  });
});

test("archived country stamps and Taiwan-as-country never issue new awards while China L4 nodes remain gated by production config", () => {
  const gated = { awards: { firstCountryVisit: true, firstVerifiedLocalCuisineVisit: true, localCuisineStampsEnabled: false } };
  for (const countryId of ["hk", "mo", "tw"]) {
    const row = verifiedRow(`fixture-${countryId}`, countryId);
    assert.deepEqual(awardCandidatesForRestaurant(row), [], countryId);
    assert.deepEqual(enabledAwardCandidates(row, gated), [], countryId);
    const result = recordVisit(createUserState(), row, {}, {
      config: gated, taxonomy, now: "2026-12-28T00:00:00.000Z", idFactory: (kind) => `${countryId}-${kind}`
    });
    assert.equal(result.state.awards.some((award) => award.id === `country:${countryId}`), false, countryId);
  }
  for (const nodeId of ["cn.hong-kong", "cn.macao", "cn.taiwan"]) {
    const row = verifiedRow(`future-${nodeId}`, "cn", [nodeId]);
    const candidates = awardCandidatesForRestaurant(row);
    assert.deepEqual(candidates, [{ type: "country", subjectId: "cn" }, { type: "cuisine-region", subjectId: nodeId }]);
    assert.deepEqual(enabledAwardCandidates(row, gated), [{ type: "country", subjectId: "cn" }]);
    const gatedVisit = recordVisit(createUserState(), row, {}, {
      config: gated, taxonomy, now: "2026-12-28T00:00:00.000Z", idFactory: (kind) => `gated-${nodeId}-${kind}`
    });
    assert.deepEqual(gatedVisit.state.awards.filter((award) => award.sourceVisitId).map((award) => award.id), ["country:cn"]);
    const enabled = recordVisit(createUserState(), row, {}, {
      config: { awards: { ...gated.awards, localCuisineStampsEnabled: true } },
      taxonomy, now: "2026-12-28T00:00:00.000Z", idFactory: (kind) => `enabled-${nodeId}-${kind}`
    });
    assert.deepEqual(enabled.state.awards.filter((award) => award.sourceVisitId).map((award) => award.id),
      ["country:cn", `cuisine-region:${nodeId}`]);
    assert.ok(enabled.state.awards.every((award) => award.continentId === "asia"));
    assert.equal(enabled.state.awards.some((award) => ["country:hk", "country:mo", "country:tw"].includes(award.id)), false);
  }
});

test("historical archived awards survive placement, reprint, backup, account sync and legacy continent migration", async () => {
  const state = archivedHistoricalState();
  assert.equal(validateUserState(state).valid, true);
  const hkPlacement = state.placements.find((placement) => placement.awardId === "country:hk");
  assert.equal(hkPlacement.reprintId, "legacy-reprint-hk");
  assert.equal(hkPlacement.reprintedAt, "2025-02-04T00:00:00.000Z");
  assert.equal(hkPlacement.pageIndex, 1);
  assert.equal(state.placements.find((placement) => placement.awardId === "country:mo").pageIndex, 2);

  const restored = parseBackup(createBackupEnvelope(state));
  assert.equal(restored.valid, true, restored.errors?.join("\n"));
  assert.deepEqual(restored.data.awards.map((award) => award.id).sort(), ["country:hk", "country:mo", "journey:begins"]);
  assert.equal(restored.data.placements.find((placement) => placement.awardId === "country:hk").reprintId, "legacy-reprint-hk");
  assert.equal(restored.data.placements.find((placement) => placement.awardId === "country:mo").x, .7);

  const snapshot = accountSnapshot(state);
  assert.equal(snapshot.placements.find((placement) => placement.awardId === "country:hk").reprintedAt, "2025-02-04T00:00:00.000Z");
  const empty = accountSnapshot(createUserState());
  const merged = reconcileAccount(empty, snapshot, empty, { config, taxonomy, rows: [] });
  assert.equal(validateUserState(merged).valid, true);
  assert.ok(merged.awards.some((award) => award.id === "country:hk" && award.status === "placed"));
  assert.ok(merged.awards.some((award) => award.id === "country:mo" && award.status === "placed"));
  assert.deepEqual(merged.placements.find((placement) => placement.awardId === "country:hk"), hkPlacement);
  assert.equal(merged.placements.find((placement) => placement.awardId === "country:mo").pageIndex, 2);

  const guestMerged = mergeGuestIntoAccount(snapshot, empty, { config, taxonomy, rows: [] });
  assert.equal(validateUserState(guestMerged).valid, true);
  assert.ok(guestMerged.awards.some((award) => award.id === "country:hk"));
  assert.equal(guestMerged.placements.find((placement) => placement.awardId === "country:hk").reprintId, "legacy-reprint-hk");

  const replaced = replaceAccountWithGuest(snapshot, accountSnapshot(createUserState()));
  assert.equal(validateUserState(replaced).valid, true);
  assert.ok(replaced.awards.some((award) => award.id === "country:hk" && award.status === "placed"));
  assert.ok(replaced.awards.some((award) => award.id === "country:mo" && award.status === "placed"));
  assert.equal(replaced.placements.find((placement) => placement.awardId === "country:hk").reprintId, "legacy-reprint-hk");
  assert.equal(replaced.placements.find((placement) => placement.awardId === "country:mo").pageIndex, 2);

  const remote = { snapshot: accountSnapshot(createUserState()), revision: 0 };
  const synced = await syncAccount(
    async () => remote,
    async ({ snapshot: next }) => { remote.snapshot = next; remote.revision += 1; return { conflict: false }; },
    state,
    accountSnapshot(createUserState()),
    { context: { config, taxonomy, rows: [] } }
  );
  assert.equal(validateUserState(synced.state).valid, true);
  assert.ok(synced.state.awards.some((award) => award.id === "country:hk" && award.status === "placed"));
  assert.equal(synced.state.placements.find((placement) => placement.awardId === "country:mo").pageIndex, 2);

  const legacy = createUserState();
  legacy.awards.push(
    { id: "country:hk", type: "country", subjectId: "hk", title: "香港", status: "pending", awardedAt: "2024-01-01T00:00:00.000Z", sourceVisitId: null },
    { id: "country:mo", type: "country", subjectId: "mo", title: "澳门", status: "pending", awardedAt: "2024-01-01T00:00:00.000Z", sourceVisitId: null }
  );
  const migrated = completePassportMigration(legacy, taxonomy, {
    config, rows: [], now: "2026-12-28T00:00:00.000Z", idFactory: (kind) => `migrate-${kind}`
  });
  assert.equal(migrated.awards.find((award) => award.id === "country:hk").continentId, "asia");
  assert.equal(migrated.awards.find((award) => award.id === "country:mo").continentId, "asia");
  assert.ok(migrated.volumes.some((volume) => volume.continentId === "asia"));
  assert.equal(completePassportMigration(migrated, taxonomy, { config, rows: [], now: "2026-12-28T00:00:00.000Z" }), migrated);

  const pendingVisit = createUserState();
  pendingVisit.visits.push({ id: "legacy-visit", restaurantId: "legacy-hk", visitedOn: "2024-01-01", note: "", createdAt: "2024-01-01T00:00:00.000Z" });
  const backfilled = completePassportMigration(pendingVisit, taxonomy, {
    config, rows: [verifiedRow("legacy-hk", "hk")], now: "2026-12-28T00:00:00.000Z", idFactory: (kind) => `backfill-${kind}`
  });
  assert.equal(backfilled.awards.some((award) => award.id === "country:hk"), false);

  const summaryState = structuredClone(state);
  summaryState.visits = [{ id: "v-legacy-hk", restaurantId: "legacy-hk", visitedOn: "2025-02-01" }];
  const summary = explorationSummary(summaryState, { rows: [verifiedRow("legacy-hk", "hk")], taxonomy });
  assert.equal(summary.countries, 2);
  assert.equal(summary.exploredCountries, 1);
  assert.equal(summary.geographicRegions, 1);
  assert.equal(summary.visits, 1);
  assert.equal(summary.stamps, 3);
});

test("archived awards do not block visit removal memorial recalculation or account reconciliation", () => {
  const revocable = revocableMemorialState();
  const revocableRows = [verifiedRow("row-fr", "fr"), verifiedRow("row-be", "be")];
  assert.equal(validateUserState(revocable).valid, true);

  const eligibility = commemorativeEligibility({
    awards: [{ id: "country:hk", type: "country", subjectId: "hk" }, { id: "country:mo", type: "country", subjectId: "mo" }],
    visits: []
  }, { rows: [], taxonomy });
  assert.equal(eligibility.regions.has("geo-region:east-asia"), true);

  const removed = removeVisit(revocable, "v-be", { rows: revocableRows, config: memorialConfig, taxonomy });
  assert.equal(removed.removed, true);
  assert.equal(validateUserState(removed.state).valid, true);
  assert.ok(removed.removedAwards.some((award) => award.id === "geo-region:western-europe"));
  assert.equal(removed.state.awards.some((award) => award.id === "geo-region:western-europe"), false);
  assert.equal(removed.state.memorialRevocations?.length, 1);
  assert.ok(removed.state.awards.some((award) => award.id === "country:hk"));
  assert.ok(removed.state.awards.some((award) => award.id === "country:mo"));
  assert.equal(removed.removedAwards.some((award) => ["country:hk", "country:mo"].includes(award.id)), false);

  const archivedMetadataMissing = { ...taxonomy, archivedCountries: [], archivedGeographicCountryMappings: [] };
  const blocked = removeVisit(revocable, "v-be", { rows: revocableRows, config: memorialConfig, taxonomy: archivedMetadataMissing });
  assert.ok(blocked.state.awards.some((award) => award.id === "geo-region:western-europe"));
  assert.equal(blocked.state.memorialRevocations, undefined);

  const state = activeMemorialState();
  const rows = [verifiedRow("row-cn", "cn"), verifiedRow("row-cn-2", "cn"), verifiedRow("row-jp", "jp")];
  assert.equal(validateUserState(state).valid, true);
  const reconciledMemorial = reconcileMemorialEligibility(state, state, {
    config: memorialConfig, taxonomy, rows, now: "2026-12-28T00:00:00.000Z"
  });
  assert.equal(validateUserState(reconciledMemorial).valid, true);
  assert.equal(reconciledMemorial.awards.find((award) => award.id === "geo-region:east-asia")?.sourceVisitId, "v-cn-2");
  assert.ok(reconciledMemorial.awards.some((award) => award.id === "country:hk"));
  assert.ok(reconciledMemorial.awards.some((award) => award.id === "country:mo"));

  const empty = accountSnapshot(createUserState());
  const merged = reconcileAccount(empty, accountSnapshot(state), empty, {
    config: memorialConfig, taxonomy, rows, now: "2026-12-28T00:00:00.000Z"
  });
  assert.equal(validateUserState(merged).valid, true);
  assert.ok(merged.awards.some((award) => award.id === "geo-region:east-asia"));
  assert.ok(merged.awards.some((award) => award.id === "country:hk"));
  assert.ok(merged.awards.some((award) => award.id === "country:mo"));
});

test("future restaurants use country_id cn with China L4 nodes and archived or Taiwan country IDs are rejected", () => {
  const validateCatalog = (catalog) => validateCityCatalog(catalog, {
    expectedCityId: "tokyo", expectedVersion: city.dataVersion,
    countries: geography.countries, culturalRegions: geography.culturalRegions,
    geographicRegions: geography.geographicRegions, cuisineRegions: cuisines.cuisineRegions
  });
  const catalogWith = (overrides) => ({
    schemaVersion: "2.0.0", cityId: "tokyo", dataVersion: city.dataVersion,
    restaurants: [{ ...structuredClone(baseVerifiedRow), id: "future-row", ...overrides }]
  });
  for (const nodeId of ["cn.hong-kong", "cn.macao", "cn.taiwan"]) {
    const catalog = catalogWith({ country_id: "cn", cuisine_country_ids: ["cn"], cuisine_region_ids: [nodeId] });
    const result = validateCatalog(catalog);
    assert.equal(result.valid, true, `${nodeId}: ${result.errors.join("; ")}`);
    const groups = prepareCityCatalog(catalog, city, geography, cuisines);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].country_id, "cn");
    assert.deepEqual(groups[0].restaurants[0].cuisine_region_ids, [nodeId]);
  }
  for (const countryId of ["hk", "mo", "tw"]) {
    const result = validateCatalog(catalogWith({ country_id: countryId, cuisine_country_ids: [countryId], cuisine_region_ids: [] }));
    assert.equal(result.valid, false, countryId);
    assert.ok(result.errors.some((error) => error.includes(`inactive restaurant country id: ${countryId}`)), result.errors.join("; "));
  }
  const mixed = validateCatalog(catalogWith({ country_id: "hk", cuisine_country_ids: ["hk"], cuisine_region_ids: ["cn.hong-kong"] }));
  assert.equal(mixed.valid, false);
  assert.ok(mixed.errors.some((error) => error.includes("inactive restaurant country id: hk")));
  assert.ok(mixed.errors.some((error) => error.includes("invalid cuisine-region id")));
  const mismatched = validateCatalog(catalogWith({ country_id: "jp", cuisine_country_ids: ["jp"], cuisine_region_ids: ["cn.hong-kong"] }));
  assert.equal(mismatched.valid, false);
  assert.ok(mismatched.errors.some((error) => error.includes("invalid cuisine-region id")));
});

test("archived country stamp manifest validation rejects tampering or active-catalog placement", async () => {
  const manifest = JSON.parse(await readFile(new URL("../assets/passports/stamps/archive/countries/manifest.json", import.meta.url), "utf8"));
  const resourceReader = (resource) => readFile(new URL(`../${resource}`, import.meta.url));
  const valid = await validateArchivedCountryStamps(manifest, { readResource: resourceReader });
  assert.equal(valid.valid, true, valid.errors.join("\n"));
  const wrongHash = structuredClone(manifest);
  wrongHash.stamps[0].sha256 = "0".repeat(64);
  const hashResult = await validateArchivedCountryStamps(wrongHash, { readResource: resourceReader });
  assert.equal(hashResult.valid, false);
  assert.ok(hashResult.errors.some((error) => error.includes("sha256 mismatch")));
  const activePath = structuredClone(manifest);
  activePath.stamps[0].displayResource = "assets/passports/stamps/countries/hk.webp";
  const pathResult = await validateArchivedCountryStamps(activePath, { readResource: resourceReader });
  assert.equal(pathResult.valid, false);
  assert.ok(pathResult.errors.some((error) => error.includes("displayResource") || error.includes("must use")));
  const issuing = structuredClone(manifest);
  issuing.stamps[1].newIssuance = true;
  const issueResult = await validateArchivedCountryStamps(issuing, { readResource: resourceReader });
  assert.equal(issueResult.valid, false);
  assert.ok(issueResult.errors.some((error) => error.includes("newIssuance false")));
});
