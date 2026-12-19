# DeepSeek handoff · memorial revocation and cross-device sync

Status: candidate only. Production switches for geographic-region, continent, and world awards remain off. Stable IDs stay `geo-region:<id>`, `continent-stamp:<id>`, and `world:explorer`. No account branch, database, or production environment was changed by this handoff.

## Reproduced blocker

`tests/memorial-sync-integration.test.mjs` proves that the local deletion removes an unsupported regional award, but `reconcileAccount` restores that award from the previous cloud snapshot. `tests/security-rpc-write-gate.test.mjs` proves with embedded PostgreSQL that the current `fp_account_write` rejects deleting a memorial award even when its triggering visit has a tombstone. The current protection is intentional for special awards and must remain intact for the welcome stamp and unrelated historical awards.

## Proposed account-side contract

1. Merge visit tombstones and ordinary country awards first. Recompute the 35 region, six continent, and world award eligibility from the merged state and reviewed taxonomy, in that order. Reuse the existing award and placement when its ID remains eligible; remove both when it loses eligibility. If a needed restaurant row or geography mapping is unavailable, preserve the existing memorial until a complete recalculation is possible.
2. Add a versioned, explicit memorial revocation record to the account snapshot, containing the stable award ID, rule version, and visit tombstone that caused the loss. Merge these records across devices. A later legitimate re-earn of the same ID must supersede the old revocation record; a stale offline copy must not resurrect a currently ineligible award.
3. Extend `fp_account_write` in a separate reviewed migration to accept removal only for the three memorial award types, only with a new matching revocation record and a valid visit tombstone. Keep the existing protection for `journey:begins`, merchant awards, and all other special awards. Permit removal of the corresponding placement in the same transaction. Reject forged IDs, an award/placement mismatch, and a revocation without a newly deleted supporting visit.
4. The server and client must agree on `ruleVersion` and ID patterns. Test migration on the controlled development database before any production approval. Do not switch on issuance in this art branch.

## Acceptance tests for the account branch

- Device A earns and places a region award; device B syncs it once, with the same stable award and placement IDs.
- Device A deletes one supporting visit while another support path still qualifies: award and placement remain.
- Device A deletes the last support path: region award and placement disappear; if this drops the continent below its threshold, that award disappears; if a continent is lost, `world:explorer` disappears.
- Device B, stale and offline before the deletion, reconnects: removed memorials do not reappear.
- Re-earning restores the same stable award ID exactly once, without reviving its old placement.
- An unrelated welcome, merchant, country, or historical special award remains protected.
- A missing restaurant row or incomplete geography map does not destroy a previously synchronized memorial.
- PostgreSQL write-gate tests cover valid and forged revocations; first-write tombstones, backup restore, guest merge, reprint, and Google login regressions remain green.

The diagnostic tests currently pass by asserting the existing blocker. Flip their expected results when DeepSeek's account-side migration and merge are integrated; add the positive cases above before enabling the production switches.
