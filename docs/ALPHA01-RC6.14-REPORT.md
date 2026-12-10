# Alpha 0.1 RC6.14 · Tokyo 100-brand private handoff intake

Date: 2026-12-10 (Japan time)
Status: **deployed to production** as
`7f20331c-803d-48b3-a8dc-57f2b3301d5f`, source `66179a6`, build
`9178753bf7c72d97bcca`. Fixed URL:
`https://7f20331c.food-passport-dyk.pages.dev/`.
Rollback baselines: RC6.12 `8eaa71a0-51a6-4fe5-9e4a-f1a6fbd3bea0`
(deployed) and RC6.13 `7fb0cdd` / build `79dccbcd00ba5a895cc6`
(candidate, not deployed).

Release package: `food-passport-alpha01-rc6.14-66179a6.zip`,
SHA-256 `5C9037C6A524644A1E737DEDCFE0157406F9700C75A4713EFA561A0FBD3C859D`,
120 files; `_worker.js` SHA-256
`B33F59B59458F6D9CD2978995350054D12D8B34FD2ABDE8ABBBDF377C25E1884`.

## 1. Environment finding

- The handoff describes a Supabase catalog workflow (`fp_catalog_heads`,
  `fp_catalog_releases`). Those tables do not exist in the configured project;
  the public catalog is still the static city package served by Cloudflare Pages.
- Therefore no `collect → submit → approve → import` batch ID or digest exists.
  The private batch was produced with the repo's published-field contract and
  applied to `data/cities/tokyo/restaurants.json` only. User accounts, favorites,
  visits, stamps and legacy keys were not touched.
- The private handoff package, evidence pages, generator and batch JSON stay in
  the git-ignored `.private-catalog/` directory and are not committed.

## 2. Batch result

| Item | Count |
| --- | --- |
| Candidate brands in handoff | 100 |
| New public records added | 82 |
| Existing records edited | 2 |
| Held for further verification | 12 |
| Existing matches unchanged | 6 |

- New records include two verified PHO QUYET branches (池袋, 大塚) that share
  `brand_id: pho-quyet` with the existing 高田马场 record.
- Edits: the PHO QUYET 高田马场 record gains the same `brand_id`/`brand_name`;
  La maison de Cous Cous gains the verified `1F` in its address. Stable IDs and
  `legacy_favorite_key` values are unchanged.
- Held records: 鲜一锅 (no name/address/source), Punk Doily (no source),
  ZEALANDER by TERRA (closes 2026-12-31), Mariëtte 銀座三越 (counter/product
  availability not confirmed), Tafia (signature dish unconfirmed), Rangitoto
  Tokyo, KASA, bistro IZUMY, MAPLE CAFE KAEDE, Walkabout Coffee (weak or fusion
  cuisine claim), Brown Cow Cafe (weak cultural claim), BYRON BAY coffee COMPANY
  (branch-level pages not confirmed).
- No candidate with a closure notice was added. Champ de Soleil stays in the
  catalog as open because its announced final day is 2026-12-19; it must be
  updated to `permanently_closed` after that date.
- Ratings, prices, seats and historical phone numbers from the private draft were
  not published. Missing optional fields stay null instead of being guessed.
- Pan-regional African records do not force a single-country stamp where the
  evidence is multi-country (BAOBAB 北千住 uses `cuisine_area_id: 西非`).
- Trilingual descriptions use only verified name/address, cuisine origin and
  dish evidence; review date is 2026-12-10 and re-review is set to 2027-03-10.

## 3. Versions and checks

```text
manifestVersion   2026-12-10-alpha-0.1-rc6.14
dataVersion       tokyo-2026-12-10-r1
records           238 (232 public + 5 held + 1 memorial)
exported rows     233 (232 searchable + 1 memorial)
build             9178753bf7c72d97bcca
dist/_worker.js   B33F59B59458F6D9CD2978995350054D12D8B34FD2ABDE8ABBBDF377C25E1884
node --test       190 passed / 0 failed
workerd runtime   4 passed / 0 failed
built-artifact    2 passed / 0 failed
data:validate     valid (238 unique IDs, 248 countries, 39 cuisine nodes)
data:build        valid (232 searchable, 1 memorial)
```

The built package was checked for private-field leakage: no
`operating_status_history`, `operating_status_evidence` or verification notes are
exported. All 56 legacy favorite keys are still exported.

## 4. Boundaries

Public access, invite-only accounts, the three Auth Hooks, account security,
sync, management Basic Auth, `noindex`, mail rate limits and the existing rollback
baseline are unchanged. Passwords and Turnstile remain off. Deployment followed
explicit owner approval of this candidate.

## 5. Production verification (2026-12-10)

- `version.json` returns build `9178753bf7c72d97bcca` and manifest
  `2026-12-10-alpha-0.1-rc6.14`; the manifest points to
  `tokyo-2026-12-10-r1`.
- Public export has 233 records: 232 searchable and 1 memorial. The 56 legacy
  favorite keys are present.
- Representative new records, search (`CIBI`, `河南`, `Panza`, `Chop Life`,
  `コシャリ`), PHO QUYET brand grouping (3 branches) and country/cuisine mapping
  were verified against the deployed catalog.
- The deployed `app/shell.mjs` renders the stats cards in the order visits →
  geographic regions → countries, backed by the deployed `model.mjs`.
- `https://foodpassport.net/` and `/api/account/status` return 200 with
  `noindex` and `no-store`; `/api/diagnostic` returns 401 with a Basic challenge.
  Status flags remain `passwordEnabled: false`, `captchaRequired: false`.
- No database migration or catalog database was created. The linked account keeps
  its 10-digit numeric UID; account, favorite, visit, passport and stamp rows were
  not written by this deployment.

## 6. Follow-up

Champ de Soleil (千代田区内神田) announced 2026-12-19 as its final business day.
After that date, re-check the closure and update the existing record to
`permanently_closed` (or memorial only if explicitly approved) without changing
its stable ID or user history.
