import assert from "node:assert/strict";
import test from "node:test";
import { createUserState, explorationSummary, removeVisit } from "../app/passport/model.mjs";

const taxonomy = { countries: [
  { id: "jp", regionId: "east-asia", primaryRegionId: "east-asia" },
  { id: "kr", regionId: "east-asia", primaryRegionId: "east-asia" },
  { id: "fr", regionId: "western-europe", primaryRegionId: "western-europe" },
  { id: "xx", regionId: null, primaryRegionId: null }
] };
const rows = [
  { id: "jp-1", country_id: "jp" }, { id: "jp-2", country_id: "jp" },
  { id: "kr-1", country_id: "kr" }, { id: "fr-1", country_id: "fr" },
  { id: "xx-1", country_id: "xx" }
];
const state = createUserState();
state.visits = [
  { id: "v1", restaurantId: "jp-1", visitedOn: "2026-01-01" },
  { id: "v2", restaurantId: "jp-2", visitedOn: "2026-01-02" },
  { id: "v3", restaurantId: "kr-1", visitedOn: "2026-01-03" },
  { id: "v4", restaurantId: "fr-1", visitedOn: "2026-01-04" },
  { id: "v5", restaurantId: "xx-1", visitedOn: "2026-01-05" }
];

test("mine stats use deduplicated countries and mapped geographic regions only", () => {
  const summary = explorationSummary(state, { rows, taxonomy });
  assert.equal(summary.visits, 5);
  assert.equal(summary.exploredCountries, 4);
  assert.equal(summary.geographicRegions, 2);
});

test("mine stats recalculate after a visit deletion", () => {
  const removed = removeVisit(state, "v4", { rows, config: {}, taxonomy });
  const summary = explorationSummary(removed.state, { rows, taxonomy });
  assert.equal(summary.visits, 4);
  assert.equal(summary.exploredCountries, 3);
  assert.equal(summary.geographicRegions, 1);
  assert.equal(removed.state.visitTombstones.includes("v4"), true);
});
