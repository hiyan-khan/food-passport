import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import net from "node:net";
import EmbeddedPostgres from "embedded-postgres";

const alice = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const limitKey = `google_id_token:${"a".repeat(64)}`;
const otherLimitKey = `google_id_token:${"b".repeat(64)}`;
const oldLimitKey = `google_id_token:${"c".repeat(64)}`;
const recentLimitKey = `google_id_token:${"d".repeat(64)}`;
const newLimitKey = `google_id_token:${"e".repeat(64)}`;
const snapshot = (favorite) => ({
  schemaVersion: 3, locale: "zh-CN", passport: null, volumes: [], visits: [], awards: [],
  placements: [], favorites: [{ restaurantId: favorite, addedAt: "2026-12-29T00:00:00Z" }],
  settings: { reminders: false, dietaryPreferences: { halal: false, vegetarian: false } }
});

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
async function owner(client) {
  await client.query("reset role");
  await client.query("select set_config('request.jwt.claim.sub', '', false)");
}
async function asUser(client, id) {
  await client.query("reset role; set role authenticated;");
  await client.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
}

test("real PostgreSQL serializes replay buckets and snapshot v3 optimistic revisions across connections", { timeout: 180000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "food-passport-native-pg-"));
  const port = await freePort();
  const pg = new EmbeddedPostgres({
    databaseDir: dir, user: "postgres", password: "postgres", port,
    persistent: false, autoRehydrateSymlinks: true,
    onLog: () => {}, onError: () => {}
  });
  let setup;
  try {
    await pg.initialise();
    await pg.start();
    setup = pg.getPgClient();
    await setup.connect();
    await setup.query(`
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin;
      create role supabase_auth_admin nologin;
      create schema auth;
      create table auth.users (id uuid primary key, email text,
        raw_app_meta_data jsonb, created_at timestamptz not null default now());
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      insert into auth.users(id, email, raw_app_meta_data)
        values ('${alice}', 'alice@example.invalid',
          '{"food_passport_registration":"complete","food_passport_password_required":false}'::jsonb);
    `);
    for (const file of ["20261208002000_account_pilot.sql", "20261209001000_deny_direct_auth_email.sql",
      "20261209002000_invited_auth_users.sql", "20261209003000_invited_access_token.sql",
      "20261209004000_public_uid.sql", "20261209005000_account_rpc_allowlist.sql",
      "20261210000000_public_id.sql", "20261210001000_rpc_write_gate.sql",
      "20261211000000_visit_revocation.sql", "20261212000000_uid_numeric.sql",
      "20261212010000_first_write_tombstones.sql", "20261220000000_memorial_revocation.sql",
      "20261221000000_cross_passport_reprint.sql"]) {
      await setup.query(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
    }
    await setup.query("insert into fp_account.invited_emails(email) values ('alice@example.invalid')");

    const first = pg.getPgClient();
    const second = pg.getPgClient();
    await Promise.all([first.connect(), second.connect()]);

    // Multiple Worker isolates share the same PostgreSQL row lock: only one
    // concurrent request can consume a Google ID token replay bucket.
    await owner(first);
    await owner(second);
    const [takeA, takeB] = await Promise.all([
      first.query("select public.fp_account_take_limit(array[$1]::text[], 65, 1) allowed", [limitKey]),
      second.query("select public.fp_account_take_limit(array[$1]::text[], 65, 1) allowed", [limitKey])
    ]);
    assert.deepEqual([takeA.rows[0].allowed, takeB.rows[0].allowed].sort(), [false, true]);
    assert.equal((await setup.query(
      "select public.fp_account_take_limit(array[$1]::text[], 65, 1) allowed", [limitKey])).rows[0].allowed, false);
    assert.equal((await setup.query(
      "select public.fp_account_take_limit(array[$1]::text[], 65, 1) allowed", [otherLimitKey])).rows[0].allowed, true);

    // Opportune cleanup removes attempt buckets older than two days on the
    // next rate-limit call while keeping active/recent buckets.
    await setup.query(
      `insert into fp_account.attempts(bucket, window_at, count)
       values ($1, clock_timestamp() - interval '3 days', 1),
              ($2, clock_timestamp() - interval '1 day', 1)`, [oldLimitKey, recentLimitKey]);
    assert.equal((await setup.query(
      "select public.fp_account_take_limit(array[$1]::text[], 65, 1) allowed", [newLimitKey])).rows[0].allowed, true);
    const remaining = (await setup.query(
      "select bucket from fp_account.attempts where bucket = any($1::text[]) order by bucket",
      [[oldLimitKey, recentLimitKey, newLimitKey]])).rows.map((row) => row.bucket);
    assert.deepEqual(remaining, [recentLimitKey, newLimitKey].sort());

    // Concurrent snapshot v3 writes at the same revision: one wins and the
    // other must receive an optimistic conflict without silently losing data.
    await Promise.all([asUser(first, alice), asUser(second, alice)]);
    const [writeA, writeB] = await Promise.all([
      first.query("select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(snapshot("fav-a"))]),
      second.query("select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(snapshot("fav-b"))])
    ]);
    const results = [writeA.rows[0].result, writeB.rows[0].result];
    const winner = results.find((result) => result.conflict === false);
    const loser = results.find((result) => result.conflict === true);
    assert.deepEqual(winner, { conflict: false, revision: 1 });
    assert.deepEqual(loser, { conflict: true, revision: 1 });
    const stored = (await first.query("select public.fp_account_read() result")).rows[0].result;
    assert.equal(stored.revision, 1);
    assert.equal(stored.snapshot.favorites.length, 1);

    // Client retry: read current revision, reconcile both favorites, write with
    // expectedRevision=1 succeeds and preserves both without loss.
    const merged = { ...stored.snapshot,
      favorites: [{ restaurantId: "fav-a", addedAt: "2026-12-29T00:00:00Z" },
        { restaurantId: "fav-b", addedAt: "2026-12-29T00:00:00Z" }] };
    const retry = await second.query("select public.fp_account_write(1, $1::jsonb) result", [JSON.stringify(merged)]);
    assert.deepEqual(retry.rows[0].result, { conflict: false, revision: 2 });
    const finalState = (await first.query("select public.fp_account_read() result")).rows[0].result;
    assert.equal(finalState.revision, 2);
    assert.deepEqual(finalState.snapshot.favorites.map((favorite) => favorite.restaurantId).sort(),
      ["fav-a", "fav-b"]);

    // A stale writer still presenting revision 1 is rejected as a conflict.
    const stale = await first.query("select public.fp_account_write(1, $1::jsonb) result",
      [JSON.stringify(snapshot("stale-fav"))]);
    assert.deepEqual(stale.rows[0].result, { conflict: true, revision: 2 });

    await Promise.all([first.end(), second.end()]);
  } finally {
    await setup?.end().catch(() => {});
    await pg.stop().catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
});
