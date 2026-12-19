import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import test from "node:test";
import { countryStampPath } from "../app/passport/artwork.mjs";

const geography = JSON.parse(await readFile(new URL("../data/global/geography.json", import.meta.url), "utf8"));
const root = new URL("../assets/passports/stamps/countries/", import.meta.url);

test("every non-Antarctic country ID has one country-stamp WebP", async () => {
  const ids = geography.countries.filter(country => country.id !== "aq").map(country => country.id);
  const files = (await readdir(root)).sort();
  assert.equal(ids.length, 247);
  assert.deepEqual(files, ids.map(id => `${id}.webp`).sort());
  for (const id of ids) {
    assert.equal(countryStampPath(id), `./assets/passports/stamps/countries/${id}.webp`);
    assert.ok((await stat(new URL(`${id}.webp`, root))).size > 1000, id);
  }
  assert.equal(countryStampPath("../secret"), "");
  assert.equal(countryStampPath("aq"), "");
});
