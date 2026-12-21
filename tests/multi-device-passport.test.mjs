import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { accountSnapshot, reconcileAccount, syncAccount } from "../app/account/sync.mjs";
import { completePassportMigration, claimPassport, createUserState, placeAward, recordVisit, reprintStamp } from "../app/passport/model.mjs";

const geography = JSON.parse(await readFile(new URL("../data/global/geography.json", import.meta.url), "utf8"));
const cuisines = JSON.parse(await readFile(new URL("../data/global/cuisines.json", import.meta.url), "utf8"));
const catalog = JSON.parse(await readFile(new URL("../data/cities/tokyo/restaurants.json", import.meta.url), "utf8"));
const taxonomy = { countries: geography.countries, cuisineRegions: cuisines.cuisineRegions, continentIds: geography.continentIds };
const config = { awards: { firstCountryVisit: true, firstVerifiedLocalCuisineVisit: true, localCuisineStampsEnabled: true } };
const at = "2026-12-09T05:00:00Z";
const regionRow = catalog.restaurants.find((row) => row.release_status === "verified" &&
  row.operating_status === "confirmed_open" && row.cuisine_region_ids?.length === 1 && !row.cuisine_region_status);
const otherRow = catalog.restaurants.find((row) => row.release_status === "verified" &&
  row.operating_status === "confirmed_open" && row.id !== regionRow.id && row.country_id !== regionRow.country_id);
const rows = [regionRow, otherRow];

function sharedHistory() {
  const state = createUserState();
  state.visits.push(
    { id: "visit-region", restaurantId: regionRow.id, visitedOn: "2026-02-01", note: "", photoData: null },
    { id: "visit-other", restaurantId: otherRow.id, visitedOn: "2026-02-02", note: "", photoData: null }
  );
  return state;
}

function backfill(device) {
  return completePassportMigration(sharedHistory(), taxonomy,
    { rows, now: at, config, idFactory: (kind) => `${kind}-${device}` });
}

function accountServer(initial) {
  let snapshot = initial, revision = 0, writes = 0;
  return {
    read: async () => ({ snapshot, revision }),
    write: async ({ snapshot: next, expectedRevision }) => {
      if (expectedRevision !== revision) return { conflict: true, revision };
      snapshot = next;
      writes++;
      return { conflict: false, revision: ++revision };
    },
    current: () => snapshot,
    writes: () => writes
  };
}

test("two devices backfilling the same history sync one award and one passport per continent", async () => {
  const base = accountSnapshot(createUserState());
  const left = backfill("left"), right = backfill("right");
  // The two devices create different volume IDs for the same continent.
  assert.notEqual(left.volumes[0].id, right.volumes[0].id);
  const server = accountServer(base);
  const first = await syncAccount(server.read, server.write, left, base);
  const second = await syncAccount(server.read, server.write, right, base);
  for (const state of [first.state, second.state, server.current()]) {
    const ids = state.awards.map((award) => award.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(state.volumes.length, new Set(state.volumes.map((volume) => volume.continentId)).size);
    assert.equal(state.visits.length, 2);
    assert.equal(state.awards.filter((award) => award.id === `country:${regionRow.country_id}`).length, 1);
    assert.equal(state.awards.filter((award) => award.id === `cuisine-region:${regionRow.cuisine_region_ids[0]}`).length, 1);
  }
  const finalAwards = server.current().awards;
  assert.equal(finalAwards.filter((award) => award.id === `country:${regionRow.country_id}`).length, 1);
  assert.equal(finalAwards.filter((award) => award.id === `country:${otherRow.country_id}`).length, 1);
  // The later device must not duplicate the passport volume or its awards.
  const finalVolumes = server.current().volumes;
  assert.equal(finalVolumes.length, new Set(left.volumes.map((volume) => volume.continentId)).size);
});

test("two devices stamping the same pending award keep exactly one placement", async () => {
  const seed = recordVisit(createUserState(), regionRow, {}, { now: at, config, taxonomy, idFactory: (kind) => `${kind}-seed` }).state;
  const base = accountSnapshot(seed);
  const award = seed.awards.find((item) => item.id === `country:${regionRow.country_id}`);
  const volume = seed.volumes.find((book) => book.continentId === award.continentId);
  const left = placeAward(seed, { awardId: award.id, volumeId: volume.id, pageIndex: 0, x: .2, y: .3 },
    { now: at, idFactory: () => "placement-left" }).state;
  const right = placeAward(seed, { awardId: award.id, volumeId: volume.id, pageIndex: 0, x: .8, y: .7 },
    { now: at, idFactory: () => "placement-right" }).state;
  const server = accountServer(base);
  await syncAccount(server.read, server.write, left, base);
  // The second device still holds the pre-placement baseline and retries on conflict.
  const merged = await syncAccount(server.read, server.write, right, base);
  for (const state of [merged.state, server.current()]) {
    assert.equal(state.placements.length, 1);
    assert.equal(state.placements[0].awardId, award.id);
    assert.equal(state.awards.find((item) => item.id === award.id).status, "placed");
  }
  assert.equal(server.current().placements[0].id, "placement-left");
});

test("two devices stamping different awards preserve both placements", () => {
  const seed = recordVisit(createUserState(), regionRow, {}, { now: at, config, taxonomy, idFactory: (kind) => `${kind}-seed` }).state;
  const ids = seed.awards.map((award) => award.id);
  const first = seed.awards.find((award) => award.id === `country:${regionRow.country_id}`);
  const second = seed.awards.find((award) => award.id === `cuisine-region:${regionRow.cuisine_region_ids[0]}`);
  const volume = seed.volumes[0];
  const left = placeAward(seed, { awardId: first.id, volumeId: volume.id, pageIndex: 0, x: .2, y: .3 },
    { now: at, idFactory: () => "placement-left" }).state;
  const right = placeAward(left, { awardId: second.id, volumeId: volume.id, pageIndex: 1, x: .8, y: .7 },
    { now: at, idFactory: () => "placement-right" }).state;
  const merged = reconcileAccount(accountSnapshot(seed), accountSnapshot(right), accountSnapshot(left));
  assert.deepEqual(merged.placements.map((placement) => placement.id).sort(), ["placement-left", "placement-right"]);
  assert.equal(merged.placements.length, 2);
  assert.ok(ids.length >= 2);
});



 test("concurrent same-country awards retain a placed stable stamp and cross-passport reprint", () => {
  let sequence = 0; const options = { config, taxonomy, rows, now: at, idFactory: kind => kind + "-" + ++sequence };
  const starter = claimPassport(createUserState(), { ...options, continentId: "antarctica" });
  const baseState = claimPassport(starter, { ...options, continentId: "europe" });
  const left = recordVisit(baseState, regionRow, {}, options).state;
  const right = recordVisit(baseState, regionRow, {}, { ...options, now: "2026-12-09T05:01:00Z" }).state;
  const award = left.awards.find(a => a.type === "country");
  const placed = placeAward(left, { awardId: award.id, pageIndex: 0, x: .2, y: .2 }, options).state;
  const combined = reconcileAccount(accountSnapshot(baseState), accountSnapshot(placed), accountSnapshot(right));
  assert.equal(combined.visits.length, 2);
  assert.equal(combined.placements.length, 1);
  assert.equal(combined.awards.find(a => a.id === award.id).status, "placed");
  const another = combined.volumes.find(book => book.id !== combined.placements[0].volumeId);
  assert.ok(another, "a second owned passport is required");
  const moved = reprintStamp(combined, { placementId: combined.placements[0].id, volumeId: another.id, pageIndex: 0, x: .6, y: .6, reprintId: "move-book" }).state;
  const synced = reconcileAccount(accountSnapshot(combined), accountSnapshot(moved), accountSnapshot(combined));
  assert.equal(synced.placements[0].volumeId, another.id);
  assert.equal(synced.placements[0].reprintId, "move-book");
});
