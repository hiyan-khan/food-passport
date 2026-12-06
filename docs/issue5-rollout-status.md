# Food Passport Issue #5 rollout status

Last updated: 2026-12-07

## Completed stages

1. **Shared data foundation** — split the global geography, global cuisine taxonomy, city manifest, and Tokyo restaurant package from the interface. Added package validation, reproducible compatibility output, stable-ID reconciliation, and a non-destructive staging dry run. The original foundation commit was repaired in the next commit; use `16555eeb81889af22e74568c4936378ea4309903` as the clean checkpoint.
2. **Runtime and interaction integration** — `ce5d718bf8920be7b57d38fee759e4a5afedac91` loads the manifest and active city package from same-origin relative paths, keeps global geography/taxonomy stable, disables unavailable Osaka, and preserves the existing local passport/favorite state. The same change includes the initial pixel/vector globe switch and regression tests.
3. **Independent acceptance deployment** — `9dd96119873695d8425483154521a6c6636151fd` adds a test-before-publish workflow and publishes versioned A/B preview files under `/preview/v0.2-r12/`. Before publishing, Actions compared the formal root's `index.html`, `data.js`, and `restaurants.json` byte-for-byte with project `main`; all matched.
4. **Visual review** — pixelated A is the default; smooth vector B is available for comparison. Both were opened anonymously on desktop and a 390×844 mobile viewport, centered on Europe/Africa/Middle East. The pixel boundary vertices are snapped to a low-resolution grid and rendered without smoothing.

## Tests and live checks

- GitHub Actions run **47666304416**: canonical source, V0.1, previous V0.2, Issue #5 branch tests, data validation, reproducible generated data, and Pages deployment all succeeded.
- Issue #5 local test suite after the eligibility correction: **61 passed, 0 failed**. The shared public-eligibility gate is used by exploration, filters, random picks, dietary filtering, metro results, and check-ins.
- Data validation: **91 unique stable IDs / 91 source records**, 248 countries, 21 local cuisine nodes.
- A live-data audit found **40 rows** with a confirmed-open status but a contradictory explicit note saying they were candidates that had not completed verification. The shared gate now hides those rows while preserving their source history and any existing local user records. This reduces the eligible count to **45**; South America currently has **2 eligible entries** pending evidence review. Do not describe the earlier 85 or six as verified public totals.
- Anonymous preview check on r12: manifest and Tokyo package returned public JSON. Random selection opened a restaurant detail directly and “换一家” selected another record. English translation worked and was reverted to Chinese after checking. The r13 release reruns these checks after the eligibility correction.
- Console error/warning check on the live page was empty.

## Data still awaiting release review

The uploaded 156-row staging audit was reconciled but not imported. Its audit summary has 151 passed and 5 excluded, while all 156 rows still have `releaseStatus: review_required`. The reconciliation dry run reported 1 memorial record, 38 explicit stable-ID matches, 45 normalized name/address matches (7 without an explicit ID), 7 missing addresses, 3 missing Japanese drafts, 33 missing official-owner links, and 9 missing check dates. No rows were emitted into the live city package; no missing field was inferred. Existing Tokyo package remains the only published city source until that release status is resolved.

## Remaining work

- Resolve release eligibility and approve the staging-to-city import; preserve the old stable IDs where matches are confirmed, retain relocated/closed history, and keep unverified candidates excluded.
- Continue verifying and growing the public Tokyo set toward 150 currently open restaurants. The corrected deployable count is 45, so the target is not yet met.
- Add each future city as a manifest entry and separate validated data package; Osaka remains unavailable.
- The formal website and V0.1 path were not replaced. This preview awaits product acceptance.
