import assert from "node:assert/strict";
import test from "node:test";
import { accountSnapshot, attachLocalPhotos, mergeGuestIntoAccount, reconcileAccount, sameAccountSnapshot, syncAccount } from "../app/account/sync.mjs";

test("sync compares PostgreSQL JSONB snapshots independently of object key order", () => {
  const snapshot = accountSnapshot(createUserState());
  const reverseKeys = (value) => Array.isArray(value) ? value.map(reverseKeys) :
    value && typeof value === "object"
      ? Object.fromEntries(Object.entries(value).reverse().map(([key, child]) => [key, reverseKeys(child)]))
      : value;
  assert.equal(sameAccountSnapshot(snapshot, reverseKeys(snapshot)), true);
  assert.equal(sameAccountSnapshot(snapshot, { ...snapshot, locale: "different" }), false);
});
import { claimPassport, createUserState, placeAward, reprintStamp, toggleFavorite } from "../app/passport/model.mjs";
import { createUserStore, parseBackup } from "../app/passport/store.mjs";
import { handleAccount } from "../server/account.mjs";
import restrictedPages from "../server/restricted-pages.mjs";

test("restricted edge protects pages, static files, API and source when no password is set", async () => {
  let assets = 0;
  const ASSETS = { fetch: async (request) => {
    assets++;
    assert.equal(request.headers.has("Authorization"), false);
    assert.equal(request.headers.has("Cookie"), false);
    return new Response("private application");
  } };
  const password = "a".repeat(36);
  for (const pathname of ["/", "/app/boot.mjs", "/offline-worker.js", "/api/account/status", "/_worker.js"]) {
    const request = new Request("https://foodpassport.net" + pathname);
    assert.equal((await restrictedPages.fetch(request, { ASSETS })).status, 503);
    const denied = await restrictedPages.fetch(request, { ASSETS, RESTRICTED_SITE_PASSWORD: password });
    assert.equal(denied.status, 401);
    assert.match(denied.headers.get("X-Robots-Tag"), /noindex/);
  }
  assert.equal(assets, 0);
  const correct = new Request("https://foodpassport.net/", { headers: {
    Authorization: "Basic " + btoa("foodpassport:" + password), Cookie: "private=value"
  } });
  const accepted = await restrictedPages.fetch(correct, { ASSETS, RESTRICTED_SITE_PASSWORD: password });
  assert.equal(await accepted.text(), "private application");
  assert.equal(accepted.headers.get("X-Robots-Tag"), "noindex, nofollow, noarchive");
  assert.equal(assets, 1);
});

const stamp = "journey:begins";
const at = "2026-12-08T03:00:00Z";
function book(device = "first") {
  return claimPassport(createUserState(), { continentId: "europe", now: at, idFactory: (kind) => `${kind}-${device}` });
}
function stamped(device) {
  const state = book(device);
  return placeAward(state, { awardId: stamp, pageIndex: 0, x: .2, y: .4 }, { now: at, idFactory: () => `p-${device}` }).state;
}

test("guest migration rejects conflicting stamp positions and preserves both originals", async () => {
  const guest = accountSnapshot(stamped("guest"));
  const remote = accountSnapshot(stamped("cloud"));
  remote.placements[0].x = .8;
  assert.throws(() => mergeGuestIntoAccount(guest, remote), /guest_merge_conflict/);
  let written = false;
  await assert.rejects(syncAccount(async () => ({ snapshot: remote, revision: 1 }),
    async () => { written = true; }, createUserState(), accountSnapshot(createUserState()), { guest }), /guest_merge_conflict/);
  assert.equal(written, false);
  assert.equal(guest.placements[0].x, .2);
  assert.equal(remote.placements[0].x, .8);
});
function reprintRequest(state, id) {
  return { placementId: state.placements[0].id, volumeId: state.volumes[0].id, pageIndex: 2, x: .63, y: .54, reprintId: id };
}

test("one reprint preserves stable identifiers, old inputs, and retry identity", async () => {
  const initial = stamped("first");
  const request = reprintRequest(initial, "request-1");
  assert.equal(reprintStamp(initial, { ...request, volumeId: "another-book" }).placed, false);
  assert.equal(reprintStamp(initial, { ...request, x: NaN }).placed, false);
  assert.equal(initial.placements[0].x, .2);
  const values = new Map();
  const localStorage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) };
  const store = createUserStore({ indexedDB: null, localStorage });
  await store.saveState(initial);
  const result = await store.commitReprint(request);
  assert.equal(result.placed, true);
  assert.equal(result.placement.id, initial.placements[0].id);
  assert.equal(result.placement.pageId, result.state.volumes[0].pageIds[2]);
  assert.deepEqual(result.state.awards, initial.awards);
  assert.deepEqual(result.state.visits, initial.visits);
  assert.equal((await store.commitReprint({ ...request, x: .9 })).placement.x, .63);
  assert.equal((await store.commitReprint({ ...request, reprintId: "another-request" })).placed, false);
  await assert.rejects(store.saveState(initial), /stamp_reprint_conflict/);
  assert.equal(parseBackup(await store.exportJson()).data.placements[0].reprintId, "request-1");
});

test("a delayed second device cannot revive a spent stamp or a deleted favorite", async () => {
  const base = accountSnapshot(toggleFavorite(stamped("first"), "venue", { now: at }));
  const left = reprintStamp(base, reprintRequest(base, "first-operation"), { now: at }).state;
  const right = reprintStamp(base, { ...reprintRequest(base, "second-operation"), x: .7 }, { now: at }).state;
  let remote = reconcileAccount(base, toggleFavorite(left, "venue"), base), revision = 2;
  const result = await syncAccount(async () => ({ snapshot: remote, revision }), async ({ snapshot, expectedRevision }) => {
    if (expectedRevision !== revision) return { conflict: true, revision };
    remote = snapshot;
    return { conflict: false, revision: ++revision };
  }, right, base);
  assert.deepEqual(result.state.favorites, []);
  assert.equal(result.state.placements[0].reprintId, "first-operation");
  assert.equal(result.state.placements[0].x, .63);
  assert.deepEqual(reconcileAccount(accountSnapshot(createUserState()), base, remote).favorites, []);
});

test("account sync retries a concurrent revision and keeps photos on the originating device", async () => {
  const base = accountSnapshot(stamped("first"));
  const local = { ...base, visits: [{ id: "visit", restaurantId: "venue", visitedOn: "2026-12-08", note: "A note", photoData: "data:image/png;base64,AA" }] };
  assert.ok(!JSON.stringify(accountSnapshot(local)).includes("data:image"));
  let expected = 1, writes = 0;
  const result = await syncAccount(async () => ({ snapshot: base, revision: expected }), async (payload) => {
    assert.equal(payload.expectedRevision, expected);
    assert.ok(!("photoData" in payload.snapshot.visits[0]));
    if (++writes === 1) { expected++; return { conflict: true }; }
    return { conflict: false };
  }, local, base);
  assert.equal(writes, 2);
  assert.equal(result.state.visits[0].photoData, local.visits[0].photoData);
  assert.ok(!attachLocalPhotos(result.baseline).visits[0].photoData);
  const anotherBook = accountSnapshot(stamped("second"));
  const merged = reconcileAccount(accountSnapshot(createUserState()), anotherBook, base);
  assert.equal(merged.volumes.length, 1);
  assert.equal(merged.placements.length, 1);
  assert.equal(merged.placements[0].id, base.placements[0].id);
});

const url = "https://pilot.example.invalid";
const supa = "https://test-supabase.example.invalid";
const member = "alice@example.invalid";
const memberId = "aaaa0000-0000-0000-0000-000000000001";
const env = { ACCOUNT_ENABLED: "true", ACCOUNT_RATE_SECRET: "isolated-test-key-never-deployed-1234",
  ACCOUNT_PILOT_EMAILS: member, SUPABASE_URL: supa, SUPABASE_PUBLISHABLE_KEY: "test-publishable",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-only" };

function post(name, value, cookie = "", origin = url) {
  return new Request(`${url}/api/account/${name}`, { method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin, Cookie: cookie, "CF-Connecting-IP": "192.0.2.8" },
    body: JSON.stringify(value) });
}

test("disabled and cross-origin pilot paths never reach a mail or account provider", async () => {
  let calls = 0;
  const fetcher = async () => { calls++; throw new Error("unexpected"); };
  assert.equal((await handleAccount(post("otp", { email: member }), {}, "otp", fetcher)).status, 503);
  assert.equal((await handleAccount(post("otp", { email: member }, "", "https://other.example.invalid"), env, "otp", fetcher)).status, 403);
  assert.equal(calls, 0);
});

test("OTP proxy accepts only the pilot, handles expiry and replay, and supplies HttpOnly sessions", async () => {
  const paths = [];
  let code = "123456";
  const fetcher = async (target, options) => {
    const path = new URL(target).pathname;
    const input = options.body && JSON.parse(options.body);
    paths.push(path);
    if (path.endsWith("fp_account_take_limit")) {
      assert.ok(input.p_keys.every((key) => /^[a-z_]+:[0-9a-f]{64}$/.test(key)));
      assert.equal(JSON.stringify(input).includes(member), false);
      return Response.json(true);
    }
    if (path.endsWith("/otp")) { assert.equal(input.email, member); return Response.json({}); }
    if (path.endsWith("/verify")) {
      if (input.token !== code) return Response.json({ reason: "expired" }, { status: 403 });
      code = null;
      return Response.json({ access_token: "provider-access", refresh_token: "provider-refresh", user: { id: memberId } });
    }
    throw new Error("unexpected");
  };
  const outside = await handleAccount(post("otp", { email: "outside@example.invalid" }), env, "otp", fetcher);
  const inside = await handleAccount(post("otp", { email: member }), env, "otp", fetcher);
  assert.deepEqual(await outside.json(), await inside.json());
  assert.equal(paths.filter((path) => path.endsWith("/otp")).length, 1);
  assert.equal((await handleAccount(post("verify", { email: member, code: "999999" }), env, "verify", fetcher)).status, 400);
  const success = await handleAccount(post("verify", { email: member, code: "123456" }), env, "verify", fetcher);
  assert.deepEqual(await success.json(), { authenticated: true });
  for (const cookie of success.headers.getSetCookie()) assert.match(cookie, /Path=\/; Secure; HttpOnly; SameSite=Strict/);
  assert.equal((await handleAccount(post("verify", { email: member, code: "123456" }), env, "verify", fetcher)).status, 400);
});

test("protected account writes use the authenticated JWT, reject photos in projection, and delete only the verified actor", async () => {
  const calls = [];
  const fetcher = async (target, options) => {
    const path = new URL(target).pathname;
    const input = options.body && JSON.parse(options.body);
    calls.push([path, options.method, options.headers, input]);
    if (path.endsWith("/user")) return Response.json({ id: memberId, email: member });
    if (path.endsWith("/fp_account_write")) return Response.json({ conflict: false, revision: 2 });
    if (path.endsWith("/fp_account_take_limit")) return Response.json(true);
    if (path.endsWith("/verify")) return Response.json({ access_token: "fresh", refresh_token: "next", user: { id: memberId } });
    if (path.includes("/admin/users/")) return Response.json({});
    throw new Error("unexpected upstream");
  };
  const snapshot = { ...stamped("first"), visits: [{ id: "v1", restaurantId: "venue", photoData: "data:image/png;base64,AA" }] };
  const cookie = "__Host-fp-access=actor-token";
  const saved = await handleAccount(post("state", { expectedRevision: 1, snapshot, user_id: "someone else" }, cookie), env, "state", fetcher);
  assert.equal(saved.status, 200);
  const [, , headers, body] = calls.find(([path]) => path.endsWith("fp_account_write"));
  assert.equal(headers.Authorization, "Bearer actor-token");
  assert.ok(!("photoData" in body.p_snapshot.visits[0]));
  assert.ok(!("user_id" in body));
  assert.equal((await handleAccount(post("state", { expectedRevision: 1, snapshot }), env, "state", fetcher)).status, 401);
  assert.equal((await handleAccount(post("delete", { code: "123456", user_id: "someone else" }, cookie), env, "delete", fetcher)).status, 200);
  assert.equal(calls.find(([path]) => path.includes("/admin/users/"))[0], `/auth/v1/admin/users/${memberId}`);
});
