import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import net from "node:net";
import EmbeddedPostgres from "embedded-postgres";

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

const alice = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const snapshot = {
  schemaVersion: 3, locale: "zh-CN", passport: null, volumes: [], visits: [], awards: [],
  placements: [], favorites: [], settings: { reminders: false, dietaryPreferences: { halal: false, vegetarian: false } }
};

test("real PostgreSQL accepts first-write guest tombstones and persists them", { timeout: 180000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "food-passport-first-write-"));
  const port = await freePort();
  const pg = new EmbeddedPostgres({
    databaseDir: dir, user: "postgres", password: "postgres", port,
    persistent: false, autoRehydrateSymlinks: true, onLog: () => {}, onError: () => {}
  });
  let client;
  try {
    await pg.initialise();
    await pg.start();
    client = pg.getPgClient();
    await client.connect();
    await client.query(`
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
    for (const file of ["20261208002000_account_pilot.sql", "20261209002000_invited_auth_users.sql",
      "20261209004000_public_uid.sql", "20261209005000_account_rpc_allowlist.sql",
      "20261210000000_public_id.sql", "20261210001000_rpc_write_gate.sql",
      "20261211000000_visit_revocation.sql", "20261212000000_uid_numeric.sql",
      "20261212010000_first_write_tombstones.sql", "20261220000000_memorial_revocation.sql",
      "20261221000000_cross_passport_reprint.sql"]) {
      await client.query(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
    }
    await client.query("insert into fp_account.invited_emails(email) values ('alice@example.invalid')");

    await client.query("set role authenticated");
    await client.query("select set_config('request.jwt.claim.sub', $1, false)", [alice]);

    const first = { ...snapshot, visitTombstones: ["visit-deleted-before-registration"] };
    const one = await client.query("select public.fp_account_write(0, $1::jsonb) v", [JSON.stringify(first)]);
    assert.deepEqual(one.rows[0].v, { conflict: false, revision: 1 });

    const stored = await client.query("select public.fp_account_read() v");
    assert.deepEqual(stored.rows[0].v.snapshot.visitTombstones, ["visit-deleted-before-registration"]);

    const two = await client.query("select public.fp_account_write(1, $1::jsonb) v",
      [JSON.stringify({ ...first, locale: "en-US" })]);
    assert.deepEqual(two.rows[0].v, { conflict: false, revision: 2 });

    await assert.rejects(
      client.query("select public.fp_account_write(2, $1::jsonb) v",
        [JSON.stringify({ ...first, visitTombstones: ["visit-never-existed"] })]),
      /invalid visit tombstone/
    );
    const visit = { id: "visit-1", restaurantId: "restaurant-1" };
    const award = { id: "geo-region:east-asia", type: "geographic-region", subjectId: "east-asia",
      awardedAt: "2026-12-19T00:00:00Z", sourceVisitId: visit.id, status: "pending" };
    const earned = { ...first, visits: [visit], awards: [award] };
    const ready = await client.query("select public.fp_account_write(2, $1::jsonb) v", [JSON.stringify(earned)]);
    assert.equal(ready.rows[0].v.revision, 3);
    const record = { awardId: award.id, sourceVisitId: award.sourceVisitId,
      awardedAt: award.awardedAt, visitId: visit.id, ruleVersion: 1 };
    const revoked = { ...first, visitTombstones: [...first.visitTombstones, visit.id], memorialRevocations: [record] };
    await assert.rejects(client.query("select public.fp_account_write(3, $1::jsonb)", [JSON.stringify({ ...revoked, memorialRevocations: [] })]), /invalid award revocation/);
    const removed = await client.query("select public.fp_account_write(3, $1::jsonb) v", [JSON.stringify(revoked)]);
    assert.equal(removed.rows[0].v.revision, 4);
    await assert.rejects(client.query("select public.fp_account_write(4, $1::jsonb)", [JSON.stringify({ ...revoked, awards: [award] })]), /invalid memorial revocation/);
    const stale = await client.query("select public.fp_account_write(3, $1::jsonb) v", [JSON.stringify(earned)]);
    assert.deepEqual(stale.rows[0].v, { conflict: true, revision: 4 });
    const later = { ...award, sourceVisitId: "visit-new", awardedAt: "2026-12-20T00:00:00Z" };
    const reearned = { ...revoked, visits: [{ id: "visit-new", restaurantId: "restaurant-2" }], awards: [later] };
    assert.equal((await client.query("select public.fp_account_write(4, $1::jsonb) v", [JSON.stringify(reearned)])).rows[0].v.revision, 5);
    const book1 = { id: "book1", continentId: "asia", pageIds: ["p1"] };
    const book2 = { id: "book2", continentId: "europe", pageIds: ["p2"] };
    const placement = { id: "placement1", awardId: later.id, volumeId: book1.id, pageIndex: 0, pageId: "p1", x: .5, y: .5, placedAt: "2026-12-20T01:00:00Z" };
    const placed = { ...reearned, volumes: [book1, book2], awards: [{ ...later, status: "placed", placementId: placement.id }], placements: [placement] };
    assert.equal((await client.query("select public.fp_account_write(5, $1::jsonb) v", [JSON.stringify(placed)])).rows[0].v.revision, 6);
    const moved = { ...placement, volumeId: book2.id, pageId: "p2", reprintId: "cross-book", reprintedAt: "2026-12-21T01:00:00Z" };
    await assert.rejects(client.query("select public.fp_account_write(6, $1::jsonb)", [JSON.stringify({ ...placed, placements: [{ ...moved, pageId: "invalid" }] })]), /invalid stamp reconciliation/);
    assert.equal((await client.query("select public.fp_account_write(6, $1::jsonb) v", [JSON.stringify({ ...placed, placements: [moved] })])).rows[0].v.revision, 7);
    await assert.rejects(client.query("select public.fp_account_write(7, $1::jsonb)", [JSON.stringify({ ...placed, placements: [{ ...moved, reprintId: "second" }] })]), /invalid stamp reconciliation/);
  } finally {
    if (client) await client.end().catch(() => {});
    await pg.stop().catch(() => {});
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});
