import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const alice = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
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
    insert into auth.users values ('${alice}', 'alice@example.invalid');
  `);
  for (const file of ["20261208002000_account_pilot.sql", "20261209002000_invited_auth_users.sql",
    "20261209004000_public_uid.sql", "20261209005000_account_rpc_allowlist.sql", "20261212000000_uid_numeric.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  }
  await db.query("insert into fp_account.invited_emails(email) values ('alice@example.invalid')");
  return db;
}
async function asUser(db, id, sql, params = []) {
  await db.exec("reset role; set role authenticated;");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  return db.query(sql, params);
}

test("an existing JWT loses direct account RPC access after removal from the allowlist", async () => {
  const db = await database();
  try {
    const before = await asUser(db, alice, "select public.fp_account_read() result");
    assert.match(before.rows[0].result.uid, /^[1-9][0-9]{9}$/);
    await asUser(db, alice, "select public.fp_account_nickname($1)", ["Alice"]);
    await assert.rejects(
      asUser(db, alice, "select public.fp_account_nickname($1)", ["Alice\u0001"]),
      /invalid nickname/
    );

    await db.exec("reset role");
    await db.query("delete from fp_account.invited_emails where email = 'alice@example.invalid'");

    for (const call of [
      () => asUser(db, alice, "select public.fp_account_read() result"),
      () => asUser(db, alice, "select public.fp_account_nickname($1)", ["Alice Again"]),
      () => asUser(db, alice, "select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(snapshot)])
    ]) {
      await assert.rejects(call(), /account not invited/);
    }

    await db.exec("reset role");
    await db.query("insert into fp_account.invited_emails(email) values ('alice@example.invalid')");
    const restored = await asUser(db, alice, "select public.fp_account_read() result");
    assert.equal(restored.rows[0].result.nickname, "Alice");
  } finally {
    await db.close();
  }
});

test("invite check helper is not executable by API roles", async () => {
  const db = await database();
  try {
    for (const role of ["anon", "authenticated", "service_role"]) {
      const result = await db.query(
        "select has_function_privilege($1, 'public.fp_account_is_invited()', 'EXECUTE') allowed",
        [role]
      );
      assert.equal(result.rows[0].allowed, false, role);
    }
  } finally {
    await db.close();
  }
});
