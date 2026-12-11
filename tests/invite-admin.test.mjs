import assert from "node:assert/strict";
import test from "node:test";
import { csvCell, extractEmails, handleInvites } from "../server/invites.mjs";

const env = {
  SUPABASE_URL: "https://ntlovpzuiurbhfnxgbql.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-only",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable",
  ACCOUNT_RATE_SECRET: "invite-test-rate-secret-1234567890",
  RESTRICTED_SITE_PASSWORD: "p".repeat(40),
  INVITE_AGENT_TOKEN: "a".repeat(40),
  INVITE_OPS_TOKEN: "o".repeat(40),
  INVITE_SCHEDULER_TOKEN: "s".repeat(40),
  RESEND_API_KEY: "test-resend-key"
};
const basic = "Basic " + btoa(`foodpassport:${env.RESTRICTED_SITE_PASSWORD}`);

function backend() {
  const invites = new Map();
  const registered = new Set();
  const audit = [];
  const outbox = [];
  const requests = new Map();
  const calls = [];
  let rateAllowed = true;
  let budgetAllowed = true;
  let resendStatus = 200;
  let nextId = 1;

  const normalize = (value) => String(value || "").trim().toLowerCase();
  const valid = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 255;

  const fetcher = async (target, options = {}) => {
    const url = new URL(target);
    calls.push({ host: url.host, path: url.pathname });
    if (url.host === "api.resend.com") {
      if (resendStatus !== 200) return Response.json({ error: "provider" }, { status: resendStatus });
      return Response.json({ id: `resend-${nextId++}` });
    }
    const name = url.pathname.split("/").pop();
    const body = options.body ? JSON.parse(options.body) : {};
    if (name === "fp_account_take_limit") return Response.json(rateAllowed);
    if (name === "fp_account_take_budget") return Response.json(budgetAllowed);
    if (name === "fp_account_invite_reconcile") return Response.json(0);
    if (name === "fp_account_invite_check") return Response.json(invites.has(normalize(body.p_email)));
    if (name === "fp_account_invite_add") {
      const results = [];
      for (const raw of body.p_emails || []) {
        const email = normalize(raw);
        if (!valid(email)) {
          results.push({ email, result: "invalid", reason: "invalid_email" });
        } else if (invites.has(email)) {
          results.push({ email, result: "existing", reason: "already_invited" });
          audit.push({ email, action: "invite", result: "existing" });
        } else {
          invites.set(email, { source: body.p_source, at: new Date().toISOString() });
          results.push({ email, result: "added", reason: null });
          audit.push({ email, action: "invite", result: "added" });
        }
      }
      return Response.json(results);
    }
    if (name === "fp_account_invite_revoke") {
      const email = normalize(body.p_email);
      if (!invites.has(email)) return Response.json("not_found");
      if (registered.has(email)) return Response.json("registered");
      invites.delete(email);
      for (const row of outbox) {
        if (row.email === email && (row.status === "queued" || row.status === "sending")) row.status = "cancelled";
      }
      audit.push({ email, action: "revoke", result: "revoked" });
      return Response.json("revoked");
    }
    if (name === "fp_account_invite_outbox_enqueue") {
      const key = body.p_dedupe_key;
      const existing = outbox.find((row) => row.dedupeKey === key);
      if (existing) return Response.json(existing.id);
      const row = {
        id: nextId++, email: body.p_email, locale: body.p_locale, kind: body.p_kind, dedupeKey: key,
        status: "queued", attempt: 0, messageId: null, next: new Date(0).toISOString()
      };
      outbox.push(row);
      return Response.json(row.id);
    }
    if (name === "fp_account_invite_outbox_claim") {
      const claimed = outbox.filter((row) => row.status === "queued").slice(0, body.p_limit);
      for (const row of claimed) { row.status = "sending"; row.attempt++; }
      return Response.json(claimed.map((row) => ({
        id: row.id, email: row.email, locale: row.locale, kind: row.kind,
        dedupeKey: row.dedupeKey, attempt: row.attempt
      })));
    }
    if (name === "fp_account_invite_outbox_complete") {
      const row = outbox.find((entry) => entry.id === body.p_id);
      if (row) {
        row.status = body.p_status;
        row.messageId = body.p_message_id || row.messageId;
        row.error = body.p_error;
      }
      return Response.json(null);
    }
    if (name === "fp_account_invite_outbox_get") {
      const row = outbox.find((entry) => entry.id === body.p_id);
      return Response.json(row ? { id: row.id, email: row.email, status: row.status, messageId: row.messageId } : null);
    }
    if (name === "fp_account_invite_outbox_status") {
      const row = outbox.find((entry) => entry.id === body.p_id);
      if (row) row.status = body.p_status;
      return Response.json(null);
    }
    if (name === "fp_account_invite_outbox_stats") {
      const stats = {};
      for (const row of outbox) stats[row.status] = (stats[row.status] || 0) + 1;
      return Response.json(stats);
    }
    if (name === "fp_account_invite_stats") {
      return Response.json({
        total: invites.size,
        pending: [...invites.keys()].filter((email) => !registered.has(email)).length,
        registered: [...invites.keys()].filter((email) => registered.has(email)).length,
        emailFailed: outbox.filter((row) => row.status === "failed").length
      });
    }
    if (name === "fp_account_invite_list") {
      const rows = [...invites.entries()].map(([email, meta]) => {
        const latest = outbox.filter((row) => row.email === email).at(-1);
        return {
          email, invitedAt: meta.at, invitedBy: "agent", source: meta.source, note: null,
          registered: registered.has(email),
          registeredAt: registered.has(email) ? new Date().toISOString() : null,
          emailStatus: latest?.status || null, emailSentAt: latest ? meta.at : null,
          emailId: latest?.id || null, queued: latest?.status === "queued"
        };
      });
      return Response.json({ total: rows.length, rows });
    }
    if (name === "fp_account_invite_audit_list") {
      return Response.json({ total: audit.length, rows: audit.slice().reverse() });
    }
    if (name === "fp_account_invite_audit_write") return Response.json(null);
    if (name === "fp_account_invite_request_begin") {
      const key = body.p_key;
      const existing = requests.get(key);
      if (!existing) {
        requests.set(key, { state: "processing", response: null, at: Date.now() });
        return Response.json({ state: "new" });
      }
      if (existing.state === "done") return Response.json({ state: "done", response: existing.response });
      return Response.json({ state: "in_progress" });
    }
    if (name === "fp_account_invite_request_finish") {
      requests.set(body.p_key, { state: "done", response: body.p_response, at: Date.now() });
      return Response.json(null);
    }
    if (name === "fp_account_invite_request_get") {
      const existing = requests.get(body.p_key);
      return Response.json(existing ? { state: existing.state, response: existing.response } : { state: "missing" });
    }
    throw new Error(`unexpected RPC ${name}`);
  };

  return {
    fetcher, calls, invites, registered, audit, outbox, requests,
    setRate(value) { rateAllowed = value; },
    setBudget(value) { budgetAllowed = value; },
    setResendStatus(value) { resendStatus = value; }
  };
}

function request(path, { method = "GET", body, auth = basic, origin = "https://foodpassport.net", key } = {}) {
  const headers = { Origin: origin, "CF-Connecting-IP": "192.0.2.44" };
  if (auth) headers.Authorization = auth;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (key) headers["Idempotency-Key"] = key;
  return new Request(`https://foodpassport.net${path}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
}

const call = (backendState, requestValue, path, context = null) =>
  handleInvites(requestValue, env, path, backendState.fetcher, context);

test("invite admin requires Basic Auth or a scoped token", async () => {
  const state = backend();
  const anonymous = await call(state, request("/api/admin/invites", { auth: null }), "/api/admin/invites");
  assert.equal(anonymous.status, 401);
  assert.match(anonymous.headers.get("WWW-Authenticate"), /Basic realm/);
  const wrong = await call(state, request("/api/admin/invites", { auth: "Basic " + btoa("foodpassport:wrong") }),
    "/api/admin/invites");
  assert.equal(wrong.status, 401);
  const missing = await call(state, request("/api/admin/invites", { auth: null }), "/api/admin/invites");
  assert.equal(missing.status, 401);
});

test("agent token is limited to preview, add, send and its own results", async () => {
  const state = backend();
  const agent = { auth: `Bearer ${env.INVITE_AGENT_TOKEN}` };
  const added = await call(state, request("/api/admin/invites",
    { ...agent, method: "POST", body: { text: "a@example.invalid" }, key: "agent-request-0001" }),
  "/api/admin/invites");
  assert.equal(added.status, 200);
  const listed = await call(state, request("/api/admin/invites", agent), "/api/admin/invites");
  assert.equal(listed.status, 403);
  const revoked = await call(state, request("/api/admin/invites/revoke",
    { ...agent, method: "POST", body: { email: "a@example.invalid" } }), "/api/admin/invites/revoke");
  assert.equal(revoked.status, 403);
  const result = await call(state,
    request("/api/admin/invites/result?key=agent-request-0001", agent), "/api/admin/invites/result");
  assert.equal(result.status, 200);
  assert.equal((await result.json()).response.body.summary.added, 1);
  const ops = await call(state, request("/api/admin/invites",
    { auth: `Bearer ${env.INVITE_OPS_TOKEN}` }), "/api/admin/invites");
  assert.equal(ops.status, 200);
});

test("browser POST requires the exact same origin", async () => {
  const state = backend();
  const response = await call(state, request("/api/admin/invites", {
    method: "POST", body: { text: "a@example.invalid" }, origin: "https://evil.example"
  }), "/api/admin/invites");
  assert.equal(response.status, 403);
});

test("preview extracts, normalizes and deduplicates mixed text", async () => {
  const state = backend();
  const response = await call(state, request("/api/admin/invites/preview", {
    method: "POST", body: { text: "邀请：A@Example.com；b@example.com\nA@example.com, bad@@example.com" }
  }), "/api/admin/invites/preview");
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data.valid, ["a@example.com", "b@example.com"]);
  assert.deepEqual(data.duplicates, ["a@example.com"]);
  assert.deepEqual(data.invalid, ["bad@@example.com"]);
});

test("add is idempotent: the same key never adds or sends twice", async () => {
  const state = backend();
  const key = "batch-request-0001";
  const first = await call(state, request("/api/admin/invites", {
    method: "POST", key, body: { text: "a@example.invalid\nb@example.invalid", locale: "zh-CN" }
  }), "/api/admin/invites");
  assert.equal(first.status, 200);
  const firstData = await first.json();
  assert.equal(firstData.summary.added, 2);
  assert.equal(firstData.summary.emailSent, 2);
  assert.equal(state.invites.size, 2);
  assert.equal(state.outbox.length, 2);

  const second = await call(state, request("/api/admin/invites", {
    method: "POST", key, body: { text: "a@example.invalid\nb@example.invalid", locale: "ja-JP" }
  }), "/api/admin/invites");
  const secondData = await second.json();
  assert.deepEqual(secondData, firstData);
  assert.equal(state.invites.size, 2);
  assert.equal(state.outbox.length, 2);
});

test("re-adding an existing invite does not send another email", async () => {
  const state = backend();
  await call(state, request("/api/admin/invites", {
    method: "POST", key: "first-add-0001", body: { text: "a@example.invalid" }
  }), "/api/admin/invites");
  const again = await call(state, request("/api/admin/invites", {
    method: "POST", key: "second-add-0001", body: { text: "a@example.invalid" }
  }), "/api/admin/invites");
  const data = await again.json();
  assert.equal(data.summary.added, 0);
  assert.equal(data.summary.existing, 1);
  assert.equal(data.results[0].emailStatus, "skipped");
  assert.equal(state.outbox.length, 1);
});

test("email provider failures keep the invite and leave a retryable queue row", async () => {
  const state = backend();
  state.setResendStatus(500);
  const response = await call(state, request("/api/admin/invites", {
    method: "POST", key: "failure-add-0001", body: { text: "a@example.invalid" }
  }), "/api/admin/invites");
  const data = await response.json();
  assert.equal(data.summary.added, 1);
  assert.equal(data.summary.emailFailed, 0);
  assert.equal(data.summary.emailQueued, 1);
  assert.equal(data.results[0].emailStatus, "queued");
  assert.equal(state.invites.has("a@example.invalid"), true);
  assert.equal(state.outbox[0].status, "queued");

  state.setResendStatus(200);
  const drain = await call(state, request("/api/admin/invites/queue/drain", { method: "POST", body: {} }),
    "/api/admin/invites/queue/drain");
  assert.equal((await drain.json()).sent, 1);
  assert.equal(state.outbox[0].status, "accepted");
});

test("budget and rate limits return 429 without writing invites", async () => {
  const budget = backend();
  budget.setBudget(false);
  const limited = await call(budget, request("/api/admin/invites", {
    method: "POST", key: "budget-request-1", body: { text: "a@example.invalid" }
  }), "/api/admin/invites");
  assert.equal(limited.status, 429);
  assert.equal(budget.invites.size, 0);

  const rate = backend();
  rate.setRate(false);
  const throttled = await call(rate, request("/api/admin/invites"), "/api/admin/invites");
  assert.equal(throttled.status, 429);
});

test("revoke is disabled by default and works only when explicitly enabled", async () => {
  const state = backend();
  const enabledEnv = { ...env, INVITE_REVOKE_ENABLED: "true" };
  await call(state, request("/api/admin/invites", {
    method: "POST", key: "revoke-add-0001", body: { text: "pending@example.invalid\nregistered@example.invalid" }
  }), "/api/admin/invites");
  state.registered.add("registered@example.invalid");

  const disabled = await call(state, request("/api/admin/invites/revoke", {
    method: "POST", body: { email: "pending@example.invalid" }
  }), "/api/admin/invites/revoke");
  assert.equal(disabled.status, 403);
  assert.equal((await disabled.json()).error, "revoke_disabled");
  assert.equal(state.invites.has("pending@example.invalid"), true);

  const blocked = await handleInvites(request("/api/admin/invites/revoke", {
    method: "POST", body: { email: "registered@example.invalid" }
  }), enabledEnv, "/api/admin/invites/revoke", state.fetcher);
  assert.equal(blocked.status, 409);

  const revoked = await handleInvites(request("/api/admin/invites/revoke", {
    method: "POST", body: { email: "pending@example.invalid" }
  }), enabledEnv, "/api/admin/invites/revoke", state.fetcher);
  assert.equal(revoked.status, 200);
  assert.equal(state.invites.has("pending@example.invalid"), false);
  assert.equal(state.invites.has("registered@example.invalid"), true);
});

test("CSV export escapes formulas, quotes values and keeps the BOM", async () => {
  const state = backend();
  await call(state, request("/api/admin/invites", {
    method: "POST", key: "csv-add-0001", body: { text: "a@example.invalid", sendEmail: false }
  }), "/api/admin/invites");
  const response = await call(state, request("/api/admin/invites/export.csv"), "/api/admin/invites/export.csv");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), /text\/csv/);
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xEF, 0xBB, 0xBF]);
  const csv = new TextDecoder().decode(bytes);
  assert.match(csv, /email,invited_at/);
  assert.match(csv, /a@example\.invalid/);

  assert.equal(csvCell("=1+1"), "'=1+1");
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(csvCell("-cmd"), "'-cmd");
});

test("result endpoint is scoped and returns stored responses", async () => {
  const state = backend();
  const agent = { auth: `Bearer ${env.INVITE_AGENT_TOKEN}` };
  await call(state, request("/api/admin/invites", {
    ...agent, method: "POST", key: "result-request-1", body: { text: "a@example.invalid" }
  }), "/api/admin/invites");
  const response = await call(state, request("/api/admin/invites/result?key=result-request-1", agent),
    "/api/admin/invites/result");
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.response.body.summary.added, 1);

  const missing = await call(state, request("/api/admin/invites/result?key=missing-request", agent),
    "/api/admin/invites/result");
  assert.equal(missing.status, 404);
});

test("email extraction handles separators and rejects malformed addresses", () => {
  const parsed = extractEmails("a@x.com；b@y.com、c@z.com\nA@X.COM <d@w.com> bad@@x");
  assert.deepEqual(parsed.valid, ["a@x.com", "b@y.com", "c@z.com", "d@w.com"]);
  assert.deepEqual(parsed.duplicates, ["a@x.com"]);
  assert.equal(parsed.invalid.length >= 1, true);
});

test("add and resend require an idempotency key", async () => {
  const state = backend();
  const add = await call(state, request("/api/admin/invites", {
    method: "POST", body: { text: "a@example.invalid" }
  }), "/api/admin/invites");
  assert.equal(add.status, 400);
  assert.equal((await add.json()).error, "missing_idempotency_key");
  assert.equal(state.invites.size, 0);

  await call(state, request("/api/admin/invites", {
    method: "POST", key: "keyed-add-0001", body: { text: "a@example.invalid" }
  }), "/api/admin/invites");
  const resend = await call(state, request("/api/admin/invites/resend", {
    method: "POST", body: { email: "a@example.invalid" }
  }), "/api/admin/invites/resend");
  assert.equal(resend.status, 400);
});
test("a batch can use a different email language per address", async () => {
  const state = backend();
  const response = await call(state, request("/api/admin/invites", {
    method: "POST", key: "locale-batch-0001",
    body: { text: "a@example.invalid | ja-JP\nb@example.invalid | en-US\nc@example.invalid", locale: "zh-CN" }
  }), "/api/admin/invites");
  const data = await response.json();
  const byEmail = Object.fromEntries(data.results.map((row) => [row.email, row.locale]));
  assert.equal(byEmail["a@example.invalid"], "ja-JP");
  assert.equal(byEmail["b@example.invalid"], "en-US");
  assert.equal(byEmail["c@example.invalid"], "zh-CN");
  const locales = Object.fromEntries(state.outbox.map((row) => [row.email, row.locale]));
  assert.equal(locales["a@example.invalid"], "ja-JP");
  assert.equal(locales["b@example.invalid"], "en-US");
  assert.equal(locales["c@example.invalid"], "zh-CN");
});

test("only the scheduler token can drain the global queue", async () => {
  const state = backend();
  const agent = { auth: `Bearer ${env.INVITE_AGENT_TOKEN}` };
  const scheduler = { auth: `Bearer ${env.INVITE_SCHEDULER_TOKEN}` };
  const queue = await call(state, request("/api/admin/invites/queue", agent), "/api/admin/invites/queue");
  assert.equal(queue.status, 403);
  const agentDrain = await call(state, request("/api/admin/invites/queue/drain",
    { ...agent, method: "POST", body: {} }), "/api/admin/invites/queue/drain");
  assert.equal(agentDrain.status, 403);
  const scheduleDrain = await call(state, request("/api/admin/invites/queue/drain",
    { ...scheduler, method: "POST", body: {} }), "/api/admin/invites/queue/drain");
  assert.equal(scheduleDrain.status, 200);
  const scheduleList = await call(state, request("/api/admin/invites",
    { auth: `Bearer ${env.INVITE_SCHEDULER_TOKEN}` }), "/api/admin/invites");
  assert.equal(scheduleList.status, 403);
});

test("revoking a pending invite cancels its unsent email", async () => {
  const state = backend();
  state.setResendStatus(500);
  await call(state, request("/api/admin/invites", {
    method: "POST", key: "cancel-add-0001", body: { text: "cancel@example.invalid" }
  }), "/api/admin/invites");
  assert.equal(state.outbox[0].status, "queued");
  const response = await handleInvites(request("/api/admin/invites/revoke", {
    method: "POST", body: { email: "cancel@example.invalid" }
  }), { ...env, INVITE_REVOKE_ENABLED: "true" }, "/api/admin/invites/revoke", state.fetcher);
  assert.equal(response.status, 200);
  assert.equal(state.outbox[0].status, "cancelled");

  state.setResendStatus(200);
  const drain = await call(state,
    request("/api/admin/invites/queue/drain", { auth: `Bearer ${env.INVITE_SCHEDULER_TOKEN}`, method: "POST", body: {} }),
    "/api/admin/invites/queue/drain");
  assert.equal((await drain.json()).sent, 0);
});