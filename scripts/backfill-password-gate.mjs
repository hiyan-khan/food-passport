#!/usr/bin/env node
// One-time backfill for the password gate. Dry-run unless --apply is passed.
// Uses only app_metadata; it does not change user data, passwords or UIDs.
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import pg from "pg";

const apply = process.argv.includes("--apply");

async function connectionString() {
  if (process.env.SUPABASE_DB_URL) return process.env.SUPABASE_DB_URL;
  const path = join(homedir(), ".food-passport", "supabase.env");
  const text = await readFile(path, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const match = line.trim().match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (match) process.env[match[1]] ??= match[2].trim().replace(/^(['"])(.*)\1$/, "$2");
  }
  if (!process.env.SUPABASE_DB_URL) throw new Error("SUPABASE_DB_URL is not configured");
  return process.env.SUPABASE_DB_URL;
}

const client = new pg.Client({ connectionString: await connectionString(), ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  const { rows } = await client.query(`
    select u.id, u.raw_app_meta_data as meta,
      exists(select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google') as google
    from auth.users u
  `);
  const changes = [];
  let googleCount = 0, passwordSet = 0, already = 0;
  for (const row of rows) {
    const meta = row.meta || {};
    const isGoogle = row.google || meta.provider === "google" ||
      (Array.isArray(meta.providers) && meta.providers.includes("google"));
    const hasPassword = meta.food_passport_password_set === true;
    const desired = isGoogle ? false : !hasPassword;
    if (isGoogle) googleCount++;
    else if (hasPassword) passwordSet++;
    if (meta.food_passport_password_required === desired) { already++; continue; }
    changes.push({ id: row.id, desired, meta });
  }
  console.log(JSON.stringify({ total: rows.length, googleCount, passwordSet, alreadyCorrect: already, changes: changes.length, apply }, null, 2));
  if (!apply || changes.length === 0) {
    console.log(apply ? "No changes needed." : "Dry run only. Re-run with --apply to write app_metadata.");
  } else {
    await client.query("begin");
    for (const change of changes) {
      await client.query("update auth.users set raw_app_meta_data = $1 where id = $2", [
        { ...change.meta, food_passport_password_required: change.desired },
        change.id
      ]);
    }
    await client.query("commit");
    console.log(`Updated ${changes.length} account metadata rows.`);
  }
} finally {
  await client.end();
}
