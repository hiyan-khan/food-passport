import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import net from "node:net";
import EmbeddedPostgres from "embedded-postgres";

const alice = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const bob = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const charlie = "cccccccc-cccc-cccc-cccc-cccccccccccc";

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

test("real PostgreSQL concurrent UID allocation and retired-UID rebinding", { timeout: 180000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "food-passport-pg-"));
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
      create table auth.users (id uuid primary key, email text);
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      insert into auth.users values
        ('${alice}', 'alice@example.invalid'),
        ('${bob}', 'bob@example.invalid');
    `);
    for (const file of ["20261208002000_account_pilot.sql", "20261209002000_invited_auth_users.sql",
      "20261209004000_public_uid.sql", "20261209005000_account_rpc_allowlist.sql", "20261212000000_uid_numeric.sql"]) {
      await setup.query(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
    }
    await setup.query("insert into fp_account.invited_emails(email) values ('alice@example.invalid'), ('bob@example.invalid')");

    const first = pg.getPgClient();
    const second = pg.getPgClient();
    await Promise.all([first.connect(), second.connect()]);
    await Promise.all([asUser(first, alice), asUser(second, alice)]);
    const [a, b] = await Promise.all([
      first.query("select public.fp_account_read() result"),
      second.query("select public.fp_account_read() result")
    ]);
    assert.match(a.rows[0].result.uid, /^[1-9][0-9]{9}$/);
    assert.equal(a.rows[0].result.uid, b.rows[0].result.uid);
    await owner(setup);
    assert.equal((await setup.query("select count(*)::int count from fp_account.uid_registry where user_id = $1", [alice])).rows[0].count, 1);

    await Promise.all([asUser(first, alice), asUser(second, bob)]);
    const [byAlice, byBob] = await Promise.all([
      first.query("select public.fp_account_read() result"),
      second.query("select public.fp_account_read() result")
    ]);
    assert.notEqual(byAlice.rows[0].result.uid, byBob.rows[0].result.uid);
    await owner(setup);
    assert.equal((await setup.query("select count(*)::int count from fp_account.uid_registry where user_id is null")).rows[0].count, 0);

    const retiredUid = byAlice.rows[0].result.uid;
    await setup.query("delete from auth.users where id = $1", [alice]);
    const retired = await setup.query("select user_id, retired_at from fp_account.uid_registry where uid = $1", [retiredUid]);
    assert.equal(retired.rows[0].user_id, null);
    assert.ok(retired.rows[0].retired_at);

    await setup.query("insert into auth.users values ($1, 'charlie@example.invalid')", [charlie]);
    await setup.query("insert into fp_account.invited_emails(email) values ('charlie@example.invalid')");
    await assert.rejects(
      setup.query("insert into fp_account.profiles(user_id, uid) values ($1, $2)", [charlie, retiredUid]),
      /uid_must_be_generated/
    );
    const unchanged = await setup.query("select user_id from fp_account.uid_registry where uid = $1", [retiredUid]);
    assert.equal(unchanged.rows[0].user_id, null);
    await Promise.all([first.end(), second.end()]);
  } finally {
    await setup?.end().catch(() => {});
    await pg.stop().catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
});
