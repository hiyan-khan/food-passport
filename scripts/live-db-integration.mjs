#!/usr/bin/env node
// Live PostgreSQL integration test. Writes happen inside one transaction and
// are always rolled back; no existing user or profile is modified.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import pg from "pg";

const envFile = process.env.REMOTE_ENV_FILE || join(process.env.USERPROFILE || homedir(), ".food-passport", "supabase.env");
if (existsSync(envFile)) {
  for (const raw of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const at = line.indexOf("=");
    if (at < 1) continue;
    const key = line.slice(0, at).trim();
    let value = line.slice(at + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
      value = value.slice(1, -1);
    if (!process.env[key]) process.env[key] = value;
  }
}
if (!process.env.SUPABASE_DB_URL) throw new Error("SUPABASE_DB_URL is required");
const client = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false } });
const snapshot = { schemaVersion: 3, locale: "zh-CN", passport: null, volumes: [], visits: [],
  awards: [], placements: [], favorites: [], settings: { reminders: false,
    dietaryPreferences: { halal: false, vegetarian: false } } };
const users = {
  pending: { id: randomUUID(), email: `pending-${randomUUID()}@example.invalid`,
    meta: { provider: "email", providers: ["email"], food_passport_registration: "pending" } },
  passwordRequired: { id: randomUUID(), email: `required-${randomUUID()}@example.invalid`,
    meta: { provider: "email", providers: ["email"], food_passport_registration: "complete",
      food_passport_passwordless: true, food_passport_password_required: true } },
  passwordSet: { id: randomUUID(), email: `set-${randomUUID()}@example.invalid`,
    meta: { provider: "email", providers: ["email"], food_passport_registration: "complete",
      food_passport_password_set: true, food_passport_password_required: false } },
  google: { id: randomUUID(), email: `google-${randomUUID()}@example.invalid`,
    meta: { provider: "google", providers: ["google"], food_passport_registration: "complete",
      food_passport_passwordless: true } }
};
const reported = {};
const asUser = async (id) => {
  await client.query("reset role");
  await client.query("set local role authenticated");
  await client.query("select set_config('request.jwt.claim.sub',$1,true)", [id]);
};
const structural = async (id, sql, params = []) => {
  await asUser(id);
  return client.query(sql, params);
};
const asAdmin = () => client.query("reset role");
let failureCount = 0;
const expectFailure = async (label, promise) => {
  const savepoint = `expected_failure_${++failureCount}`;
  await client.query(`savepoint ${savepoint}`);
  try {
    await promise;
    throw new Error(`${label} unexpectedly succeeded`);
  } catch (error) {
    if (/unexpectedly succeeded/.test(error.message)) throw error;
    await client.query(`rollback to savepoint ${savepoint}`);
    reported[label] = "blocked";
  }
};
try {
  await client.connect();
  await client.query("begin");
  for (const user of Object.values(users)) {
    await client.query(
      "insert into auth.users(id,email,raw_app_meta_data,email_confirmed_at) values ($1,$2,$3,now())",
      [user.id, user.email, user.meta]);
    await client.query("insert into fp_account.invited_emails(email) values ($1)", [user.email]);
  }
  await client.query(
    "insert into auth.identities(id,user_id,provider_id,provider,identity_data,created_at,updated_at) values ($1,$2,$3,'google',$4,now(),now())",
    [randomUUID(), users.google.id, `google-${users.google.id}`,
      { sub: users.google.id, email: users.google.email }]);

  const pendingRead = await structural(users.pending.id, "select public.fp_account_read() result");
  if (!pendingRead.rows[0].result.public_id) throw new Error("pending profile has no public_id");
  await expectFailure("pending_write", structural(users.pending.id,
    "select public.fp_account_write(0,$1::jsonb)", [JSON.stringify(snapshot)]));
  await expectFailure("pending_nickname", structural(users.pending.id,
    "select public.fp_account_nickname('Pending')"));
  await expectFailure("pending_public_id", structural(users.pending.id,
    "select public.fp_account_public_id('pending_public')"));

  await expectFailure("password_required_write", structural(users.passwordRequired.id,
    "select public.fp_account_write(0,$1::jsonb)", [JSON.stringify(snapshot)]));
  await expectFailure("password_required_nickname", structural(users.passwordRequired.id,
    "select public.fp_account_nickname('Required')"));

  const saved = await structural(users.passwordSet.id,
    "select public.fp_account_write(0,$1::jsonb) result", [JSON.stringify(snapshot)]);
  if (saved.rows[0].result.conflict !== false) throw new Error("password-set write failed");
  await structural(users.passwordSet.id, "select public.fp_account_nickname('Password Set')");
  await structural(users.passwordSet.id, "select public.fp_account_public_id('password_set')");

  const googleSaved = await structural(users.google.id,
    "select public.fp_account_write(0,$1::jsonb) result", [JSON.stringify(snapshot)]);
  if (googleSaved.rows[0].result.conflict !== false) throw new Error("Google write failed");
  await structural(users.google.id, "select public.fp_account_nickname('Google User')");
  const googleRead = await structural(users.google.id, "select public.fp_account_read() result");
  if (googleRead.rows[0].result.uid !== (await structural(users.google.id,
    "select public.fp_account_read() result")).rows[0].result.uid) throw new Error("UID changed");

  const signatures = await asAdmin().then(() => client.query(`select p.oid::regprocedure::text signature
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in
      ('fp_account_read','fp_account_write','fp_account_nickname','fp_account_public_id')
    order by signature`));
  const required = ["fp_account_nickname(text)", "fp_account_public_id(text)",
    "fp_account_read()", "fp_account_write(bigint,jsonb)"];
  if (JSON.stringify(signatures.rows.map((row) => row.signature)) !== JSON.stringify(required))
    throw new Error("old-client RPC signatures changed");
  reported.registration = "pending writes blocked; password-set/Google writes allowed";
  reported.oldClient = "signatures unchanged";
  reported.users = Object.keys(users).length;
  console.log(JSON.stringify(reported));
} finally {
  await client.query("rollback").catch(() => {});
  await client.end().catch(() => {});
}
