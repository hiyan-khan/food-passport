import test from "node:test";
import assert from "node:assert/strict";
import { matchesAttributes, verifiedDiet, validateAttributes, verifiedMethods } from "../app/catalog/attributes.mjs";
import { matchesExploration } from "../app/catalog/discovery.mjs";
import { createLocationController } from "../app/catalog/location.mjs";
import { sortRestaurants, distanceKm, sortAvailability, chooseRandomRestaurant } from "../app/catalog/queries.mjs";
import { translate } from "../app/i18n.mjs";
import { evidence, priceFixture, coordinateFixture } from "./fixtures/exploration.mjs";
const row = { id: "fixture", operating_status: "confirmed_open", ...coordinateFixture(), ...priceFixture(1000, 2000), verified_menu_items: [{ id: "dish-a", source: "https://example.test/menu", checked_on: "2026-12-27" }, { id: "dish-b", source: "https://example.test/menu", checked_on: "2026-12-27" }], dietary_attributes: {
  halal_friendly: { ...evidence, scope: "whole_restaurant" }, vegan_options: { ...evidence, scope: "menu_options", dish_ids: ["dish-a"] }, no_pork: { ...evidence, scope: "whole_restaurant" }
}, cooking_methods: [{ ...evidence, method: "steamed", dish_ids: ["dish-a"] }, { ...evidence, method: "fried", dish_ids: ["dish-b"] }] };
test("independent dietary requirements are AND; unknown, false and source-less claims fail closed", () => {
  assert.equal(matchesAttributes(row, ["halal_friendly", "vegan_options"]), true);
  for (const status of ["unknown", "verified_no", undefined]) assert.equal(matchesAttributes({ ...row, dietary_attributes: { ...row.dietary_attributes, vegan_options: { ...row.dietary_attributes.vegan_options, status } } }, ["halal_friendly", "vegan_options"]), false);
  assert.equal(matchesAttributes({ country_id: "sa", halal_status: "certified", name: "Halal Vegan" }, ["halal_certified"]), false);
  assert.equal(verifiedDiet(row, "halal_certified"), null);
  assert.equal(verifiedDiet({ dietary_attributes: { halal_certified: { ...evidence, scope: "whole_restaurant" } } }, "halal_certified"), null);
  assert.equal(matchesAttributes({ ...row, dietary_attributes: { no_pork: row.dietary_attributes.no_pork } }, ["halal_friendly"]), false);
});
test("cooking methods use OR, but dietary options and methods must share a verified dish", () => {
  assert.equal(matchesAttributes(row, [], ["fried", "raw"]), true);
  assert.equal(matchesAttributes(row, ["vegan_options"], ["fried"]), false);
  assert.equal(matchesAttributes(row, ["vegan_options"], ["fried", "steamed"]), true);
  assert.equal(matchesAttributes({ ...row, dietary_attributes: { ...row.dietary_attributes, vegan_options: { ...evidence, scope: "menu_options" } } }, ["vegan_options"], ["steamed"]), false);
  assert.equal(verifiedMethods({ ...row, cooking_methods: [{ ...evidence, method: "fried", dish_ids: ["invented"] }] }).length, 0);
  assert.equal(verifiedMethods({ country_id: "jp", dish: "天ぷら" }).length, 0);
});
test("budget uses verified range upper bound; unknown prices remain browsable but not a budget match", () => {
  assert.equal(matchesExploration(row, { directoryBudget: "2000" }), true);
  assert.equal(matchesExploration(row, { directoryBudget: "1500" }), false);
  const unknown = { ...row, price_evidence: undefined, min: 0 };
  assert.equal(matchesExploration(unknown), true);
  assert.equal(matchesExploration(unknown, { directoryBudget: "10000" }), false);
  assert.deepEqual(sortRestaurants([unknown, row], "price").map(r => r.price_evidence?.min), [1000, undefined]);
});
test("location alone never limits recommendation; near sorting has no implicit radius", () => {
  const far = { ...row, id: "far", ...coordinateFixture(34.7, 135.5) }, location = { lat: 35.68, lon: 139.76 };
  const rows = [far, row];
  assert.equal(rows.filter(r => matchesExploration(r, { userLocation: location })).length, 2);
  assert.deepEqual(sortRestaurants(rows, "recent", { userLocation: location }).map(r => r.id), ["fixture", "far"]);
  assert.equal(matchesExploration(far, { userLocation: location, directoryDistance: "5" }), false);
  assert.equal(matchesExploration(far, { directoryDistance: "5" }), true);
  assert.equal(distanceKm(location, { lat: 35.68, lon: 139.76 }), null);
  assert.equal(sortAvailability(rows, location).rating, false);
});
test("combined categories and random picks never relax dietary constraints", () => {
  const state = { dietarySelections: ["halal_friendly", "vegan_options"], methodSelections: ["steamed"], directoryBudget: "2000", directoryDistance: "1", userLocation: { lat: 35.68, lon: 139.76 } };
  assert.equal(matchesExploration(row, state), true);
  assert.equal(chooseRandomRestaurant([{ ...row, dietary_attributes: {} }].filter(r => matchesExploration(r, state))), null);
});
test("schema rejects invalid dates, unsupported keys and forged method dish links", () => {
  assert.deepEqual(validateAttributes(row), []);
  assert.ok(validateAttributes({ dietary_attributes: { made_up: { status: "verified_yes" } } }).length);
  assert.ok(validateAttributes({ ...row, cooking_methods: [{ ...evidence, method: "raw", dish_ids: ["missing"] }] }).length);
  assert.ok(validateAttributes({ dietary_attributes: { vegan_options: { ...evidence, checked_on: "2026-02-31", scope: "menu_options" } } }).length);
  assert.ok(validateAttributes({ dietary_attributes: { vegan_options: { ...evidence, scope: "menu_options", dish_ids: "wrong type" } } }).length);
  assert.ok(validateAttributes({ cooking_methods: [null] }).length);
});
test("saved whole-restaurant halal preference is never widened to partial-menu claims", () => {
  const partial = { ...row, dietary_attributes: { halal_friendly: { ...evidence, scope: "menu_options" } } };
  assert.equal(matchesExploration(partial, { dietarySelections: ["halal_friendly"], legacyHalalWhole: true }), false);
  assert.equal(matchesExploration(partial, { dietarySelections: ["halal_friendly"] }), true);
});
function locationHarness(permission = "prompt", error = null) {
  const saved = new Map(), events = []; let calls = 0;
  const options = { storage: { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) }, permissions: { query: async () => ({ state: permission }) }, geolocation: { getCurrentPosition(success, failure) { calls++; queueMicrotask(() => error ? failure({ code: error }) : success({ coords: { latitude: 35.6812345, longitude: 139.7612345 } })); } }, onChange: event => events.push(event) };
  return { options, saved, events, calls: () => calls };
}
test("first visit requests once, coalesces concurrent requests, stores only a permission marker", async () => {
  const h = locationHarness(), controller = createLocationController(h.options);
  const [a, b] = await Promise.all([controller.request({ automatic: true }), controller.request()]);
  assert.deepEqual(a, b); assert.equal(h.calls(), 1);
  await createLocationController(h.options).request({ automatic: true }); assert.equal(h.calls(), 1);
  assert.deepEqual([...h.saved], [["culipassia-location-auto-requested", "1"]]);
  await controller.request(); assert.equal(h.calls(), 2);
});
test("granted users acquire a fix on load; denied users are not prompted", async () => {
  const granted = locationHarness("granted"); await createLocationController(granted.options).request({ automatic: true }); await createLocationController(granted.options).request({ automatic: true }); assert.equal(granted.calls(), 2);
  const denied = locationHarness("denied"); await createLocationController(denied.options).request(); assert.equal(denied.calls(), 0); assert.equal(denied.events.at(-1).status, "denied");
});
for (const [error, status] of [[1, "denied"], [2, "unavailable"], [3, "timeout"]]) test(`location ${status} preserves browsing and offers explicit retry without repeat auto prompts`, async () => {
  const h = locationHarness("unknown", error); h.options.permissions = { query: async () => { throw Error("unsupported"); } };
  const controller = createLocationController(h.options); assert.equal(await controller.request({ automatic: true }), null); assert.equal(h.events.at(-1).status, status);
  await controller.request({ automatic: true }); assert.equal(h.calls(), 1);
  await controller.request(); assert.equal(h.calls(), 2);
  assert.equal(matchesExploration(row), true);
});
test("browser blocks automatic request or storage: manual retry works without page failure", async () => {
  const h = locationHarness(); h.options.storage = { getItem() { throw Error(); }, setItem() { throw Error(); } };
  h.options.geolocation.getCurrentPosition = () => { throw Error("user gesture required"); };
  const controller = createLocationController(h.options); assert.equal(await controller.request({ automatic: true }), null);
  h.options.geolocation.getCurrentPosition = success => success({ coords: { latitude: 35, longitude: 139 } }); assert.deepEqual(await controller.request(), { lat: 35, lon: 139 });
});
test("all new labels and sort names are available in three languages", () => {
  for (const locale of ["zh-CN", "en-US", "ja-JP"]) for (const key of ["sortRecent", "sortUnavailable", "cookingMethods", "anyDiet", "dietary.halal_certified", "method.hot_pot", "location.timeout", "filterRule"]) assert.ok(translate(locale, key));
  assert.equal(translate("ja-JP", "sortRecent"), "近くのお店");
});
