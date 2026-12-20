import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { allRestaurantsForCity, restaurantsForCity } from "../app/catalog/queries.mjs";
import { fetchJsonWithFallback, prepareCityCatalog, resolveCity } from "../app/catalog/runtime.mjs";
import { validateCityCatalog, validateManifest } from "../app/catalog/validation.mjs";

import { city, data, manifest, geography, cuisines, tokyo } from "./fixtures/current-catalog.mjs";

test("manifest separates shared taxonomy from city catalogs and disables Osaka without fake data", () => {
  assert.equal(validateManifest(manifest).valid, true);
  assert.equal(resolveCity(manifest, "tokyo").status, "open");
  assert.equal(resolveCity(manifest, "osaka").status, "unavailable");
  assert.equal(resolveCity(manifest, "osaka").catalogUrl, null);
});

test("published Tokyo catalog uses unique stable IDs and existing taxonomy references", () => {
  const result = validateCityCatalog(tokyo, { expectedCityId: "tokyo", countries: geography.countries, culturalRegions: geography.culturalRegions, geographicRegions: geography.geographicRegions, cuisineRegions: cuisines.cuisineRegions });
  assert.equal(result.valid, true, result.errors.join("\n"));
  assert.equal(result.restaurantCount, tokyo.restaurants.length);
  assert.equal(result.uniqueRestaurantCount, tokyo.restaurants.length);
});

test("changing only city JSON changes the directory data while city IDs isolate results", () => {
  const groups = data;
  const before = allRestaurantsForCity(groups, "tokyo").length;
  const fixture = { country: "Japan", country_id: "jp", city_id: "tokyo", restaurants: [{ id: "fixture-tokyo", name: "Tokyo fixture", address: "Tokyo", city: "Tokyo", operating_status: "confirmed_open" }] };
  const after = allRestaurantsForCity([...groups, fixture], "tokyo");
  assert.equal(after.length, before + 1);
  assert.equal(allRestaurantsForCity([...groups, { ...fixture, city_id: "osaka" }], "tokyo").some((row) => row.id === "fixture-tokyo"), false);
  assert.equal(restaurantsForCity([...groups, { ...fixture, city_id: "osaka" }], "tokyo").some((row) => row.id === "fixture-tokyo"), false);
});

test("city catalog fallback returns last valid data after fetch failure", async () => {
  const cache = new Map([["city:tokyo", { cityId: "tokyo", cuisineGroups: [] }]]);
  const storage = { getItem: () => null, setItem: () => {} };
  const result = await fetchJsonWithFallback("/unavailable.json", "city:tokyo", {
    memoryCache: cache, storage, fetchImpl: async () => ({ ok: false, status: 503 }), validate: (value) => value.cityId === "tokyo"
  });
  assert.equal(result.usedFallback, true);
  assert.equal(result.value.cityId, "tokyo");
});

test("city catalog rejects a mismatched ID and duplicate stable restaurant IDs", () => {
  const duplicated = structuredClone(tokyo);
  duplicated.cityId = "osaka";
  duplicated.restaurants[1].id = duplicated.restaurants[0].id;
  const result = validateCityCatalog(duplicated, { expectedCityId: "tokyo", countries: geography.countries, culturalRegions: geography.culturalRegions, geographicRegions: geography.geographicRegions, cuisineRegions: cuisines.cuisineRegions });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("cityId")));
  assert.ok(result.errors.some((error) => error.includes("duplicate stable restaurant id")));
});

test("city dataset has no dependency on staging review snapshots", async () => {
  const fileNames = await (await import("node:fs/promises")).readdir(new URL("../data/cities/tokyo/", import.meta.url));
  assert.deepEqual(fileNames, ["restaurants.json"]);
  assert.equal(tokyo.restaurants.some((row) => row.auditId), false);
});

test("V0.2 loads city data through same-origin manifest JSON without bundling the catalog into the UI", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const boot = await readFile(new URL("../app/boot.mjs", import.meta.url), "utf8");
  const shell = await readFile(new URL("../app/shell.mjs", import.meta.url), "utf8");
  assert.match(html, /app\/boot\.mjs/);
  assert.doesNotMatch(html, /data\.js/);
  assert.match(boot, /new URL\("\.\.\/data\/manifest\.json", import\.meta\.url\)/);
  assert.match(boot, /read\(city\.catalogUrl,/);
  assert.match(boot, /food-passport:catalog-loaded/);
  assert.match(shell, /foodPassportData\?\.getCities/);
});

test("a second city catalog changes availability and counts independently of geography", () => {
  const row = tokyo.restaurants.find((item) => item.release_status === "verified");
  const fixture = { cityId: "fixture-city", dataVersion: "fixture-1", schemaVersion: "2.0.0", restaurants: [{ ...row, id: "fixture-restaurant" }] };
  const groups = prepareCityCatalog(fixture, { id: fixture.cityId, dataVersion: fixture.dataVersion }, geography, cuisines);
  assert.equal(restaurantsForCity(groups, fixture.cityId).length, 1);
  assert.equal(restaurantsForCity(groups, city.id).length, 0);
  assert.throws(() => prepareCityCatalog(fixture, { id: fixture.cityId, dataVersion: "wrong-version" }, geography, cuisines), /dataVersion/);
});

test("explicit reviewed geography is preserved by the publication allowlist and runtime", async () => {
  const build = await readFile(new URL("../scripts/generate-data.mjs", import.meta.url), "utf8");
  assert.match(build.match(/const publishedFields = \[([\s\S]*?)\];/)[1], /"geographic_region_ids"/);
  const row = tokyo.restaurants.find((item) => item.country_id === "us" && item.release_status === "verified");
  const fixture = { cityId: city.id, dataVersion: city.dataVersion, schemaVersion: "2.0.0", restaurants: [{ ...row, geographic_region_ids: ["us-south"] }] };
  const groups = prepareCityCatalog(fixture, city, geography, cuisines);
  assert.deepEqual(restaurantsForCity(groups, city.id)[0].geographic_region_ids, ["us-south"]);
  fixture.restaurants[0].geographic_region_ids = ["not-a-region"];
  assert.throws(() => prepareCityCatalog(fixture, city, geography, cuisines), /invalid geographic region/);
});