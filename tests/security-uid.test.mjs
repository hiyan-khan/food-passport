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
    "20261212000000_uid_numeric.sql"]) {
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
async function registryCount(db, userId) {
  await db.exec("reset role");
  return (await db.query("select count(*)::int count from fp_account.uid_registry where user_id = $1", [userId])).rows[0].count;
}

test("first authenticated read creates the permanent UID before nickname or sync", async () => {
  const db = await database();
  try {
    const firstRead = await asUser(db, alice, "select public.fp_account_read() result");
    const aliceUid = firstRead.rows[0].result.uid;
    assert.match(aliceUid, /^[1-9][0-9]{9}$/);
    assert.equal(await registryCount(db, alice), 1);

    const write = await asUser(db, alice, "select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(snapshot)]);
    assert.equal(write.rows[0].result.conflict, false);
    const readAgain = await asUser(db, alice, "select public.fp_account_read() result");
    assert.equal(readAgain.rows[0].result.uid, aliceUid);
    assert.equal(await registryCount(db, alice), 1, "repeated write must not allocate another UID");
  } finally {
    await db.close();
  }
});

test("ON CONFLICT and repeated writes do not leave unused UID registry rows", async () => {
  const db = await database();
  try {
    await asUser(db, alice, "select public.fp_account_read() result");
    const before = await registryCount(db, alice);
    await asUser(db, alice, "select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(snapshot)]);
    await asUser(db, alice, "select public.fp_account_write(1, $1::jsonb) result", [JSON.stringify({ ...snapshot, favorites: [{ restaurantId: "x" }] })]);
    await db.exec("reset role");
    await db.query("insert into fp_account.profiles(user_id) values ($1) on conflict do nothing", [alice]);
    assert.equal(await registryCount(db, alice), before);
    assert.equal((await db.query("select count(*)::int count from fp_account.uid_registry where uid is not null and user_id is null")).rows[0].count, 0);
  } finally {
    await db.close();
  }
});

test("UID is immutable and unique, and account deletion retires it without reuse", async () => {
  const db = await database();
  try {
    const aliceRead = await asUser(db, alice, "select public.fp_account_read() result");
    const aliceUid = aliceRead.rows[0].result.uid;
    const bobRead = await asUser(db, bob, "select public.fp_account_read() result");
    const bobUid = bobRead.rows[0].result.uid;
    assert.notEqual(bobUid, aliceUid);

    await db.exec("reset role");
    await assert.rejects(
      db.query("update fp_account.profiles set uid = 'FP-AAAAAAAA' where user_id = $1", [alice]),
      /uid_immutable/
    );

    await db.query("delete from auth.users where id = $1", [alice]);
    const retired = await db.query("select user_id, retired_at from fp_account.uid_registry where uid = $1", [aliceUid]);
    assert.equal(retired.rows.length, 1);
    assert.equal(retired.rows[0].user_id, null);
    assert.ok(retired.rows[0].retired_at);
    assert.equal((await db.query("select count(*)::int count from fp_account.profiles where user_id = $1", [alice])).rows[0].count, 0);

    await assert.rejects(
      db.query("insert into fp_account.profiles(user_id, uid) values ($1, $2)", [bob, aliceUid]),
      /uid_must_be_generated/
    );
    const stillRetired = await db.query("select user_id from fp_account.uid_registry where uid = $1", [aliceUid]);
    assert.equal(stillRetired.rows[0].user_id, null);
  } finally {
    await db.close();
  }
});

test("numeric UID migration rekeys an existing profile without changing its data", async () => {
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
    const oldUid = before.rows[0].result.uid;
    await asUser(db, alice, "select public.fp_account_nickname($1)", ["Alice"]);
    await asUser(db, alice, "select public.fp_account_write(0,$1::jsonb) result", [JSON.stringify(snapshot)]);
    await db.exec("reset role;");
    await db.exec(await readFile(new URL("../supabase/migrations/20261212000000_uid_numeric.sql", import.meta.url), "utf8"));
    const after = await asUser(db, alice, "select public.fp_account_read() result");
    assert.match(after.rows[0].result.uid, /^[1-9][0-9]{9}$/);
    assert.notEqual(after.rows[0].result.uid, oldUid);
    assert.equal(after.rows[0].result.nickname, "Alice");
    assert.deepEqual(after.rows[0].result.snapshot, snapshot);
    assert.equal(Object.hasOwn(after.rows[0].result, "public_id"), false);
    assert.equal(Object.hasOwn(after.rows[0].result, "is_new"), false);
    await db.exec("reset role;");
    const removed = await db.query("select to_regprocedure('public.fp_account_public_id(text)') fn");
    assert.equal(removed.rows[0].fn, null);
    const registry = await db.query("select uid,user_id from fp_account.uid_registry where uid=$1", [oldUid]);
    assert.equal(registry.rows[0].user_id, null);
    const migratedUid = after.rows[0].result.uid;
    await db.exec(await readFile(new URL("../supabase/migrations/20261212000000_uid_numeric.sql", import.meta.url), "utf8"));
    const rerun = await asUser(db, alice, "select public.fp_account_read() result");
    assert.equal(rerun.rows[0].result.uid, migratedUid);
    assert.deepEqual(rerun.rows[0].result.snapshot, snapshot);
  } finally {
    await db.close();
  }
});

test("UID generators and protect trigger are not executable by API roles", async () => {
  const db = await database();
  try {
    for (const fn of ["public.fp_account_new_uid()", "public.fp_account_assign_uid()", "public.fp_account_retire_uid()", "public.fp_account_protect_uid()"]) {
      for (const role of ["anon", "authenticated", "service_role"]) {
        const result = await db.query("select has_function_privilege($1, $2, 'EXECUTE') allowed", [role, fn]);
        assert.equal(result.rows[0].allowed, false, `${role} ${fn}`);
      }
    }
  } finally {
    await db.close();
  }
});
