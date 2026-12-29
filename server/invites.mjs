import { inviteEmail } from "./invite-email.mjs";
import { accountMailProfile } from "./account-email.mjs";

const PROJECT_HOST = "ntlovpzuiurbhfnxgbql.supabase.co";
const LOCALES = ["zh-CN", "ja-JP", "en-US"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
const encoder = new TextEncoder();

const AGENT_SCOPES = new Set(["preview", "add", "send", "result"]);
const SCHEDULER_SCOPES = new Set(["queue"]);
const FULL_SCOPES = new Set(["preview", "add", "send", "result", "queue", "read", "revoke", "export", "audit"]);

class InviteFailure extends Error {
  constructor(stage, code, status = 400) {
    super(code);
    this.name = "InviteFailure";
    this.stage = stage;
    this.code = code;
    this.status = status;
  }
}

function reportFailure(error, stage) {
  const failure = error instanceof InviteFailure ? error : null;
  // Never log emails, tokens, message bodies or provider ids.
  console.error(JSON.stringify({
    event: "invite_failure",
    stage: failure?.stage || stage || "request",
    category: failure?.code || "unexpected",
    exception: failure ? "InviteFailure" : (error?.name || "Error")
  }));
}

function json(data, status = 200, extra = {}) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Vary": "Authorization"
  });
  for (const [key, value] of Object.entries(extra)) headers.set(key, value);
  return new Response(JSON.stringify(data), { status, headers });
}

function unauthorized() {
  return json({ error: "unauthorized" }, 401, {
    "WWW-Authenticate": 'Basic realm="Food Passport private acceptance", charset="UTF-8"'
  });
}

async function digest(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

async function safeEqual(left, right) {
  const [a, b] = await Promise.all([digest(left), digest(right)]);
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a[index] ^ b[index];
  return difference === 0;
}

function adminConfig(env) {
  try {
    const origin = new URL(env.SUPABASE_URL);
    if (origin.protocol !== "https:" || origin.hostname !== PROJECT_HOST ||
        origin.username || origin.password || origin.pathname !== "/" ||
        origin.search || origin.hash) return null;
    if (!env.SUPABASE_SERVICE_ROLE_KEY) return null;
    if (typeof env.ACCOUNT_RATE_SECRET !== "string" || env.ACCOUNT_RATE_SECRET.length < 32) return null;
    return { origin: origin.origin };
  } catch {
    return null;
  }
}

async function authorize(request, env) {
  const header = request.headers.get("Authorization") || "";
  if (header.startsWith("Basic ") && header.length <= 256) {
    const password = env.RESTRICTED_SITE_PASSWORD;
    if (typeof password !== "string" || !/^[A-Za-z0-9_-]{32,128}$/.test(password)) return null;
    if (!await safeEqual(header.slice(6), btoa(`foodpassport:${password}`))) return null;
    return { actor: "basic", scopes: FULL_SCOPES };
  }
  if (header.startsWith("Bearer ")) {
    const token = header.slice(7).trim();
    if (token.length < 32 || token.length > 256) return null;
    if (await matchesEnvToken(token, env.INVITE_OPS_TOKEN)) return { actor: "ops", scopes: FULL_SCOPES };
    if (await matchesEnvToken(token, env.INVITE_AGENT_TOKEN)) return { actor: "agent", scopes: AGENT_SCOPES };
    if (await matchesEnvToken(token, env.INVITE_SCHEDULER_TOKEN)) return { actor: "scheduler", scopes: SCHEDULER_SCOPES };
  }
  return null;
}

async function matchesEnvToken(token, expected) {
  if (typeof expected !== "string" || expected.length < 32 || expected.length > 128) return false;
  return safeEqual(token, expected);
}

const allowed = (auth, scope) => auth.scopes.has(scope);

export function normalizeEmail(value) {
  return String(value ?? "").trim().toLowerCase().replace(/^mailto:/, "")
    .replace(/^[<("'[\s]+/, "").replace(/[>)"'\].,;:\s]+$/, "");
}

export function extractEmails(input) {
  const text = String(input ?? "").slice(0, 65536);
  const seen = new Set();
  const valid = [];
  const invalid = [];
  const duplicates = [];
  const matches = text.match(/[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g) || [];
  for (const match of matches) {
    const token = normalizeEmail(match);
    if (!token || token.length > 255 || !EMAIL_PATTERN.test(token)) {
      if (!invalid.includes(token)) invalid.push(token);
      continue;
    }
    if (seen.has(token)) {
      if (!duplicates.includes(token)) duplicates.push(token);
      continue;
    }
    seen.add(token);
    valid.push(token);
  }
  for (const raw of text.split(/[\s,;，；、|/\\]+/)) {
    if (!raw.includes("@")) continue;
    const token = normalizeEmail(raw);
    if (!token || !token.includes("@")) continue;
    if (/[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/.test(token)) continue;
    if (!invalid.includes(token)) invalid.push(token);
  }
  return { valid, invalid, duplicates };
}

// Each line may end with "| ja-JP" or a tab plus a locale. Prose lines without
// a locale use the batch default.
export function parseInput(input, defaultLocale = "zh-CN") {
  const fallback = LOCALES.includes(defaultLocale) ? defaultLocale : "zh-CN";
  const items = [];
  const seen = new Set();
  const duplicates = [];
  const invalid = [];
  for (const rawLine of String(input ?? "").split(/\r?\n/)) {
    let body = rawLine;
    let lineLocale = fallback;
    const bar = rawLine.lastIndexOf("|");
    const tab = rawLine.lastIndexOf("\t");
    const cut = bar > 0 ? bar : tab > 0 ? tab : -1;
    if (cut > 0) {
      const candidate = rawLine.slice(cut + 1).trim();
      if (LOCALES.includes(candidate)) {
        body = rawLine.slice(0, cut);
        lineLocale = candidate;
      }
    }
    const parsed = extractEmails(body);
    for (const email of parsed.valid) {
      if (seen.has(email)) {
        if (!duplicates.includes(email)) duplicates.push(email);
        continue;
      }
      seen.add(email);
      items.push({ email, locale: lineLocale });
    }
    for (const value of parsed.invalid) if (!invalid.includes(value)) invalid.push(value);
    for (const value of parsed.duplicates) if (!duplicates.includes(value)) duplicates.push(value);
  }
  return { items, valid: items.map((item) => item.email), invalid, duplicates };
}

function collectItems(body, defaultLocale) {
  if (Array.isArray(body.items)) {
    const items = [];
    const seen = new Set();
    const invalid = [];
    for (const raw of body.items.slice(0, 500)) {
      const email = normalizeEmail(raw?.email ?? raw);
      const locale = LOCALES.includes(raw?.locale) ? raw.locale : defaultLocale;
      if (email.length > 255 || !EMAIL_PATTERN.test(email)) {
        if (!invalid.includes(email || String(raw))) invalid.push(email || String(raw));
        continue;
      }
      if (seen.has(email)) continue;
      seen.add(email);
      items.push({ email, locale });
    }
    return { items, valid: items.map((item) => item.email), invalid, duplicates: [] };
  }
  const text = body.text ?? (Array.isArray(body.emails) ? body.emails.join("\n") : "");
  return parseInput(text, defaultLocale);
}

export function csvCell(value) {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  if (/[",\n\r]/.test(text)) text = '"' + text.replaceAll('"', '""') + '"';
  return text;
}

async function rpc(env, name, body, fetcher) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = { apikey: key, Accept: "application/json", "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  let response;
  try {
    response = await fetcher(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST", redirect: "manual", headers, body: JSON.stringify(body || {})
    });
  } catch (error) {
    throw new InviteFailure("rpc", "transport", 502);
  }
  if (response?.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
    throw new InviteFailure("rpc", "upstream_redirect", 502);
  }
  if (!response.ok) throw new InviteFailure("rpc", "upstream_rejected", 502);
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new InviteFailure("rpc", "invalid_json", 502);
  }
}

async function bucketKey(secret, scope, value) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const hash = await crypto.subtle.sign("HMAC", key, encoder.encode(`${scope}|${value}`));
  return `${scope}:${Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

async function takeLimit(env, scope, value, minutes, limit, fetcher) {
  const key = await bucketKey(env.ACCOUNT_RATE_SECRET, scope, value);
  return await rpc(env, "fp_account_take_limit", { p_keys: [key], p_minutes: minutes, p_limit: limit }, fetcher) === true;
}

async function takeBudget(env, key, minutes, limit, amount, fetcher) {
  return await rpc(env, "fp_account_take_budget",
    { p_key: key, p_minutes: minutes, p_limit: limit, p_amount: amount }, fetcher) === true;
}

async function readJson(request, maxBytes) {
  const type = (request.headers.get("Content-Type") || "").toLowerCase();
  if (!type.startsWith("application/json")) throw new InviteFailure("body", "invalid_content_type", 400);
  const declared = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw new InviteFailure("body", "invalid_body", 400);
  const text = await request.text();
  if (text.length > maxBytes) throw new InviteFailure("body", "invalid_body", 400);
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new InviteFailure("body", "invalid_json", 400);
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new InviteFailure("body", "invalid_body", 400);
  }
  return value;
}

function requestKey(request, required = false) {
  const header = request.headers.get("Idempotency-Key");
  if (!header) {
    if (required) throw new InviteFailure("request", "missing_idempotency_key", 400);
    return crypto.randomUUID();
  }
  if (!TOKEN_PATTERN.test(header)) throw new InviteFailure("request", "invalid_idempotency_key", 400);
  return header;
}

function nextAttempt(attempt) {
  const minutes = attempt <= 1 ? 1 : attempt === 2 ? 5 : attempt === 3 ? 30 : 120;
  return new Date(Date.now() + minutes * 60000).toISOString();
}

async function complete(env, fetcher, id, status, messageId = null, error = null, next = null) {
  await rpc(env, "fp_account_invite_outbox_complete",
    { p_id: id, p_status: status, p_message_id: messageId, p_error: error, p_next: next }, fetcher);
}

async function sendWithResend(env, fetcher, item) {
  if (!env.RESEND_API_KEY) return { status: "queued", error: "resend_not_configured", retry: true };
  const profile = accountMailProfile(env);
  const mail = inviteEmail(item.locale, profile);
  let response;
  try {
    response = await fetcher("https://api.resend.com/emails", {
      method: "POST", redirect: "manual",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": item.dedupeKey
      },
      body: JSON.stringify({
        from: profile.from,
        to: [item.email],
        reply_to: profile.feedbackEmail,
        subject: mail.subject,
        html: mail.html,
        text: mail.text
      })
    });
  } catch {
    return { status: "queued", error: "transport", retry: true };
  }
  if (response.status === 409) return { status: "accepted", messageId: null };
  if (response.ok) {
    const body = await response.json().catch(() => null);
    return { status: "accepted", messageId: body?.id || null };
  }
  if (response.status === 429 || response.status >= 500) {
    return { status: "queued", error: `http_${response.status}`, retry: true };
  }
  return { status: "failed", error: `http_${response.status}`, retry: false };
}

export async function drainOutbox(env, limit, fetcher = fetch) {
  await reconcile(env, fetcher);
  const claimed = await rpc(env, "fp_account_invite_outbox_claim", { p_limit: limit }, fetcher);
  const items = Array.isArray(claimed) ? claimed : [];
  const summary = { sent: 0, queued: 0, failed: 0, cancelled: 0, byId: new Map() };
  for (const item of items) {
    let invited;
    try {
      invited = await rpc(env, "fp_account_invite_check", { p_email: item.email }, fetcher);
    } catch {
      await complete(env, fetcher, item.id, "queued", null, "invite_lookup", nextAttempt(item.attempt));
      summary.queued++;
      summary.byId.set(item.id, "queued");
      continue;
    }
    if (invited !== true) {
      await complete(env, fetcher, item.id, "cancelled", null, "invite_revoked", null);
      summary.cancelled++;
      summary.byId.set(item.id, "cancelled");
      continue;
    }
    const budget = await takeBudget(env, "invite_mail_hour:global", 60, 60, 1, fetcher);
    if (!budget) {
      await complete(env, fetcher, item.id, "queued", null, "mail_budget",
        new Date(Date.now() + 3600000).toISOString());
      summary.queued++;
      summary.byId.set(item.id, "queued");
      continue;
    }
    const result = await sendWithResend(env, fetcher, item);
    if (result.status === "accepted") {
      await complete(env, fetcher, item.id, "accepted", result.messageId, null, null);
      summary.sent++;
      summary.byId.set(item.id, "accepted");
    } else if (result.status === "failed" || item.attempt >= 10) {
      await complete(env, fetcher, item.id, "failed", null, result.error || "failed", null);
      summary.failed++;
      summary.byId.set(item.id, "failed");
    } else {
      await complete(env, fetcher, item.id, "queued", null, result.error || "retry", nextAttempt(item.attempt));
      summary.queued++;
      summary.byId.set(item.id, "queued");
    }
  }
  return summary;
}

async function reconcile(env, fetcher) {
  try {
    return await rpc(env, "fp_account_invite_reconcile", {}, fetcher);
  } catch {
    return 0;
  }
}

function scheduleReconcile(env, fetcher, context) {
  const task = (async () => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await reconcile(env, fetcher);
  })();
  if (context?.waitUntil) context.waitUntil(task);
  return task;
}

async function listInvites(env, fetcher, url, auth) {
  if (!allowed(auth, "read")) return json({ error: "forbidden" }, 403);
  await reconcile(env, fetcher);
  const query = (url.searchParams.get("query") || "").slice(0, 80);
  const status = url.searchParams.get("status") || "all";
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 50, 1), 200);
  const offset = Math.max(Number(url.searchParams.get("offset")) || 0, 0);
  const [page, stats, overview] = await Promise.all([
    rpc(env, "fp_account_invite_list",
      { p_query: query, p_status: status, p_limit: limit, p_offset: offset }, fetcher),
    rpc(env, "fp_account_invite_outbox_stats", {}, fetcher),
    rpc(env, "fp_account_invite_stats", {}, fetcher)
  ]);
  return json({ ...page, stats: stats || {}, overview: overview || {},
    revokeEnabled: env.INVITE_REVOKE_ENABLED === "true" });
}

async function previewInvites(request, auth) {
  if (!allowed(auth, "preview")) return json({ error: "forbidden" }, 403);
  const body = await readJson(request, 65536);
  const defaultLocale = LOCALES.includes(body.locale) ? body.locale : "zh-CN";
  const parsed = collectItems(body, defaultLocale);
  if (parsed.items.length > 100) return json({ error: "too_many_emails", limit: 100 }, 400);
  return json({
    items: parsed.items,
    valid: parsed.valid,
    invalid: parsed.invalid,
    duplicates: parsed.duplicates,
    total: parsed.items.length + parsed.invalid.length
  });
}

async function addInvites(request, env, fetcher, auth, context) {
  if (!allowed(auth, "add")) return json({ error: "forbidden" }, 403);
  const body = await readJson(request, 65536);
  const defaultLocale = LOCALES.includes(body.locale) ? body.locale : "zh-CN";
  const parsed = collectItems(body, defaultLocale);
  if (parsed.items.length > 100) return json({ error: "too_many_emails", limit: 100 }, 400);
  const sendEmail = body.sendEmail !== false;
  const dryRun = body.dryRun === true;
  if (dryRun) {
    return json({
      dryRun: true,
      items: parsed.items,
      valid: parsed.valid,
      invalid: parsed.invalid,
      duplicates: parsed.duplicates,
      total: parsed.items.length + parsed.invalid.length
    });
  }
  const key = requestKey(request, true);
  const begin = await rpc(env, "fp_account_invite_request_begin",
    { p_key: key, p_actor: auth.actor, p_ttl: 120 }, fetcher);
  if (begin?.state === "done") {
    const saved = begin.response || {};
    return json(saved.body ?? saved, saved.status || 200);
  }
  if (begin?.state === "in_progress") return json({ error: "duplicate_in_progress", retryAfter: 2 }, 409);

  const response = { requestId: key, dryRun: false, results: [], summary: {} };
  if (parsed.items.length) {
    const budget = await takeBudget(env, "invite_add_day:global", 1440, 300, parsed.items.length, fetcher);
    if (!budget) {
      const limited = { error: "rate_limited", scope: "invite_day", limit: 300, retryAfter: 3600 };
      await rpc(env, "fp_account_invite_request_finish",
        { p_key: key, p_response: { status: 429, body: limited } }, fetcher);
      return json(limited, 429);
    }
    const added = await rpc(env, "fp_account_invite_add",
      { p_emails: parsed.valid, p_actor: auth.actor, p_source: body.source === "import" ? "import" : "api" }, fetcher);
    const localeByEmail = new Map(parsed.items.map((item) => [item.email, item.locale]));
    const emailIds = new Map();
    if (sendEmail) {
      for (const row of added) {
        if (row.result !== "added") continue;
        try {
          const id = await rpc(env, "fp_account_invite_outbox_enqueue", {
            p_email: row.email,
            p_locale: localeByEmail.get(row.email) || defaultLocale,
            p_kind: "invite",
            p_dedupe_key: `invite:${row.email}:${key}`
          }, fetcher);
          emailIds.set(row.email, id);
        } catch {
          // The invite stays valid even if the email task cannot be enqueued.
        }
      }
    }
    const drain = sendEmail ? await drainOutbox(env, 10, fetcher).catch(() => ({ byId: new Map() })) : { byId: new Map() };
    for (const row of added) {
      const id = emailIds.get(row.email);
      const emailStatus = row.result !== "added" ? "skipped" : !sendEmail ? "skipped" :
        id ? (drain.byId.get(id) || "queued") : "failed";
      response.results.push({
        email: row.email, outcome: row.result, emailStatus, reason: row.reason,
        locale: localeByEmail.get(row.email) || defaultLocale
      });
    }
  }
  for (const value of parsed.invalid) {
    response.results.push({ email: value, outcome: "invalid", emailStatus: "skipped", reason: "invalid_email" });
  }
  const count = (name) => response.results.filter((row) => row.outcome === name).length;
  response.summary = {
    total: response.results.length,
    added: count("added"),
    existing: count("existing"),
    invalid: count("invalid"),
    emailSent: response.results.filter((row) => row.emailStatus === "accepted").length,
    emailQueued: response.results.filter((row) => row.emailStatus === "queued").length,
    emailFailed: response.results.filter((row) => row.emailStatus === "failed").length
  };
  await rpc(env, "fp_account_invite_request_finish",
    { p_key: key, p_response: { status: 200, body: response } }, fetcher);
  if (context?.waitUntil && response.summary.emailQueued > 0) {
    context.waitUntil(drainOutbox(env, 10, fetcher).catch(() => {}));
  }
  return json(response);
}

async function revokeInvite(request, env, fetcher, auth, context) {
  if (!allowed(auth, "revoke")) return json({ error: "forbidden" }, 403);
  // Alpha 0.1: revocation stays disabled until the registration/revocation
  // transaction window is closed. The RPC and audit remain for later enabling.
  if (env.INVITE_REVOKE_ENABLED !== "true") return json({ error: "revoke_disabled" }, 403);
  const body = await readJson(request, 4096);
  const email = normalizeEmail(body.email);
  if (!EMAIL_PATTERN.test(email)) return json({ error: "invalid_email" }, 400);
  const result = await rpc(env, "fp_account_invite_revoke", { p_email: email, p_actor: auth.actor }, fetcher);
  if (result === "registered") return json({ error: "registered_account", email }, 409);
  if (result === "not_found") return json({ error: "not_found", email }, 404);
  if (result !== "revoked") return json({ error: "invalid_email", email }, 400);
  scheduleReconcile(env, fetcher, context);
  return json({ email, result: "revoked" });
}

async function resendInvite(request, env, fetcher, auth, context) {
  if (!allowed(auth, "send")) return json({ error: "forbidden" }, 403);
  const body = await readJson(request, 4096);
  const email = normalizeEmail(body.email);
  if (!EMAIL_PATTERN.test(email)) return json({ error: "invalid_email" }, 400);
  const locale = ["zh-CN", "ja-JP", "en-US"].includes(body.locale) ? body.locale : "zh-CN";
  const invited = await rpc(env, "fp_account_invite_check", { p_email: email }, fetcher);
  if (invited !== true) return json({ error: "not_invited", email }, 404);
  const key = requestKey(request, true);
  const begin = await rpc(env, "fp_account_invite_request_begin",
    { p_key: key, p_actor: auth.actor, p_ttl: 120 }, fetcher);
  if (begin?.state === "done") return json(begin.response);
  if (begin?.state === "in_progress") return json({ error: "duplicate_in_progress", retryAfter: 2 }, 409);
  const budget = await takeBudget(env, "invite_mail_hour:global", 60, 60, 1, fetcher);
  if (!budget) {
    const limited = { error: "rate_limited", scope: "invite_mail_hour", limit: 60, retryAfter: 3600 };
    await rpc(env, "fp_account_invite_request_finish",
      { p_key: key, p_response: { status: 429, body: limited } }, fetcher);
    return json(limited, 429);
  }
  const id = await rpc(env, "fp_account_invite_outbox_enqueue", {
    p_email: email, p_locale: locale, p_kind: "resend", p_dedupe_key: `resend:${email}:${key}`
  }, fetcher);
  const drain = await drainOutbox(env, 1, fetcher).catch(() => ({ byId: new Map() }));
  const response = { requestId: key, email, emailStatus: drain.byId.get(id) || "queued" };
  await rpc(env, "fp_account_invite_request_finish",
    { p_key: key, p_response: { status: 200, body: response } }, fetcher);
  if (context?.waitUntil && response.emailStatus === "queued") {
    context.waitUntil(drainOutbox(env, 5, fetcher).catch(() => {}));
  }
  return json(response);
}

async function refreshStatus(request, env, fetcher, auth) {
  if (!allowed(auth, "read")) return json({ error: "forbidden" }, 403);
  const body = await readJson(request, 4096);
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) return json({ error: "invalid_id" }, 400);
  const row = await rpc(env, "fp_account_invite_outbox_get", { p_id: id }, fetcher);
  if (!row) return json({ error: "not_found" }, 404);
  if (!row.messageId || !env.RESEND_API_KEY) return json({ id, emailStatus: row.status });
  let response;
  try {
    response = await fetcher(`https://api.resend.com/emails/${encodeURIComponent(row.messageId)}`, {
      method: "GET", redirect: "manual",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, Accept: "application/json" }
    });
  } catch {
    return json({ id, emailStatus: "unknown" });
  }
  if (!response.ok) return json({ id, emailStatus: "unknown" });
  const event = await response.json().catch(() => null);
  const map = {
    sent: "accepted", delivery_delayed: "accepted", delivered: "delivered",
    bounced: "bounced", complained: "complained"
  };
  const status = map[event?.last_event] || "unknown";
  await rpc(env, "fp_account_invite_outbox_status", { p_id: id, p_status: status }, fetcher);
  return json({ id, emailStatus: status });
}

async function auditList(env, fetcher, url, auth) {
  if (!allowed(auth, "audit")) return json({ error: "forbidden" }, 403);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 50, 1), 200);
  const offset = Math.max(Number(url.searchParams.get("offset")) || 0, 0);
  const page = await rpc(env, "fp_account_invite_audit_list", { p_limit: limit, p_offset: offset }, fetcher);
  return json(page);
}

async function queueState(env, fetcher, auth) {
  if (!allowed(auth, "read")) return json({ error: "forbidden" }, 403);
  const stats = await rpc(env, "fp_account_invite_outbox_stats", {}, fetcher);
  return json({ stats: stats || {} });
}

async function drainQueue(env, fetcher, auth) {
  if (!allowed(auth, "queue")) return json({ error: "forbidden" }, 403);
  const result = await drainOutbox(env, 10, fetcher);
  return json({ sent: result.sent, queued: result.queued, failed: result.failed, cancelled: result.cancelled });
}

async function exportCsv(env, fetcher, url, auth) {
  if (!allowed(auth, "export")) return json({ error: "forbidden" }, 403);
  const query = (url.searchParams.get("query") || "").slice(0, 80);
  const status = url.searchParams.get("status") || "all";
  const rows = [];
  for (let offset = 0; offset < 2000; offset += 200) {
    const page = await rpc(env, "fp_account_invite_list",
      { p_query: query, p_status: status, p_limit: 200, p_offset: offset }, fetcher);
    rows.push(...(page?.rows || []));
    if ((page?.rows || []).length < 200) break;
  }
  const header = ["email", "invited_at", "registered", "registered_at", "status", "email_status",
    "email_sent_at", "invited_by", "source", "note"];
  const lines = [header.join(",")];
  for (const row of rows) {
    lines.push([
      row.email, row.invitedAt, row.registered ? "yes" : "no", row.registeredAt || "",
      row.registered ? "registered" : "pending", row.emailStatus || "", row.emailSentAt || "",
      row.invitedBy || "", row.source || "", row.note || ""
    ].map(csvCell).join(","));
  }
  await rpc(env, "fp_account_invite_audit_write", {
    p_email: null, p_action: "export", p_actor: auth.actor, p_result: `rows_${rows.length}`,
    p_detail: { rows: rows.length, query, status }
  }, fetcher).catch(() => {});
  const date = new Date().toISOString().slice(0, 10);
  return new Response("\uFEFF" + lines.join("\r\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="food-passport-invites-${date}.csv"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "X-Content-Type-Options": "nosniff",
      "Vary": "Authorization"
    }
  });
}

async function requestResult(env, fetcher, url, auth) {
  if (!allowed(auth, "result")) return json({ error: "forbidden" }, 403);
  const key = url.searchParams.get("key") || "";
  if (!TOKEN_PATTERN.test(key)) return json({ error: "invalid_key" }, 400);
  const row = await rpc(env, "fp_account_invite_request_get", { p_key: key }, fetcher);
  if (!row || row.state === "missing") return json({ error: "not_found" }, 404);
  return json(row);
}

export async function handleInvites(request, env, pathname, fetcher = fetch, context = null) {
  const config = adminConfig(env);
  if (!config) return json({ error: "unavailable" }, 503);
  const auth = await authorize(request, env);
  if (!auth) return unauthorized();
  const url = new URL(request.url);
  const sub = pathname.replace(/^\/api\/admin\/invites\/?/, "").replace(/\/+$/, "");
  const method = request.method;
  if (method === "POST" && auth.actor === "basic" && request.headers.get("Origin") !== url.origin) {
    return json({ error: "invalid_origin" }, 403);
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unavailable";
  try {
    if (!await takeLimit(env, "invite_admin_ip", ip, 10, 120, fetcher)) {
      return json({ error: "rate_limited", retryAfter: 600 }, 429);
    }
    if (sub === "" && method === "GET") return await listInvites(env, fetcher, url, auth);
    if (sub === "" && method === "POST") return await addInvites(request, env, fetcher, auth, context);
    if (sub === "preview" && method === "POST") return await previewInvites(request, auth);
    if (sub === "export.csv" && method === "GET") return await exportCsv(env, fetcher, url, auth);
    if (sub === "revoke" && method === "POST") return await revokeInvite(request, env, fetcher, auth, context);
    if (sub === "resend" && method === "POST") return await resendInvite(request, env, fetcher, auth, context);
    if (sub === "status" && method === "POST") return await refreshStatus(request, env, fetcher, auth);
    if (sub === "audit" && method === "GET") return await auditList(env, fetcher, url, auth);
    if (sub === "queue" && method === "GET") return await queueState(env, fetcher, auth);
    if (sub === "queue/drain" && method === "POST") return await drainQueue(env, fetcher, auth);
    if (sub === "result" && method === "GET") return await requestResult(env, fetcher, url, auth);
    return json({ error: "not_found" }, 404);
  } catch (error) {
    reportFailure(error, "request");
    if (error instanceof InviteFailure) return json({ error: error.code }, error.status);
    return json({ error: "upstream_failed" }, 502);
  }
}

// Called only by the Access + password + CSRF protected console. Each call
// affects one explicitly confirmed address. No global outbox drain is used.
export async function consoleInviteAction(env,action,{email,locale,requestId},actor,fetcher=fetch,context=null){
  if(!adminConfig(env) || env.ADMIN_INVITE_WRITES_ENABLED!=='true')return {error:'invite_writes_disabled'};
  if(action==='add'){
    const rows=await rpc(env,'fp_account_invite_add',{p_emails:[email],p_actor:actor,p_source:'api'},fetcher);
    return {result:rows[0]?.result||'unknown',emailStatus:'skipped'};
  }
  if(action==='revoke'){
    if(env.INVITE_REVOKE_ENABLED!=='true' || !context?.waitUntil)return {error:'revoke_disabled'};
    const result=await rpc(env,'fp_account_invite_revoke',{p_email:email,p_actor:actor},fetcher);
    if(result==='revoked')scheduleReconcile(env,fetcher,context);
    return result==='revoked'?{result}:{error:result};
  }
  if(action!=='send' || env.ADMIN_MAIL_ENABLED!=='true' || !env.RESEND_API_KEY)
    return {error:'mail_disabled'};
  if(await rpc(env,'fp_account_invite_check',{p_email:email},fetcher)!==true)return {error:'not_invited'};
  const key='console:'+requestId;
  const start=await rpc(env,'fp_account_invite_request_begin',{p_key:key,p_actor:actor,p_ttl:120},fetcher);
  if(start?.state==='done')return start.response?.body||start.response;
  if(start?.state==='in_progress')return {error:'send_in_progress'};
  if(!await takeBudget(env,'invite_mail_hour:global',60,60,1,fetcher)){
    await rpc(env,'fp_account_invite_request_finish',{p_key:key,p_response:{status:429,body:{error:'rate_limited'}}},fetcher);
    return {error:'rate_limited'};
  }
  const language=LOCALES.includes(locale)?locale:'zh-CN';
  const id=await rpc(env,'fp_account_invite_outbox_enqueue',{p_email:email,p_locale:language,p_kind:'resend',p_dedupe_key:key},fetcher);
  const sent=await sendWithResend(env,fetcher,{email,locale:language,dedupeKey:key});
  // Ambiguous provider outcomes must be checked manually. Do not queue a retry.
  const status=sent.status==='queued'?'unknown':sent.status;
  await complete(env,fetcher,id,status,sent.messageId||null,sent.error||null,null);
  await rpc(env,'fp_account_invite_audit_write',{p_email:email,p_action:'resend',p_actor:actor,p_result:status,p_detail:{}},fetcher);
  const result={result:status,emailStatus:status};
  await rpc(env,'fp_account_invite_request_finish',{p_key:key,p_response:{status:200,body:result}},fetcher);
  return result;
}
