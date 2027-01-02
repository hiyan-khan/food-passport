import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  BRAND_OVERLAY_ASSET, POSTCARD_BRAND_SLOGANS, POSTCARD_MODES, POSTCARD_STYLE_ID, validateGenerateRequest
} from "../app/postcards/contract.mjs";
import { renderPostcardSvg } from "../app/postcards/render.mjs";
import {
  createUserState, placeAward, recordVisit, removeVisit, removePostcardFavorite,
  upsertPostcardFavorite, validateUserState
} from "../app/passport/model.mjs";
import { createUserStore, migrateUserState, parseBackup } from "../app/passport/store.mjs";
import { accountSnapshot, attachLocalPhotos, reconcileAccount } from "../app/account/sync.mjs";

const root = new URL("../", import.meta.url);
const brandSvg = await readFile(new URL(BRAND_OVERLAY_ASSET, root), "utf8");
const geography = JSON.parse(await readFile(new URL("../data/global/geography.json", import.meta.url), "utf8"));
const row = { id: "rest-1", name: "Test Kitchen", release_status: "verified", operating_status: "confirmed_open", country_id: "jp" };
const row2 = { id: "rest-2", name: "Second Kitchen", release_status: "verified", operating_status: "confirmed_open", country_id: "fr" };
const taxonomy = { countries: geography.countries, cuisineRegions: [], continentIds: geography.continentIds };
const config = { prototype: { pageCount: 8 }, awards: { journeyBegins: true, firstCountryVisit: true, firstVerifiedLocalCuisineVisit: false, localCuisineStampsEnabled: false } };

test("recordVisit is idempotent for a repeated submit request id", () => {
  const first = recordVisit(createUserState(), row, { visitedOn: "2027-01-02", note: "Warm dinner", requestId: "req-1" },
    { taxonomy, config, now: "2027-01-02T10:00:00Z", idFactory: (kind) => `${kind}-${Math.random().toString(36).slice(2, 8)}` });
  assert.equal(first.duplicate, undefined);
  assert.equal(first.state.visits.length, 1);
  assert.equal(first.state.visits[0].clientRequestId, "req-1");
  const awards = first.state.awards.length;
  const volumes = first.state.volumes.length;
  const again = recordVisit(first.state, row, { visitedOn: "2027-01-02", note: "Warm dinner", requestId: "req-1" },
    { taxonomy, config, now: "2027-01-02T10:00:05Z" });
  assert.equal(again.duplicate, true);
  assert.equal(again.visit.id, first.visit.id);
  assert.equal(again.state.visits.length, 1);
  assert.equal(again.state.awards.length, awards);
  assert.equal(again.state.volumes.length, volumes);
  assert.equal(again.newAwards.length, 0);
  assert.equal(again.unlocked.length, 0);
  const next = recordVisit(again.state, row, { visitedOn: "2027-01-02", note: "Second visit", requestId: "req-2" },
    { taxonomy, config, now: "2027-01-02T11:00:00Z" });
  assert.equal(next.duplicate, undefined);
  assert.equal(next.state.visits.length, 2);
  assert.equal(validateUserState(next.state).valid, true);
});

test("check-in stores up to four photos and restores them after account sync", () => {
  const photo = (n) => `data:image/png;base64,AA${n}`;
  const created = recordVisit(createUserState(), row, { visitedOn: "2027-01-02", note: "Four photos",
    photos: [photo(1), photo(2), photo(3), photo(4), photo(5)], requestId: "req-photos" },
    { taxonomy, config, now: "2027-01-02T10:00:00Z" });
  assert.equal(created.state.visits[0].photos.length, 4);
  assert.deepEqual(created.state.visits[0].photos, [photo(1), photo(2), photo(3), photo(4)]);
  assert.equal(created.state.visits[0].photoData, photo(1));
  assert.equal(validateUserState(created.state).valid, true);
  const legacy = recordVisit(createUserState(), row, { visitedOn: "2027-01-02", photoData: photo(9), requestId: "req-legacy" },
    { taxonomy, config, now: "2027-01-02T10:01:00Z" });
  assert.deepEqual(legacy.state.visits[0].photos, [photo(9)]);
  assert.equal(legacy.state.visits[0].photoData, photo(9));
  const invalid = JSON.parse(JSON.stringify(created.state));
  invalid.visits[0].photos = [photo(1), photo(2), photo(3), photo(4), photo(5)];
  assert.ok(validateUserState(invalid).errors.includes("invalid_visit_photos"));
  const snapshot = accountSnapshot(created.state);
  assert.ok(!JSON.stringify(snapshot).includes("data:image"));
  const restored = attachLocalPhotos(snapshot, created.state);
  assert.deepEqual(restored.visits[0].photos, [photo(1), photo(2), photo(3), photo(4)]);
  assert.equal(restored.visits[0].photoData, photo(1));
});

test("postcard collection persists locally, validates, survives backup and stays out of cloud snapshot", async () => {
  let state = recordVisit(createUserState(), row, { visitedOn: "2027-01-02", note: "Postcard note", requestId: "req-collection" },
    { taxonomy, config, now: "2027-01-02T10:00:00Z" }).state;
  const visitId = state.visits[0].id;
  const snapshotBefore = accountSnapshot(state);
  assert.equal(Object.hasOwn(snapshotBefore, "postcards"), false, "account snapshot keeps the existing cloud contract");
  state = upsertPostcardFavorite(state, { visitId, restaurantId: row.id, styleId: "vintage_engraving", mode: POSTCARD_MODES.TEXT_ONLY, generation: 2 },
    { now: "2027-01-02T10:01:00Z", idFactory: () => "postcard-fixed" });
  assert.equal(state.postcards.length, 1);
  assert.deepEqual(state.postcards[0], { id: "postcard-fixed", visitId, restaurantId: row.id,
    styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.TEXT_ONLY, generation: 2, createdAt: "2027-01-02T10:01:00Z" });
  assert.equal(validateUserState(state).valid, true);
  state = upsertPostcardFavorite(state, { visitId, restaurantId: row.id, styleId: "vintage_engraving", mode: POSTCARD_MODES.TEXT_ONLY, generation: 3 });
  assert.equal(state.postcards.length, 1);
  assert.equal(state.postcards[0].id, "postcard-fixed");
  assert.equal(state.postcards[0].generation, 3);

  const values = new Map();
  const localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  const store = createUserStore({ indexedDB: null, localStorage });
  await store.saveState(state);
  const restored = parseBackup(await store.exportJson());
  assert.equal(restored.valid, true);
  assert.equal(restored.data.postcards[0].visitId, visitId);
  assert.equal(migrateUserState({ schemaVersion: 3, volumes: [], visits: [], awards: [], placements: [], favorites: [], settings: {} }).postcards.length, 0);

  const attached = attachLocalPhotos(snapshotBefore, state);
  assert.equal(attached.postcards.length, 1);
  assert.equal(attached.postcards[0].generation, 3);
  const synced = reconcileAccount(accountSnapshot(createUserState()), state, snapshotBefore);
  assert.equal(Object.hasOwn(synced, "postcards"), false);
  assert.equal(validateUserState(synced).valid, true);

  const removed = removeVisit(state, visitId, { rows: [row], taxonomy, config });
  assert.equal(removed.removed, true);
  assert.equal(removed.state.visits.length, 0);
  assert.equal(removed.state.postcards.length, 0);
  assert.equal(removePostcardFavorite(state, visitId).postcards.length, 0);
  assert.equal(validateUserState({ ...state, postcards: [{ id: "bad", visitId, styleId: "bad", mode: "EMPTY", generation: -1, createdAt: "x" }] }).valid, false);
});

test("rendered postcards carry localized programmatic Logo + slogan and local simulation variants", () => {
  for (const locale of ["zh-CN", "ja-JP", "en-US"]) {
    const rendered = renderPostcardSvg({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.TEXT_ONLY,
      userTextRaw: "A warm supper", brandSvg, locale, backgroundVariant: 0 });
    assert.equal(rendered.brandOverlay, true);
    assert.match(rendered.svg, /class="postcard-brand-overlay postcard-brand-logo"/);
    assert.match(rendered.svg, /class="postcard-brand-wordmark"[^>]*>CULIPASSIA<\/text>/);
    assert.match(rendered.svg, /class="postcard-brand-slogan"/);
    assert.ok(rendered.svg.includes(POSTCARD_BRAND_SLOGANS[locale]));
    assert.match(rendered.svg, new RegExp(`data-postcard-locale="${locale}"`));
    assert.match(rendered.svg, /postcard-user-text/);
  }
  const base = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X0nL6QAAAABJRU5ErkJggg==";
  const variants = [0, 1, 2, 3].map((variant) => renderPostcardSvg({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.IMAGE_ONLY,
    userTextRaw: "", baseImageUrl: base, brandSvg, locale: "ja-JP", simulationVariant: variant, backgroundVariant: variant }));
  assert.equal(new Set(variants.map((item) => item.svg)).size, 4);
  for (const rendered of variants) {
    assert.match(rendered.svg, /class="postcard-illustration"/);
    assert.match(rendered.svg, /class="postcard-local-simulation"/);
    assert.match(rendered.svg, /地球から、次の一食へ/);
    assert.ok(!rendered.svg.includes("postcard-user-text"));
  }
  const validation = validateGenerateRequest({ checkin_id: "chk_1", style_id: "warm_watercolor", user_text_raw: "hi", images: [], locale: "en-US" });
  assert.equal(validation.valid, true);
  assert.equal(validation.value.locale, "en-US");
  assert.equal(validateGenerateRequest({ checkin_id: "chk_1", style_id: "warm_watercolor", user_text_raw: "hi", images: [], locale: "bad" }).error, "invalid_locale");
});

test("a placed stamp cannot be issued again for a repeated confirmation", () => {
  const seeded = recordVisit(createUserState(), row, { visitedOn: "2027-01-02", requestId: "req-stamp" },
    { taxonomy, config, now: "2027-01-02T10:00:00Z" });
  const award = seeded.state.awards.find((item) => item.status === "pending");
  const volume = seeded.state.volumes[0];
  const placed = placeAward(seeded.state, { awardId: award.id, volumeId: volume.id, pageIndex: 0, x: .3, y: .4 });
  assert.equal(placed.placed, true);
  const repeated = placeAward(placed.state, { awardId: award.id, volumeId: volume.id, pageIndex: 1, x: .8, y: .9 });
  assert.equal(repeated.placed, false);
  assert.equal(repeated.state.placements.length, 1);
  assert.equal(repeated.state.placements[0].x, .3);
  assert.equal(placeAward(createUserState(), { awardId: award.id, pageIndex: 0 }).placed, false);
});
