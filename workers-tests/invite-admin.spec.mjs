import { describe, expect, it } from "vitest";
import restrictedPages from "../server/restricted-pages.mjs";
import { handleInvites } from "../server/invites.mjs";

const origin = "https://foodpassport.net";
const password = "p".repeat(40);
const agent = "a".repeat(40);
const env = {
  RESTRICTED_SITE_PASSWORD: password,
  ACCOUNT_INVITE_DB_ENABLED: "true",
  SUPABASE_URL: "https://ntlovpzuiurbhfnxgbql.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-only",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable",
  ACCOUNT_RATE_SECRET: "workers-invite-secret-1234567890",
  INVITE_AGENT_TOKEN: agent,
  INVITE_OPS_TOKEN: "o".repeat(40),
  RESEND_API_KEY: "test-resend"
};

function provider(calls) {
  return async (target) => {
    const name = new URL(target).pathname.split("/").pop();
    calls.push(name);
    if (name === "fp_account_take_limit") return Response.json(true);
    if (name === "fp_account_take_budget") return Response.json(true);
    if (name === "fp_account_invite_request_begin") return Response.json({ state: "new" });
    if (name === "fp_account_invite_add") {
      return Response.json([{ email: "a@example.invalid", result: "added", reason: null }]);
    }
    if (name === "fp_account_invite_outbox_enqueue") return Response.json(1);
    if (name === "fp_account_invite_outbox_claim") return Response.json([]);
    if (name === "fp_account_invite_outbox_stats") return Response.json({});
    if (name === "fp_account_invite_stats") return Response.json({ total: 1, pending: 1, registered: 0 });
    if (name === "fp_account_invite_request_finish") return Response.json(null);
    if (name === "fp_account_invite_list") return Response.json({ total: 0, rows: [] });
    if (name === "fp_account_invite_reconcile") return Response.json(0);
    throw new Error(`unexpected ${name}`);
  };
}

describe("invite administration in the Workers runtime", () => {
  it("keeps the admin console behind Basic Auth and serves index.html", async () => {
    let requested = "";
    const ASSETS = { fetch: async (request) => {
      requested = new URL(request.url).pathname;
      return new Response("admin");
    } };
    const feature = { ...env, ASSETS };
    const denied = await restrictedPages.fetch(new Request(`${origin}/admin`), feature);
    expect(denied.status).toBe(401);
    const allowed = await restrictedPages.fetch(new Request(`${origin}/admin`, {
      headers: { Authorization: "Basic " + btoa("foodpassport:" + password) }
    }), feature);
    expect(allowed.status).toBe(200);
    expect(requested).toBe("/admin/index.html");
    expect(allowed.headers.get("Cache-Control")).toBe("no-store");
  });

  it("requires auth on the invite API instead of returning the generic management 404", async () => {
    const response = await restrictedPages.fetch(new Request(`${origin}/api/admin/invites`), env);
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toMatch(/Basic realm/);
  });

  it("accepts the scoped agent token and returns per-address results", async () => {
    const calls = [];
    const request = new Request(`${origin}/api/admin/invites`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${agent}`,
        "Content-Type": "application/json",
        "Idempotency-Key": "workers-add-request-1",
        "CF-Connecting-IP": "192.0.2.9"
      },
      body: JSON.stringify({ text: "a@example.invalid", locale: "zh-CN" })
    });
    const response = await handleInvites(request, env, "/api/admin/invites", provider(calls));
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.summary.added).toBe(1);
    expect(data.results[0].emailStatus).toBe("queued");
    expect(calls).toContain("fp_account_invite_add");
  });

  it("uses the missing-service-role path to fail closed", async () => {
    const response = await handleInvites(
      new Request(`${origin}/api/admin/invites`), { ...env, SUPABASE_SERVICE_ROLE_KEY: "" },
      "/api/admin/invites", provider([]));
    expect(response.status).toBe(503);
  });
});
