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

const hookAllow = (email) => ["select public.fp_account_allow_invited_user($1::jsonb) value",
  [JSON.stringify({ user: { email } })]];

test("registration and revocation interleaving is detected and compensated", { timeout: 180000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "food-passport-invite-pg-"));
  const port = await freePort();
  const pg = new EmbeddedPostgres({
    databaseDir: dir, user: "postgres", password: "postgres", port,
    persistent: false, autoRehydrateSymlinks: true, onLog: () => {}, onError: () => {}
  });
  let setup, signup, revoke;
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
      create table auth.users (id uuid primary key, email text, created_at timestamptz not null default now());
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    `);
    for (const file of ["20261208002000_account_pilot.sql", "20261209002000_invited_auth_users.sql",
      "20261209003000_invited_access_token.sql", "20261215000000_invite_management.sql"]) {
      await setup.query(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
    }
    const email = "raced@example.invalid";
    await setup.query("insert into fp_account.invited_emails(email) values ($1)", [email]);

    signup = pg.getPgClient();
    revoke = pg.getPgClient();
    await Promise.all([signup.connect(), revoke.connect()]);

    // Signup checks the invite, then pauses before committing the user.
    await signup.query("begin");
    const allowed = await signup.query(...hookAllow(email));
    assert.deepEqual(allowed.rows[0].value, {});

    // Revoke runs in a separate transaction while the user is not yet visible.
    const revoked = await revoke.query("select public.fp_account_invite_revoke($1, 'tester') value", [email]);
    assert.equal(revoked.rows[0].value, "revoked");

    await signup.query("insert into auth.users(id, email) values (gen_random_uuid(), $1)", [email]);
    await signup.query("commit");

    const invite = await setup.query("select count(*)::int n from fp_account.invited_emails where email = $1", [email]);
    assert.equal(invite.rows[0].n, 0);
    const user = await setup.query("select id from auth.users where email = $1", [email]);
    assert.equal(user.rows.length, 1);

    // Intermediate state: account exists, token hook denies.
    const denied = await setup.query(
      "select public.fp_account_require_invited_token(jsonb_build_object('user_id', $1::text, 'authentication_method', 'password')) value",
      [user.rows[0].id]);
    assert.equal(denied.rows[0].value.error.message, "Account access is restricted to invited email addresses");

    // Reconcile restores the invite and unblocks token issuance.
    const restored = await setup.query("select public.fp_account_invite_reconcile() value");
    assert.equal(restored.rows[0].value, 1);
    const again = await setup.query("select count(*)::int n from fp_account.invited_emails where email = $1", [email]);
    assert.equal(again.rows[0].n, 1);
    const token = await setup.query(
      "select public.fp_account_require_invited_token(jsonb_build_object('user_id', $1::text, 'authentication_method', 'password')) value",
      [user.rows[0].id]);
    assert.equal(token.rows[0].value.user_id, user.rows[0].id);

    // Once the account is visible, revoke is refused.
    const blocked = await setup.query("select public.fp_account_invite_revoke($1, 'tester') value", [email]);
    assert.equal(blocked.rows[0].value, "registered");

    // A normal revoke without an account is not resurrected by reconcile.
    const pending = "pending@example.invalid";
    await setup.query("insert into fp_account.invited_emails(email) values ($1)", [pending]);
    assert.equal((await setup.query("select public.fp_account_invite_revoke($1, 'tester') value", [pending]))
      .rows[0].value, "revoked");
    assert.equal((await setup.query("select public.fp_account_invite_reconcile() value")).rows[0].value, 0);
    assert.equal((await setup.query("select count(*)::int n from fp_account.invited_emails where email = $1", [pending]))
      .rows[0].n, 0);

    // Deleted account can be invited again and pass both hooks.
    const returning = "returning@example.invalid";
    await setup.query("insert into fp_account.invited_emails(email) values ($1)", [returning]);
    const returningUser = (await setup.query(
      "insert into auth.users(id, email) values (gen_random_uuid(), $1) returning id", [returning])).rows[0].id;
    await setup.query("delete from auth.users where id = $1", [returningUser]);
    assert.equal((await setup.query("select public.fp_account_invite_revoke($1, 'tester') value", [returning]))
      .rows[0].value, "revoked");
    await setup.query("insert into fp_account.invited_emails(email) values ($1)", [returning]);
    assert.deepEqual((await setup.query(...hookAllow(returning))).rows[0].value, {});

    // Revoking cancels queued mail; re-inviting enqueues a fresh task.
    const first = (await setup.query("select public.fp_account_invite_outbox_enqueue($1,$2,$3,$4) id",
      [returning, "zh-CN", "invite", "invite:returning:first"])).rows[0].id;
    await setup.query("select public.fp_account_invite_revoke($1, 'tester')", [returning]);
    assert.equal((await setup.query("select status from fp_account.invite_outbox where id = $1", [first]))
      .rows[0].status, "cancelled");
    await setup.query("insert into fp_account.invited_emails(email) values ($1)", [returning]);
    const second = (await setup.query("select public.fp_account_invite_outbox_enqueue($1,$2,$3,$4) id",
      [returning, "ja-JP", "invite", "invite:returning:second"])).rows[0].id;
    assert.notEqual(second, first);
    assert.equal((await setup.query("select status from fp_account.invite_outbox where id = $1", [second]))
      .rows[0].status, "queued");
  } finally {
    if (signup) await signup.end().catch(() => {});
    if (revoke) await revoke.end().catch(() => {});
    if (setup) await setup.end().catch(() => {});
    await pg.stop().catch(() => {});
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});
