#!/usr/bin/env node
// Food Passport invite CLI. Uses only the scoped invite token.
// Never reads or prints Supabase service keys or the Resend key.
import { readFile, writeFile } from "node:fs/promises";

const args = process.argv.slice(2);
const command = args.shift();
const base = (process.env.FOOD_PASSPORT_ADMIN_URL || "https://foodpassport.net").replace(/\/+$/, "");
const token = process.env.FOOD_PASSPORT_INVITE_TOKEN || "";

function usage() {
  console.log(`Food Passport invite CLI

Environment:
  FOOD_PASSPORT_ADMIN_URL      default https://foodpassport.net
  FOOD_PASSPORT_INVITE_TOKEN   scoped invite token (required)

Commands:
  add <text...> [--file f] [--dry-run] [--no-send] [--locale zh-CN|ja-JP|en-US] [--key k]
  preview <text...> [--file f]
  list [--query q] [--status all|pending|registered|queued|email_failed] [--limit n] [--offset n]
  resend <email> [--locale ...]
  revoke <email>
  export [--out file.csv] [--query q] [--status s]
  queue
  drain
  result --key <request-id>

Examples:
  node scripts/invite-admin.mjs add "邀请以下邮箱加入 Food Passport A 测：a@x.com, b@y.com" --dry-run
  node scripts/invite-admin.mjs add --file emails.txt --no-send
  node scripts/invite-admin.mjs list --status pending`);
}

function option(name, fallback = null) {
  const index = args.indexOf(name);
  if (index === -1) return fallback;
  const value = args[index + 1];
  args.splice(index, 2);
  return value ?? fallback;
}
function flag(name) {
  const index = args.indexOf(name);
  if (index === -1) return false;
  args.splice(index, 1);
  return true;
}

async function request(path, { method = "GET", body, key } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (key) headers["Idempotency-Key"] = key;
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(base + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  if (!response.ok) {
    const message = data?.error || `HTTP ${response.status}`;
    const error = new Error(`${message} (${response.status})`);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

async function gatherText() {
  const file = option("--file");
  const parts = [];
  if (file) parts.push(await readFile(file, "utf8"));
  parts.push(args.join(" "));
  return parts.filter(Boolean).join("\n");
}

function printResults(data) {
  if (!data?.results) return;
  for (const row of data.results) {
    const mail = row.emailStatus ? ` email=${row.emailStatus}` : "";
    const reason = row.reason ? ` reason=${row.reason}` : "";
    console.log(`${row.outcome.padEnd(8)} ${row.email}${mail}${reason}`);
  }
  if (data.summary) {
    console.log(`summary total=${data.summary.total} added=${data.summary.added} existing=${data.summary.existing} ` +
      `invalid=${data.summary.invalid} emailSent=${data.summary.emailSent} ` +
      `emailQueued=${data.summary.emailQueued} emailFailed=${data.summary.emailFailed}`);
  }
  if (data.requestId) console.log(`request ${data.requestId}`);
}

async function main() {
  if (!command || command === "--help" || command === "-h") return usage();
  if (!token) {
    console.error("FOOD_PASSPORT_INVITE_TOKEN is required.");
    process.exitCode = 2;
    return;
  }
  const json = flag("--json");

  if (command === "add" || command === "preview") {
    const text = await gatherText();
    if (!text.trim()) throw new Error("no email text provided");
    const locale = option("--locale", "zh-CN");
    const dryRun = command === "preview" || flag("--dry-run");
    const sendEmail = !flag("--no-send");
    const key = option("--key", crypto.randomUUID());
    const path = dryRun ? "/api/admin/invites/preview" : "/api/admin/invites";
    const body = dryRun ? { text } : { text, locale, sendEmail };
    const data = await request(path, { method: "POST", body, key: dryRun ? undefined : key });
    if (json) {
      console.log(JSON.stringify(data, null, 2));
    } else if (dryRun) {
      console.log(`valid=${(data.valid || []).length} invalid=${(data.invalid || []).length} ` +
        `duplicates=${(data.duplicates || []).length}`);
      for (const email of data.valid || []) console.log(`valid    ${email}`);
      for (const email of data.invalid || []) console.log(`invalid  ${email}`);
      for (const email of data.duplicates || []) console.log(`duplicate ${email}`);
    } else {
      printResults(data);
    }
    if (!dryRun) {
      const failed = (data.results || []).some((row) =>
        row.outcome === "invalid" || row.emailStatus === "failed");
      if (failed) process.exitCode = 1;
    }
    return;
  }

  if (command === "list") {
    const query = new URLSearchParams({
      query: option("--query", ""), status: option("--status", "all"),
      limit: option("--limit", "50"), offset: option("--offset", "0")
    });
    const data = await request(`/api/admin/invites?${query}`);
    if (json) return console.log(JSON.stringify(data, null, 2));
    console.log(`total=${data.total} (${data.overview?.pending ?? "?"} pending, ${data.overview?.registered ?? "?"} registered)`);
    for (const row of data.rows || []) {
      console.log([row.email, row.registered ? "registered" : "pending",
        row.emailStatus || "-", row.invitedAt].join(" | "));
    }
    return;
  }

  if (command === "resend") {
    const email = args[0];
    if (!email) throw new Error("email required");
    const data = await request("/api/admin/invites/resend", {
      method: "POST", body: { email, locale: option("--locale", "zh-CN") },
      key: option("--key", crypto.randomUUID())
    });
    console.log(json ? JSON.stringify(data, null, 2) : `${email} email=${data.emailStatus}`);
    return;
  }

  if (command === "revoke") {
    const email = args[0];
    if (!email) throw new Error("email required");
    const data = await request("/api/admin/invites/revoke", { method: "POST", body: { email } });
    console.log(json ? JSON.stringify(data, null, 2) : `${email} ${data.result}`);
    return;
  }

  if (command === "export") {
    const out = option("--out");
    const query = new URLSearchParams({
      query: option("--query", ""), status: option("--status", "all")
    });
    const response = await fetch(`${base}/api/admin/invites/export.csv?${query}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!response.ok) throw new Error(`export failed (${response.status})`);
    const csv = await response.text();
    if (out) {
      await writeFile(out, csv, "utf8");
      console.log(`wrote ${out}`);
    } else {
      process.stdout.write(csv);
    }
    return;
  }

  if (command === "queue" || command === "drain") {
    const path = command === "queue" ? "/api/admin/invites/queue" : "/api/admin/invites/queue/drain";
    const data = await request(path, command === "drain" ? { method: "POST", body: {} } : {});
    console.log(JSON.stringify(data, null, 2));
    return;
  }

  if (command === "result") {
    const key = option("--key");
    if (!key) throw new Error("--key required");
    const data = await request(`/api/admin/invites/result?key=${encodeURIComponent(key)}`);
    console.log(JSON.stringify(data, null, 2));
    return;
  }

  usage();
  process.exitCode = 2;
}

main().catch((error) => {
  const detail = error.status === 401 ? "unauthorized: check FOOD_PASSPORT_INVITE_TOKEN" : error.message;
  console.error(detail);
  process.exitCode = 1;
});
