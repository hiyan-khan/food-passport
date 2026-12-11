import { describe, expect, it } from "vitest";
import { handleAccount } from "../server/account.mjs";

const member = "member@example.invalid";
const endpoint = "https://foodpassport.net/api/account/otp";
const env = {
  ACCOUNT_ENABLED: "true",
  ACCOUNT_RATE_SECRET: "workers-runtime-test-secret-1234567890",
  ACCOUNT_PILOT_EMAILS: member,
  SUPABASE_URL: "https://ntlovpzuiurbhfnxgbql.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-only",
  ACCOUNT_EMAIL_DELIVERY: "resend-api",
  ACCOUNT_AUTH_MAIL_HOOK_READY: "true",
  RESEND_API_KEY: "test-resend-key"
};

function post(body) {
  return new Request(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://foodpassport.net",
      "CF-Connecting-IP": "192.0.2.8"
    },
    body: JSON.stringify(body)
  });
}

function provider(calls) {
  return async (target, options) => {
    calls.push({ target, redirect: options.redirect });
    const path = new URL(target).pathname;
    if (path.endsWith("/fp_account_invite_check")) return Response.json(JSON.parse(options.body).p_email === member);
    if (path.endsWith("/fp_account_take_limit")) return Response.json(true);
    if (path.endsWith("/admin/users")) return Response.json({ users: [{ id: "aaaa0000-0000-0000-0000-000000000001", email: member }] });
    if (path.endsWith("/admin/generate_link")) return Response.json({
      email: member,
      email_otp: "123456",
      verification_type: "magiclink"
    });
    if (new URL(target).host === "api.resend.com") return Response.json({ id: "mail" });
    throw new Error("unexpected upstream");
  };
}

describe("account OTP in the Cloudflare Workers runtime", () => {
  it("rejects redirect:error before any network call", () => {
    expect(() => new Request("https://example.com/", { redirect: "error" }))
      .toThrow(/Invalid redirect value/);
  });

  it("accepts redirect:manual", () => {
    expect(() => new Request("https://example.com/", { redirect: "manual" })).not.toThrow();
  });

  it("completes the OTP flow and passes redirect:manual to every upstream", async () => {
    const calls = [];
    const response = await handleAccount(post({ email: member, locale: "zh-CN" }), env, "otp", provider(calls));
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ accepted: true, retryAfter: 60 });
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((call) => call.redirect === "manual")).toBe(true);
  });

  it("logs only failure stage, exception type, category and upstream status", async () => {
    const original = console.error;
    const lines = [];
    console.error = (line) => lines.push(String(line));
    try {
      const response = await handleAccount(post({ email: member, locale: "en-US" }), env, "otp",
        async () => { throw new TypeError("fetch failed for " + member); });
      expect(response.status).toBe(503);
    } finally {
      console.error = original;
    }
    const entry = JSON.parse(lines.at(-1));
    expect(Object.keys(entry).sort()).toEqual(["category", "event", "exception", "stage", "upstreamStatus"]);
    expect(entry).toMatchObject({
      event: "account_failure",
      stage: "rate_limit_ip",
      category: "transport",
      exception: "TypeError",
      upstreamStatus: 0
    });
    const joined = lines.join(" ");
    expect(joined.includes(member)).toBe(false);
    expect(joined.includes("192.0.2.8")).toBe(false);
    expect(joined.includes("123456")).toBe(false);
  });
});
