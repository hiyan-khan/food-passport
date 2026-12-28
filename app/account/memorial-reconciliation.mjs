import { allGeographicCountryMappings } from "../catalog/archive.mjs";
import { awardCandidatesForRestaurant } from "../passport/model.mjs";
import { commemorativeEligibility, commemorativeStampByAwardId, evaluateCommemorativeAwards } from "../passport/collections.mjs";
import { isRevokedMemorial, memorialRevocation, mergeMemorialRevocations } from "../passport/memorial-revocations.mjs";

const enabled = (config) => ["geographicRegionCommemorativeStamps", "continentCommemorativeStamps", "worldExplorationStamp"].some(key => config?.awards?.[key] === true);

export function reconcileMemorialEligibility(state, remote, context = {}) {
  const { config, taxonomy, rows = [], now = new Date().toISOString() } = context;
  const mappingList = allGeographicCountryMappings(taxonomy);
  if (!enabled(config) || !mappingList.length) return state;
  const byRow = new Map(rows.map(row => [row.id, row]));
  const mappings = new Set(mappingList.filter(item => item.regionIds?.length).map(item => item.countryId));
  const ordinary = state.awards.filter(award => !commemorativeStampByAwardId(award.id));
  if (ordinary.some(award => award.type === "country" && !mappings.has(award.subjectId))) return state;
  const visitCountries = new Set();
  for (const visit of state.visits) {
    const row = byRow.get(visit.restaurantId);
    if (!row) return state;
    for (const candidate of awardCandidatesForRestaurant(row).filter(candidate => candidate.type === "country")) {
      if (!mappings.has(candidate.subjectId)) return state;
      visitCountries.add(candidate.subjectId);
    }
  }
  const tombstones = new Set(state.visitTombstones || []);
  // Only delete an ordinary award if its original visit is tombstoned and
  // no remaining catalog-backed visit supports it.
  const unsupported = new Set(ordinary.filter(award => award.type === "country" &&
    tombstones.has(award.sourceVisitId) && !visitCountries.has(award.subjectId)).map(award => award.id));
  const supported = ordinary.filter(award => !unsupported.has(award.id));
  const eligibility = commemorativeEligibility({ ...state, awards: supported }, { rows, taxonomy });
  const eligible = new Set([...eligibility.regions, ...eligibility.continents, ...(eligibility.world ? ["world:explorer"] : [])]);
  let revocations = state.memorialRevocations || [];
  let finalAwards = state.awards.filter(award => !unsupported.has(award.id));
  let finalPlacements = state.placements.filter(placement => !unsupported.has(placement.awardId));
  const removedIds = new Set();
  const addedTombstone = remote.visits.find(visit => tombstones.has(visit.id));
  for (const award of remote.awards.filter(award => commemorativeStampByAwardId(award.id))) {
    if (eligible.has(award.id)) {
      const persisted = isRevokedMemorial(award, remote.memorialRevocations || []);
      if (!persisted && isRevokedMemorial(award, revocations)) {
        // The merged catalog still supports the original generation. Cancel
        // only the uncommitted local revocation, keeping the remote placement.
        revocations = revocations.filter(record => !isRevokedMemorial(award, [record]));
        finalAwards = finalAwards.filter(candidate => candidate.id !== award.id);
        finalAwards.push(award);
        finalPlacements = finalPlacements.filter(placement => placement.awardId !== award.id);
        finalPlacements.push(...remote.placements.filter(p => p.awardId === award.id));
      }
    } else if (addedTombstone && finalAwards.some(candidate => candidate.id === award.id)) {
      revocations = mergeMemorialRevocations(revocations, [memorialRevocation(award, addedTombstone.id)]);
      removedIds.add(award.id);
    }
  }
  const kept = finalAwards.filter(award => !removedIds.has(award.id));
  // Recalculate missing new awards only under enabled issuance switches. A
  // previously revoked generation remains suppressed even after an offline
  // device reconnects; new generations receive the same stable public ID.
  const additions = evaluateCommemorativeAwards({ ...state, awards: kept }, { config, rows, taxonomy, now });
  const source = [...state.visits].sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || "") || a.id.localeCompare(b.id))[0];
  for (const award of additions) {
    if (!eligible.has(award.id) || !source) continue;
    const updated = { ...award, sourceVisitId: source.id };
    // ruleVersion is implicit in the schema-v3 account projection; avoid a
    // locally constructed field that would cause repeated sync writes.
    delete updated.ruleVersion;
    if (isRevokedMemorial(updated, revocations)) continue;
    kept.push(updated);
  }
  const result = { ...state, awards: kept, placements: finalPlacements.filter(placement => !removedIds.has(placement.awardId)) };
  if (revocations.length) result.memorialRevocations = revocations;
  else delete result.memorialRevocations;
  return result;
}
