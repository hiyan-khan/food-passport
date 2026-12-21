import { commemorativeStampByAwardId } from "./collections.mjs";

export function memorialRevocation(award, visitId) {
  return { awardId: award.id, sourceVisitId: award.sourceVisitId ?? null,
    awardedAt: award.awardedAt ?? null, visitId, ruleVersion: 1 };
}

export function validMemorialRevocation(record, tombstones) {
  return !!record && !!commemorativeStampByAwardId(record.awardId) &&
    record.ruleVersion === 1 && typeof record.visitId === "string" &&
    record.visitId.length > 0 && record.visitId.length <= 140 &&
    tombstones.includes(record.visitId) &&
    [record.sourceVisitId, record.awardedAt].every(value =>
      value === null || (typeof value === "string" && value.length > 0 && value.length <= 256));
}

export function mergeMemorialRevocations(...lists) {
  const records = new Map();
  for (const record of lists.flat()) {
    const normalized = { awardId: record.awardId, sourceVisitId: record.sourceVisitId,
      awardedAt: record.awardedAt, visitId: record.visitId, ruleVersion: record.ruleVersion };
    records.set(JSON.stringify(normalized), normalized);
  }
  return [...records.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([, value]) => value);
}

export function isRevokedMemorial(award, records) {
  if (!award || !commemorativeStampByAwardId(award.id)) return false;
  return records.some(record => record.awardId === award.id &&
    record.sourceVisitId === (award.sourceVisitId ?? null) &&
    record.awardedAt === (award.awardedAt ?? null));
}
