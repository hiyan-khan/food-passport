import { describe, expect, it } from "vitest";
import { handleOAuthCallback } from "../server/account.mjs";

const member = "member@example.invalid";
const outside = "outside@example.invalid";
const memberId = "aaaa0000-0000-0000-0000-000000000001";
const state = "a".repeat(64);
const verifier = "b".repeat(43);
const env = {
  ACCOUNT_ENABLED: "true",
  ACCOUNT_GOOGLE_ENABLED: "true",
  ACCOUNT_INVITE_DB_ENABLED: "true",
  ACCOUNT_RATE_SECRET: "workers-runtime-test-secret-1234567890",
  SUPABASE_URL: "https://ntlovpzuiurbhfnxgbql.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-only",
  ACCOUNT_EMAIL_DELIVERY: "resend-api",
  ACCOUNT_AUTH_MAIL_HOOK_READY: "true",
  RESEND_API_KEY: "test-resend-key"
};

function callback() {
  const issuedAt = Math.floor(Date.now() / 1000);
  return new Request(`https://culipassia.com/api/account/oauth-callback?code=auth-code&state=${state}`, {
    headers: { Cookie: `__Host-fp-oauth=${issuedAt}.${state}.${verifier}` }
  });
}

function provider({ email, invited, counts }) {
  return async (target) => {
    const url = new URL(target);
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("fp_account_invite_check")) {
      counts.invite++;
      return invited();
    }
    if (url.pathname.endsWith("/token") && url.search.includes("pkce"))
      return Response.json({ access_token: "oauth-access", refresh_token: "oauth-refresh", expires_in: 3600,
        user: { id: memberId, email } });
    if (url.pathname.endsWith("/auth/v1/user"))
      return Response.json({ id: memberId, email, email_confirmed_at: "2026-12-09T00:00:00Z",
        app_metadata: { provider: "google", food_passport_registration: "complete" },
        identities: [{ provider: "google" }] });
    if (url.pathname.endsWith("/logout")) {
      counts.logout++;
      return new Response(null, { status: 204 });
    }
    if (url.pathname.includes("/admin/users")) {
      counts.admin++;
      return Response.json({ id: memberId, email });
    }
    if (url.pathname.endsWith("/fp_account_read")) {
      counts.profile++;
      return Response.json({ nickname: "Member", uid: "1234567890", snapshot: null, revision: 0 });
    }
    if (url.pathname.endsWith("/fp_account_nickname")) {
      counts.nickname++;
      return Response.json("Member");
    }
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
}

describe("invite-only Google OAuth callback in the Cloudflare Workers runtime", () => {
  it("rejects an explicitly uninvited Google identity with the invite-only notice and revokes the session", async () => {
    const counts = { invite: 0, logout: 0, admin: 0, profile: 0, nickname: 0 };
    const response = await handleOAuthCallback(callback(), env,
      provider({ email: outside, invited: () => Response.json(false), counts }));
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/?account_error=invite_required");
    expect(response.headers.getSetCookie().some((value) => value.startsWith("__Host-fp-access="))).toBe(false);
    expect(counts).toEqual({ invite: 1, logout: 1, admin: 0, profile: 0, nickname: 0 });
  });

  it("fails closed as generic oauth when the invite lookup errors or returns a non-boolean", async () => {
    for (const invited of [
      () => new Response(JSON.stringify({ error: "unavailable" }), { status: 503 }),
      () => Response.json(null),
      () => { throw new TypeError("network"); }
    ]) {
      const counts = { invite: 0, logout: 0, admin: 0, profile: 0, nickname: 0 };
      const response = await handleOAuthCallback(callback(), env,
        provider({ email: outside, invited, counts }));
      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe("/?account_error=oauth");
      expect(counts).toEqual({ invite: 1, logout: 1, admin: 0, profile: 0, nickname: 0 });
    }
  });

  it("allows an invited Google identity to finish without writing a new profile", async () => {
    const counts = { invite: 0, logout: 0, admin: 0, profile: 0, nickname: 0 };
    const response = await handleOAuthCallback(callback(), env,
      provider({ email: member, invited: () => Response.json(true), counts }));
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/?account=oauth");
    const cookies = response.headers.getSetCookie();
    expect(cookies.some((value) => value.startsWith("__Host-fp-access=oauth-access"))).toBe(true);
    expect(cookies.some((value) => value.startsWith("__Host-fp-refresh=oauth-refresh"))).toBe(true);
    expect(counts).toEqual({ invite: 1, logout: 0, admin: 0, profile: 1, nickname: 0 });
  });
});
