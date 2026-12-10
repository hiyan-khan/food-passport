import assert from "node:assert/strict";
import test from "node:test";
import { accountSnapshot, reconcileAccount } from "../app/account/sync.mjs";
import { claimPassport, createUserState, recordVisit, removeVisit } from "../app/passport/model.mjs";

const taxonomy = {
  countries: [{ id: "jp", productContinent: "asia" }, { id: "fr", productContinent: "europe" }],
  continentIds: { asia: "asia", europe: "europe" }, cuisineRegions: []
};
const config = { awards: { firstCountryVisit: true, localCuisineStampsEnabled: false } };
const jp = { id: "jp-1", name: "JP", country_id: "jp", cuisine_country_ids: ["jp"],
  release_status: "verified", operating_status: "confirmed_open", cuisine: "Japanese" };
const jpTwo = { ...jp, id: "jp-2", name: "JP 2" };
const fr = { ...jp, id: "fr-1", name: "FR", country_id: "fr", cuisine_country_ids: ["fr"], cuisine: "French" };
const ids = (state) => state.awards.map((award) => award.id);

test("deleting a visit revokes only unsupported awards and its continent passport", () => {
  let state = claimPassport(createUserState(), { continentId: "asia", config, idFactory: (kind) => `${kind}-base` });
  state = recordVisit(state, jp, { visitedOn: "2026-01-01" }, { config, taxonomy, idFactory: () => "visit-jp" }).state;
  state = recordVisit(state, fr, { visitedOn: "2026-01-02" }, { config, taxonomy, idFactory: () => "visit-fr" }).state;
  assert.ok(ids(state).includes("country:jp"));
  assert.ok(ids(state).includes("country:fr"));
  const europe = state.volumes.find((volume) => volume.continentId === "europe");
  assert.ok(europe);

  const removed = removeVisit(state, "visit-fr", { rows: [jp, fr], config, taxonomy });
  assert.equal(removed.removed, true);
  assert.deepEqual(removed.removedAwards.map((award) => award.id), ["country:fr"]);
  assert.deepEqual(removed.removedVolumes.map((volume) => volume.id), [europe.id]);
  assert.equal(removed.state.visitTombstones.includes("visit-fr"), true);
  assert.ok(!ids(removed.state).includes("country:fr"));
  assert.ok(ids(removed.state).includes("country:jp"));
  assert.ok(ids(removed.state).includes("journey:begins"));
  assert.equal(removed.state.volumes.some((volume) => volume.id === europe.id), false);
  assert.ok(removed.state.volumes.some((volume) => volume.continentId === "asia"));
});

test("another valid visit keeps the country award and stamp deletion stays tombstoned", () => {
  let state = recordVisit(createUserState(), jp, { visitedOn: "2026-01-01" }, { config, taxonomy, idFactory: () => "visit-a" }).state;
  state = recordVisit(state, jpTwo, { visitedOn: "2026-01-02" }, { config, taxonomy, idFactory: () => "visit-b" }).state;
  const removed = removeVisit(state, "visit-a", { rows: [jp, jpTwo], config, taxonomy });
  assert.ok(ids(removed.state).includes("country:jp"));
  const remote = accountSnapshot(removed.state);
  const deleted = { ...remote, visits: [...remote.visits, { id: "visit-a", restaurantId: "jp-1", visitedOn: "2026-01-01" }] };
  const reconciled = reconcileAccount(remote, remote, deleted);
  assert.equal(reconciled.visits.some((visit) => visit.id === "visit-a"), false);
  assert.ok(reconciled.visitTombstones.includes("visit-a"));
});
