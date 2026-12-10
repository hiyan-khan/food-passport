#!/usr/bin/env node
// Applies the Food Passport password policy to Supabase Auth.
// Requires a Supabase Management API token with auth:write and project:read.
// Dry-run unless --apply is passed.
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const apply = process.argv.includes("--apply");

async function localEnv() {
  const path = join(homedir(), ".food-passport", "supabase.env");
  try {
    for (const line of (await readFile(path, "utf8")).split(/\r?\n/)) {
      const match = line.trim().match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
      if (match) process.env[match[1]] ??= match[2].trim().replace(/^(['"])(.*)\1$/, "$2");
    }
  } catch { /* optional local file */ }
}
await localEnv();

const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = process.env.SUPABASE_PROJECT_REF;
if (!token || !ref) {
  console.error("SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF are required (Management API token with auth:write).");
  process.exit(2);
}
const base = `https://api.supabase.com/v1/projects/${ref}/config/auth`;
const headers = { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json" };
const response = await fetch(base, { headers });
if (!response.ok) {
  console.error(`GET auth config failed: ${response.status}`);
  process.exit(1);
}
const before = await response.json();
const policy = { password_min_length: 8, password_required_characters: "none", password_hibp_enabled: false };
console.log(JSON.stringify({ before: {
  password_min_length: before.password_min_length,
  password_required_characters: before.password_required_characters,
  password_hibp_enabled: before.password_hibp_enabled
}, after: policy, apply }, null, 2));
if (!apply) {
  console.log("Dry run only. Re-run with --apply to update Supabase Auth.");
} else {
  const patch = await fetch(base, { method: "PATCH", headers, body: JSON.stringify(policy) });
  if (!patch.ok) {
    console.error(`PATCH auth config failed: ${patch.status}`);
    process.exit(1);
  }
  const after = await patch.json();
  console.log(JSON.stringify({
    password_min_length: after.password_min_length,
    password_required_characters: after.password_required_characters,
    password_hibp_enabled: after.password_hibp_enabled
  }, null, 2));
}
