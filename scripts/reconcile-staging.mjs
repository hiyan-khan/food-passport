import { readFile } from "node:fs/promises";

const [stagingPath, currentPath] = process.argv.slice(2);
if (!stagingPath || !currentPath) {
  console.error("Usage: node scripts/reconcile-staging.mjs <staging-catalog.json> <city-catalog.json>");
  process.exit(2);
}
const [staging, current] = await Promise.all([
  readFile(stagingPath, "utf8").then(JSON.parse),
  readFile(currentPath, "utf8").then(JSON.parse)
]);
const groups = Array.isArray(current) ? current : current.cuisineGroups || [];
const oldRows = groups.flatMap((group) => group.restaurants || []);
const oldIds = new Set(oldRows.map((row) => row.id).filter(Boolean));
const normalize = (value) => String(value || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
const nameAddress = (row) => `${normalize(row.name)}|${normalize(row.address)}`;
const oldKeys = new Set(oldRows.map(nameAddress));
const rows = staging.restaurants || [];
const counts = (key) => Object.fromEntries([...new Set(rows.map((row) => row[key] ?? "(missing)"))].map((value) => [value, rows.filter((row) => (row[key] ?? "(missing)") === value).length]));
const result = {
  stagingRecords: rows.length,
  auditReviewStatus: counts("reviewStatus"),
  operatingEvidenceStatus: counts("operatingEvidenceStatus"),
  releaseStatus: counts("releaseStatus"),
  memorialRecords: rows.filter((row) => row.memorial === true).length,
  explicitlyMatchedStableIds: rows.filter((row) => row.legacyId && oldIds.has(row.legacyId)).length,
  normalizedNameAddressMatches: rows.filter((row) => oldKeys.has(nameAddress(row))).length,
  normalizedMatchesWithoutExplicitId: rows.filter((row) => oldKeys.has(nameAddress(row)) && !row.legacyId).length,
  missingAddress: rows.filter((row) => !row.address).length,
  missingJapaneseDraft: staging.stats?.missingJapaneseDraft ?? null,
  missingOfficialOwnerLink: rows.filter((row) => !row.officialOrOwnerLink).length,
  missingCheckDate: rows.filter((row) => !row.checkedOn).length,
  importedRows: 0,
  blockedReason: "Dry-run only. Rows are never emitted while releaseStatus is review_required or release evidence is incomplete."
};
console.log(JSON.stringify(result, null, 2));
