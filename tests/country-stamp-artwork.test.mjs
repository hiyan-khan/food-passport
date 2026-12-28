import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import test from "node:test";
import { archivedCountryStampPath, countryStampArtworkPath, countryStampPath } from "../app/passport/artwork.mjs";
import { validateArchivedCountryStamps } from "../app/catalog/validation.mjs";

const geography = JSON.parse(await readFile(new URL("../data/global/geography.json", import.meta.url), "utf8"));
const root = new URL("../assets/passports/stamps/countries/", import.meta.url);
const archiveRoot = new URL("../assets/passports/stamps/archive/countries/", import.meta.url);

test("every active non-Antarctic country ID has one active country-stamp WebP", async () => {
  const ids = geography.countries.filter(country => country.id !== "aq").map(country => country.id);
  const files = (await readdir(root)).sort();
  assert.equal(ids.length, 245);
  assert.deepEqual(files, ids.map(id => `${id}.webp`).sort());
  for (const id of ids) {
    assert.equal(countryStampPath(id), `./assets/passports/stamps/countries/${id}.webp`);
    assert.equal(countryStampArtworkPath(id), `./assets/passports/stamps/countries/${id}.webp`);
    assert.ok((await stat(new URL(`${id}.webp`, root))).size > 1000, id);
  }
  assert.equal(countryStampPath("../secret"), "");
  assert.equal(countryStampPath("aq"), "");
  for (const id of geography.archivedCountries.map(country => country.id)) {
    assert.equal(countryStampPath(id), "");
    assert.equal(archivedCountryStampPath(id), `./assets/passports/stamps/archive/countries/${id}.webp`);
    assert.equal(countryStampArtworkPath(id), `./assets/passports/stamps/archive/countries/${id}.webp`);
  }
  assert.equal(archivedCountryStampPath("jp"), "");
  assert.equal(archivedCountryStampPath("../secret"), "");
  assert.equal(countryStampArtworkPath("../secret"), "");
});

test("archived Hong Kong and Macao stamps keep verified historical artwork outside the active catalog", async () => {
  const archivedIds = geography.archivedCountries.map(country => country.id).sort();
  assert.deepEqual(archivedIds, ["hk", "mo"]);
  const files = (await readdir(archiveRoot)).filter(name => name.endsWith(".webp")).sort();
  assert.deepEqual(files, archivedIds.map(id => `${id}.webp`).sort());
  for (const id of archivedIds) {
    assert.equal(archivedCountryStampPath(id), `./assets/passports/stamps/archive/countries/${id}.webp`);
    assert.ok((await stat(new URL(`${id}.webp`, archiveRoot))).size > 1000, id);
  }
  const manifest = JSON.parse(await readFile(new URL("manifest.json", archiveRoot), "utf8"));
  const result = await validateArchivedCountryStamps(manifest, {
    readResource: (resource) => readFile(new URL(`../${resource}`, import.meta.url))
  });
  assert.equal(result.valid, true, result.errors.join("\n"));
  assert.deepEqual(manifest.stamps.map(stamp => stamp.id).sort(), archivedIds);
  assert.ok(manifest.stamps.every(stamp => stamp.historicalOnly === true && stamp.newIssuance === false));
});
