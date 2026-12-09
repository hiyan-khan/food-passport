import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { awardCandidatesForRestaurant, completePassportMigration, createUserState, enabledAwardCandidates, explorationSummary, placeAward, recordVisit } from "../app/passport/model.mjs";
import { isPublicRestaurant } from "../app/catalog/eligibility.mjs";

const geography = JSON.parse(await readFile(new URL("../data/global/geography.json", import.meta.url), "utf8"));
const cuisines = JSON.parse(await readFile(new URL("../data/global/cuisines.json", import.meta.url), "utf8"));
const catalog = JSON.parse(await readFile(new URL("../data/cities/tokyo/restaurants.json", import.meta.url), "utf8"));
const taxonomy = { countries: geography.countries, cuisineRegions: cuisines.cuisineRegions, continentIds: geography.continentIds };
const config = { awards: { firstCountryVisit: true, firstVerifiedLocalCuisineVisit: true, localCuisineStampsEnabled: true } };
const pausedConfig = { awards: { ...config.awards, localCuisineStampsEnabled: false } };
const at = "2026-12-09T03:00:00Z";
const row = {
  id: "fixture-mixed", country_id: "uz", cuisine_country_ids: ["uz", "ru"],
  cuisine_region_ids: [], release_status: "verified", operating_status: "confirmed_open",
  verification_level: "店铺与菜系已核实"
};

test("a verified restaurant with mixed cuisine countries still awards its primary country", () => {
  const candidates = awardCandidatesForRestaurant(row);
  assert.deepEqual(candidates, [{ type: "country", subjectId: "uz" }]);
  const result = recordVisit(createUserState(), row, { visitedOn: "2026-12-09" },
    { now: at, config, taxonomy, idFactory: (kind) => `${kind}-1` });
  assert.equal(result.state.awards.some((award) => award.id === "country:uz"), true);
  assert.equal(result.state.volumes.some((volume) => volume.continentId === "asia"), true);
  assert.equal(result.state.passport.activeVolumeId, result.state.volumes[0].id);
});

test("all public verified records map to a country award and continent", () => {
  const missing = [];
  for (const restaurant of catalog.restaurants) {
    if (!isPublicRestaurant(restaurant) || restaurant.release_status !== "verified") continue;
    if (!restaurant.country_id) continue;
    const candidates = awardCandidatesForRestaurant(restaurant);
    if (!candidates.some((candidate) => candidate.type === "country")) missing.push(restaurant.id);
  }
  assert.deepEqual(missing, []);
});

test("historical visits receive missing country stamps and continent passports idempotently", () => {
  const state = createUserState();
  state.visits.push({ id: "visit-old", restaurantId: "fixture-mixed", visitedOn: "2026-01-01", note: "", photoData: null });
  const migrated = completePassportMigration(state, taxonomy, { config, rows: [row], now: at, idFactory: (kind) => `${kind}-backfill` });
  assert.ok(migrated.awards.some((award) => award.id === "country:uz" && award.sourceVisitId === "visit-old"));
  assert.ok(migrated.volumes.some((volume) => volume.continentId === "asia"));
  assert.equal(migrated.passport.activeVolumeId, migrated.volumes[0].id);
  assert.equal(completePassportMigration(migrated, taxonomy, { config, rows: [row], now: at }), migrated);
  const guest = JSON.parse(JSON.stringify(migrated));
  const account = JSON.parse(JSON.stringify(migrated));
  const guestAgain = completePassportMigration(guest, taxonomy, { config, rows: [row], now: at });
  const accountAgain = completePassportMigration(account, taxonomy, { config, rows: [row], now: at });
  assert.equal(guestAgain.awards.filter((award) => award.id === "country:uz").length, 1);
  assert.equal(accountAgain.awards.filter((award) => award.id === "country:uz").length, 1);
  assert.equal(guestAgain.volumes.filter((volume) => volume.continentId === "asia").length, 1);
});

test("a verified local-cuisine region awards one geographic-region stamp on the matching continent", () => {
  const regionRow = catalog.restaurants.find((item) => item.release_status === "verified" &&
    item.cuisine_region_ids?.length === 1 && !item.cuisine_region_status);
  assert.ok(regionRow, "catalog needs one verified single-region restaurant");
  const regionId = regionRow.cuisine_region_ids[0];
  const candidates = awardCandidatesForRestaurant(regionRow);
  assert.deepEqual(candidates.map((item) => item.id ?? `${item.type}:${item.subjectId}`),
    [`country:${regionRow.country_id}`, `cuisine-region:${regionId}`]);
  const first = recordVisit(createUserState(), regionRow, {}, { now: at, config, taxonomy, idFactory: (kind) => `${kind}-1` });
  const countryAward = first.state.awards.find((award) => award.id === `country:${regionRow.country_id}`);
  const regionAward = first.state.awards.find((award) => award.id === `cuisine-region:${regionId}`);
  assert.equal(regionAward.continentId, countryAward.continentId);
  assert.ok(first.state.volumes.some((volume) => volume.continentId === regionAward.continentId));
  const repeat = recordVisit(first.state, regionRow, {}, { now: at, config, taxonomy, idFactory: (kind) => `${kind}-2` });
  assert.equal(repeat.newAwards.length, 0);
  assert.equal(repeat.state.awards.filter((award) => award.id === `cuisine-region:${regionId}`).length, 1);
});

test("every verified single-region public record maps to a geographic-region stamp and continent", () => {
  const countries = new Map(taxonomy.countries.map((country) => [country.id, country]));
  const unresolved = [];
  for (const restaurant of catalog.restaurants) {
    if (!isPublicRestaurant(restaurant) || restaurant.release_status !== "verified") continue;
    if (restaurant.cuisine_region_status === "unverified") continue;
    const regionIds = [...new Set(restaurant.cuisine_region_ids || [])];
    if (regionIds.length !== 1) continue;
    const candidates = awardCandidatesForRestaurant(restaurant);
    const region = candidates.find((candidate) => candidate.type === "cuisine-region");
    if (!region || region.subjectId !== regionIds[0]) { unresolved.push(restaurant.id); continue; }
    const countryId = restaurant.passport_award_country_id || restaurant.country_id;
    const continent = taxonomy.continentIds?.[countries.get(countryId)?.productContinent];
    if (!continent) unresolved.push(restaurant.id);
  }
  assert.deepEqual(unresolved, []);
});

test("historical local-cuisine visits backfill one local-cuisine stamp idempotently when enabled", () => {
  const regionRow = catalog.restaurants.find((item) => item.release_status === "verified" &&
    item.cuisine_region_ids?.length === 1 && !item.cuisine_region_status);
  const regionId = regionRow.cuisine_region_ids[0];
  const state = createUserState();
  state.visits.push({ id: "visit-region", restaurantId: regionRow.id, visitedOn: "2026-01-02", note: "", photoData: null });
  const migrated = completePassportMigration(state, taxonomy, { config, rows: [regionRow], now: at, idFactory: (kind) => `${kind}-backfill` });
  assert.ok(migrated.awards.some((award) => award.id === `cuisine-region:${regionId}` && award.sourceVisitId === "visit-region"));
  assert.equal(completePassportMigration(migrated, taxonomy, { config, rows: [regionRow], now: at }), migrated);
  const again = completePassportMigration(JSON.parse(JSON.stringify(migrated)), taxonomy, { config, rows: [regionRow], now: at });
  assert.equal(again.awards.filter((award) => award.id === `cuisine-region:${regionId}`).length, 1);
});

test("the local-cuisine algorithm is retained but paused by default", () => {
  const regionRow = catalog.restaurants.find((item) => item.release_status === "verified" &&
    item.cuisine_region_ids?.length === 1 && !item.cuisine_region_status);
  const regionId = regionRow.cuisine_region_ids[0];
  // Candidate generation still sees the cuisine region; only issuance is gated.
  assert.ok(awardCandidatesForRestaurant(regionRow).some((item) => item.type === "cuisine-region" && item.subjectId === regionId));
  assert.equal(enabledAwardCandidates(regionRow, pausedConfig).some((item) => item.type === "cuisine-region"), false);
  assert.equal(enabledAwardCandidates(regionRow, config).some((item) => item.type === "cuisine-region"), true);
  const first = recordVisit(createUserState(), regionRow, {}, { now: at, config: pausedConfig, taxonomy, idFactory: (kind) => `${kind}-paused` });
  assert.deepEqual(first.newAwards.map((award) => award.id), [`country:${regionRow.country_id}`]);
  assert.equal(first.state.awards.some((award) => award.id === `cuisine-region:${regionId}`), false);
  assert.equal(explorationSummary(first.state, { rows: [regionRow] }).cuisineRegions, 1);
  const historical = createUserState();
  historical.visits.push({ id: "visit-paused", restaurantId: regionRow.id, visitedOn: "2026-01-03", note: "", photoData: null });
  const migrated = completePassportMigration(historical, taxonomy,
    { config: pausedConfig, rows: [regionRow], now: at, idFactory: (kind) => `${kind}-paused` });
  assert.equal(migrated.awards.some((award) => award.id === `cuisine-region:${regionId}`), false);
  assert.ok(migrated.awards.some((award) => award.id === `country:${regionRow.country_id}`));
});

test("pausing local-cuisine stamps keeps already earned stamps and existing placements", () => {
  const regionRow = catalog.restaurants.find((item) => item.release_status === "verified" &&
    item.cuisine_region_ids?.length === 1 && !item.cuisine_region_status);
  const regionId = regionRow.cuisine_region_ids[0];
  const earned = recordVisit(createUserState(), regionRow, {}, { now: at, config, taxonomy, idFactory: (kind) => `${kind}-earned` });
  const volume = earned.state.volumes.find((book) => book.continentId === "asia");
  const award = earned.state.awards.find((item) => item.id === `cuisine-region:${regionId}`);
  const placed = placeAward(earned.state, { awardId: award.id, volumeId: volume.id, pageIndex: 2, x: .4, y: .6 },
    { now: at, idFactory: () => "placement-local" });
  assert.equal(placed.placed, true);
  const afterPause = completePassportMigration(placed.state, taxonomy,
    { config: pausedConfig, rows: [regionRow], now: at });
  assert.equal(afterPause.awards.filter((item) => item.id === `cuisine-region:${regionId}`).length, 1);
  assert.equal(afterPause.awards.find((item) => item.id === `cuisine-region:${regionId}`).status, "placed");
  assert.equal(afterPause.placements.filter((item) => item.id === "placement-local").length, 1);
  assert.equal(afterPause.placements.find((item) => item.id === "placement-local").x, .4);
});

test("placing a stamp twice on one device state is rejected without duplicating placements", () => {
  const first = recordVisit(createUserState(), row, {}, { now: at, config, taxonomy, idFactory: (kind) => `${kind}-1` });
  const volume = first.state.volumes.find((book) => book.continentId === "asia");
  const award = first.state.awards.find((item) => item.id === "country:uz");
  const placed = placeAward(first.state, { awardId: award.id, volumeId: volume.id, pageIndex: 0, x: .4, y: .5 },
    { now: at, idFactory: () => "placement-1" });
  assert.equal(placed.placed, true);
  const duplicate = placeAward(placed.state, { awardId: award.id, volumeId: volume.id, pageIndex: 1, x: .7, y: .3 },
    { now: at, idFactory: () => "placement-2" });
  assert.equal(duplicate.placed, false);
  assert.equal(duplicate.state.placements.length, 1);
  assert.equal(duplicate.state.placements[0].pageIndex, 0);
});
