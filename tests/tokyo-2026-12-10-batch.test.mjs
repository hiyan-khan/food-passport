import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { isPublicRestaurant } from "../app/catalog/eligibility.mjs";
import { validateCityCatalog } from "../app/catalog/validation.mjs";

const read = async (path) => JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
const catalog = await read("data/cities/tokyo/restaurants.json");
const manifest = await read("data/manifest.json");
const geography = await read("data/global/geography.json");
const cuisines = await read("data/global/cuisines.json");
const batchDate = "2026-12-10";
const imported = catalog.restaurants.filter((row) => row.operating_status_checked === batchDate);
const heldNames = [
  "鲜一锅", "Punk Doily", "ZEALANDER by TERRA", "Mariëtte 銀座三越", "Tafia",
  "Rangitoto Tokyo", "Brown Cow Cafe", "KASA", "bistro IZUMY", "MAPLE CAFE KAEDE",
  "Walkabout Coffee", "BYRON BAY coffee COMPANY"
];

test("the 2026-12-10 Tokyo batch adds 82 verified stores with complete publication evidence", () => {
  assert.equal(catalog.dataVersion, "tokyo-2026-12-10-r1");
  assert.equal(manifest.dataVersion, catalog.dataVersion);
  assert.equal(catalog.publishedRecordCount, catalog.restaurants.length);
  assert.equal(imported.length, 82);
  assert.equal(catalog.restaurants.filter(isPublicRestaurant).length, 232);
  for (const row of imported) {
    assert.match(row.id, /^tokyo-[a-z]{2}-[0-9a-f]{16}$/, row.name);
    assert.equal(row.release_status, "verified", row.id);
    assert.equal(row.operating_status, "confirmed_open", row.id);
    assert.match(row.operating_status_checked, /^\d{4}-\d{2}-\d{2}$/, row.id);
    assert.ok(row.address.startsWith("東京都"), row.id);
    assert.ok(row.map_url.startsWith("https://www.google.com/maps/search/"), row.id);
    assert.ok(row.operating_status_sources.length > 0, row.id);
    assert.ok(row.source, row.id);
    for (const locale of ["zh-CN", "ja-JP", "en-US"]) {
      assert.ok(row.description_localized?.[locale]?.trim(), `${row.id} ${locale}`);
    }
    assert.equal(row.legacy_favorite_key, undefined, row.id);
  }
  const result = validateCityCatalog(catalog, {
    expectedCityId: "tokyo", expectedVersion: manifest.dataVersion,
    countries: geography.countries, culturalRegions: geography.culturalRegions, cuisineRegions: cuisines.cuisineRegions
  });
  assert.deepEqual(result.errors, []);
});

test("the batch keeps ambiguous or closed candidates out of the public catalog", () => {
  for (const name of heldNames) {
    assert.equal(catalog.restaurants.some((row) => row.name === name), false, name);
  }
  // Zealander and Champ de Soleil have announced closures; they must not be
  // introduced as new open records. Champ de Soleil stays as its existing row
  // until its announced final day.
  assert.equal(catalog.restaurants.some((row) => row.name === "ZEALANDER by TERRA"), false);
  assert.equal(catalog.restaurants.some((row) => row.name === "シャン・ドゥ・ソレイユ"), true);
});

test("branches share a brand id without reusing stable ids or legacy keys", () => {
  const pho = catalog.restaurants.filter((row) => row.brand_id === "pho-quyet");
  assert.equal(pho.length, 3);
  assert.equal(new Set(pho.map((row) => row.id)).size, 3);
  assert.equal(pho.filter((row) => row.legacy_favorite_key === "Pho Quyet|高田马场").length, 1);
  const devil = catalog.restaurants.filter((row) => row.brand_id === "devilcraft");
  assert.equal(devil.length, 1);
  assert.equal(devil[0].name, "DevilCraft 神田店");
});

test("pan-regional African records do not invent a single country stamp", () => {
  const baobab = catalog.restaurants.find((row) => row.name === "BAOBAB 北千住");
  assert.equal(baobab.country_id, undefined);
  assert.equal(baobab.cuisine_area_id, "西非");
  assert.equal(baobab.cuisine_country_ids, undefined);
  const multi = catalog.restaurants.find((row) => row.name === "アフリカ大陸");
  assert.equal(multi.country_id, "sn");
  assert.deepEqual(multi.cuisine_country_ids, ["ng", "gh", "ml"]);
});

test("new restaurant ids and normalized name/address pairs are unique", () => {
  const ids = new Set();
  const places = new Set();
  const norm = (value) => value.normalize("NFKC").toLowerCase().replace(/[\s　（）()・·.,、。\-–—'"“”&]/g, "");
  for (const row of catalog.restaurants) {
    assert.equal(ids.has(row.id), false, row.id);
    ids.add(row.id);
    const key = `${norm(row.name)}|${norm(row.address || "")}`;
    assert.equal(places.has(key), false, key);
    places.add(key);
  }
});
