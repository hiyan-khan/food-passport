import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { activeVolume, claimPassport, completePassportMigration, createUserState, pendingAwards, placeAward,
  recordVisit, selectPassportVolume, setActivePage, validateUserState } from "../app/passport/model.mjs";
import { createUserStore, migrateUserState, parseBackup } from "../app/passport/store.mjs";
import { paperSliceGeometry } from "../app/passport/paper-turn.mjs";
import { continents, starterContinents, themes, watermarks } from "../app/passport/themes.mjs";
import { taxonomy, tokyo } from "./fixtures/current-catalog.mjs";

const config = { prototype: { pageCount: 8 } };
const makeOptions = () => {
  let index = 0;
  return { config, taxonomy, now: "2026-12-07T12:00:00.000Z", idFactory: (type) => `${type}-${++index}` };
};
const brazil = tokyo.restaurants.find((row) => row.cuisine_region_ids?.includes("br.south"));

test("first passport can be Europe, Brazil auto-unlocks South America, and awards belong to the correct volume", () => {
  const options = makeOptions();
  const first = claimPassport(createUserState(), { ...options, continentId: "europe" });
  const activeId = first.passport.activeVolumeId;
  const pass = recordVisit(first, brazil, {}, options);
  const repeat = recordVisit(pass.state, brazil, {}, options);
  assert.deepEqual(pass.unlocked.map((book) => book.continentId), ["south-america"]);
  assert.equal(repeat.unlocked.length, 0);
  assert.equal(repeat.newAwards.length, 0);
  assert.equal(repeat.state.passport.activeVolumeId, activeId);
  const volume = pass.unlocked[0];
  assert.deepEqual(pendingAwards(repeat.state, volume).map((award) => award.id), ["country:br", "cuisine-region:br.south"]);
  assert.equal(placeAward(repeat.state, { awardId: "country:br", pageIndex: 0, x: .4, y: .5 }, options).placed, false);
  const next = selectPassportVolume(repeat.state, volume.id);
  const placed = placeAward(next, { awardId: "country:br", pageIndex: 2, x: .4, y: .5 }, options);
  assert.equal(placed.placement.pageId, volume.pageIds[2]);
  const returned = selectPassportVolume(placed.state, activeId);
  assert.equal(activeVolume(returned).activePage, 0);
  assert.equal(activeVolume(selectPassportVolume(returned, volume.id)).activePage, 2);
});

test("six owned ordinary passports issue one commemorative passport and no Antarctica award", () => {
  const options = makeOptions();
  const absent = createUserState();
  assert.equal(claimPassport(absent, { ...options, continentId: "antarctica" }), absent);
  let state = claimPassport(absent, { ...options, continentId: "asia" });
  for (const country of ["fr", "ma", "mx", "au", "br", "br"]) {
    const row = tokyo.restaurants.find((item) => item.country_id === country && item.release_status === "verified");
    state = recordVisit(state, row, {}, options).state;
  }
  assert.deepEqual(new Set(state.volumes.map((volume) => volume.continentId)), new Set(continents));
  assert.equal(state.volumes.filter((volume) => volume.continentId === "antarctica").length, 1);
  assert.equal(state.awards.some((award) => award.continentId === "antarctica"), false);
  assert.equal(activeVolume(state).continentId, "asia");
});

test("mixed cuisines use a declared award country or leave the passport collection as-is", () => {
  const options = makeOptions();
  const row = { ...brazil, cuisine_country_ids: ["br", "jp"], cuisine_region_ids: [] };
  const first = recordVisit(createUserState(), row, {}, options);
  assert.equal(first.unlocked.length, 0);
  assert.equal(first.newAwards.length, 0);
  const mapped = recordVisit(first.state, { ...row, passport_award_country_id: "br" }, {}, options);
  assert.deepEqual(mapped.unlocked.map((book) => book.continentId), ["south-america"]);
});

test("the V0.2 mixed book is archived without moving placements, recreating awards or replacing the source backup", async () => {
  const options = makeOptions();
  const oldBook = { id: "mixed", number: 1, pageCount: 2, pageIds: ["mixed-1", "mixed-2"], activePage: 1, theme: "forest-green-gold-paper", themeStatus: "prototype" };
  const old = { ...createUserState(), schemaVersion: 2, passport: { id: "legacy", activeVolumeId: oldBook.id }, volumes: [oldBook],
    visits: [{ id: "visit-a", restaurantId: brazil.id, note: "legacy", photoData: "data:image/png;base64,AA==" }],
    awards: [{ id: "country:br", type: "country", subjectId: "br", status: "placed", sourceVisitId: "visit-a", placementId: "ink-a" },
      { id: "country:ma", type: "country", subjectId: "ma", status: "pending", sourceVisitId: "visit-b" }],
    placements: [{ id: "ink-a", awardId: "country:br", volumeId: "mixed", pageId: "mixed-2", pageIndex: 1, x: .213, y: .789 }],
    favorites: [{ restaurantId: brazil.id, addedAt: "2026-12-01" }] };
  const storage = new Map([["food-passport-user-state-v2", JSON.stringify(old)]]);
  const localStorage = { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  const store = createUserStore({ indexedDB: null, localStorage });
  const migrated = completePassportMigration(await store.getState(), taxonomy, options);
  assert.deepEqual(activeVolume(migrated), { ...oldBook, themeId: "archive" });
  assert.deepEqual(migrated.placements, old.placements);
  assert.deepEqual(migrated.favorites, old.favorites);
  assert.deepEqual(migrated.visits, old.visits);
  assert.deepEqual(migrated.awards.map(({ continentId, ...item }) => item), old.awards);
  assert.deepEqual(migrated.volumes.map((book) => book.themeId), ["archive", "south-america", "africa"]);
  assert.equal(placeAward(migrated, { awardId: "country:ma", pageIndex: 1, x: .2, y: .4 }, options).placed, false);
  assert.equal(validateUserState(migrated).valid, true);
  assert.equal(completePassportMigration(migrated, taxonomy, options), migrated);
  await store.saveState(migrated);
  assert.deepEqual(JSON.parse(storage.get("food-passport-user-state-v2")), old);
  assert.deepEqual((await store.getState()).placements, old.placements);
  const parsed = parseBackup({ format: "food-passport-user-backup", schemaVersion: 2, data: old });
  assert.deepEqual(parsed.data, migrateUserState(old));
  assert.equal(setActivePage(migrated, 50, "mixed").volumes[0].activePage, 1);
});

test("all seven series use different eight-page watermarks with an original local symbol for each", async () => {
  assert.equal(starterContinents.length, 6);
  const svg = await readFile(new URL("../assets/passports/marks.svg", import.meta.url), "utf8");
  const used = new Set();
  for (const id of continents) {
    assert.equal(watermarks[id].length, config.prototype.pageCount);
    assert.ok(svg.includes(`id="${themes[id].border}"`));
    for (const key of watermarks[id]) {
      assert.equal(used.has(key), false, key);
      assert.ok(svg.includes(`id="${key}"`));
      used.add(key);
    }
  }
  assert.equal(used.size, 56);
});

test("paper geometry lies flat at rest and joints curve continuously during the turn", () => {
  const first = paperSliceGeometry(0, 20, 0, 0, 0);
  assert.equal(first.nextX, 20);
  assert.equal(first.nextZ, 0);
  const center = paperSliceGeometry(5, 20, .48, 60, 20);
  const edge = paperSliceGeometry(6, 20, .48, center.nextX, center.nextZ);
  assert.ok(center.angle > 0 && center.angle < Math.PI);
  assert.ok(edge.angle > center.angle && edge.nextZ > edge.z);
  assert.equal(edge.x, center.nextX);
  assert.equal(edge.z, center.nextZ);
});
