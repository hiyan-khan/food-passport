import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { mkdir } from "node:fs/promises";
import { validateCityCatalog } from "../app/catalog/validation.mjs";
import { publishedFields } from "../app/catalog/published-fields.mjs";

const [batchPath, basePath] = process.argv.slice(2);
if (!batchPath || !basePath || process.argv.length !== 4) {
  throw new Error("Usage: node scripts/prepare-catalog-batch.mjs <private-batch.json> <base-city-package.json>");
}
const read = async (path) => JSON.parse(await readFile(path, "utf8"));
const [batch, base, geography, cuisines] = await Promise.all([
  read(batchPath), read(basePath), read("data/global/geography.json"), read("data/global/cuisines.json")
]);
if (!Array.isArray(batch.changes) || !batch.changes.length || batch.cityId !== base.cityId ||
    batch.baseVersion !== base.dataVersion || !/^[a-z0-9][a-z0-9-]{3,95}$/.test(batch.version) || batch.version === base.dataVersion) {
  throw new Error("The batch must identify a city, exact base version and new version.");
}

const catalog = new Map(base.restaurants.map(row => [row.id, row]));
const changed = new Set();
for (const change of batch.changes) {
  const { id, action, patch, evidence, status, replacedBy } = change;
  if (!/^[a-z0-9][a-z0-9-]{1,127}$/.test(id) || changed.has(id) ||
      typeof evidence !== "string" || !evidence.trim() || !["add","edit","status"].includes(action)) {
    throw new Error("Invalid change or missing review evidence: " + id);
  }
  changed.add(id);
  const previous = catalog.get(id);
  if ((action === "add") === !!previous) throw new Error("Stable ID already exists or is missing: " + id);
  if (action === "status" && ["relocated","permanently_closed","unknown"].includes(status) && !change.memorial) {
    if (status === "relocated" && (!replacedBy || replacedBy === id)) throw new Error("Missing successor ID for " + id);
    catalog.delete(id);
    continue;
  }
  if (!patch || typeof patch !== "object" || Array.isArray(patch) ||
      Object.keys(patch).some(key => !publishedFields.includes(key) || key === "id")) {
    throw new Error("Invalid public fields in change: " + id);
  }
  if (action === "edit" && ("operating_status" in patch || "release_status" in patch)) {
    throw new Error("Use a status operation to change publication or opening status: " + id);
  }
  const row = { ...previous, ...patch, id };
  if (action === "status") {
    if (status !== "confirmed_open" && !(status === "permanently_closed" && change.memorial)) {
      throw new Error("Unsupported public status: " + id);
    }
    row.operating_status = status;
    row.release_status = change.memorial ? "memorial" : "verified";
  }
  catalog.set(id, row);
}
for (const change of batch.changes) {
  if (change.status === "relocated" && !catalog.has(change.replacedBy)) {
    throw new Error("Successor is not in the resulting catalog: " + change.id);
  }
}

const candidate = {
  schemaVersion: base.schemaVersion, cityId: base.cityId, dataVersion: batch.version,
  restaurants: [...catalog.values()], publishedRecordCount: catalog.size, legacyFavorites: base.legacyFavorites ?? {}
};
const validation = validateCityCatalog(candidate, { expectedCityId: base.cityId, expectedVersion: batch.version,
  countries: geography.countries, culturalRegions: geography.culturalRegions, cuisineRegions: cuisines.cuisineRegions });
if (!validation.valid) throw new Error(validation.errors.join("; "));
if (Buffer.byteLength(JSON.stringify(candidate)) > 1024 * 1024) throw new Error("City package exceeds 1 MiB budget");
const review = { changes: batch.changes };
if (Buffer.byteLength(JSON.stringify(review)) > 512 * 1024) throw new Error("Review packet exceeds 512 KiB budget");
function literal(data) {
  const json = JSON.stringify(data);
  const marker = "$fp_" + createHash("sha256").update(json).digest("hex") + "$";
  if (json.includes(marker)) throw new Error("Unexpected SQL delimiter");
  return marker + json + marker + "::jsonb";
}
const sql = [
  "begin;",
  "with src as (select " + literal(candidate) + " as candidate, " + literal(review) + " as review)",
  "insert into fp_internal.catalog_batches (city_id,base_version,version,candidate,review_material,digest)",
  "select candidate->>'cityId', " + literal(base.dataVersion) + "#>>'{}', candidate->>'dataVersion', candidate, review,",
  "  encode(sha256(convert_to(jsonb_build_object('candidate',candidate,'review',review)::text,'UTF8')),'hex') from src",
  "returning id, city_id, base_version, version, state, digest;",
  "commit;",
  ""
].join("\n");
await mkdir(".private-catalog", { recursive: true });
await writeFile(".private-catalog/" + batch.version + ".collect.sql", sql, { flag: "wx" });
console.log("Prepared " + changed.size + " changes in one private review batch.");
