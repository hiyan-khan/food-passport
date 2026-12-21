// Local E2E server for the admin console. Not part of the release build.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseInput } from "../../server/invites.mjs";

const root = fileURLToPath(new URL("../../admin/", import.meta.url));
const port = Number(process.env.E2E_PORT || 4180);
const password = "e2e-test-password-1234567890-abcdef";
const auth = "Basic " + btoa(`foodpassport:${password}`);

const invites = new Map([
  ["shulunfu@gmail.com", { at: "2026-12-08T17:21:36Z", locale: "zh-CN", status: "accepted", emailId: 1 }],
  ["shulunfu@163.com", { at: "2026-12-11T06:42:13Z", locale: "zh-CN", status: "accepted", emailId: 2 }]
]);
const registered = new Set(["shulunfu@gmail.com"]);
const outbox = [
  { id: 3, email: "queued@example.com", locale: "ja-JP", status: "queued", at: "2026-12-11T06:50:00Z" }
];
invites.set("queued@example.com", { at: "2026-12-11T06:50:00Z", locale: "ja-JP", status: "queued", emailId: 3 });
const audit = [
  { id: 1, email: "shulunfu@163.com", action: "invite", actor: "basic", result: "added", at: "2026-12-11T06:42:13Z" }
];
const reviewRows = [{ request_id: "61bff847-1267-4a55-a9df-dc35216087a1", account_id: "2b26d309-8290-44bf-8457-ea96f211bb92", kind: "merchant", restaurant_id: "tokyo-fixture", message: "<img src=x onerror=alert(1)> Merchant evidence", created_at: "2026-12-20T00:00:00Z", status: "pending", review_note: null }];
const requests = new Map();
let nextId = 10;

const json = (res, status, value) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(value));
};
const readBody = (req) => new Promise((resolve) => {
  let data = "";
  req.on("data", (chunk) => { data += chunk; });
  req.on("end", () => resolve(data ? JSON.parse(data) : {}));
});
const overview = () => ({
  total: invites.size,
  pending: [...invites.keys()].filter((email) => !registered.has(email)).length,
  registered: [...invites.keys()].filter((email) => registered.has(email)).length,
  emailFailed: [...invites.values()].filter((row) => row.status === "failed").length
});
const stats = () => {
  const value = {};
  for (const row of outbox) value[row.status] = (value[row.status] || 0) + 1;
  return { ...value, backlog: outbox.filter((row) => row.status === "queued").length };
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  if (url.pathname.startsWith("/admin") || url.pathname.startsWith("/api/admin")) {
    if (req.headers.authorization !== auth) {
      res.writeHead(401, { "WWW-Authenticate": 'Basic realm="Food Passport private acceptance"', "Cache-Control": "no-store" });
      return res.end("auth required");
    }
  }
  try {
    if (url.pathname === "/api/admin/account-directory" && req.method === "GET") return json(res, 200, {rows:[{uid:"1234567890",nickname:"Fixture Account",registeredAt:"2026-12-20T00:00:00Z",registration:"complete",allowed:true}],hasMore:false});
    if (url.pathname === "/data/manifest.json") return json(res, 200, {cities:[{id:"tokyo",status:"open",catalogUrl:"cities/tokyo/fixture.json"}]});
    if (url.pathname === "/data/cities/tokyo/fixture.json") return json(res, 200, {cityId:"tokyo",restaurants:[{id:"tokyo-fixture-alpha",name:"Fixture Restaurant",country_id:"jp",operating_status:"confirmed_open"}]});
    if (url.pathname === "/api/admin/reviews" && req.method === "GET") return json(res, 200, { rows: reviewRows.filter(row => row.status === url.searchParams.get("status")), hasMore: false });
    if (url.pathname === "/api/admin/reviews" && req.method === "POST") {
      const body = await readBody(req);
      const row = reviewRows.find(row => row.request_id === body.requestId && row.status === "pending");
      if (!row) return json(res, 409, { error: "already_reviewed" });
      row.status = body.status; row.review_note = body.note;
      return json(res, 200, { requestId: row.request_id, status: row.status });
    }
    if (url.pathname === "/api/admin/invites" && req.method === "GET") {
      const query = (url.searchParams.get("query") || "").toLowerCase();
      const status = url.searchParams.get("status") || "all";
      const rows = [...invites.entries()].map(([email, row]) => ({
        email, invitedAt: row.at, invitedBy: "basic", source: "manual", note: null,
        registered: registered.has(email), registeredAt: registered.has(email) ? "2026-12-10T20:17:38Z" : null,
        emailStatus: row.status, emailSentAt: row.at, emailId: row.emailId, queued: row.status === "queued"
      })).filter((row) => (!query || row.email.includes(query)) &&
        (status === "all" || (status === "pending" && !row.registered) ||
          (status === "registered" && row.registered) || (status === "queued" && row.queued) ||
          (status === "email_failed" && row.emailStatus === "failed")));
      return json(res, 200, { total: rows.length, rows, overview: overview(), stats: stats(), revokeEnabled: false });
    }
    if (url.pathname === "/api/admin/invites/preview" && req.method === "POST") {
      const body = await readBody(req);
      const parsed = parseInput(body.text || "", body.locale || "zh-CN");
      return json(res, 200, { items: parsed.items, valid: parsed.valid, invalid: parsed.invalid,
        duplicates: parsed.duplicates, total: parsed.items.length + parsed.invalid.length });
    }
    if (url.pathname === "/api/admin/invites" && req.method === "POST") {
      const key = req.headers["idempotency-key"];
      if (!key) return json(res, 400, { error: "missing_idempotency_key" });
      if (requests.has(key)) return json(res, 200, requests.get(key));
      const body = await readBody(req);
      const parsed = parseInput(body.text || "", body.locale || "zh-CN");
      const results = [];
      for (const item of parsed.items) {
        if (invites.has(item.email)) {
          results.push({ email: item.email, outcome: "existing", emailStatus: "skipped", reason: "already_invited", locale: item.locale });
          continue;
        }
        const emailId = nextId++;
        const emailStatus = item.email.startsWith("fail") ? "failed" : item.email.startsWith("queue") ? "queued" : "accepted";
        invites.set(item.email, { at: new Date().toISOString(), locale: item.locale, status: emailStatus, emailId });
        outbox.push({ id: emailId, email: item.email, locale: item.locale, status: emailStatus, at: new Date().toISOString() });
        audit.unshift({ id: nextId++, email: item.email, action: "invite", actor: "basic", result: "added", at: new Date().toISOString() });
        results.push({ email: item.email, outcome: "added", emailStatus, reason: null, locale: item.locale });
      }
      for (const value of parsed.invalid) results.push({ email: value, outcome: "invalid", emailStatus: "skipped", reason: "invalid_email" });
      const count = (name) => results.filter((row) => row.outcome === name).length;
      const response = {
        requestId: key, results,
        summary: {
          total: results.length, added: count("added"), existing: count("existing"), invalid: count("invalid"),
          emailSent: results.filter((row) => row.emailStatus === "accepted").length,
          emailQueued: results.filter((row) => row.emailStatus === "queued").length,
          emailFailed: results.filter((row) => row.emailStatus === "failed").length
        }
      };
      requests.set(key, response);
      return json(res, 200, response);
    }
    if (url.pathname === "/api/admin/invites/revoke" && req.method === "POST") {
      const body = await readBody(req);
      if (!invites.has(body.email)) return json(res, 404, { error: "not_found" });
      if (registered.has(body.email)) return json(res, 409, { error: "registered_account" });
      invites.delete(body.email);
      for (const row of outbox) if (row.email === body.email) row.status = "cancelled";
      audit.unshift({ id: nextId++, email: body.email, action: "revoke", actor: "basic", result: "revoked", at: new Date().toISOString() });
      return json(res, 200, { email: body.email, result: "revoked" });
    }
    if (url.pathname === "/api/admin/invites/resend" && req.method === "POST") {
      const body = await readBody(req);
      const row = invites.get(body.email);
      if (!row) return json(res, 404, { error: "not_invited" });
      row.status = "accepted";
      audit.unshift({ id: nextId++, email: body.email, action: "resend", actor: "basic", result: "accepted", at: new Date().toISOString() });
      return json(res, 200, { emailStatus: "accepted" });
    }
    if (url.pathname === "/api/admin/invites/status" && req.method === "POST") {
      return json(res, 200, { emailStatus: "delivered" });
    }
    if (url.pathname === "/api/admin/invites/queue" && req.method === "GET") {
      return json(res, 200, { stats: stats() });
    }
    if (url.pathname === "/api/admin/invites/queue/drain" && req.method === "POST") {
      let sent = 0;
      for (const row of outbox) if (row.status === "queued") { row.status = "accepted"; sent++; }
      return json(res, 200, { sent, queued: 0, failed: 0, cancelled: 0 });
    }
    if (url.pathname === "/api/admin/invites/audit" && req.method === "GET") {
      return json(res, 200, { total: audit.length, rows: audit });
    }
    if (url.pathname === "/api/admin/invites/export.csv") {
      res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8" });
      return res.end("\uFEFFemail,invited_at\n" + [...invites.keys()].map((email) => `${email},2026-12-11`).join("\n"));
    }
    if (url.pathname.startsWith("/api/")) return json(res, 404, { error: "not_found" });

    const relative = url.pathname === "/admin" || url.pathname === "/admin/" ? "index.html"
      : url.pathname.replace(/^\/admin\//, "");
    const data = await readFile(join(root, relative));
    const type = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
      ".mjs": "text/javascript; charset=utf-8" }[extname(relative)] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
    res.end(data);
  } catch {
    json(res, 404, { error: "not_found" });
  }
});

server.listen(port, "127.0.0.1", () => console.log(`e2e server http://127.0.0.1:${port}/admin/`));
