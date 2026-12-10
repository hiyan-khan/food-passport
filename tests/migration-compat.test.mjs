import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const alice = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const snapshot = {
  schemaVersion: 3, locale: "zh-CN", passport: null, volumes: [], visits: [], awards: [],
  placements: [], favorites: [], settings: { reminders: false, dietaryPreferences: { halal: false, vegetarian: false } }
};
const later = ["20261209001000_deny_direct_auth_email.sql", "20261209002000_invited_auth_users.sql"];
const rc5 = ["20261209004000_public_uid.sql", "20261209005000_account_rpc_allowlist.sql", "20261212000000_uid_numeric.sql"];

async function apply(db, file) {
  await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
}
async function asUser(db, sql, params = []) {
  await db.exec("reset role; set role authenticated;");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [alice]);
  return db.query(sql, params);
}

test("RC5 migrations are additive and keep the RC2/RC3 account RPC contract", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create role supabase_auth_admin;
      create schema auth;
      create table auth.users (id uuid primary key, email text);
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      insert into auth.users values ('${alice}', 'alice@example.invalid');
    `);
    // RC2-era schema: account pilot only.
    await apply(db, "20261208002000_account_pilot.sql");
    for (const file of later) await apply(db, file);
    await db.query("insert into fp_account.invited_emails(email) values ('alice@example.invalid')");

    const first = await asUser(db, "select public.fp_account_read() result");
    assert.equal(first.rows[0].result.revision, 0);
    assert.equal(first.rows[0].result.snapshot, null);
    assert.equal((await asUser(db, "select public.fp_account_nickname($1)", ["RC3 Alice"])).rows[0].fp_account_nickname, "RC3 Alice");
    const saved = await asUser(db, "select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(snapshot)]);
    assert.equal(saved.rows[0].result.conflict, false);

    // Applying the RC5 UID and allowlist migrations must not change signatures,
    // reset stored data, or require an application release in lockstep.
    await db.exec("reset role");
    for (const file of rc5) await apply(db, file);
    const read = await asUser(db, "select public.fp_account_read() result");
    assert.equal(read.rows[0].result.revision, 1);
    assert.equal(read.rows[0].result.nickname, "RC3 Alice");
    assert.deepEqual(read.rows[0].result.snapshot, snapshot);
    assert.match(read.rows[0].result.uid, /^[1-9][0-9]{9}$/);
    const next = { ...snapshot, locale: "ja-JP" };
    const updated = await asUser(db, "select public.fp_account_write(1, $1::jsonb) result", [JSON.stringify(next)]);
    assert.equal(updated.rows[0].result.revision, 2);
    assert.equal(updated.rows[0].result.conflict, false);

    await db.exec("reset role");
    const signatures = await db.query(`
      select p.oid::regprocedure::text signature
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in
        ('fp_account_read', 'fp_account_write', 'fp_account_nickname')
      order by signature
    `);
    assert.deepEqual(signatures.rows.map((row) => row.signature), [
      "fp_account_nickname(text)",
      "fp_account_read()",
      "fp_account_write(bigint,jsonb)"
    ]);
    const grants = await db.query(`
      select has_function_privilege('authenticated', 'public.fp_account_read()', 'execute') read,
             has_function_privilege('authenticated', 'public.fp_account_write(bigint, jsonb)', 'execute') write,
             has_function_privilege('authenticated', 'public.fp_account_nickname(text)', 'execute') nickname
    `);
    assert.deepEqual(grants.rows[0], { read: true, write: true, nickname: true });
    const profile = await db.query("select nickname, uid is not null has_uid from fp_account.profiles where user_id = $1", [alice]);
    assert.deepEqual(profile.rows[0], { nickname: "RC3 Alice", has_uid: true });
  } finally {
    await db.close();
  }
});
