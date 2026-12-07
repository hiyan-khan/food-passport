import test from "node:test";
import assert from "node:assert/strict";
import { recordVisit, createUserState } from "../app/passport/model.mjs";
import { markTestVisit, undoTestVisit } from "../app/acceptance.mjs";
import { createUserStore } from "../app/passport/store.mjs";
import { directorySearchRows, formatPrice } from "../app/catalog/queries.mjs";
import { fetchJsonWithFallback } from "../app/catalog/runtime.mjs";
import { SUPPORTED_LOCALES } from "../app/i18n.mjs";
import { taxonomy } from "./fixtures/current-catalog.mjs";

test("undo keeps awards and placements until their last qualifying test visit is removed", () => {
  const ns = "food-passport-acceptance-test", row = { id: "demo-rest", release_status: "verified", operating_status: "confirmed_open", country_id: "cn" };
  const first = recordVisit(createUserState(), row);
  markTestVisit(first.visit, row, ns);
  const second = recordVisit(first.state, row);
  markTestVisit(second.visit, row, ns);
  second.state.favorites.push({ id: "favorite" });
  second.state.placements.push({ id: "stamp", awardId: "country:cn" });
  assert.equal(undoTestVisit(second.state, first.visit.id, "different"), second.state);
  const removedFirst = undoTestVisit(second.state, first.visit.id, ns);
  assert.equal(removedFirst.awards[0].sourceVisitId, second.visit.id);
  assert.equal(removedFirst.placements.length, 1);
  assert.equal(undoTestVisit(removedFirst, first.visit.id, ns), removedFirst);
  const removedSecond = undoTestVisit(removedFirst, second.visit.id, ns);
  assert.deepEqual(removedSecond.awards, []);
  assert.deepEqual(removedSecond.placements, []);
  assert.deepEqual(removedSecond.favorites, [{ id: "favorite" }]);
});

test("acceptance fallback storage never reads or writes the normal profile", async () => {
  const values = new Map();
  const localStorage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  const formal = createUserStore({ localStorage, indexedDB: null });
  const preview = createUserStore({ localStorage, indexedDB: null, namespace: "acceptance" });
  await formal.saveState({ ...createUserState(), favorites: [{ id: "formal" }] });
  assert.deepEqual((await preview.getState()).favorites, []);
  await preview.saveState({ ...createUserState(), favorites: [{ id: "preview" }] });
  assert.deepEqual((await formal.getState()).favorites, [{ id: "formal" }]);
});

test("immutable catalogs reuse validated JSON while mutable manifests revalidate", async () => {
  let calls = 0;
  const memoryCache = new Map();
  const fetchImpl = async (_, options) => {
    calls++;
    assert.equal(options.cache, calls === 1 ? "force-cache" : "no-cache");
    return { ok: true, text: async () => '{"version":"one"}' };
  };
  await fetchJsonWithFallback("/version.json", "version", { fetchImpl, memoryCache, cache: "force-cache", immutable: true, storage: null });
  await fetchJsonWithFallback("/version.json", "version", { fetchImpl, memoryCache, cache: "force-cache", immutable: true, storage: null });
  assert.equal(calls, 1);
  await fetchJsonWithFallback("/manifest.json", "manifest", { fetchImpl, memoryCache, storage: null });
  await fetchJsonWithFallback("/manifest.json", "manifest", { fetchImpl, memoryCache, storage: null });
  assert.equal(calls, 3);
});

test("every dish has three searchable labels and descriptions", () => {
  for (const dish of taxonomy.dishes) {
    const row = { name: "Fixture", verified_menu_items: [{ id: dish.id, source: "https://example.com/menu", checked_on: "2026-12-07" }] };
    for (const locale of SUPPORTED_LOCALES) {
      assert.ok(dish.names[locale]);
      assert.ok(dish.descriptions[locale]);
      assert.deepEqual(directorySearchRows([row], dish.names[locale], taxonomy), [row]);
    }
  }
  assert.equal(formatPrice({}, "ja-JP"), "予算情報なし");
  assert.equal(formatPrice({}, "en-US"), "Budget unavailable");
});
