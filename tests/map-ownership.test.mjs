import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { inflateSync } from "node:zlib";
import {
  buildMapOwnershipIndex, mapCountryAtOwner, mapCountryIdAtOwner, mapCountryIdForFeature,
  mapFeatureCountry, mapFeatureCountryId, mapFeatureIso3, mapFeatureOwnerId,
  mapOwnershipOverrides, selectedOwnersForCountry
} from "../app/globe/ownership.mjs";
import { globeOwnerColor, HIGHLIGHT_COLOR, LAND_COLOR, OCEAN_COLOR } from "../app/globe/pixels.mjs";
import { explorationAnchorPoints } from "../app/catalog/domain.mjs";
import { configureTaxonomy, explorationCatalog, globeEntities } from "../app/catalog/queries.mjs";
import { prepareCityCatalog } from "../app/catalog/runtime.mjs";
import { validateCityCatalog, validateGlobalTaxonomy } from "../app/catalog/validation.mjs";
import { explorationSummary } from "../app/passport/model.mjs";
import { city, cuisines, data, geography, taxonomy, tokyo } from "./fixtures/current-catalog.mjs";

const MAP_GEOJSON_PATH = new URL("../assets/maps/ne-50m-admin0.geojson", import.meta.url);
const OWNERSHIP_PNG_PATH = new URL("../assets/maps/country-ownership.png", import.meta.url);
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function decodeRgbPng(buffer) {
  assert.equal(buffer.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "PNG signature");
  let offset = 8, width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9];
    } else if (type === "IDAT") idat.push(data);
    offset += 12 + length;
  }
  assert.equal(bitDepth, 8, "ownership PNG bit depth");
  assert.equal(colorType, 2, "ownership PNG RGB color type");
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 3, pixels = Buffer.alloc(width * height * 3);
  let cursor = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[cursor++];
    const row = pixels.subarray(y * stride, (y + 1) * stride);
    const previous = y ? pixels.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const value = raw[cursor++];
      const left = x >= 3 ? row[x - 3] : 0;
      const up = previous ? previous[x] : 0;
      const upLeft = previous && x >= 3 ? previous[x - 3] : 0;
      let restored;
      if (filter === 0) restored = value;
      else if (filter === 1) restored = (value + left) & 255;
      else if (filter === 2) restored = (value + up) & 255;
      else if (filter === 3) restored = (value + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - upLeft);
        const predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
        restored = (value + predictor) & 255;
      } else throw new Error(`unsupported PNG filter ${filter}`);
      row[x] = restored;
    }
  }
  return {
    width, height,
    valueAt(lat, lon) {
      const x = Math.floor((((lon / 360 + .5) % 1 + 1) % 1) * width);
      const y = Math.max(0, Math.min(height - 1, Math.floor((.5 - lat / 180) * height)));
      return pixels[(y * width + x) * 3];
    }
  };
}

test("Natural Earth geometry and ownership raster stay untouched while HKG/MAC/TWN resolve to cn", async () => {
  const geometryBytes = await readFile(MAP_GEOJSON_PATH);
  const rasterBytes = await readFile(OWNERSHIP_PNG_PATH);
  assert.equal(sha256(geometryBytes), "6438fcde55ec409c5dbc81f20ba7a168d9a5b654897a908aacfd5297d095bcb2");
  assert.equal(sha256(rasterBytes), "3dc272f53ca95c3ea7f38f378b74873702919d5536d25fd722bf06276c6a6239");
  const boundaries = JSON.parse(geometryBytes.toString("utf8"));
  const features = boundaries.features;
  const byIso = new Map(features.map((feature) => [feature.properties.iso3, feature]));
  for (const [iso3, rasterId, polygons, points] of [["TWN", 46, 2, 68], ["CHN", 196, 13, 2662], ["HKG", 198, 3, 39], ["MAC", 197, 1, 9]]) {
    const feature = byIso.get(iso3);
    assert.ok(feature, iso3);
    assert.equal(feature.properties.rasterId, rasterId);
    const rings = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    assert.equal(rings.length, polygons, `${iso3} polygon count`);
    assert.equal(rings.reduce((count, polygon) => count + polygon[0].length, 0), points, `${iso3} outline points`);
  }
  assert.equal(geography.mapOwnership.unifiedCountryId, "cn");
  assert.deepEqual(geography.mapOwnership.featureCountryOverrides, { HKG: "cn", MAC: "cn", TWN: "cn" });
  assert.deepEqual(mapOwnershipOverrides(taxonomy), { HKG: "cn", MAC: "cn", TWN: "cn" });

  const mapIndex = features.map((feature) => ({
    iso3: feature.properties.iso3,
    owner: feature.properties.rasterId,
    countryId: mapFeatureCountryId(feature.properties.iso3, geography),
    points: []
  }));
  const ownership = buildMapOwnershipIndex(mapIndex, taxonomy);
  assert.deepEqual([...selectedOwnersForCountry(ownership, "cn")].sort((a, b) => a - b), [46, 196, 197, 198]);
  for (const rawId of [46, 196, 197, 198]) {
    assert.equal(mapCountryIdForFeature(mapIndex.find((feature) => feature.owner === rawId), taxonomy), "cn");
    assert.equal(mapCountryIdAtOwner(ownership, rawId), "cn");
    assert.equal(mapCountryAtOwner(ownership, rawId)?.id, "cn");
    assert.equal(mapCountryAtOwner(ownership, rawId)?.isoAlpha3Code, "CHN");
  }
  assert.equal(mapCountryIdAtOwner(ownership, 136), "jp");
  assert.equal(mapCountryAtOwner(ownership, 136)?.id, "jp");
  assert.equal(mapCountryIdForFeature("HKG", taxonomy), "cn");
  assert.equal(mapCountryIdForFeature("MAC", taxonomy), "cn");
  assert.equal(mapCountryIdForFeature("TWN", taxonomy), "cn");
  assert.equal(mapCountryIdForFeature("KOS", taxonomy), null);
  assert.equal(mapFeatureCountry("TWN", taxonomy)?.id, "cn");
  assert.equal(mapFeatureIso3({ properties: { iso3: "twn" } }), "TWN");
  assert.equal(mapFeatureOwnerId({ properties: { rasterId: 46 } }), 46);

  const png = decodeRgbPng(rasterBytes);
  assert.deepEqual([png.width, png.height], [2880, 1440]);
  const samples = {
    taipei: [25.033, 121.565, 46],
    kaohsiung: [22.627, 120.302, 46],
    hongKong: [22.319, 114.169, 198],
    macau: [22.198, 113.544, 197],
    beijing: [39.904, 116.407, 196],
    shanghai: [31.23, 121.47, 196],
    hainan: [19.2, 109.7, 196],
    tokyo: [35.68, 139.76, 136]
  };
  for (const [name, [lat, lon, rawId]] of Object.entries(samples)) {
    const sampled = png.valueAt(lat, lon);
    assert.equal(sampled, rawId, name);
    const resolved = mapCountryIdAtOwner(ownership, sampled);
    assert.equal(resolved, rawId === 136 ? "jp" : "cn", name);
    assert.ok(!["hk", "mo", "tw"].includes(resolved), name);
  }
  assert.ok(ownership.featuresByCountry.get("cn").some((feature) => feature.iso3 === "TWN"));
  assert.ok(ownership.featuresByCountry.get("cn").some((feature) => feature.iso3 === "CHN"));
  assert.ok(ownership.featuresByCountry.get("cn").some((feature) => feature.iso3 === "HKG"));
  assert.ok(ownership.featuresByCountry.get("cn").some((feature) => feature.iso3 === "MAC"));
  assert.equal(ownership.featuresByCountry.has("hk"), false);
  assert.equal(ownership.featuresByCountry.has("mo"), false);
  assert.equal(ownership.featuresByCountry.has("tw"), false);
});

test("shared pixel coloring applies one selected and unselected rule to mainland, HKG, MAC and TWN", () => {
  const mapIndex = [
    { iso3: "TWN", owner: 46 }, { iso3: "CHN", owner: 196 }, { iso3: "MAC", owner: 197 }, { iso3: "HKG", owner: 198 }, { iso3: "JPN", owner: 136 }
  ];
  const ownership = buildMapOwnershipIndex(mapIndex, taxonomy);
  const selectedChina = selectedOwnersForCountry(ownership, "cn");
  assert.equal(selectedChina.size, 4);
  for (const owner of [46, 196, 197, 198]) {
    assert.deepEqual(globeOwnerColor(owner, selectedChina), HIGHLIGHT_COLOR);
    assert.deepEqual(globeOwnerColor(owner, new Set()), LAND_COLOR);
  }
  assert.deepEqual(globeOwnerColor(136, selectedChina), LAND_COLOR);
  assert.deepEqual(globeOwnerColor(136, new Set([136])), HIGHLIGHT_COLOR);
  assert.deepEqual(globeOwnerColor(0, selectedChina), OCEAN_COLOR);
  assert.deepEqual(globeOwnerColor(46, selectedChina), globeOwnerColor(196, selectedChina));
  assert.deepEqual(globeOwnerColor(197, selectedChina), globeOwnerColor(198, selectedChina));
  const noChina = selectedOwnersForCountry(ownership, "jp");
  assert.deepEqual([...noChina], [136]);
  for (const owner of [46, 196, 197, 198]) assert.deepEqual(globeOwnerColor(owner, noChina), LAND_COLOR);
});

test("global taxonomy validation enforces map ownership overrides without allowing archived or Taiwan targets", () => {
  assert.equal(validateGlobalTaxonomy(geography, cuisines).valid, true);
  const missing = structuredClone(geography);
  delete missing.mapOwnership.featureCountryOverrides.TWN;
  assert.equal(validateGlobalTaxonomy(missing, cuisines).valid, false);
  const archivedTarget = structuredClone(geography);
  archivedTarget.mapOwnership.featureCountryOverrides.TWN = "tw";
  assert.equal(validateGlobalTaxonomy(archivedTarget, cuisines).valid, false);
  const wrongUnified = structuredClone(geography);
  wrongUnified.mapOwnership.unifiedCountryId = "jp";
  assert.equal(validateGlobalTaxonomy(wrongUnified, cuisines).valid, false);
  const wrongMacau = structuredClone(geography);
  wrongMacau.mapOwnership.featureCountryOverrides.MAC = "mo";
  assert.equal(validateGlobalTaxonomy(wrongMacau, cuisines).valid, false);
});

test("future China L4 restaurants keep independent anchors, local filtering and unified country exploration counts", () => {
  const places = [
    ["cn.hong-kong", 22.27, 114.17],
    ["cn.macao", 22.2, 113.55],
    ["cn.taiwan", 25.08, 121.52]
  ];
  const baseRow = tokyo.restaurants.find((row) => row.release_status === "verified");
  const futureRows = places.map(([node, lat, lon], index) => {
    const row = {
      ...structuredClone(baseRow),
      id: `future-${node}`,
      name: `Future ${node}`,
      country_id: "cn",
      cuisine_country_ids: ["cn"],
      cuisine_region_ids: [node],
      release_status: "verified",
      operating_status: "confirmed_open",
      verification_level: "店铺与菜系已核实",
      lat, lon
    };
    delete row.passport_award_country_id;
    delete row.passport_award_cuisine_region_ids;
    delete row.cuisine_region_status;
    delete row.cuisine_area_id;
    delete row.legacy_favorite_key;
    delete row.brand_id;
    delete row.brand_name;
    delete row.branch_name;
    return row;
  });
  const catalog = {
    schemaVersion: "2.0.0", cityId: city.id, dataVersion: city.dataVersion,
    restaurants: [...tokyo.restaurants, ...futureRows]
  };
  const validation = validateCityCatalog(catalog, {
    expectedCityId: city.id, expectedVersion: city.dataVersion,
    countries: geography.countries, culturalRegions: geography.culturalRegions,
    geographicRegions: geography.geographicRegions, cuisineRegions: cuisines.cuisineRegions
  });
  assert.equal(validation.valid, true, validation.errors.join("; "));
  configureTaxonomy(taxonomy);
  const groups = prepareCityCatalog(catalog, city, geography, cuisines);
  const index = explorationCatalog(groups, taxonomy, city.id);
  const local = index.labels("local", "cn");
  for (const [nodeId, lat, lon] of places) {
    const entry = local.find((item) => item.id === nodeId);
    assert.ok(entry, nodeId);
    assert.equal(entry.countryId, "cn");
    assert.equal(entry.lat, lat);
    assert.equal(entry.lon, lon);
    assert.equal(entry.rows.length, 1);
    assert.equal(index.rowsFor("local", nodeId)[0].country_id, "cn");
    const geo = globeEntities(groups, taxonomy, city.id, "country", { regionId: "east-asia" });
    assert.ok(geo.some((item) => item.id === "cn"));
  }
  assert.ok(local.some((item) => item.id === "cn.hunan"));
  assert.deepEqual(index.labels("country").filter((item) => ["hk", "mo", "tw"].includes(item.id)), []);
  assert.equal(index.rowsFor("country", "cn").length, index.rowsFor("country", "cn").length);
  assert.ok(places.every(([nodeId]) => index.rowsFor("country", "cn").some((row) => row.cuisine_region_ids?.includes(nodeId))));

  const anchors = explorationAnchorPoints([
    { type: "cuisine-region", subjectId: "cn.hong-kong" },
    { type: "cuisine-region", subjectId: "cn.macao" },
    { type: "cuisine-region", subjectId: "cn.taiwan" },
    { type: "country", subjectId: "cn" }
  ], taxonomy, groups);
  const anchorById = new Map(anchors.map((point) => [point.subjectId, point]));
  for (const [nodeId, lat, lon] of places) {
    assert.equal(anchorById.get(nodeId)?.lat, lat);
    assert.equal(anchorById.get(nodeId)?.lon, lon);
  }
  assert.equal(anchorById.get("cn")?.lat, 35);
  assert.equal(anchorById.get("cn")?.lon, 103);

  const summary = explorationSummary({
    awards: [],
    visits: futureRows.map((row, index) => ({ id: `visit-${index}`, restaurantId: row.id }))
  }, { rows: catalog.restaurants, taxonomy });
  assert.equal(summary.exploredCountries, 1);
  assert.equal(summary.countries, 1);
  assert.equal(summary.cuisineRegions, 3);
  assert.equal(summary.visits, 3);
  assert.equal(summary.geographicRegions, 1);
});
