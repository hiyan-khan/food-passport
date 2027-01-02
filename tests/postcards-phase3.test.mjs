import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BRAND_OVERLAY_ASSET, POSTCARD_MODES } from "../app/postcards/contract.mjs";
import {
  createPostcardHandler, createPostcardStore, createMemoryObjectStore, handlePostcards,
  createMemoryPostcardRepository, sanitizePostcardJobInput
} from "../server/postcards.mjs";
import {
  createSupabasePostcardRepository, createSupabaseObjectStore, createRuntimeConfigProvider,
  purgeUserPostcardObjects
} from "../server/postcards/persistence.mjs";
import {
  createPostcardAdminService, normalizeAdminConfig, emptyPostcardAdminOverview
} from "../server/postcards/admin.mjs";
import { createConsole, emptyState } from "../console/server.mjs";

const brandSvg = await readFile(new URL(`../${BRAND_OVERLAY_ASSET}`, import.meta.url), "utf8");
const ORIGIN = "https://test.culipassia.test";
const DATA_URL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X0nL6QAAAABJRU5ErkJggg==";
const SUPABASE = "https://ntlovpzuiurbhfnxgbql.supabase.co";

function req(method, path, body, { origin = ORIGIN, headers = {} } = {}) {
  const h = { ...headers };
  if (origin) h.Origin = origin;
  if (body !== undefined && method !== "GET" && method !== "DELETE") h["Content-Type"] = "application/json";
  return new Request(ORIGIN + path, { method, headers: h, body: body === undefined ? undefined : (typeof body === "string" ? body : JSON.stringify(body)) });
}
function userHandler(overrides = {}) {
  const store = overrides.store || createPostcardStore();
  let id = 0;
  let clock = overrides.start ?? Date.parse("2027-01-03T10:00:00Z");
  const handler = createPostcardHandler({
    env: {}, authenticate: async () => ({ id: "user-1", email: "member@example.invalid", uid: "10001" }),
    brandSvg, store, now: () => clock, randomUUID: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    ...overrides
  });
  return { handler, store, advance: (ms) => { clock += ms; }, now: () => clock };
}
const IMAGE_BODY = {
  checkin_id: "chk_phase3_img", style_id: "warm_watercolor", mode: "IMAGE_ONLY",
  images: [{ role: "food", url: DATA_URL, order: 1 }], user_text_raw: ""
};

test("Admin runtime config overrides reach the postcard handler and fail closed when AI is disabled", async () => {
  let override = { aiEnabled: true, provider: "gemini", model: "gemini-nano-banana-2.1", resolution: "1K", dailyLimit: 1, maxConcurrent: 1, totalBudgetJpy: 100, fxUsdJpy: 150 };
  const { handler } = userHandler({ config: async () => override, env: { POSTCARDS_DAILY_LIMIT: "10" } });
  const first = await handler(req("POST", "/api/v1/postcards/generate", { checkin_id: "chk_cfg_1", style_id: "illustrated_travel_journal", user_text_raw: "first" }));
  assert.equal(first.status, 200);
  const listed = await (await handler(req("GET", "/api/v1/postcards"))).json();
  assert.equal(listed.daily_limit, 1, "admin daily limit override wins over env/default");
  assert.equal(listed.config.daily_limit, 1);
  const limited = await handler(req("POST", "/api/v1/postcards/generate", { checkin_id: "chk_cfg_2", style_id: "illustrated_travel_journal", user_text_raw: "second" }));
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).error, "daily_limit_reached");

  // ai_enabled=false must fail closed before any provider request is attempted.
  let providerCalls = 0;
  override = { ...override, aiEnabled: false, dailyLimit: 10 };
  const disabledHandler = createPostcardHandler({
    env: { POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "secret-gemini", POSTCARDS_TOTAL_BUDGET_JPY: "100" },
    fetchImpl: async () => { providerCalls += 1; return Response.json({}); },
    brandSvg, authenticate: async () => ({ id: "user-1" }), config: async () => override,
    randomUUID: () => "00000000-0000-4000-8000-0000000000c1"
  });
  const blocked = await disabledHandler(req("POST", "/api/v1/postcards/generate", { ...IMAGE_BODY, checkin_id: "chk_cfg_img" }));
  assert.equal(blocked.status, 422);
  const blockedJob = await blocked.json();
  assert.equal(blockedJob.status, "FAILED");
  assert.equal(blockedJob.error, "provider_unavailable");
  assert.equal(providerCalls, 0, "AI switch off never calls the provider");
  const disabledList = await (await disabledHandler(req("GET", "/api/v1/postcards"))).json();
  assert.equal(disabledList.config.ai_enabled, false);
  assert.equal(disabledList.budget_spent_jpy, 0, "failed-closed job reserves no budget");
});

test("Phase 3 durable jobs survive isolate hand-off and reconnect without duplicate generation", async () => {
  const store = createPostcardStore();
  const objects = createMemoryObjectStore();
  const calls = [];
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const generateImage = async () => {
    calls.push(1);
    await gate;
    return { dataUrl: DATA_URL, mimeType: "image/png", base64: DATA_URL.split(",")[1], model: "gemini-nano-banana-2.1", usage: { promptTokenCount: 10 } };
  };
  const start = Date.parse("2027-01-02T14:00:00Z");
  const repoA = createMemoryPostcardRepository(store, { now: () => start + 1 });
  const repoB = createMemoryPostcardRepository(store, { now: () => start + 2 });
  const pending = [];
  const handlerA = userHandler({ store, repository: repoA, objectStore: objects, generateImage, start });
  const handlerB = userHandler({ store, repository: repoB, objectStore: objects, start });
  const ctx = { waitUntil: (promise) => { pending.push(promise); } };
  const body = { ...IMAGE_BODY, client_request_id: "req-reconnect-0001" };
  const started = await handlerA.handler(req("POST", "/api/v1/postcards/generate", body), ctx);
  assert.equal(started.status, 202);
  const pendingJob = await started.json();
  assert.equal(pendingJob.status, "PENDING");
  assert.equal(pending.length, 1);

  // A retry with the same idempotency key reuses the in-flight job.
  const replay = await userHandler({ store, repository: repoB, objectStore: objects, generateImage, start }).handler(req("POST", "/api/v1/postcards/generate", body), ctx);
  assert.equal(replay.status, 202);
  assert.equal((await replay.json()).job_id, pendingJob.job_id);
  assert.equal(calls.length, 1);

  // Polling from a fresh handler instance sees the persisted pending job.
  const seenFromB = await (await handlerB.handler(req("GET", `/api/v1/postcards/${pendingJob.job_id}`))).json();
  assert.ok(["PENDING", "PROCESSING"].includes(seenFromB.status));
  const listB = await (await handlerB.handler(req("GET", "/api/v1/postcards?checkin_id=chk_phase3_img"))).json();
  assert.equal(listB.jobs.length, 1);

  release();
  await pending[0];
  const done = await (await handlerB.handler(req("GET", `/api/v1/postcards/${pendingJob.job_id}`))).json();
  assert.equal(done.status, "SUCCEEDED");
  assert.equal(done.result.width, 1080);
  assert.equal(calls.length, 1, "no duplicate provider call after reconnect");
  // Force serving from private object storage rather than the in-memory SVG.
  store.jobs.get(pendingJob.job_id).svg = "";
  const image = await handlerB.handler(req("GET", `/api/v1/postcards/${pendingJob.job_id}/image`));
  assert.equal(image.status, 200);
  assert.match(await image.text(), /postcard-brand-overlay/);
  const stored = await objects.get(`users/user-1/postcards/${pendingJob.job_id}.svg`);
  assert.ok(stored && stored.size > 1000);
});

test("Phase 3 server-side quota, concurrency, budget and stale-job controls fail closed", async () => {
  // Daily quota.
  let calls = 0;
  const generateImage = async () => { calls += 1; return { dataUrl: DATA_URL, model: "mock" }; };
  const quota = userHandler({ dailyLimit: 2, generateImage });
  assert.equal((await quota.handler(req("POST", "/api/v1/postcards/generate", { checkin_id: "chk_q1", style_id: "warm_watercolor", user_text_raw: "one" }))).status, 200);
  assert.equal((await quota.handler(req("POST", "/api/v1/postcards/generate", { checkin_id: "chk_q2", style_id: "warm_watercolor", user_text_raw: "two" }))).status, 200);
  const limited = await quota.handler(req("POST", "/api/v1/postcards/generate", { checkin_id: "chk_q3", style_id: "warm_watercolor", user_text_raw: "three" }));
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), { error: "daily_limit_reached" });
  assert.equal(calls, 0);

  // Concurrency: one active paid image job blocks a second job for the same user.
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const concurrencyCalls = [];
  const slowGenerate = async () => { concurrencyCalls.push(1); await gate; return { dataUrl: DATA_URL, model: "mock" }; };
  const concurrency = userHandler({ generateImage: slowGenerate });
  const pending = [];
  const ctx = { waitUntil: (promise) => { pending.push(promise); } };
  const first = await concurrency.handler(req("POST", "/api/v1/postcards/generate", IMAGE_BODY), ctx);
  assert.equal(first.status, 202);
  const second = await concurrency.handler(req("POST", "/api/v1/postcards/generate", { ...IMAGE_BODY, checkin_id: "chk_phase3_img_2" }));
  assert.equal(second.status, 429);
  assert.deepEqual(await second.json(), { error: "concurrency_limit_reached" });
  assert.equal(concurrencyCalls.length, 1);
  release();
  await Promise.all(pending);
  const third = await concurrency.handler(req("POST", "/api/v1/postcards/generate", { ...IMAGE_BODY, checkin_id: "chk_phase3_img_3" }));
  assert.equal(third.status, 200);

  // Budget guard: no provider request is made when the budget would be exceeded.
  const env = { POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "gem-key", POSTCARDS_TOTAL_BUDGET_JPY: "10", POSTCARDS_FX_USD_JPY: "150" };
  const providerCalls = [];
  const budgetHandler = createPostcardHandler({
    env, brandSvg, store: createPostcardStore(), authenticate: async () => ({ id: "user-budget" }),
    fetchImpl: async (url) => { providerCalls.push(String(url)); return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "AAAA" } }] } }] }); },
    randomUUID: (() => { let n = 0; return () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`; })()
  });
  assert.equal((await budgetHandler(req("POST", "/api/v1/postcards/generate", IMAGE_BODY))).status, 200);
  const blocked = await budgetHandler(req("POST", "/api/v1/postcards/generate", { ...IMAGE_BODY, checkin_id: "chk_phase3_budget2" }));
  assert.equal(blocked.status, 402);
  assert.deepEqual(await blocked.json(), { error: "budget_exhausted" });
  assert.equal(providerCalls.length, 1);

  // A stale PROCESSING job is failed as provider_timeout instead of retrying automatically.
  const stale = userHandler({ staleJobMs: 1000 });
  const generated = await stale.handler(req("POST", "/api/v1/postcards/generate", { checkin_id: "chk_stale", style_id: "warm_watercolor", user_text_raw: "stale" }));
  const job = await generated.json();
  const stored = stale.store.jobs.get(job.job_id);
  stored.status = "PROCESSING";
  stored.updatedAt = new Date(stale.now()).toISOString();
  stale.advance(5000);
  const reaped = await (await stale.handler(req("GET", `/api/v1/postcards/${job.job_id}`))).json();
  assert.equal(reaped.status, "FAILED");
  assert.equal(reaped.error, "provider_timeout");
});

test("Phase 3 cloud favorites sync across devices, delete removes private object, and ownership is enforced", async () => {
  const store = createPostcardStore();
  const objects = createMemoryObjectStore();
  const repo = createMemoryPostcardRepository(store);
  const h1 = userHandler({ store, repository: repo, objectStore: objects });
  const generated = await h1.handler(req("POST", "/api/v1/postcards/generate", {
    checkin_id: "chk_fav", style_id: "vintage_engraving", user_text_raw: "Saved supper 東京 🍜"
  }));
  assert.equal(generated.status, 200);
  const job = await generated.json();
  const storedKey = `users/user-1/postcards/${job.job_id}.svg`;
  assert.equal(objects.has(storedKey), true);

  const fav = await h1.handler(req("POST", `/api/v1/postcards/${job.job_id}/favorite`, {
    visit_id: "chk_fav", restaurant_id: "rest-1", style_id: "vintage_engraving", mode: POSTCARD_MODES.TEXT_ONLY, generation: 0
  }));
  assert.equal(fav.status, 200);
  const favorite = (await fav.json()).favorite;
  assert.equal(favorite.job_id, job.job_id);
  assert.equal(favorite.image_url, `/api/v1/postcards/${job.job_id}/image`);

  // Another device / isolate sees the same favorite and image.
  const h2 = userHandler({ store, repository: createMemoryPostcardRepository(store), objectStore: objects });
  const list = await (await h2.handler(req("GET", "/api/v1/postcards/favorites"))).json();
  assert.equal(list.cloud_sync, false);
  assert.equal(list.favorites.length, 1);
  assert.equal(list.favorites[0].visit_id, "chk_fav");
  const img = await h2.handler(req("GET", `/api/v1/postcards/${job.job_id}/image`));
  assert.equal(img.status, 200);
  assert.match(await img.text(), /Saved supper 東京 🍜/);

  // Another user cannot read, favorite or delete.
  const other = createPostcardHandler({
    env: {}, brandSvg, store, authenticate: async () => ({ id: "user-2" }),
    objectStore: objects, repository: createMemoryPostcardRepository(store)
  });
  assert.equal((await other(req("GET", `/api/v1/postcards/${job.job_id}`))).status, 404);
  assert.equal((await other(req("POST", `/api/v1/postcards/${job.job_id}/favorite`, { visit_id: "chk_fav" }))).status, 404);
  assert.equal((await other(req("DELETE", `/api/v1/postcards/${job.job_id}`))).status, 404);

  const deleted = await h2.handler(req("DELETE", `/api/v1/postcards/${job.job_id}`));
  assert.equal(deleted.status, 200);
  const result = await deleted.json();
  assert.equal(result.deleted, true);
  assert.equal(result.storage_deleted, true);
  assert.equal(result.favorite_deleted, true);
  assert.equal(objects.has(storedKey), false);
  assert.equal((await h2.handler(req("GET", `/api/v1/postcards/${job.job_id}`))).status, 404);
  assert.equal((await (await h2.handler(req("GET", "/api/v1/postcards/favorites"))).json()).favorites.length, 0);
  // Job record still exists as a content-free tombstone for conservative budget accounting.
  const tombstone = store.jobs.get(job.job_id);
  assert.ok(tombstone.deletedAt);
  assert.equal(tombstone.svg, "");
  assert.equal(tombstone.result, null);
  assert.equal(JSON.stringify(tombstone.input).includes("Saved supper"), false);
});

test("Phase 3 photo privacy: transient processing, consent gate, protected test allowlists and public Demo block", async () => {
  const sanitized = sanitizePostcardJobInput({ ...IMAGE_BODY, photo_processing_consent: true, consent_version: "2027-01-03" });
  assert.equal(Object.hasOwn(sanitized, "images"), false);
  assert.equal(JSON.stringify(sanitized).includes("data:image"), false);
  assert.equal(sanitized.reference_image_count, 1);

  let calls = 0;
  const generateImage = async () => { calls += 1; return { dataUrl: DATA_URL, model: "mock" }; };
  const env = {
    POSTCARDS_PROTECTED_TEST_ENABLED: "true", POSTCARDS_REQUIRE_PHOTO_CONSENT: "true",
    POSTCARDS_ALLOWED_HOSTS: "test.culipassia.test",
    POSTCARDS_TEST_ALLOWED_EMAILS: "member@example.invalid"
  };
  const handler = createPostcardHandler({
    env, brandSvg, store: createPostcardStore(), generateImage,
    authenticate: async () => ({ id: "user-1", email: "member@example.invalid", uid: "10001" })
  });
  const noConsent = await handler(req("POST", "/api/v1/postcards/generate", IMAGE_BODY));
  assert.equal(noConsent.status, 400);
  assert.deepEqual(await noConsent.json(), { error: "photo_consent_required" });
  assert.equal(calls, 0);
  const allowed = await handler(req("POST", "/api/v1/postcards/generate", { ...IMAGE_BODY, photo_processing_consent: true }));
  assert.equal(allowed.status, 200);
  assert.equal(calls, 1);

  const unauthorized = createPostcardHandler({
    env, brandSvg, store: createPostcardStore(), generateImage,
    authenticate: async () => ({ id: "user-2", email: "stranger@example.invalid", uid: "20002" })
  });
  const denied = await unauthorized(req("POST", "/api/v1/postcards/generate", { ...IMAGE_BODY, photo_processing_consent: true }));
  assert.equal(denied.status, 403);
  assert.deepEqual(await denied.json(), { error: "image_generation_restricted" });
  assert.equal(calls, 1, "restricted account never reaches the provider");

  const wrongHost = await handler(req("POST", "/api/v1/postcards/generate", { ...IMAGE_BODY, photo_processing_consent: true }, { origin: "https://public.example.test" }));
  assert.equal(wrongHost.status, 403);

  const noAllowlist = createPostcardHandler({
    env: { POSTCARDS_PROTECTED_TEST_ENABLED: "true", POSTCARDS_ALLOWED_HOSTS: "test.culipassia.test" },
    brandSvg, store: createPostcardStore(), generateImage,
    authenticate: async () => ({ id: "user-1", email: "member@example.invalid" })
  });
  const unconfigured = await noAllowlist(req("POST", "/api/v1/postcards/generate", { ...IMAGE_BODY, photo_processing_consent: true }));
  assert.equal(unconfigured.status, 503);

  const demoRequest = new Request("https://food-passport-demo-preview.pages.dev/api/v1/postcards/generate", {
    method: "POST", headers: { Origin: "https://food-passport-demo-preview.pages.dev", "Content-Type": "application/json" },
    body: JSON.stringify({ ...IMAGE_BODY, photo_processing_consent: true })
  });
  const demoHandler = createPostcardHandler({
    env: { POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "must-not-be-used" },
    brandSvg, store: createPostcardStore(), authenticate: async () => ({ id: "anon-demo" }),
    fetchImpl: async () => { throw new Error("must not call provider from public demo"); }
  });
  const blocked = await demoHandler(demoRequest);
  assert.equal(blocked.status, 403);
  assert.deepEqual(await blocked.json(), { error: "postcards_api_disabled" });
});

test("Phase 3 Supabase repository/private storage adapter maps RPCs, sanitizes photos and serves private objects", async () => {
  const env = {
    POSTCARDS_CLOUD_STORAGE_ENABLED: "true", SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test_only",
    POSTCARDS_STORAGE_BUCKET: "culipassia-postcards-private",
    POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "gem-secret", POSTCARDS_TOTAL_BUDGET_JPY: "100",
    POSTCARDS_DAILY_LIMIT: "5", POSTCARDS_FX_USD_JPY: "150"
  };
  const rows = new Map();
  const favorites = new Map();
  const storage = new Map();
  const seen = [];
  const fetchImpl = async (url, init = {}) => {
    const textUrl = String(url);
    seen.push({ url: textUrl, method: init.method || "GET", headers: init.headers || {}, body: init.body });
    assert.equal(textUrl.includes("sb_secret_test_only"), false, "service key is never placed in a URL");
    if (textUrl.includes("/rest/v1/rpc/")) {
      assert.equal(init.headers.apikey, "sb_secret_test_only");
      const name = textUrl.split("/").at(-1);
      const body = JSON.parse(init.body || "{}");
      if (name === "fp_postcard_reserve_job") {
        assert.equal(body.p_job.request_json.images, undefined);
        assert.equal(JSON.stringify(body.p_job).includes("data:image"), false);
        const row = {
          job_id: body.p_job.job_id, user_id: body.p_user_id, checkin_id: body.p_job.checkin_id, style_id: body.p_job.style_id,
          mode: body.p_job.mode, status: "PENDING", provider: body.p_job.provider, model: body.p_job.model, resolution: body.p_job.resolution,
          cost_estimate_jpy: body.p_job.cost_estimate_jpy, cost_estimate_usd: body.p_job.cost_estimate_usd,
          request_json: body.p_job.request_json, result_json: {}, attempts: 0, created_at: "2027-01-03T10:00:00Z", updated_at: "2027-01-03T10:00:00Z",
          deleted_at: null, client_request_id: body.p_job.client_request_id
        };
        rows.set(row.job_id, row);
        return Response.json({ ok: true, existing: false, job: row, quota_used: 1, quota_remaining: 4, budget_spent: body.p_job.cost_estimate_jpy, budget_remaining: 94.21 });
      }
      if (name === "fp_postcard_update_job") {
        const row = rows.get(body.p_job_id);
        const patch = body.p_patch || {};
        if (patch.status) row.status = patch.status;
        if (patch.provider_model !== undefined) row.provider_model = patch.provider_model;
        if (patch.result_json !== undefined) row.result_json = patch.result_json;
        if (patch.usage_json !== undefined) row.usage_json = patch.usage_json;
        if (patch.error_code !== undefined) row.error_code = patch.error_code;
        if (patch.svg_object_key !== undefined) row.svg_object_key = patch.svg_object_key;
        if (patch.duration_ms !== undefined) row.duration_ms = patch.duration_ms;
        if (patch.attempts !== undefined) row.attempts = patch.attempts;
        row.updated_at = "2027-01-03T10:00:01Z";
        return Response.json(row);
      }
      if (name === "fp_postcard_get_job") return Response.json(rows.get(body.p_job_id) || null);
      if (name === "fp_postcard_list_jobs") return Response.json([...rows.values()].filter((r) => r.user_id === body.p_user_id));
      if (name === "fp_postcard_list_favorites") return Response.json([...favorites.values()]);
      if (name === "fp_postcard_set_favorite") {
        if (!body.p_favorite) { const old = favorites.get(body.p_visit_id); favorites.delete(body.p_visit_id); return Response.json({ favorite: old || null }); }
        const row = { user_id: body.p_user_id, visit_id: body.p_visit_id, job_id: body.p_job_id, restaurant_id: body.p_restaurant_id, style_id: body.p_style_id, mode: body.p_mode, generation: body.p_generation, metadata: body.p_metadata, created_at: "2027-01-03T10:00:02Z", updated_at: "2027-01-03T10:00:02Z" };
        favorites.set(body.p_visit_id, row);
        return Response.json({ favorite: row });
      }
      if (name === "fp_postcard_user_usage") return Response.json({ used_today: rows.size, active_jobs: [...rows.values()].filter((r) => ["PENDING", "PROCESSING"].includes(r.status)).length, budget_spent_jpy: [...rows.values()].reduce((sum, r) => sum + Number(r.cost_estimate_jpy || 0), 0) });
      if (name === "fp_postcard_delete_job") {
        const row = rows.get(body.p_job_id);
        const keys = [row.svg_object_key, row.raw_object_key].filter(Boolean);
        row.deleted_at = "2027-01-03T10:00:03Z"; row.svg_object_key = null; row.result_json = {}; row.request_json = {};
        favorites.delete("visit-cloud");
        return Response.json({ deleted: true, object_keys: keys, favorite_deleted: true, job: row });
      }
      throw new Error("unexpected RPC " + name);
    }
    if (textUrl.includes("/storage/v1/object/")) {
      const key = textUrl.split("/storage/v1/object/culipassia-postcards-private/")[1];
      if (init.method === "POST") { storage.set(key, { body: Buffer.from(init.body), type: init.headers["Content-Type"] }); return Response.json({ Key: key }); }
      if (init.method === "GET") { const item = storage.get(key); return item ? new Response(item.body, { status: 200, headers: { "Content-Type": item.type } }) : new Response(null, { status: 404 }); }
      if (init.method === "DELETE") { for (const prefix of JSON.parse(init.body).prefixes) storage.delete(prefix); return Response.json([]); }
    }
    if (textUrl.includes("generativelanguage.googleapis.com")) {
      return Response.json({
        candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "AAAA" } }] } }],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, totalTokenCount: 120 }
      });
    }
    throw new Error("unexpected fetch " + textUrl);
  };
  const repository = createSupabasePostcardRepository({ env, fetchImpl });
  const objectStore = createSupabaseObjectStore({ env, fetchImpl });
  const handler = createPostcardHandler({
    env, fetchImpl, brandSvg, repository, objectStore,
    authenticate: async () => ({ id: "user-cloud", email: "cloud@example.invalid" }),
    configOverrides: async () => ({ aiEnabled: true, provider: "gemini", model: "gemini-nano-banana-2.1", resolution: "1K", dailyLimit: 5, maxConcurrent: 1, totalBudgetJpy: 100, fxUsdJpy: 150 }),
    randomUUID: () => "00000000-0000-4000-8000-000000000abc"
  });
  const generated = await handler(req("POST", "/api/v1/postcards/generate", { ...IMAGE_BODY, checkin_id: "chk_cloud", photo_processing_consent: true }));
  assert.equal(generated.status, 200);
  const job = await generated.json();
  assert.equal(job.status, "SUCCEEDED");
  assert.equal(job.provider_model, "gemini-nano-banana-2.1");
  assert.ok(Number.isInteger(job.duration_ms) && job.duration_ms >= 0);
  assert.equal(storage.size, 1);
  const [objectKey] = [...storage.keys()];
  assert.match(objectKey, /^users\/user-cloud\/postcards\/pc_[a-z0-9]+\.svg$/);

  const favorite = await handler(req("POST", `/api/v1/postcards/${job.job_id}/favorite`, {
    visit_id: "visit-cloud", restaurant_id: "rest-cloud", style_id: "warm_watercolor", mode: POSTCARD_MODES.IMAGE_ONLY, generation: 0
  }));
  assert.equal(favorite.status, 200);
  const list = await (await handler(req("GET", "/api/v1/postcards"))).json();
  assert.equal(list.cloud_sync, true);
  assert.equal(list.favorites.length, 1);
  assert.equal(list.used_today, 1);
  const image = await handler(req("GET", `/api/v1/postcards/${job.job_id}/image`));
  assert.equal(image.status, 200);
  assert.match(await image.text(), /postcard-brand-overlay/);
  const deletion = await handler(req("DELETE", `/api/v1/postcards/${job.job_id}`));
  assert.equal(deletion.status, 200);
  assert.deepEqual(await deletion.json(), { deleted: true, job_id: job.job_id, storage_deleted: true, favorite_deleted: true });
  assert.equal(storage.size, 0);

  // Runtime config provider reads and fails closed when the config RPC fails.
  const provider = createRuntimeConfigProvider({ env, fetchImpl: async (url) => {
    if (String(url).endsWith("fp_postcard_admin_get_config")) return Response.json({ config: { ai_enabled: false, provider: "gemini" } });
    throw new Error("unexpected");
  } });
  assert.deepEqual(await provider(), { aiEnabled: false, provider: "gemini" });
  const failingProvider = createRuntimeConfigProvider({ env, fetchImpl: async () => new Response("{}", { status: 503 }) });
  assert.deepEqual(await failingProvider(), { aiEnabled: false });
});

test("Phase 3 admin service validates config, restricts candidate providers and sanitizes stats", async () => {
  const env = {
    SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: "sb_secret_admin_only", POSTCARDS_CLOUD_STORAGE_ENABLED: "true",
    POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "gem-secret", POSTCARDS_TOTAL_BUDGET_JPY: "100"
  };
  let storedConfig = { ai_enabled: true, provider: "gemini", model: "gemini-nano-banana-2.1", resolution: "1K", daily_limit: 5, max_concurrent: 1, total_budget_jpy: 100, fx_usd_jpy: 150 };
  const calls = [];
  const fetchImpl = async (url, init) => {
    const name = String(url).split("/").at(-1);
    const body = JSON.parse(init.body || "{}");
    calls.push({ name, body });
    if (name === "fp_postcard_admin_get_config") return Response.json({ config: storedConfig, updated_at: "2027-01-03T00:00:00Z", updated_by: "admin" });
    if (name === "fp_postcard_admin_set_config") { storedConfig = body.p_config; return Response.json({ config: storedConfig, updated_at: "2027-01-03T00:01:00Z", updated_by: body.p_actor }); }
    if (name === "fp_postcard_admin_stats") return Response.json({
      generated_at: "2027-01-03T00:02:00Z",
      totals: { jobs: 3, succeeded: 2, failed: 1, active: 0, success_rate: 0.6667, avg_duration_ms: 21000, total_estimated_cost_jpy: 11.58, today_estimated_cost_jpy: 5.79 },
      failures: [{ error_code: "provider_timeout", count: 1 }], daily: [], providers: [],
      users: [{ user_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", uid: "10001", nickname: "Tester", jobs: 3, succeeded: 2, failed: 1, today_used: 1, estimated_cost_jpy: 11.58, daily_limit_override: null, max_concurrent_override: null, daily_limit: 5, max_concurrent: 1 }],
      audit: []
    });
    if (name === "fp_postcard_admin_set_user_limit") return Response.json({ limit: { user_id: body.p_user_id, daily_limit: body.p_daily_limit, max_concurrent: body.p_max_concurrent } });
    throw new Error("unexpected " + name);
  };
  const admin = createPostcardAdminService({ env, fetchImpl, now: () => Date.parse("2027-01-03T00:03:00Z") });
  const overview = await admin.getOverview({ range: "month" });
  assert.equal(overview.available, true);
  assert.equal(overview.config.provider, "gemini");
  assert.equal(overview.effective.ready, true);
  assert.equal(overview.providers.find((p) => p.provider === "gemini").admin_enabled, true);
  assert.equal(overview.providers.find((p) => p.provider === "qwen").admin_enabled, false);
  assert.equal(JSON.stringify(overview).includes("gem-secret"), false, "admin projection never includes API keys");
  assert.equal(overview.stats.totals.jobs, 3);
  assert.equal(overview.stats.users[0].daily_limit, 5);

  const invalidProvider = normalizeAdminConfig({ provider: "qwen", model: "qwen-image-2.1-turbo" }, { env });
  assert.equal(invalidProvider.valid, false);
  assert.ok(invalidProvider.errors.includes("provider_not_enabled"));
  const valid = normalizeAdminConfig({ ai_enabled: false, daily_limit: 3, max_concurrent: 2, total_budget_jpy: 50 }, { env, current: storedConfig });
  assert.equal(valid.valid, true);
  assert.equal(valid.value.ai_enabled, false);
  assert.equal(valid.value.daily_limit, 3);
  assert.equal(valid.value.max_concurrent, 2);
  const updated = await admin.updateConfig(valid.value, "owner");
  assert.equal(updated.ok, true);
  assert.equal(updated.config.ai_enabled, false);
  assert.equal(updated.effective.ready, false);
  assert.ok(calls.some((c) => c.name === "fp_postcard_admin_set_config" && c.body.p_config.max_concurrent === 2 && c.body.p_actor === "owner"));
  const limit = await admin.setUserLimit({ user_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", daily_limit: 8, max_concurrent: 2 }, "owner");
  assert.equal(limit.ok, true);
  assert.deepEqual(limit.limit, { user_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", daily_limit: 8, max_concurrent: 2 });
  assert.equal((await admin.setUserLimit({ user_id: "bad", daily_limit: 8 }, "owner")).ok, false);
  assert.equal((await admin.setUserLimit({ user_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", daily_limit: 0 }, "owner")).ok, false);

  const disabled = createPostcardAdminService({ env: { POSTCARDS_CLOUD_STORAGE_ENABLED: "false" } });
  const disabledOverview = await disabled.getOverview();
  assert.equal(disabledOverview.available, false);
  const empty = emptyPostcardAdminOverview({ POSTCARDS_IMAGE_ENABLED: "false" });
  assert.equal(empty.available, false);
  await assert.rejects(() => disabled.updateConfig({}, "owner"), /postcard_store_unavailable/);
});

test("Phase 3 console exposes protected postcard admin routes and audit-worthy config endpoint", async () => {
  const env = { ADMIN_SECRET: "secret-".repeat(8), ADMIN_PASSWORD: "password-123" };
  const store = { version: 0, state: emptyState(), async read() { return { version: this.version, state: structuredClone(this.state) }; }, async write(version, state) { if (version !== this.version) return false; this.state = structuredClone(state); this.version += 1; return true; } };
  const fakeAdmin = {
    async getOverview({ range }) { return { available: true, range, config: { daily_limit: 5 }, stats: { available: true, totals: { jobs: 0 } } }; },
    async updateConfig(input, actor) { return { ok: true, config: { ...input }, updated_by: actor }; },
    async setUserLimit(input, actor) { return { ok: true, limit: { ...input, updated_by: actor } }; }
  };
  const handler = createConsole({ store, refs: { geography: {}, cuisines: {}, records: [] }, postcardAdmin: fakeAdmin, passwordRequired: true, isolatedInvites: true });
  const login = await handler(new Request("https://culipassia.com/api/login", {
    method: "POST", headers: { Origin: "https://culipassia.com", "Content-Type": "application/json" },
    body: JSON.stringify({ password: env.ADMIN_PASSWORD })
  }), env);
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const session = await handler(new Request("https://culipassia.com/api/session", { headers: { Cookie: cookie } }), env);
  assert.equal(session.status, 200);
  const { csrf } = await session.json();
  assert.equal((await handler(new Request("https://culipassia.com/api/postcards/overview?range=week", { headers: { Cookie: cookie } }), env)).status, 200);
  const denied = await handler(new Request("https://culipassia.com/api/postcards/config", {
    method: "POST", headers: { Origin: "https://culipassia.com", Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ daily_limit: 3 })
  }), env);
  assert.equal(denied.status, 403, "admin mutation requires CSRF");
  const saved = await handler(new Request("https://culipassia.com/api/postcards/config", {
    method: "POST", headers: { Origin: "https://culipassia.com", Cookie: cookie, "Content-Type": "application/json", "X-CSRF-Token": csrf },
    body: JSON.stringify({ daily_limit: 3 })
  }), env);
  assert.equal(saved.status, 200);
  const limit = await handler(new Request("https://culipassia.com/api/postcards/limits", {
    method: "POST", headers: { Origin: "https://culipassia.com", Cookie: cookie, "Content-Type": "application/json", "X-CSRF-Token": csrf },
    body: JSON.stringify({ user_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", daily_limit: 8 })
  }), env);
  assert.equal(limit.status, 200);
});

test("Phase 3 cloud entrypoint fails closed without Supabase config and account deletion purges private postcard objects", async () => {
  const missing = await handlePostcards(req("GET", "/api/v1/postcards"), { POSTCARDS_CLOUD_STORAGE_ENABLED: "true" });
  assert.equal(missing.status, 503);
  assert.deepEqual(await missing.json(), { error: "postcard_storage_unavailable" });
  const userId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const calls = [];
  const env = { POSTCARDS_CLOUD_STORAGE_ENABLED: "true", SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: "sb_secret_purge", POSTCARDS_STORAGE_BUCKET: "culipassia-postcards-private" };
  const purged = await purgeUserPostcardObjects(env, userId, async (url, init) => {
    calls.push({ url: String(url), method: init.method, body: init.body ? JSON.parse(init.body) : null });
    assert.equal(String(url).includes("sb_secret_purge"), false);
    if (String(url).includes("/storage/v1/object/list/")) return Response.json([{ name: "pc_1.svg" }, { name: "pc_2.svg" }]);
    if (String(url).includes("/storage/v1/object/")) return Response.json([]);
    throw new Error("unexpected");
  });
  assert.deepEqual(purged, { purged: 2 });
  assert.deepEqual(calls[0].body, { prefix: `users/${userId}/postcards`, limit: 1000, offset: 0 });
  assert.deepEqual(calls[1].body, { prefixes: [`users/${userId}/postcards/pc_1.svg`, `users/${userId}/postcards/pc_2.svg`] });
  assert.deepEqual(await purgeUserPostcardObjects({}, userId, async () => { throw new Error("must not fetch"); }), { purged: 0, skipped: true });
});

test("Phase 3 migration defines durable tables, private bucket and service-role-only RPCs without public grants", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20270103000000_postcard_phase3.sql", import.meta.url), "utf8");
  for (const name of ["fp_postcards.jobs", "fp_postcards.favorites", "fp_postcards.user_limits", "fp_postcards.service_config", "fp_postcards.audit",
    "culipassia-postcards-private", "fp_postcard_reserve_job", "fp_postcard_update_job", "fp_postcard_set_favorite",
    "fp_postcard_delete_job", "fp_postcard_admin_stats", "fp_postcard_admin_set_config", "fp_postcard_admin_set_user_limit"]) {
    assert.ok(sql.includes(name), `migration defines ${name}`);
  }
  assert.match(sql, /revoke all on all tables in schema fp_postcards from public, anon, authenticated/);
  assert.match(sql, /grant execute on function public\.fp_postcard_reserve_job[^;]+to service_role/);
  assert.equal(sql.includes("GRANT EXECUTE ON FUNCTION public.fp_postcard_admin_stats") && sql.includes("to anon"), false);
  assert.equal(/data:image|photo_base64|reference_image_bytes/.test(sql), false, "no raw photo storage columns");
});
