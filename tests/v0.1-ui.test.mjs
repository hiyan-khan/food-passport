import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  SUPPORTED_CITY,
  availableAreas,
  centroid,
  flattenRestaurants,
  formatPrice,
  groupByContinent,
  parseFlavors,
  ratingSummary,
  resolveCityFromCoordinates,
  restaurantsForCity,
} from "../v0.1-core.mjs";

const source = await readFile(new URL("../data.js", import.meta.url), "utf8");
const data = JSON.parse(source.slice(source.indexOf("["), source.lastIndexOf(";")));

test("V0.1 keeps the full canonical cuisine and restaurant dataset", () => {
  assert.equal(data.length, 34);
  assert.equal(flattenRestaurants(data).length, 56);
  assert.equal(restaurantsForCity(data, SUPPORTED_CITY).length, 56);
  assert.deepEqual(restaurantsForCity(data, "大阪"), []);
});

test("continent and cuisine layers use existing source coordinates", () => {
  const groups = groupByContinent(data);
  assert.ok(groups.length >= 5);
  assert.ok(groups.every((g) => Number.isFinite(g.lat) && Number.isFinite(g.lon)));
  assert.deepEqual(centroid([]), { lat: 0, lon: 0 });
  assert.ok(groups.some((g) => g.name === "亚洲"));
});

test("representative flavors and area choices come only from project records", () => {
  assert.deepEqual(parseFlavors("烤肉、船形披萨，鹰嘴豆泥"), ["烤肉", "船形披萨", "鹰嘴豆泥"]);
  const areas = availableAreas(data);
  assert.ok(areas.includes("新宿"));
  assert.equal(areas.length, 23);
});

test("missing details stay missing and verified ratings are identified as historical", () => {
  const unrated = flattenRestaurants(data).find((r) => !Number.isFinite(r.rating));
  assert.equal(formatPrice({ min: null, max: null }), "预算暂无资料");
  assert.equal(ratingSummary(unrated), "评分待核查");
  const rated = flattenRestaurants(data).find((r) => Number.isFinite(r.rating));
  if (rated) assert.match(ratingSummary(rated), /历史网页快照/);
});

test("location is used only on request and resolves only within the supported Tokyo area", () => {
  assert.equal(resolveCityFromCoordinates(35.68, 139.76), "东京");
  assert.equal(resolveCityFromCoordinates(34.69, 135.50), null);
  assert.equal(resolveCityFromCoordinates(NaN, 139.7), null);
});

