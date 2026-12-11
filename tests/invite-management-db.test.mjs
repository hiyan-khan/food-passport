import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const newMigration = "20261215000000_invite_management.sql";
const rollback = "../docs/sql/rollback-invite-management.sql";

async function database() {
  const db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create role supabase_auth_admin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, created_at timestamptz not null default now());
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  `);
  for (const file of ["20261208002000_account_pilot.sql", "20261209002000_invited_auth_users.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  }
  await db.exec(await readFile(new URL(`../supabase/migrations/${newMigration}`, import.meta.url), "utf8"));
  return db;
}

const email = (value) => ({ p_email: value });

test("RC6.20 invite migration adds the authoritative lookup and preserves existing invites", async () => {
  const db = await database();
  try {
    await db.query("insert into fp_account.invited_emails(email) values ('existing@example.invalid')");
    assert.equal((await db.query("select public.fp_account_invite_check($1) value", [" Existing@Example.invalid "]))
      .rows[0].value, true);
    assert.equal((await db.query("select public.fp_account_invite_check($1) value", ["other@example.invalid"]))
      .rows[0].value, false);
    const columns = await db.query(`select column_name from information_schema.columns
      where table_schema = 'fp_account' and table_name = 'invited_emails' order by column_name`);
    assert.deepEqual(columns.rows.map((row) => row.column_name),
      ["created_at", "email", "invited_by", "note", "source"]);
  } finally {
    await db.close();
  }
});

test("invite add validates, deduplicates and audits each address", async () => {
  const db = await database();
  try {
    const result = (await db.query("select public.fp_account_invite_add($1::text[], $2, $3) value",
      [["a@example.invalid", " A@example.invalid ", "bad-email", "b@example.invalid"], "tester", "api"])).rows[0].value;
    const byEmail = Object.fromEntries(result.map((row) => [row.email, row.result]));
    assert.equal(byEmail["a@example.invalid"], "added");
    assert.equal(byEmail["b@example.invalid"], "added");
    assert.equal(byEmail["bad-email"], "invalid");
    assert.equal(result.length, 3);
    const count = await db.query("select count(*)::int n from fp_account.invited_emails");
    assert.equal(count.rows[0].n, 2);
    const audit = await db.query("select action, result from fp_account.invite_audit order by id");
    assert.deepEqual(audit.rows.map((row) => `${row.action}:${row.result}`),
      ["invite:added", "invite:added"]);
  } finally {
    await db.close();
  }
});

test("revoke refuses registered accounts and reconcile restores a concurrent signup", async () => {
  const db = await database();
  try {
    await db.query("select public.fp_account_invite_add($1::text[], 'tester', 'api')",
      [["pending@example.invalid", "raced@example.invalid", "registered@example.invalid"]]);
    await db.query("insert into auth.users(id, email) values (gen_random_uuid(), 'registered@example.invalid')");

    assert.equal((await db.query("select public.fp_account_invite_revoke($1, 'tester') value",
      ["registered@example.invalid"])).rows[0].value, "registered");
    assert.equal((await db.query("select public.fp_account_invite_revoke($1, 'tester') value",
      ["pending@example.invalid"])).rows[0].value, "revoked");
    assert.equal((await db.query("select public.fp_account_invite_revoke($1, 'tester') value",
      ["raced@example.invalid"])).rows[0].value, "revoked");
    assert.equal((await db.query("select public.fp_account_invite_revoke($1, 'tester') value",
      ["missing@example.invalid"])).rows[0].value, "not_found");

    // A registration committed just after the delete must be compensated.
    await db.query("insert into auth.users(id, email) values (gen_random_uuid(), 'raced@example.invalid')");
    assert.equal((await db.query("select public.fp_account_invite_reconcile() value")).rows[0].value, 1);
    assert.equal((await db.query("select public.fp_account_invite_check($1) value",
      ["raced@example.invalid"])).rows[0].value, true);
    assert.equal((await db.query("select public.fp_account_invite_reconcile() value")).rows[0].value, 0);
    const restored = await db.query("select result from fp_account.invite_audit where action = 'restore'");
    assert.equal(restored.rows[0].result, "restored");
  } finally {
    await db.close();
  }
});

test("outbox is durable, claim is exclusive and idempotency keys deduplicate sends", async () => {
  const db = await database();
  try {
    const first = (await db.query("select public.fp_account_invite_outbox_enqueue($1,$2,$3,$4) id",
      ["a@example.invalid", "zh-CN", "invite", "invite:a@example.invalid"])).rows[0].id;
    const again = (await db.query("select public.fp_account_invite_outbox_enqueue($1,$2,$3,$4) id",
      ["a@example.invalid", "ja-JP", "invite", "invite:a@example.invalid"])).rows[0].id;
    assert.equal(again, first);

    const claimed = (await db.query("select public.fp_account_invite_outbox_claim(5) value")).rows[0].value;
    assert.equal(claimed.length, 1);
    assert.equal(claimed[0].email, "a@example.invalid");
    assert.equal(claimed[0].dedupeKey, "invite:a@example.invalid");
    assert.equal((await db.query("select public.fp_account_invite_outbox_claim(5) value")).rows[0].value.length, 0);

    await db.query("select public.fp_account_invite_outbox_complete($1,$2,$3,$4,$5)",
      [first, "accepted", "resend-id", null, null]);
    const state = (await db.query("select public.fp_account_invite_outbox_get($1) value", [first])).rows[0].value;
    assert.equal(state.status, "accepted");
    assert.equal(state.messageId, "resend-id");
    const stats = (await db.query("select public.fp_account_invite_outbox_stats() value")).rows[0].value;
    assert.equal(stats.accepted, 1);
  } finally {
    await db.close();
  }
});

test("admin request idempotency reports in-progress and stores the finished response", async () => {
  const db = await database();
  try {
    assert.equal((await db.query("select public.fp_account_invite_request_begin($1,$2,120) value",
      ["request-123", "agent"])).rows[0].value.state, "new");
    assert.equal((await db.query("select public.fp_account_invite_request_begin($1,$2,120) value",
      ["request-123", "agent"])).rows[0].value.state, "in_progress");
    await db.query("select public.fp_account_invite_request_finish($1,$2::jsonb)",
      ["request-123", JSON.stringify({ status: 200, body: { ok: true } })]);
    const done = (await db.query("select public.fp_account_invite_request_begin($1,$2,120) value",
      ["request-123", "agent"])).rows[0].value;
    assert.equal(done.state, "done");
    assert.equal(done.response.body.ok, true);
    assert.equal((await db.query("select public.fp_account_invite_request_get($1) value",
      ["missing-key"])).rows[0].value.state, "missing");
  } finally {
    await db.close();
  }
});

test("batch budget reserves multiple units and fails closed when exhausted", async () => {
  const db = await database();
  try {
    assert.equal((await db.query("select public.fp_account_take_budget($1,$2,$3,$4) value",
      ["invite_add_day:global", 1440, 300, 100])).rows[0].value, true);
    assert.equal((await db.query("select public.fp_account_take_budget($1,$2,$3,$4) value",
      ["invite_add_day:global", 1440, 300, 100])).rows[0].value, true);
    assert.equal((await db.query("select public.fp_account_take_budget($1,$2,$3,$4) value",
      ["invite_add_day:global", 1440, 300, 100])).rows[0].value, true);
    assert.equal((await db.query("select public.fp_account_take_budget($1,$2,$3,$4) value",
      ["invite_add_day:global", 1440, 300, 1])).rows[0].value, false);
  } finally {
    await db.close();
  }
});

test("admin functions are executable only by service_role", async () => {
  const db = await database();
  try {
    for (const name of ["fp_account_invite_check(text)", "fp_account_invite_add(text[], text, text)",
      "fp_account_invite_revoke(text, text)", "fp_account_invite_list(text, text, integer, integer)",
      "fp_account_invite_outbox_claim(integer)", "fp_account_invite_request_begin(text, text, integer)"]) {
      for (const role of ["anon", "authenticated"]) {
        const result = await db.query("select has_function_privilege($1, $2, 'EXECUTE') allowed", [role, `public.${name}`]);
        assert.equal(result.rows[0].allowed, false, `${role} ${name}`);
      }
      const service = await db.query("select has_function_privilege('service_role', $1, 'EXECUTE') allowed",
        [`public.${name}`]);
      assert.equal(service.rows[0].allowed, true, name);
    }
  } finally {
    await db.close();
  }
});

test("rollback removes only RC6.20 objects and keeps invite rows", async () => {
  const db = await database();
  try {
    await db.query("insert into fp_account.invited_emails(email) values ('keep@example.invalid')");
    await db.exec(await readFile(new URL(rollback, import.meta.url), "utf8"));
    const rows = await db.query("select email from fp_account.invited_emails");
    assert.deepEqual(rows.rows.map((row) => row.email), ["keep@example.invalid"]);
    const functions = await db.query(`select count(*)::int n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname like 'fp_account_invite%'`);
    assert.equal(functions.rows[0].n, 0);
    const tables = await db.query(`select count(*)::int n from information_schema.tables
      where table_schema = 'fp_account' and table_name in ('invite_audit','invite_outbox','invite_requests')`);
    assert.equal(tables.rows[0].n, 0);
  } finally {
    await db.close();
  }
});

test("outbox cancels revoked mail, caps attempts, reclaims stale sends and caps backlog", async () => {
  const db = await database();
  try {
    await db.query("insert into fp_account.invited_emails(email) values ('cancel@example.invalid')");
    const id = (await db.query("select public.fp_account_invite_outbox_enqueue($1,$2,$3,$4) id",
      ["cancel@example.invalid", "zh-CN", "invite", "invite:cancel:one"])).rows[0].id;
    assert.equal((await db.query("select public.fp_account_invite_revoke($1, 'tester') value",
      ["cancel@example.invalid"])).rows[0].value, "revoked");
    assert.equal((await db.query("select status from fp_account.invite_outbox where id = $1", [id]))
      .rows[0].status, "cancelled");

    // A stale "sending" row is reclaimed; an exhausted row is never claimed.
    await db.query(`insert into fp_account.invite_outbox(email, locale, kind, dedupe_key, status, attempt, updated_at)
      values ('stale@example.invalid','zh-CN','invite','stale-send-key','sending',2, now() - interval '20 minutes')`);
    await db.query(`insert into fp_account.invite_outbox(email, locale, kind, dedupe_key, status, attempt)
      values ('done@example.invalid','zh-CN','invite','exhausted-key','queued',10)`);
    const claimed = (await db.query("select public.fp_account_invite_outbox_claim(10) value")).rows[0].value;
    assert.equal(claimed.length, 1);
    assert.equal(claimed[0].dedupeKey, "stale-send-key");

    const stats = (await db.query("select public.fp_account_invite_outbox_stats() value")).rows[0].value;
    assert.equal(typeof stats.backlog, "number");
    assert.ok("oldestQueuedAt" in stats);

    // Backlog limit: 1000 queued/sending rows block new enqueue.
    await db.exec(`insert into fp_account.invite_outbox(email, locale, kind, dedupe_key, status)
      select 'bulk@example.invalid','zh-CN','invite','bulk-key-' || i, 'queued'
      from generate_series(1, 1000) i`);
    await assert.rejects(
      db.query("select public.fp_account_invite_outbox_enqueue($1,$2,$3,$4)",
        ["new@example.invalid", "zh-CN", "invite", "new-backlog-key"]),
      /outbox backlog limit/
    );
  } finally {
    await db.close();
  }
});