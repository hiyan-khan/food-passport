import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { activeVolume, claimPassport, completePassportMigration, createUserState, pendingAwards, placeAward, reprintStamp,
  recordVisit, toggleFavorite, selectPassportVolume, setActivePage, validateUserState } from "../app/passport/model.mjs";
import { createBackupEnvelope, createUserStore, migrateUserState, parseBackup } from "../app/passport/store.mjs";
import { paperCurlGeometry } from "../app/passport/paper-turn.mjs";
import { createHash } from "node:crypto";
import { continents, emblemPath, starterContinents, themeName, watermarkPath } from "../app/passport/themes.mjs";
import { taxonomy, tokyo } from "./fixtures/current-catalog.mjs";

const config = { prototype: { pageCount: 8 } };
const makeOptions = () => {
  let index = 0;
  return { config, taxonomy, now: "2026-12-07T12:00:00.000Z", idFactory: (type) => `${type}-${++index}` };
};
const brazil = tokyo.restaurants.find((row) => row.cuisine_region_ids?.includes("br.south"));

test("country awards are visible globally and may be placed or reprinted in any owned passport", () => {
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
  assert.deepEqual(pendingAwards(repeat.state, volume).map(award => award.id), ["journey:begins", "country:br"]);
  const placed = placeAward(repeat.state, { awardId: "country:br", pageIndex: 0, x: .4, y: .5 }, options);
  assert.equal(placed.placed, true);
  assert.equal(placed.placement.volumeId, activeId);
  const moved = reprintStamp(placed.state, { placementId: placed.placement.id, volumeId: volume.id, pageIndex: 2, x: .4, y: .5, reprintId: "cross-book" });
  assert.equal(moved.placed, true);
  assert.equal(moved.placement.id, placed.placement.id);
  assert.equal(moved.placement.pageId, volume.pageIds[2]);
  assert.equal(reprintStamp(moved.state, { placementId: moved.placement.id, volumeId: activeId, pageIndex: 0, x: .5, y: .5, reprintId: "spent" }).placed, false);
  const returned = selectPassportVolume(moved.state, activeId);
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

test("mixed cuisines award their declared primary country and unlock that continent", () => {
  const options = makeOptions();
  const row = { ...brazil, cuisine_country_ids: ["br", "jp"], cuisine_region_ids: [] };
  const first = recordVisit(createUserState(), row, {}, options);
  assert.deepEqual(first.unlocked.map((book) => book.continentId), ["south-america"]);
  assert.ok(first.newAwards.some((award) => award.id === "country:br"));
  const mapped = recordVisit(first.state, { ...row, passport_award_country_id: "br" }, {}, options);
  assert.equal(mapped.newAwards.filter((award) => award.id === "country:br").length, 0);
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

test("all seven emblems and 56 independent transparent watermarks match the artwork manifest", async () => {
  assert.equal(starterContinents.length, 6);
  const root = new URL("../assets/passports/", import.meta.url);
  const manifest = JSON.parse(await readFile(new URL("artwork-manifest.json", root), "utf8"));
  const assets = new Map(manifest.assets.map(({ original, optimized }) => [optimized.path, { original, optimized }]));
  assert.equal(assets.size, 63);
  const checksums = new Set();
  for (const id of continents) {
    const pages = Array.from({ length: config.prototype.pageCount }, (_, index) => watermarkPath(id, index));
    for (const path of [emblemPath(id), ...pages]) {
      const relative = path.replace("./assets/passports/", "");
      const { original, optimized } = assets.get(relative);
      const bytes = await readFile(new URL(relative, root));
      assert.equal(bytes.length, optimized.bytes);
      assert.ok(optimized.bytes < original.bytes, relative);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), optimized.sha256);
      const chunk = bytes.toString("ascii", 12, 16);
      assert.ok((chunk === "VP8X" && bytes[20] & 0x10) ||
        (chunk === "VP8L" && bytes[20] === 0x2f && bytes[24] & 0x10), `${relative} has a WebP alpha plane`);
      assert.ok(optimized.transparentPixels > 0 && optimized.translucentPixels > 0);
      assert.equal(checksums.has(optimized.sha256), false, relative);
      checksums.add(optimized.sha256);
    }
  }
  assert.equal(checksums.size, 63);
  assert.equal(watermarkPath("archive", 0), "");
  assert.equal(themeName("antarctica", "en-US", { cover: true }), "Antarctica");
});

test("one continuous paper curl responds to a two-dimensional drag from all four corners", () => {
  for (const direction of [-1, 1]) {
    for (const grab of [0, 420]) {
      const flat = paperCurlGeometry(300, 420, grab, { x: 78, y: 0 }, direction);
      const bent = paperCurlGeometry(300, 420, grab, { x: 78, y: grab === 0 ? 45 : -45 }, direction);
      const settled = paperCurlGeometry(300, 420, grab, { x: 630, y: 0 }, direction);
      assert.notEqual(bent.flatPath, flat.flatPath);
      assert.notEqual(bent.back, flat.back);
      assert.ok(bent.back.startsWith("M ") && bent.back.includes(" C "));
      assert.equal(bent.back.match(/M /g).length, 1);
      assert.ok(!bent.back.includes("NaN"));
      assert.equal(settled.flatPath, "M 0 0 Z");
    }
  }
});

test("guest transfer retains deleted-visit markers and rejects a conflicting restore without changing either copy", async () => {
  const storage = () => {
    const data = new Map();
    return { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) };
  };
  const oldSite = createUserStore({ localStorage: storage() });
  const newSite = createUserStore({ localStorage: storage() });
  const previous = recordVisit(createUserState(), brazil, {}, makeOptions()).state;
  const deleted = previous.visits[0].id;
  await oldSite.saveState({ ...createUserState(), visitTombstones: [deleted] });
  await newSite.saveState(toggleFavorite(createUserState(), brazil.id));
  const file = await oldSite.exportJson();
  assert.equal((await newSite.importJson(file, { merge: true })).imported, true);
  const migrated = await newSite.getState();
  assert.deepEqual(migrated.visitTombstones, [deleted]);
  assert.deepEqual(migrated.favorites.map((item) => item.restaurantId), [brazil.id]);
  const conflict = await newSite.importJson(createBackupEnvelope(previous), { merge: true });
  assert.equal(conflict.imported, false);
  assert.deepEqual(conflict.errors, ["backup_conflict"]);
  assert.deepEqual(await newSite.getState(), migrated);
  assert.deepEqual((await oldSite.getState()).visitTombstones, [deleted]);
});

 test("rapid check-ins preserve both country awards and the complete visit history", async () => {
  const values = new Map();
  const localStorage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const store = createUserStore({ indexedDB: null, localStorage });
  const options = makeOptions();
  const first = claimPassport(createUserState(), { ...options, continentId: "europe" });
  await store.saveState(first);
  const japan = tokyo.restaurants.find(row => row.country_id === "jp" && row.release_status === "verified");
  await Promise.all([brazil, japan, brazil].map(row => store.mutateState(current => recordVisit(current, row, {}, options).state)));
  const saved = await store.getState();
  assert.equal(saved.visits.length, 3);
  assert.deepEqual(saved.awards.filter(award => award.type === "country").map(award => award.id).sort(), ["country:br", "country:jp"]);
  assert.equal(pendingAwards(saved).length, 3);
});
