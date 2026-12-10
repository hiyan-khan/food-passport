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
    create table auth.users (id uuid primary key, email text, raw_app_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    insert into auth.users values ('${alice}', 'alice@example.invalid', '{}'::jsonb);
  `);
  for (const file of ["20261208002000_account_pilot.sql", "20261209002000_invited_auth_users.sql",
    "20261209004000_public_uid.sql", "20261209005000_account_rpc_allowlist.sql",
    "20261210000000_public_id.sql", "20261210001000_rpc_write_gate.sql",
    "20261211000000_visit_revocation.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  }
  await db.query("insert into fp_account.invited_emails(email) values ('alice@example.invalid')");
  return db;
}
async function asUser(db, sql, params = []) {
  await db.exec("reset role; set role authenticated;");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [alice]);
  return db.query(sql, params);
}
async function metadata(db, value) {
  await db.exec("reset role");
  await db.query("update auth.users set raw_app_meta_data = $1 where id = $2", [value, alice]);
}

test("direct RPC writes cannot bypass pending or password-required gating", async () => {
  const db = await database();
  try {
    await asUser(db, "select public.fp_account_read() result");
    await metadata(db, { food_passport_registration: "pending" });
    await assert.rejects(asUser(db, "select public.fp_account_nickname($1)", ["Alice"]),
      /account setup incomplete/);
    await assert.rejects(asUser(db, "select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(snapshot)]),
      /account setup incomplete/);
    await assert.rejects(asUser(db, "select public.fp_account_public_id($1)", ["alice_public"]),
      /account setup incomplete/);
    assert.equal((await asUser(db, "select public.fp_account_read() result")).rows[0].result.nickname, null);

    await metadata(db, { food_passport_registration: "complete", food_passport_password_required: true });
    await assert.rejects(asUser(db, "select public.fp_account_nickname($1)", ["Alice"]),
      /account setup incomplete/);
    await assert.rejects(asUser(db, "select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(snapshot)]),
      /account setup incomplete/);

    await metadata(db, { food_passport_registration: "complete", food_passport_password_required: false });
    const saved = await asUser(db, "select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(snapshot)]);
    assert.equal(saved.rows[0].result.conflict, false);
    const named = await asUser(db, "select public.fp_account_nickname($1)", ["Alice"]);
    assert.equal(named.rows[0].fp_account_nickname, "Alice");
    const publicId = await asUser(db, "select public.fp_account_public_id($1)", ["alice_public"]);
    assert.equal(publicId.rows[0].fp_account_public_id, "alice_public");
  } finally {
    await db.close();
  }
});

test("a revoked award may remove its restored stamp, but an existing award may not lose it", async () => {
  const db = await database();
  const award = { id: "country:jp", type: "country", subjectId: "jp", continentId: "asia",
    sourceVisitId: "visit-1", title: "Japan", status: "placed", placementId: "placement-1",
    awardedAt: "2026-01-01T00:00:00Z" };
  const special = { id: "journey:begins", type: "journey", subjectId: "journey-begins",
    continentId: "asia", status: "pending", awardedAt: "2026-01-01T00:00:00Z" };
  const visit = { id: "visit-1", restaurantId: "jp-1", visitedOn: "2026-01-01", createdAt: "2026-01-01T00:00:00Z" };
  const placement = { id: "placement-1", awardId: "country:jp", volumeId: "volume-1",
    pageId: "page-1", pageIndex: 0, x: .2, y: .3, placedAt: "2026-01-01T00:00:00Z",
    reprintId: "reprint-1", reprintedAt: "2026-01-02T00:00:00Z" };
  const withStamp = { ...snapshot, visits: [visit], awards: [award, special], placements: [placement] };
  const withoutVisit = { ...withStamp, visits: [], visitTombstones: ["visit-1"] };
  try {
    await metadata(db, { food_passport_registration: "complete", food_passport_password_required: false });
    await asUser(db, "select public.fp_account_write(0,$1::jsonb) result", [JSON.stringify(withStamp)]);
    await assert.rejects(
      asUser(db, "select public.fp_account_write(1,$1::jsonb) result",
        [JSON.stringify({ ...withStamp, placements: [] })]),
      /invalid stamp reconciliation/);
    await assert.rejects(
      asUser(db, "select public.fp_account_write(1,$1::jsonb) result",
        [JSON.stringify({ ...withoutVisit, awards: [], placements: [] })]),
      /invalid award revocation/);
    const revoked = await asUser(db, "select public.fp_account_write(1,$1::jsonb) result",
      [JSON.stringify({ ...withoutVisit, awards: [special], placements: [] })]);
    assert.equal(revoked.rows[0].result.conflict, false);
  } finally {
    await db.close();
  }
});

test("write gate helper is not executable by API roles", async () => {
  const db = await database();
  try {
    for (const role of ["anon", "authenticated", "service_role"]) {
      const result = await db.query(
        "select has_function_privilege($1, 'public.fp_account_can_write()', 'EXECUTE') allowed", [role]);
      assert.equal(result.rows[0].allowed, false, role);
    }
  } finally {
    await db.close();
  }
});
