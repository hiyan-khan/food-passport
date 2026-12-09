import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const invitedId = "11111111-1111-1111-1111-111111111111";
const outsiderId = "22222222-2222-2222-2222-222222222222";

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
      ('${invitedId}', 'invited@example.invalid'),
      ('${outsiderId}', 'outsider@example.invalid');
  `);
  for (const file of ["20261208002000_account_pilot.sql", "20261209002000_invited_auth_users.sql",
    "20261209003000_invited_access_token.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  }
  await db.query("insert into fp_account.invited_emails(email) values ($1)", ["invited@example.invalid"]);
  return db;
}

async function check(db, userId, method = "password") {
  const result = await db.query(
    "select public.fp_account_require_invited_token($1::jsonb) result",
    [JSON.stringify({ user_id: userId, authentication_method: method, claims: { email: "test@example.invalid" } })]
  );
  return result.rows[0].result;
}

test("invited access token hook allows only invited users for password, OTP and refresh", async () => {
  const db = await database();
  try {
    for (const method of ["password", "otp", "token_refresh"]) {
      const allowed = await check(db, invitedId, method);
      assert.equal(allowed.error, undefined, method);
      assert.equal(allowed.authentication_method, method);
    }
    for (const method of ["password", "otp", "token_refresh", "recovery"]) {
      const denied = await check(db, outsiderId, method);
      assert.equal(denied.error.http_code, 403, method);
    }
    const anonymous = await check(db, null, "anonymous");
    assert.equal(anonymous.error.http_code, 403);
  } finally {
    await db.close();
  }
});

test("invited access token hook is not executable by API roles", async () => {
  const db = await database();
  try {
    for (const role of ["anon", "authenticated", "service_role"]) {
      const result = await db.query(
        "select has_function_privilege($1, 'public.fp_account_require_invited_token(jsonb)', 'EXECUTE') allowed",
        [role]
      );
      assert.equal(result.rows[0].allowed, false, role);
    }
    const authAdmin = await db.query(
      "select has_function_privilege('supabase_auth_admin', 'public.fp_account_require_invited_token(jsonb)', 'EXECUTE') allowed"
    );
    assert.equal(authAdmin.rows[0].allowed, true);
  } finally {
    await db.close();
  }
});
