// Isolated logical backup/restore drill.
//
// This does NOT replace a real Supabase `pg_dump` / `pg_restore` rehearsal.
// It proves the three required record classes (auth users, fp_account data and
// supabase_migrations records) can be exported and re-imported, in dependency
// order, into a clean database. The production rehearsal still needs the
// project database URL and explicit approval.
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const alice = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const bob = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const snapshot = {
  schemaVersion: 3, locale: "zh-CN", passport: null,
  volumes: [{ id: "volume-asia", number: 1, continentId: "asia", themeId: "asia", pageCount: 8,
    pageIds: Array.from({ length: 8 }, (_, index) => `volume-asia-page-${index + 1}`), activePage: 2,
    createdAt: "2026-12-01T00:00:00Z", unlockedAt: "2026-12-01T00:00:00Z", unlockReason: "visit" }],
  visits: [{ id: "visit-1", restaurantId: "tokyo-samarkand-terrace-9ad8-7530-9a6c-573a",
    visitedOn: "2026-12-01", note: "restore drill", createdAt: "2026-12-01T00:00:00Z" }],
  awards: [{ id: "country:uz", type: "country", subjectId: "uz", continentId: "asia",
    status: "pending", awardedAt: "2026-12-01T00:00:00Z", sourceVisitId: "visit-1" }],
  placements: [], favorites: [], settings: { reminders: true, dietaryPreferences: { halal: true, vegetarian: false } }
};
const migrations = (await readdir(new URL("../supabase/migrations/", import.meta.url)))
  .filter((name) => name.endsWith(".sql")).sort();

async function database(recordMigrations = true) {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create role service_role nologin; create role supabase_auth_admin nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz,
      raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create schema supabase_migrations;
    create table supabase_migrations.schema_migrations (version text primary key, name text not null);
  `);
  for (const name of migrations) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8"));
    if (recordMigrations) await db.query("insert into supabase_migrations.schema_migrations(version, name) values ($1, $2)",
      [name.slice(0, 14), name.replace(/\.sql$/, "")]);
  }
  return db;
}

async function seed(db) {
  await db.query(`insert into auth.users(id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at)
    values ($1, 'alice@example.invalid', '2026-12-01T00:00:00Z', '{"provider":"email"}', '{"locale":"zh-CN"}', '2026-12-01T00:00:00Z'),
           ($2, 'bob@example.invalid', '2026-12-02T00:00:00Z', '{"provider":"email"}', '{"locale":"ja-JP"}', '2026-12-02T00:00:00Z')`,
    [alice, bob]);
  await db.query("insert into fp_account.invited_emails(email, created_at) values ('alice@example.invalid', '2026-12-01T00:00:00Z'), ('bob@example.invalid', '2026-12-02T00:00:00Z')");
  await db.query(`insert into fp_account.profiles(user_id, nickname, snapshot, revision, updated_at)
    values ($1, 'Alice', $2::jsonb, 7, '2026-12-03T00:00:00Z'), ($3, 'Bob', null, 0, '2026-12-03T00:00:00Z')`,
    [alice, JSON.stringify(snapshot), bob]);
  await db.query(`insert into fp_account.attempts(bucket, window_at, count)
    values ('email:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', '2026-12-03T00:00:00Z', 4)`);
}

const classes = [
  ["auth.users", "select id::text, email, email_confirmed_at::text, raw_app_meta_data::text, raw_user_meta_data::text, created_at::text from auth.users order by id"],
  ["fp_account.profiles", "select user_id::text, uid, nickname, snapshot::text, revision::text, updated_at::text from fp_account.profiles order by user_id"],
  ["fp_account.uid_registry", "select uid, user_id::text, created_at::text, retired_at::text from fp_account.uid_registry order by uid"],
  ["fp_account.invited_emails", "select email, created_at::text from fp_account.invited_emails order by email"],
  ["fp_account.attempts", "select bucket, window_at::text, count::text from fp_account.attempts order by bucket"],
  ["supabase_migrations.schema_migrations", "select version, name from supabase_migrations.schema_migrations order by version"]
];

async function exportAll(db) {
  const dump = {};
  for (const [name, sql] of classes) dump[name] = (await db.query(sql)).rows;
  return dump;
}

async function importAll(db, dump) {
  for (const row of dump["auth.users"]) {
    await db.query(`insert into auth.users(id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at)
      values ($1::uuid, $2, $3::timestamptz, $4::jsonb, $5::jsonb, $6::timestamptz)`,
      [row.id, row.email, row.email_confirmed_at, row.raw_app_meta_data, row.raw_user_meta_data, row.created_at]);
  }
  for (const row of dump["fp_account.invited_emails"]) {
    await db.query("insert into fp_account.invited_emails(email, created_at) values ($1, $2::timestamptz)", [row.email, row.created_at]);
  }
  for (const row of dump["fp_account.uid_registry"]) {
    await db.query(`insert into fp_account.uid_registry(uid, user_id, created_at, retired_at)
      values ($1, $2::uuid, $3::timestamptz, $4::timestamptz)`, [row.uid, row.user_id, row.created_at, row.retired_at]);
  }
  // Production restores load rows before triggers are re-enabled; match that so
  // the registry keeps the same public UIDs instead of allocating new ones.
  await db.exec("alter table fp_account.profiles disable trigger fp_account_assign_uid");
  try {
    for (const row of dump["fp_account.profiles"]) {
      await db.query(`insert into fp_account.profiles(user_id, uid, nickname, snapshot, revision, updated_at)
        values ($1::uuid, $2, $3, $4::jsonb, $5::bigint, $6::timestamptz)`,
        [row.user_id, row.uid, row.nickname, row.snapshot, row.revision, row.updated_at]);
    }
  } finally {
    await db.exec("alter table fp_account.profiles enable trigger fp_account_assign_uid");
  }
  for (const row of dump["fp_account.attempts"]) {
    await db.query("insert into fp_account.attempts(bucket, window_at, count) values ($1, $2::timestamptz, $3::integer)",
      [row.bucket, row.window_at, row.count]);
  }
  for (const row of dump["supabase_migrations.schema_migrations"]) {
    await db.query("insert into supabase_migrations.schema_migrations(version, name) values ($1, $2)", [row.version, row.name]);
  }
}

const source = await database(true), target = await database(false);
try {
  await seed(source);
  const dump = await exportAll(source);
  await importAll(target, dump);
  const restored = await exportAll(target);
  for (const [name] of classes) {
    if (JSON.stringify(dump[name]) !== JSON.stringify(restored[name])) {
      throw new Error(`restore mismatch: ${name}`);
    }
  }
  if (dump["auth.users"].length !== 2) throw new Error("auth users missing");
  assert.deepEqual(JSON.parse(restored["fp_account.profiles"].find((row) => row.user_id === alice).snapshot), snapshot);
  if (JSON.stringify(snapshot).includes("photoData")) throw new Error("photo data leaked into export");
  console.log("PASS isolated logical restore drill");
  for (const [name] of classes) console.log(`  ${name}: ${dump[name].length} row(s)`);
  console.log(`  migrations: ${migrations.length}`);
  console.log("  Note: production pg_dump/pg_restore into an isolated Supabase project is still required.");
} finally {
  await source.close();
  await target.close();
}


