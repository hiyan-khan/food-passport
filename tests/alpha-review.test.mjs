import { coordinateFixture } from "./fixtures/exploration.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { validateReview, adminReview } from "../server/alpha-review.mjs";
import { distanceKm, sortRestaurants } from "../app/catalog/queries.mjs";

const requestId = "61bff847-1267-4a55-a9df-dc35216087a1";
const account = "2b26d309-8290-44bf-8457-ea96f211bb92";
const otherAccount = "2b26d309-8290-44bf-8457-ea96f211bb93";
const valid = { requestId, kind: "merchant", restaurantId: "tokyo-restaurant-1", message: "Evidence available on public site" };
test("review input has a stable request id, bounded text and no missing restaurant on claims", () => {
  assert.deepEqual(validateReview(valid), valid);
  for (const input of [{ ...valid, requestId: "bad" }, { ...valid, kind: "approve" },
    { ...valid, restaurantId: null }, { ...valid, message: "x" }, { ...valid, message: "x".repeat(2001) }])
    assert.equal(validateReview(input), null);
  assert.equal(validateReview({ ...valid, kind: "feedback", restaurantId: null }).restaurantId, null);
});
test("review storage rejects public reads, deduplicates, records one manual decision, and erases submissions with the account", async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key)");
    await db.query("insert into auth.users values ($1),($2)", [account, otherAccount]);
    await db.exec(await readFile(new URL("../supabase/migrations/20261220001000_alpha_review_intake.sql", import.meta.url), "utf8"));
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select * from public.fp_alpha_review_requests"), /permission denied/);
    await assert.rejects(db.query("select public.fp_alpha_submit_review($1,$2,$3,$4,$5)", [requestId, account, valid.kind, valid.restaurantId, valid.message]), /permission denied/);
    await db.exec("reset role; set role service_role");
    const submit = async (owner, message = valid.message) => (await db.query("select public.fp_alpha_submit_review($1,$2,$3,$4,$5) as result", [requestId, owner, valid.kind, valid.restaurantId, message])).rows[0].result;
    assert.equal((await submit(account)).status, "pending");
    assert.equal((await submit(account)).status, "pending");
    assert.equal((await submit(otherAccount)).error, "request_conflict");
    assert.equal((await submit(account, "changed submission")).error, "request_conflict");
    const decide = async status => (await db.query("select public.fp_alpha_decide_review($1,$2,$3) as result", [requestId, status, "Manual verification note"])).rows[0].result;
    assert.equal((await decide("accepted")).status, "accepted");
    assert.equal((await decide("rejected")).error, "already_reviewed_or_missing");
    await db.exec("reset role");
    await db.query("delete from auth.users where id=$1", [account]);
    assert.equal((await db.query("select * from public.fp_alpha_review_requests")).rows.length, 0);
  } finally { await db.close(); }
});
test("admin review endpoint is disabled without config, rejects cross-origin decisions and forwards only manual status", async () => {
  const base = "https://preview.test/api/admin/reviews";
  assert.equal((await adminReview(new Request(base), {})).status, 503);
  const env = { ALPHA_REVIEW_DB_ENABLED: "true", SUPABASE_URL: "https://ntlovpzuiurbhfnxgbql.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "testing" };
  const post = origin => new Request(base, { method: "POST", headers: { Origin: origin }, body: JSON.stringify({ requestId, status: "accepted", note: "Reviewed" }) });
  assert.equal((await adminReview(post("https://evil.test"), env)).status, 403);
  const oversized = new Request(base, { method: "POST", headers: { Origin: "https://preview.test" }, body: "あ".repeat(1500) });
  assert.equal((await adminReview(oversized, env)).status, 400);
  const response = await adminReview(post("https://preview.test"), env, async (url, options) => {
    assert.match(url, /rpc\/fp_alpha_decide_review$/);
    assert.deepEqual(JSON.parse(options.body), {p_request_id: requestId, p_status: "accepted", p_note: "Reviewed"});
    return Response.json({ requestId, status: "accepted" });
  });
  assert.equal(response.status, 200);
});
test("distance excludes placeholder restaurant coordinates and invalid bounds", () => {
  const loc = { lat: 35.6, lon: 139.7 };
  assert.equal(distanceKm(loc, {lat:0,lon:0}), null);
  assert.equal(distanceKm(loc, {lat:95,lon:10}), null);
  const rows = [{id:"unknown",lat:0,lon:0}, {id:"known", ...coordinateFixture(loc.lat,loc.lon)}];
  assert.equal(sortRestaurants(rows,"recent",{userLocation:loc})[0].id, "known");
});
import { handleAccount } from "../server/account.mjs";
import restrictedPages from "../server/restricted-pages.mjs";
test("account review submissions require authenticated invited identity, same origin and server-side owner", async () => {
  const origin = "https://preview.test";
  const email = "alpha-review-fixture@example.com";
  const env = { ACCOUNT_ENABLED: "true", ACCOUNT_RATE_SECRET: "isolated-test-key-never-deployed-1234",
    ACCOUNT_PILOT_EMAILS: email, SUPABASE_URL: "https://ntlovpzuiurbhfnxgbql.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "test-publishable", SUPABASE_SERVICE_ROLE_KEY: "test-service-only",
    ACCOUNT_EMAIL_DELIVERY: "resend-api", ACCOUNT_AUTH_MAIL_HOOK_READY: "true", RESEND_API_KEY: "test-resend-key",
    ALPHA_REVIEW_DB_ENABLED: "true" };
  const post = (withCookie, requestOrigin = origin) => new Request(origin + "/api/account/review", {
    method:"POST", headers:{ "Content-Type":"application/json", Origin:requestOrigin,
      Cookie:withCookie ? "__Host-fp-access=fixture" : "" }, body:JSON.stringify({ ...valid, accountId:otherAccount })
  });
  let writes = 0;
  const fetcher = async (target, options) => {
    const url = new URL(target);
    if (url.pathname === "/auth/v1/user") return Response.json({ id:account, email });
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("fp_alpha_submit_review")) {
      writes++;
      assert.equal(options.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
      assert.equal(JSON.parse(options.body).p_account_id, account);
      return Response.json({ requestId, status:"pending" });
    }
    throw Error("unexpected fetch");
  };
  assert.equal((await handleAccount(post(false), env, "review", fetcher)).status, 401);
  assert.equal((await handleAccount(post(true, "https://evil.test"), env, "review", fetcher)).status, 403);
  assert.equal((await handleAccount(post(true), env, "review", fetcher)).status, 200);
  assert.equal(writes, 1);
  const denied = await restrictedPages.fetch(new Request(origin + "/api/admin/reviews"), { ...env, RESTRICTED_SITE_PASSWORD: "a".repeat(32) });
  assert.equal(denied.status, 404);
});
