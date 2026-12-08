import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { accountSnapshot } from "../app/account/sync.mjs";
import { claimPassport, createUserState, placeAward, reprintStamp } from "../app/passport/model.mjs";

// Run against ephemeral PostgreSQL through a local PGlite installation, with
// only the Supabase roles/auth.uid contract mirrored. No network is used.
const [entry] = process.argv.slice(2);
if (!entry) throw new Error("Pass the path to @electric-sql/pglite/dist/index.js");
const { PGlite } = await import(pathToFileURL(resolve(entry)));
const db = new PGlite();
const alice = "aaaa0000-0000-0000-0000-000000000001";
const bob = "bbbb0000-0000-0000-0000-000000000002";
const owner = async (id) => {
  await db.exec("reset role; set role authenticated;");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
};
const read = async () => (await db.query("select public.fp_account_read() result")).rows[0].result;
const write = async (revision, snapshot) => (await db.query(
  "select public.fp_account_write($1, $2::jsonb) result", [revision, JSON.stringify(snapshot)] )).rows[0].result;

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    insert into auth.users values ('${alice}'), ('${bob}');
  `);
  await db.exec(await readFile(new URL("../supabase/migrations/20261208002000_account_pilot.sql", import.meta.url), "utf8"));
  await db.exec("set role anon");
  await assert.rejects(read, /permission denied/);
  await owner(alice);
  await assert.rejects(db.query("select * from fp_account.profiles"), /permission denied/);
  await assert.rejects(db.query("select public.fp_account_take_limit(array[]::text[],1,1)"), /permission denied/);
  await db.query("select public.fp_account_nickname('Alice')");
  const claimed = claimPassport(createUserState(), { continentId: "europe" });
  const placed = placeAward(claimed, { awardId: "journey:begins", pageIndex: 0, x: .2, y: .3 }).state;
  assert.deepEqual(await write(0, accountSnapshot(placed)), { conflict: false, revision: 1 });
  await owner(bob);
  assert.deepEqual(await read(), { revision: 0, snapshot: null, nickname: null });
  await db.query("select public.fp_account_nickname('Bob')");
  await assert.rejects(write(0, { ...accountSnapshot(createUserState()), visits: [{ photoData: "private" }] }), /invalid snapshot/);
  const bobResult = await write(0, accountSnapshot(createUserState()));
  assert.equal(bobResult.revision, 1);
  await owner(alice);
  assert.equal((await read()).nickname, "Alice");
  const prior = placed.placements[0];
  const moved = reprintStamp(placed, { placementId: prior.id, volumeId: prior.volumeId, pageIndex: 1, x: .4, y: .6, reprintId: "one" }).state;
  await assert.rejects(write(1, { ...accountSnapshot(placed), placements: [] }), /invalid stamp reconciliation/);
  assert.deepEqual(await write(1, accountSnapshot(moved)), { conflict: false, revision: 2 });
  assert.deepEqual(await write(1, accountSnapshot(placed)), { conflict: true, revision: 2 });
  assert.deepEqual(await write(2, accountSnapshot(moved)), { conflict: false, revision: 2 });
  await assert.rejects(write(2, accountSnapshot(placed)), /invalid stamp reconciliation/);
  await owner(bob);
  assert.equal((await read()).snapshot.placements.length, 0);
  await db.exec("reset role; set role service_role");
  const key = "otp_email:" + "a".repeat(64);
  assert.equal((await db.query("select public.fp_account_take_limit($1,1,1) result", [[key]])).rows[0].result, true);
  assert.equal((await db.query("select public.fp_account_take_limit($1,1,1) result", [[key]])).rows[0].result, false);
  await db.exec("reset role");
  await db.query("delete from auth.users where id=$1", [alice]);
  assert.equal((await db.query("select count(*)::int count from fp_account.profiles")).rows[0].count, 1);
  await owner(bob);
  assert.equal((await read()).nickname, "Bob");
  console.log("PostgreSQL: anon denial, default grants, Alice/Bob isolation, private-field rejection, CAS, reprint replay, rate limiting, account cascade passed.");
} finally { await db.close(); }
