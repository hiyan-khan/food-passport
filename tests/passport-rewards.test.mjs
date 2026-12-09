import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { awardCandidatesForRestaurant, completePassportMigration, createUserState, recordVisit } from "../app/passport/model.mjs";
import { isPublicRestaurant } from "../app/catalog/eligibility.mjs";

const geography = JSON.parse(await readFile(new URL("../data/global/geography.json", import.meta.url), "utf8"));
const cuisines = JSON.parse(await readFile(new URL("../data/global/cuisines.json", import.meta.url), "utf8"));
const catalog = JSON.parse(await readFile(new URL("../data/cities/tokyo/restaurants.json", import.meta.url), "utf8"));
const taxonomy = { countries: geography.countries, cuisineRegions: cuisines.cuisineRegions, continentIds: geography.continentIds };
const config = { awards: { firstCountryVisit: true, firstVerifiedLocalCuisineVisit: true } };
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
  assert.equal(completePassportMigration(migrated, taxonomy, { config, rows: [row], now: at }), migrated);
});
