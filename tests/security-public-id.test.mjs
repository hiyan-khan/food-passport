import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const alice = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const bob = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const snapshot = {
  schemaVersion: 3, locale: "zh-CN", passport: null, volumes: [], visits: [], awards: [],
  placements: [], favorites: [], settings: { reminders: false, dietaryPreferences: { halal: false, vegetarian: false } }
};

async function database() {
  const db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create role supabase_auth_admin;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    insert into auth.users values
      ('${alice}', 'alice@example.invalid'),
      ('${bob}', 'bob@example.invalid');
  `);
  for (const file of ["20261208002000_account_pilot.sql", "20261209002000_invited_auth_users.sql",
    "20261209004000_public_uid.sql", "20261209005000_account_rpc_allowlist.sql",
    "20261210000000_public_id.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  }
  await db.query("insert into fp_account.invited_emails(email) values ('alice@example.invalid'), ('bob@example.invalid')");
  return db;
}
async function asUser(db, id, sql, params = []) {
  await db.exec("reset role; set role authenticated;");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  return db.query(sql, params);
}

test("public ID is generated, editable, unique and independent from the permanent UID", async () => {
  const db = await database();
  try {
    const first = await asUser(db, alice, "select public.fp_account_read() result");
    const original = first.rows[0].result;
    assert.match(original.uid, /^FP-[A-HJ-NP-Z2-9]{8}$/);
    assert.match(original.public_id, /^fp_[a-z0-9]{12}$/);
    const saved = await asUser(db, alice, "select public.fp_account_write(0, $1::jsonb) result",
      [JSON.stringify(snapshot)]);
    assert.equal(saved.rows[0].result.conflict, false);

    const changed = await asUser(db, alice, "select public.fp_account_public_id($1) result", ["alice_public"]);
    assert.equal(changed.rows[0].result, "alice_public");
    const after = await asUser(db, alice, "select public.fp_account_read() result");
    assert.equal(after.rows[0].result.uid, original.uid);
    assert.equal(after.rows[0].result.public_id, "alice_public");
    assert.deepEqual(after.rows[0].result.snapshot, snapshot);

    await asUser(db, bob, "select public.fp_account_read() result");
    await assert.rejects(asUser(db, bob, "select public.fp_account_public_id($1)", ["alice_public"]),
      /public_id_taken/);
    await assert.rejects(asUser(db, alice, "select public.fp_account_public_id($1)", ["bad-id"]),
      /invalid_public_id/);
    await assert.rejects(asUser(db, alice, "select public.fp_account_public_id($1)", ["admin"]),
      /invalid_public_id/);
  } finally {
    await db.close();
  }
});

test("public ID migration backfills an existing profile without changing UID or data", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role; create role supabase_auth_admin;
      create schema auth;
      create table auth.users (id uuid primary key, email text);
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      insert into auth.users values ('${alice}', 'alice@example.invalid');
    `);
    for (const file of ["20261208002000_account_pilot.sql", "20261209002000_invited_auth_users.sql",
      "20261209004000_public_uid.sql", "20261209005000_account_rpc_allowlist.sql"]) {
      await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
    }
    await db.query("insert into fp_account.invited_emails(email) values ('alice@example.invalid')");
    const before = await asUser(db, alice, "select public.fp_account_read() result");
    const uid = before.rows[0].result.uid;
    await asUser(db, alice, "select public.fp_account_nickname($1)", ["Alice"]);
    await asUser(db, alice, "select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(snapshot)]);
    await db.exec("reset role;");
    await db.exec(await readFile(new URL("../supabase/migrations/20261210000000_public_id.sql", import.meta.url), "utf8"));
    const after = await asUser(db, alice, "select public.fp_account_read() result");
    assert.equal(after.rows[0].result.uid, uid);
    assert.match(after.rows[0].result.public_id, /^fp_[a-z0-9]{8}$/);
    assert.equal(after.rows[0].result.nickname, "Alice");
    assert.deepEqual(after.rows[0].result.snapshot, snapshot);
  } finally {
    await db.close();
  }
});

test("public ID API is authenticated only", async () => {
  const db = await database();
  try {
    await db.exec("reset role; set role anon");
    await assert.rejects(db.query("select public.fp_account_public_id('alice_public')"), /permission denied/);
    const grants = await db.query(`select
      has_function_privilege('authenticated','public.fp_account_public_id(text)','EXECUTE') authenticated_ok,
      has_function_privilege('anon','public.fp_account_public_id(text)','EXECUTE') anon_ok,
      has_function_privilege('service_role','public.fp_account_public_id(text)','EXECUTE') service_ok`);
    assert.deepEqual(grants.rows[0], { authenticated_ok: true, anon_ok: false, service_ok: false });
  } finally {
    await db.close();
  }
});
