#!/usr/bin/env node
// Read-only preflight for the RC6 authentication rollout.
// It never writes to Supabase or Cloudflare and never prints secret values.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const envFile = process.env.REMOTE_ENV_FILE ||
  join(process.env.USERPROFILE || homedir(), ".food-passport", "supabase.env");
const fileEnv = {};
if (existsSync(envFile)) {
  for (const raw of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const index = line.indexOf("=");
    if (index < 1) continue;
    const key = line.slice(0, index).trim();
    let value = line.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
      value = value.slice(1, -1);
    fileEnv[key] = value;
  }
}
const env = { ...fileEnv, ...process.env };
const strict = env.REMOTE_STRICT === "true";
const projectRef = env.SUPABASE_PROJECT_REF || "ntlovpzuiurbhfnxgbql";
const token = env.SUPABASE_ACCESS_TOKEN;
const dbUrl = env.SUPABASE_DB_URL;
const legacySite = "https://foodpassport.net";
const newSite = "https://culipassia.com";
const stage = process.argv.includes("--migration-live") ? "live" :
  process.argv.includes("--migration-preview") ? "preview" : null;
const expectedSite = stage === "live" ? newSite : legacySite;

const checks = [];
function check(name, status, detail = "") {
  checks.push({ name, status, detail });
  const label = status.toUpperCase().padEnd(5);
  console.log(`[${label}] ${name}${detail ? ` — ${detail}` : ""}`);
}
function pass(name, detail) { check(name, "pass", detail); }
function warn(name, detail) { check(name, "warn", detail); }
function fail(name, detail) { check(name, "fail", detail); }
function skip(name, detail) { check(name, "skip", detail); }

const callbackOrigins = [legacySite, newSite];
if (stage === "preview") {
  const previewOrigin = env.MIGRATION_PREVIEW_ORIGIN?.replace(/\/$/, "");
  const preview = URL.canParse(previewOrigin) ? new URL(previewOrigin) : null;
  if (preview?.protocol === "https:" && preview.origin === previewOrigin &&
      !callbackOrigins.includes(preview.origin)) {
    callbackOrigins.push(preview.origin);
  } else {
    fail("migration.preview_origin", "Set MIGRATION_PREVIEW_ORIGIN to the independent HTTPS preview origin");
  }
}

if (!token) {
  skip("Supabase Auth config", "SUPABASE_ACCESS_TOKEN not set");
} else {
  try {
    const response = await fetch(`https://api.supabase.com/v1/projects/${encodeURIComponent(projectRef)}/config/auth`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }
    });
    if (!response.ok) throw new Error(`management API ${response.status}`);
    const config = await response.json();
    const expect = (name, actual, ok, detail) => ok ? pass(name, detail) : fail(name, detail);
    expect("auth.email_provider", config.external_email_enabled, config.external_email_enabled === true,
      `external_email_enabled=${config.external_email_enabled}`);
    expect("auth.confirm_email", config.mailer_autoconfirm, config.mailer_autoconfirm === false,
      `mailer_autoconfirm=${config.mailer_autoconfirm}`);
    expect("auth.password_min_length", config.password_min_length, Number(config.password_min_length) >= 8,
      `password_min_length=${config.password_min_length}`);
    expect("auth.captcha", config.security_captcha_enabled, config.security_captcha_enabled === true,
      `enabled=${config.security_captcha_enabled}`);
    expect("auth.captcha_provider", config.security_captcha_provider,
      String(config.security_captcha_provider || "").toLowerCase() === "turnstile",
      `provider=${config.security_captcha_provider}`);
    expect("auth.site_url", config.site_url, config.site_url === expectedSite, `site_url=${config.site_url}`);
    if (stage) {
      const redirects = new Set(String(config.uri_allow_list || "").split(",").map((url) => url.trim()));
      for (const origin of callbackOrigins) {
        const callback = `${origin}/api/account/oauth-callback`;
        const present = redirects.has(`${callback}?state=*`) || redirects.has(`${callback}*`);
        expect("auth.oauth_callback", callback, present, `${callback} (state parameter required)`);
      }
    }
    expect("auth.current_password", config.security_update_password_require_current_password,
      config.security_update_password_require_current_password === true,
      `require_current_password=${config.security_update_password_require_current_password}`);
  } catch (error) {
    fail("Supabase Auth config", error.message);
  }
}

if (!dbUrl) {
  skip("Supabase database", "SUPABASE_DB_URL not set");
} else {
  let client;
  try {
    const { Client } = await import("pg");
    client = new Client({ connectionString: dbUrl,
      ssl: /supabase\.(co|com)/.test(dbUrl) ? { rejectUnauthorized: false } : undefined });
    await client.connect();
    const one = async (sql) => (await client.query(sql)).rows[0] || {};
    const column = await one(`select is_nullable from information_schema.columns
      where table_schema = 'fp_account' and table_name = 'profiles' and column_name = 'uid'`);
    column.is_nullable ? pass("db.profiles.uid", `nullable=${column.is_nullable}`) :
      fail("db.profiles.uid", "missing");
    const registry = await one(`select c.relrowsecurity from pg_class c
      where c.oid = to_regclass('fp_account.uid_registry')`);
    if (!registry.relrowsecurity && registry.relrowsecurity !== false) fail("db.uid_registry", "missing");
    else pass("db.uid_registry", `rls=${registry.relrowsecurity}`);
    const invited = await one("select count(*)::int count from fp_account.invited_emails");
    pass("db.invited_emails", `rows=${invited.count}`);
    const signatures = (await client.query(`select p.oid::regprocedure::text signature
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in
        ('fp_account_read','fp_account_write','fp_account_nickname','fp_account_new_uid',
         'fp_account_assign_uid','fp_account_protect_uid','fp_account_retire_uid')
      order by signature`)).rows.map((row) => row.signature);
    const required = ["fp_account_nickname(text)", "fp_account_read()", "fp_account_write(bigint,jsonb)",
      "fp_account_assign_uid()", "fp_account_new_uid()", "fp_account_protect_uid()", "fp_account_retire_uid()"];
    const missing = required.filter((name) => !signatures.includes(name));
    missing.length ? fail("db.functions", `missing=${missing.join(", ")}`) :
      pass("db.functions", `${required.length} signatures present`);
    const privileges = await one(`select
      has_function_privilege('authenticated','public.fp_account_new_uid()','execute') new_uid,
      has_function_privilege('authenticated','public.fp_account_assign_uid()','execute') assign_uid,
      has_function_privilege('authenticated','public.fp_account_retire_uid()','execute') retire_uid,
      has_function_privilege('authenticated','public.fp_account_protect_uid()','execute') protect_uid,
      has_table_privilege('authenticated','fp_account.uid_registry','select') registry_read`);
    const bad = Object.entries(privileges).filter(([, value]) => value === true).map(([key]) => key);
    bad.length ? fail("db.permissions", `unexpected=${bad.join(", ")}`) :
      pass("db.permissions", "authenticated has no UID generator/registry access");
  } catch (error) {
    fail("Supabase database", error.message);
  } finally {
    await client?.end().catch(() => {});
  }
}

const failures = checks.filter((item) => item.status === "fail");
const skipped = checks.filter((item) => item.status === "skip");
console.log(`\nSUMMARY pass=${checks.filter((item) => item.status === "pass").length} ` +
  `fail=${failures.length} skip=${skipped.length}`);
if (strict && (failures.length || skipped.length)) {
  console.error("STRICT preflight failed; remote changes must not proceed.");
  process.exitCode = 1;
}
