import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  COLLECTION_ID_PREFIX, CONTINENT_COMMEMORATIVE_STAMPS, GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS,
  commemorativeStampByAwardId, evaluateCommemorativeAwards
} from "../app/passport/collections.mjs";
import { createUserState } from "../app/passport/model.mjs";
import { starterContinents } from "../app/passport/themes.mjs";

const schema = JSON.parse(await readFile(new URL("../schema/user-data-v0.3.schema.json", import.meta.url), "utf8"));

test("memorial collections use IDs independent from country and local-cuisine stamps", () => {
  const ids = [...GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS, ...CONTINENT_COMMEMORATIVE_STAMPS]
    .map((stamp) => stamp.awardId);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) {
    assert.ok(id.startsWith(COLLECTION_ID_PREFIX.geographicRegion) ||
      id.startsWith(COLLECTION_ID_PREFIX.continent));
    assert.ok(!id.startsWith(COLLECTION_ID_PREFIX.country));
    assert.ok(!id.startsWith(COLLECTION_ID_PREFIX.localCuisine));
  }
  assert.notEqual(COLLECTION_ID_PREFIX.geographicRegion, COLLECTION_ID_PREFIX.localCuisine);
  assert.notEqual(COLLECTION_ID_PREFIX.continent, COLLECTION_ID_PREFIX.localCuisine);
  assert.equal(CONTINENT_COMMEMORATIVE_STAMPS.length, starterContinents.length);
  assert.deepEqual(CONTINENT_COMMEMORATIVE_STAMPS.map((stamp) => stamp.subjectId), starterContinents);
  assert.equal(commemorativeStampByAwardId("continent-stamp:asia")?.type, "continent-commemorative");
  assert.equal(commemorativeStampByAwardId("geo-region:southern-cone")?.type, "geographic-region");
  assert.equal(commemorativeStampByAwardId("cuisine-region:cn.sichuan"), null);
});

test("the signed directory registers 35 artworks without approving production award policy", () => {
  assert.equal(GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS.length, 35);
  const byId = new Map(GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS.map((stamp) => [stamp.id, stamp]));
  assert.deepEqual(byId.get("northern-south-america").countryIds, ["co", "ve"]);
  assert.deepEqual(byId.get("andes").countryIds, ["ec", "pe", "bo"]);
  assert.deepEqual(byId.get("eastern-south-america").countryIds, ["br"]);
  assert.deepEqual(byId.get("guianas").countryIds, ["gy", "sr", "gf"]);
  assert.deepEqual(byId.get("southern-cone").countryIds, ["ar", "cl", "uy", "py"]);
  for (const id of ["australia-new-zealand", "melanesia", "micronesia", "polynesia", "caucasus"]) {
    assert.ok(byId.has(id), id);
  }
  for (const stamp of GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS) {
    assert.equal(stamp.approved, false);
    assert.equal(stamp.mappingStatus, "directory-registered");
    assert.equal(stamp.artworkStatus, "final-signoff");
  }
  // Existing country and cuisine region data must not be imported here.
  assert.ok(!Object.hasOwn(byId, "jp-kansai"));
  assert.ok(!Object.hasOwn(byId, "cn.sichuan"));
});

test("memorial artwork paths are separate from local-cuisine and continent passport artwork", () => {
  const paths = [...GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS, ...CONTINENT_COMMEMORATIVE_STAMPS]
    .map((stamp) => stamp.artwork);
  assert.equal(new Set(paths).size, paths.length);
  for (const stamp of GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS) {
    assert.match(stamp.artwork, /^\.\/assets\/passports\/commemorative\/regions\/[a-z0-9-]+\.webp$/);
  }
  for (const stamp of CONTINENT_COMMEMORATIVE_STAMPS) {
    assert.equal(stamp.artwork, `./assets/passports/commemorative/continents/${stamp.subjectId}.webp`);
    assert.ok(!stamp.artwork.includes(`/${stamp.subjectId}/emblem.webp`));
  }
});

test("memorial award rules stay disabled until the owner supplies an approved predicate", () => {
  const state = createUserState();
  assert.deepEqual(evaluateCommemorativeAwards(state, { config: { awards: {
    geographicRegionCommemorativeStamps: true, continentCommemorativeStamps: true
  } } }), []);
  assert.deepEqual(evaluateCommemorativeAwards(state, { config: { awards: {
    geographicRegionCommemorativeStamps: false, continentCommemorativeStamps: false
  } }, rules: { geographicRegion: () => true, continent: () => true } }), []);
  const awards = evaluateCommemorativeAwards(state, {
    config: { awards: { geographicRegionCommemorativeStamps: true, continentCommemorativeStamps: true } },
    rules: { geographicRegion: () => true, continent: () => true },
    now: "2026-12-09T00:00:00Z"
  });
  assert.equal(awards.length, GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS.length + CONTINENT_COMMEMORATIVE_STAMPS.length);
  assert.deepEqual(new Set(awards.map((award) => award.type)),
    new Set(["geographic-region", "continent-commemorative"]));
  const once = { ...state, awards };
  assert.deepEqual(evaluateCommemorativeAwards(once, {
    config: { awards: { geographicRegionCommemorativeStamps: true, continentCommemorativeStamps: true } },
    rules: { geographicRegion: () => true, continent: () => true }
  }), []);
});

test("the user-data schema reserves both memorial award types", () => {
  const types = schema.$defs.award.properties.type.enum;
  assert.ok(types.includes("geographic-region"));
  assert.ok(types.includes("continent-commemorative"));
  assert.ok(types.includes("cuisine-region"));
});
