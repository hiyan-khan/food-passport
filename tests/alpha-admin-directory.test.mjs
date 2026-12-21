import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { accountDirectory } from "../server/alpha-admin-directory.mjs";
import restrictedPages from "../server/restricted-pages.mjs";
import { catalogueGaps } from "../admin/directories.mjs";

test("private account directory returns only UID/nickname/status, includes registered users outside the current whitelist and supports both invite modes", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema fp_account;
      create table auth.users(id uuid primary key, email text, created_at timestamptz, raw_app_meta_data jsonb, encrypted_password text);
      create table fp_account.profiles(user_id uuid primary key, uid text, nickname text, snapshot jsonb);
      create table fp_account.invited_emails(email text primary key);
      insert into auth.users values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','a@example.invalid','2026-01-01','{"food_passport_registration":"complete"}','test-secret'),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','b@example.invalid','2026-02-01','{}','test-secret');
      insert into fp_account.profiles values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','1234567890','Fixture','{"private":"data"}');
      insert into fp_account.invited_emails values ('a@example.invalid');
    `);
    await db.exec(await readFile(new URL("../supabase/migrations/20261220002000_alpha_admin_directory.sql", import.meta.url), "utf8"));
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select public.fp_alpha_account_directory('',0,true,array[]::text[])"), /permission denied/);
    await db.exec("reset role; set role service_role");
    const list = async (query, dbInvites, allow) => (await db.query("select public.fp_alpha_account_directory($1,0,$2,$3::text[]) as data", [query, dbInvites, allow])).rows[0].data.rows;
    const rows = await list("",true,[]);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.map(row => row.allowed), [false,true]);
    assert.equal(rows[0].registration, "legacy");
    assert.equal(rows[1].uid,"1234567890");
    assert.equal(rows[1].nickname,"Fixture");
    for (const row of rows) assert.deepEqual(Object.keys(row).sort(), ["allowed","nickname","registeredAt","registration","uid"]);
    assert.equal((await list("1234567890",true,[])).length, 1);
    assert.deepEqual((await list("",false,["b@example.invalid"])).map(row => row.allowed), [true,false]);
  } finally { await db.close(); }
});
test("directory endpoint is disabled by default, rejects mutations and strips extra upstream fields", async () => {
  const url = "https://preview.test/api/admin/account-directory";
  const env = { ALPHA_ADMIN_DIRECTORY_ENABLED: "true", SUPABASE_URL:"https://ntlovpzuiurbhfnxgbql.supabase.co", SUPABASE_SERVICE_ROLE_KEY:"fixture",
    ACCOUNT_PILOT_EMAILS:"a@example.invalid" };
  assert.equal((await accountDirectory(new Request(url), {})).status, 503);
  assert.equal((await accountDirectory(new Request(url, { method: "POST" }), env)).status, 405);
  const result = await accountDirectory(new Request(url+"?query=Fixture"), env, async (_url, options) => {
    assert.deepEqual(JSON.parse(options.body).p_static_allowlist, ["a@example.invalid"]);
    return Response.json({ rows:[{ uid:"1234567890", nickname:"Fixture", registeredAt:null, registration:"legacy", allowed:true, encrypted_password:"secret" }] });
  });
  assert.equal((await result.json()).rows[0].encrypted_password, undefined);
  assert.equal((await restrictedPages.fetch(new Request(url), {...env, RESTRICTED_SITE_PASSWORD:"z".repeat(32)})).status, 401);
});
test("catalogue missing-field audit exposes absent and invalid coordinate values without fabricating them", () => {
  assert.ok(catalogueGaps({ lat:0,lon:0 }).includes("坐标"));
  assert.ok(catalogueGaps({ lat:999,lon:139 }).includes("坐标"));
  assert.ok(!catalogueGaps({ lat:35.6,lon:139.7 }).includes("坐标"));
  assert.ok(!catalogueGaps({ station_names:"verified station", min:1000, verified_menu_items:[{id:"test"}] }).includes("最近车站"));
});
