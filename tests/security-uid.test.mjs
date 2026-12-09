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
    "20261209004000_public_uid.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  }
  return db;
}
async function asUser(db, id, sql, params = []) {
  await db.exec("reset role; set role authenticated;");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  return db.query(sql, params);
}

test("public UID is assigned, unique, read by the owner and never reused after deletion", async () => {
  const db = await database();
  try {
    const aliceWrite = await asUser(db, alice, "select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(snapshot)]);
    assert.equal(aliceWrite.rows[0].result.conflict, false);
    const aliceRead = await asUser(db, alice, "select public.fp_account_read() result");
    const aliceUid = aliceRead.rows[0].result.uid;
    assert.match(aliceUid, /^FP-[A-HJ-NP-Z2-9]{8}$/);

    const bobWrite = await asUser(db, bob, "select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(snapshot)]);
    assert.equal(bobWrite.rows[0].result.conflict, false);
    const bobRead = await asUser(db, bob, "select public.fp_account_read() result");
    const bobUid = bobRead.rows[0].result.uid;
    assert.match(bobUid, /^FP-[A-HJ-NP-Z2-9]{8}$/);
    assert.notEqual(bobUid, aliceUid);

    await db.exec("reset role");
    await db.query("delete from auth.users where id = $1", [alice]);
    const retired = await db.query("select user_id, retired_at from fp_account.uid_registry where uid = $1", [aliceUid]);
    assert.equal(retired.rows.length, 1);
    assert.equal(retired.rows[0].user_id, null);
    assert.ok(retired.rows[0].retired_at);
    assert.equal((await db.query("select count(*)::int count from fp_account.profiles where user_id = $1", [alice])).rows[0].count, 0);
  } finally {
    await db.close();
  }
});

test("UID generators are not executable by API roles", async () => {
  const db = await database();
  try {
    for (const fn of ["public.fp_account_new_uid()", "public.fp_account_assign_uid()", "public.fp_account_retire_uid()"]) {
      for (const role of ["anon", "authenticated", "service_role"]) {
        const result = await db.query("select has_function_privilege($1, $2, 'EXECUTE') allowed", [role, fn]);
        assert.equal(result.rows[0].allowed, false, `${role} ${fn}`);
      }
    }
  } finally {
    await db.close();
  }
});
