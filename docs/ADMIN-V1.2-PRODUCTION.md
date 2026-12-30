# Culipassia Admin V1.2

The canonical entry is https://culipassia.com/admin/. The Worker accepts the
canonical HTTPS host only. All console API operations require the signed,
HttpOnly, Secure, SameSite=Strict session except password login. Mutations
also require same-origin and a session-bound CSRF token. Sessions expire after
30 minutes and logout revokes the session. Five failed attempts from an
address lock password attempts for 15 minutes.

Set `ADMIN_PASSWORD` as a Cloudflare Pages Production Secret on `food-passport`.
Use at least eight characters. Set `ADMIN_SECRET` to a separate random
server-side Secret of at least 32 characters. The existing development project
is accessed with `ADMIN_DEV_PUBLIC_KEY` and the narrowly scoped RPCs in
`console/store-rpc.sql`. Rotating `ADMIN_SECRET` requires updating the RPC
token hash and the Pages Secret together. Never commit or print either value.
`ADMIN_ENABLED` controls the console. Invitation actions have separate
server-side feature flags and require explicit confirmation in the UI.

Cloudflare Access public-path overrides on `culipassia.com` cover only
`/admin` and `/admin/*`. Existing public paths and other Access targets are
unchanged. The Worker authenticates console API requests itself.

Release `rc6.26-admin-v1.2` was deployed as
`c7afaf3e-fb32-4d7f-9721-90ae6a88892f`. The previous deployment was
`1925cba4-f1ed-4e46-9fc2-aedc085cd1c5` (RC6.26).
The current `rc6.26-admin-v1.2.1` deployment is
`03727502-589c-48bc-8f3c-181da607baaf`. It uses manual redirect rejection
for admin Supabase requests, compatible with the project's Workers date.
Pages Secret changes require a new deployment to take effect.
The verified release ZIP and manifest are recorded in `release/releases.json`.
For rollback, use the registered RC6.26 package through
`scripts/deploy-cloudflare.mjs rollback rc6.26 --yes`.
