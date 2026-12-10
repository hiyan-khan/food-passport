import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { restaurantDetails, restaurantLinks } from "../app/catalog/details.mjs";
import { isPublicRestaurant } from "../app/catalog/eligibility.mjs";
import { configureTaxonomy, directorySearchRows, explorationCatalog } from "../app/catalog/queries.mjs";
import { validateAbout } from "../app/catalog/validation.mjs";
import { data, manifest, taxonomy, tokyo } from "./fixtures/current-catalog.mjs";

const restaurants = tokyo.restaurants.filter(isPublicRestaurant);

test("the public Tokyo catalog has separate Maps, Tabelog and verified venue-link fields", () => {
  assert.equal(restaurants.length, 232);
  const branches = new Set();
  for (const row of restaurants) {
    const { primary } = restaurantLinks(row);
    const links = Object.fromEntries(primary);
    assert.equal(links.googleMaps, new URL(row.map_url).href, row.id);
    // Rows verified from an independent official site may have no Tabelog page;
    // every row must still expose at least one venue link besides Maps.
    assert.ok(links.tabelog || links.officialSite || row.source, row.id);
    if (links.tabelog) {
      assert.match(links.tabelog, /^https:\/\/tabelog\.com\/.+\/\d+\/$/, row.id);
      assert.equal(branches.has(links.tabelog), false, row.id);
      branches.add(links.tabelog);
    }
    assert.equal(links.officialSite, row.official_source && !/tabelog\.com/.test(row.official_source) ? new URL(row.official_source).href : undefined, row.id);
  }
  const result = restaurantLinks({ official_source: "https://tabelog.com/tokyo/A1301/A130101/12345678/" });
  assert.deepEqual(result.primary.map(([kind]) => kind), ["tabelog"]);
});

test("POKHARA shows only documented localized detail facts and no numeric ratings", () => {
  const row = restaurants.find((restaurant) => restaurant.name.startsWith("POKHARA"));
  for (const locale of ["zh-CN", "ja-JP", "en-US"]) {
    const details = restaurantDetails(row, locale);
    assert.equal(details.description, row.description_localized[locale]);
    assert.equal(details.facts.find(([key]) => key === "address")[1], row.address);
    for (const key of ["budget", "hours", "distance", "dietaryInformation"]) {
      assert.equal(details.facts.some(([label]) => label === key), false, key);
    }
    assert.equal(details.primary.length, 3);
    assert.ok(details.sources.some((url) => url.hostname === "rocketnews24.com"));
  }
});

test("enriched geographic nodes share the existing aggregation and localized search", () => {
  configureTaxonomy(taxonomy);
  const index = explorationCatalog(data, taxonomy, "tokyo");
  for (const [country, id] of [["in", "in.south"], ["mm", "mm.shan"], ["fr", "fr.bretagne"], ["gb", "gb.england"], ["th", "th.north"], ["vn", "vn.south"], ["it", "it.campania"], ["br", "br.south"]]) {
    const node = index.labels("local", country).find((node) => node.id === id);
    assert.ok(node, id);
    const ids = index.rowsFor("country", country).map((row) => row.id);
    assert.ok(node.rows.every((row) => ids.includes(row.id)), id);
    const term = taxonomy.cuisineRegions.find((node) => node.id === id).culinaryNames["en-US"];
    assert.deepEqual(directorySearchRows(node.rows, term, taxonomy).map((row) => row.id), node.rows.map((row) => row.id));
  }
});

test("the shared About copy includes all three languages and stays marked as a draft", async () => {
  const about = JSON.parse(await readFile(new URL(`../data/${manifest.global.aboutUrl}`, import.meta.url), "utf8"));
  assert.equal(validateAbout(about), true);
  assert.equal(validateAbout({ ...about, status: "effective" }), false);
  delete about.locales["ja-JP"];
  assert.equal(validateAbout(about), false);
});
