# Culipassia Admin Console V2.0

Entry: https://culipassia.com/admin/. Password, 30-minute session, logout,
CSRF and 5-attempt/15-minute lockout are retained. No Access/OAuth/PIN added.

## Source and data boundaries

Base: main `46593f013051eec91e00813f122db0aa909e9e1b` plus accepted production
V1.2.1 code `b82e7dc04390b20d32f3dedf9485e752211dda97` and release records.
No account development branch is merged. Public application modules, Android,
catalog records, IDs, geography and historical reward calculation are unchanged.

The additive `culi_admin_operations_v2()` SQL STABLE SECURITY DEFINER function
returns selected account fields and aggregates only. EXECUTE is denied to PUBLIC,
anon and authenticated and granted only to service_role. No tables, hooks or
business records are updated. Profile checksums matched before and after install.
The production account project is `ntlovpzuiurbhfnxgbql`; existing admin drafts
remain in the isolated management store on `cvamoknezejnuqloxpat`.

## Real sources and definitions

* Supabase Auth/profile read model: UID, nickname, account creation date,
  registration state, last sign-in and last sync, current visits/favorites/awards/
  passport volumes/placements/reprints. No emails, snapshots, notes or tokens in
  the new response. Existing invitation screen retains the required email list.
* Registration trend uses Auth creation timestamps, grouped in Asia/Tokyo.
  Sign-in/sync timestamps are explicitly not DAU/MAU. Current snapshots exclude
  guest-only/local records and deleted events; historical lifetime counts cannot
  be inferred. No reward recalculation or historical overwrite.
* Authoritative RC6.26 catalog: 238 stable rows, 232 searchable stores under the
  existing eligibility function, 1 memorial and 5 held records. Published inclusive
  of memorial is 233. Catalog version remains tokyo-2026-12-27-rc6.25 as shipped
  in RC6.26. Six chain brand IDs. Missing fields are reported, not invented.
* Actual database bytes via pg_database_size; Storage object count and byte metadata
  via storage.objects. These are not plan allowance or billable usage estimates.
* GitHub public Web repository: latest commit, workflow result, release, open items
  and PR count (100-row cap explicitly flagged). Android and assets require a
  private-repository read token. No writes to either repository.
* GitHub production release registry supplies deployment history when a live Pages
  read token is absent. Registry success is not displayed as live service health.
* Resend GET /emails?limit=100 and GET /usage use the existing server key, subject
  to its read permission. The 100-message sample is not a monthly delivery rate.
  Usage resets follow Resend's UTC billing calendar, labeled separately from JST.

## Missing access and limitations

No fabricated zeros: unavailable values are null and the UI shows a reason.
DAU/MAU, search popularity and lifetime deleted activity need an event history
that the current system does not collect. This release does not add tracking.
PV/UV, referrers, browser/OS/device mix and browser performance require a verified
Cloudflare Web Analytics dataset. The HTTP GraphQL adapter is ready for hostname-
scoped request count, bytes, 5xx error rate, hourly trend, status/country/top-path
breakdowns; these sampled estimates are never substituted for PV/UV. All-time
HTTP history remains unavailable without a complete archive.
Fees and plan quotas remain unavailable where an authorized official API is
absent. Official dashboards are linked. No subscription or paid resource created.

Optional Production-only server configuration on existing Pages `food-passport`:

| Name | Type | Required authorization |
| --- | --- | --- |
| ADMIN_CF_ANALYTICS_TOKEN | Secret | Cloudflare Zone Analytics Read for culipassia.com |
| ADMIN_CF_ZONE_ID | Plain | Zone ID for culipassia.com |
| ADMIN_CF_READ_TOKEN | Secret | Cloudflare Pages Read on existing account |
| ADMIN_CF_ACCOUNT_ID | Plain | Existing Cloudflare account ID |
| ADMIN_GITHUB_TOKEN | Secret | Fine-grained read access to Web, Android and assets; metadata, contents, actions, issues, PRs |
| ADMIN_RESEND_READ_KEY | Secret, optional | Resend reading permission; overrides the existing sending key for monitoring only |
| ADMIN_ANDROID_REPO | Plain, optional | Defaults to hiyan-khan/culipassia-android |
| ADMIN_BRAND_REPO | Plain, optional | Defaults to hiyan-khan/culipassia-assets |

Existing ADMIN_PASSWORD/ADMIN_SECRET and account/Resend credentials are reused,
not reset, printed or copied to client assets. Do not put deployment-edit credentials
in a read-only monitoring integration. Missing optional permissions do not block
other sources. Pages Secret changes require redeployment to become effective.

## Validation and rollback

Node regression includes account, globe, catalog, passport, stamps, favorites and
admin session/CSRF/logout. Workers tests use actual workerd compatibility date
2026-12-08, including sb_secret_ apikey handling and redirect rejection. Built
artifact smoke checks cover public site, account paths, no-store, all new admin
assets, anonymous operations denial and alternate host denial.
Desktop Chinese/Japanese/English navigation and English restaurant form were
inspected; 390×844 collapsible navigation was inspected. No physical phone tested.
Read-only local acceptance used actual Supabase metrics, no mail or business writes.

Server integration results are cached five minutes in isolate memory, with
in-flight request deduplication and 10-second upstream deadlines. Browser refresh
pauses when hidden and does not replace unsaved restaurant forms. Responses and
admin assets remain no-store/noindex; PWA excludes the entire /admin/ path.

Rollback: use the registered rc6.26-admin-v1.2.1 artifact through
`node scripts/deploy-cloudflare.mjs rollback rc6.26-admin-v1.2.1 --yes`.
The additive read-only SQL function can remain unused; reverting does not require
restoring or rewriting any user data. Production password remains unchanged.

Official API references:
- https://developers.cloudflare.com/analytics/graphql-api/tutorials/end-customer-analytics/
- https://resend.com/docs/api-reference/emails/list-emails
- https://resend.com/docs/api-reference/usage/retrieve-usage

## Production result

Deployed release: `rc6.26-admin-v2.0.1` (Admin UI 2.0, Web RC6.26).
Code commit: `e2301d909d578dbd804b6c69c205acee75a97592`.
Deployment: `e09acec9-4695-4e52-a9d6-92cf460a18e5`.
Created: 2026-12-30T02:45:14.416143Z (11:45:14 JST).
Build: `9fc7ca36d92fd85ade31`.
ZIP SHA-256: `09C2934612FB0397905BE9B8AEC7F0AB255DC85D0E554D0FA8B15B387F1DD56B`.

332 Node tests, 16 workerd tests and 4 built-artifact tests passed. The final
geography adapter additionally passed the targeted operations regression and
the runtime/built suites. Data validate/build passed. All public business JS,
catalog data and assets match the V1.2.1 release hashes; only admin assets,
the server worker and build identifiers differ.

Live checks: root/account status/admin page 200; admin operations/bootstrap/
session without credentials 401 and no-store; cross-origin login 403. Alternate
Pages deployment hosts remain blocked by existing Access, while the canonical
admin login has no email or PIN step. Existing Production variable names remain
unchanged. Password and other Secrets were not reset.

Authenticated production visual acceptance completed after the owner entered the
existing password. The UI successfully read account aggregates, catalog distributions,
passport/stamp statistics, database/Storage aggregates and the production release
registry. Runtime build and source commit match this release. Screenshots are kept
in the local delivery directory, not in the public repository. Desktop light/dark
and 390×844 browser viewport were inspected; no physical phone claim is made.

Observed integration gaps: Resend HTTP 401; Web GitHub API HTTP 403; Android HTTP
404; assets HTTP 403. These remain unavailable, not successful connections or zero
counts. Cloudflare analytics/live Pages health are still unauthorized. Management
plan/quota access is separate from the working Supabase size aggregates. Historical
registry entries with only a calendar date do not establish an exact release time.
No email, user/catalog mutation, password reset or deployment was performed during
this authenticated visual verification.
