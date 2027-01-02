import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("Phase 3 SQL migration applies and RPCs enforce atomic reservation, favorites, limits and deletion", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon nologin; create role authenticated nologin; create role service_role nologin;
      create schema auth; create schema storage; create schema fp_account;
      create table auth.users (id uuid primary key, email text, created_at timestamptz default now());
      create table storage.buckets (id text primary key, name text, public boolean default false);
      create table fp_account.profiles (user_id uuid primary key references auth.users(id) on delete cascade, uid text, nickname text);
      insert into auth.users(id, email) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@example.invalid');
      insert into fp_account.profiles(user_id, uid, nickname) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '10001', 'Tester');
    `);
    await db.exec(await readFile(new URL("../supabase/migrations/20270103000000_postcard_phase3.sql", import.meta.url), "utf8"));
    const bucket = await db.query("select public from storage.buckets where id = 'culipassia-postcards-private'");
    assert.equal(bucket.rows[0].public, false);
    const user = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    const job = {
      job_id: "pc_sql_test1", checkin_id: "chk_sql1", style_id: "illustrated_travel_journal", mode: "TEXT_ONLY",
      provider: "gemini", model: "gemini-nano-banana-2.1", resolution: "1K",
      cost_estimate_jpy: 5.79, cost_estimate_usd: 0.0386,
      request_json: { checkin_id: "chk_sql1", style_id: "illustrated_travel_journal", mode: "TEXT_ONLY", reference_image_count: 0 },
      client_request_id: "req-sql-0001"
    };
    const reserve = async (overrides = {}) => (await db.query(
      "select public.fp_postcard_reserve_job($1,$2,$3,$4,$5,$6) v",
      [user, JSON.stringify({ ...job, ...overrides }), 2, 1, 100, true]
    )).rows[0].v;
    const first = await reserve();
    assert.equal(first.ok, true);
    assert.equal(first.quota_used, 1);
    assert.equal(Number(first.budget_spent), 5.79);
    const replay = await reserve();
    assert.equal(replay.ok, true);
    assert.equal(replay.existing, true);
    assert.equal((await db.query("select public.fp_postcard_list_jobs($1,$2,$3) v", [user, null, 10])).rows[0].v.length, 1);
    const concurrent = await reserve({ job_id: "pc_sql_test2", client_request_id: "req-sql-0002" });
    assert.equal(concurrent.ok, false);
    assert.equal(concurrent.error, "concurrency_limit_reached");

    await db.query("select public.fp_postcard_update_job($1,$2,$3) v", [user, "pc_sql_test1", JSON.stringify({
      status: "SUCCEEDED", result_json: { image_url: "/api/v1/postcards/pc_sql_test1/image" },
      svg_object_key: "users/a/postcards/pc_sql_test1.svg", duration_ms: 123
    })]);
    const favorite = await db.query("select public.fp_postcard_set_favorite($1,$2,$3,$4,$5,$6,$7,$8,$9) v", [
      user, "visit_sql1", "pc_sql_test1", "rest1", "illustrated_travel_journal", "TEXT_ONLY", 0, "{}", true
    ]);
    assert.equal(Boolean(favorite.rows[0].v.favorite), true);
    assert.equal((await db.query("select public.fp_postcard_list_favorites($1) v", [user])).rows[0].v.length, 1);
    const config = await db.query("select public.fp_postcard_admin_set_config($1,$2) v", [JSON.stringify({ ai_enabled: false }), "owner"]);
    assert.equal(config.rows[0].v.config.ai_enabled, false);
    const limit = await db.query("select public.fp_postcard_admin_set_user_limit($1,$2,$3,$4) v", [user, 3, 2, "owner"]);
    assert.equal(limit.rows[0].v.limit.daily_limit, 3);
    const stats = (await db.query("select public.fp_postcard_admin_stats($1,$2,$3) v", ["month", 5, 1])).rows[0].v;
    assert.equal(stats.totals.jobs, 1);
    assert.equal(stats.totals.ai_jobs, 0);
    assert.equal(stats.totals.text_only_jobs, 1);
    assert.equal(stats.providers.length, 0, "TEXT_ONLY tasks are not counted as AI provider calls");
    assert.equal(stats.users[0].daily_limit, 3);
    const deleted = (await db.query("select public.fp_postcard_delete_job($1,$2) v", [user, "pc_sql_test1"])).rows[0].v;
    assert.equal(deleted.deleted, true);
    assert.deepEqual(deleted.object_keys, ["users/a/postcards/pc_sql_test1.svg"]);
    // TEXT_ONLY reservations never store or consume AI cost even if a caller sends an estimate.
    const freeReserve = (await db.query(
      "select public.fp_postcard_reserve_job($1,$2,$3,$4,$5,$6) v",
      [user, JSON.stringify({ ...job, job_id: "pc_sql_text_free", client_request_id: "req-sql-free", mode: "TEXT_ONLY", cost_estimate_jpy: 5.79, cost_estimate_usd: 0.0386 }), 5, 2, 100, false]
    )).rows[0].v;
    assert.equal(freeReserve.ok, true);
    assert.equal(Number(freeReserve.budget_spent), 5.79, "TEXT_ONLY adds no budget reservation");
    assert.equal(Number((await db.query("select cost_estimate_jpy from fp_postcards.jobs where job_id = 'pc_sql_text_free'")).rows[0].cost_estimate_jpy), 0);
    await db.query("select public.fp_postcard_delete_job($1,$2) v", [user, "pc_sql_text_free"]);
    const tombstone = (await db.query("select * from fp_postcards.jobs where job_id = 'pc_sql_test1'")).rows[0];
    assert.ok(tombstone.deleted_at);
    assert.deepEqual(tombstone.request_json, { checkin_id: "chk_sql1", style_id: "illustrated_travel_journal", mode: "TEXT_ONLY" });
    // Phase 4 isolated test station state and admin console state use separate tables/RPCs.
    assert.deepEqual((await db.query("select public.fp_postcard_test_state_read('station-a') v")).rows[0].v, { revision: 0, snapshot: null });
    const snap1 = { schemaVersion: 3, visits: [] };
    assert.deepEqual((await db.query("select public.fp_postcard_test_state_write('station-a', 0, $1) v", [JSON.stringify(snap1)])).rows[0].v, { conflict: false, revision: 1 });
    const conflict = (await db.query("select public.fp_postcard_test_state_write('station-a', 0, $1) v", [JSON.stringify({ schemaVersion: 3, visits: [{ id: "x" }] })])).rows[0].v;
    assert.equal(conflict.conflict, true);
    assert.equal(conflict.revision, 1);
    assert.deepEqual((await db.query("select public.fp_postcard_test_state_write('station-a', 1, $1) v", [JSON.stringify({ schemaVersion: 3, visits: [{ id: "x" }] })])).rows[0].v, { conflict: false, revision: 2 });
    assert.equal((await db.query("select public.fp_postcard_test_state_read('station-a') v")).rows[0].v.snapshot.visits[0].id, "x");
    assert.deepEqual((await db.query("select public.fp_postcard_test_state_read('station-b') v")).rows[0].v, { revision: 0, snapshot: null });
    assert.equal((await db.query("select public.fp_postcard_test_state_write('station-a', 2, null) v")).rows[0].v.error, "invalid_snapshot");
    const consoleBefore = (await db.query("select public.fp_postcard_test_console_read() v")).rows[0].v;
    assert.equal(consoleBefore.version, 0);
    const consoleState = { ...consoleBefore.state, audit: [{ at: "2027-01-03T00:00:00Z", action: "postcards.config" }] };
    assert.equal((await db.query("select public.fp_postcard_test_console_write($1, $2) v", [0, JSON.stringify(consoleState)])).rows[0].v, true);
    assert.equal((await db.query("select public.fp_postcard_test_console_write($1, $2) v", [0, JSON.stringify(consoleState)])).rows[0].v, false);
    const consoleAfter = (await db.query("select public.fp_postcard_test_console_read() v")).rows[0].v;
    assert.equal(consoleAfter.version, 1);
    assert.equal(consoleAfter.state.audit[0].action, "postcards.config");
    for (const fn of ["fp_postcard_test_state_read(text)", "fp_postcard_test_state_write(text,bigint,jsonb)", "fp_postcard_test_console_read()", "fp_postcard_test_console_write(bigint,jsonb)", "fp_postcard_reserve_job(uuid,jsonb,integer,integer,numeric,boolean)"]) {
      assert.equal((await db.query("select has_function_privilege('anon', $1, 'execute') ok", [fn])).rows[0].ok, false, `anon must not execute ${fn}`);
      assert.equal((await db.query("select has_function_privilege('service_role', $1, 'execute') ok", [fn])).rows[0].ok, true, `service_role must execute ${fn}`);
    }
    // Deleting the account cascades database rows (object cleanup is handled by the Worker purge helper).
    await db.query("delete from auth.users where id = $1", [user]);
    assert.equal((await db.query("select count(*)::int n from fp_postcards.jobs")).rows[0].n, 0);
    assert.equal((await db.query("select count(*)::int n from fp_postcards.favorites")).rows[0].n, 0);
  } finally {
    await db.close();
  }
});
