import { describe, expect, it } from "vitest";
import { handleAccount } from "../server/account.mjs";
import { sha256Hex } from "../server/google-id-token.mjs";

const origin = "https://foodpassport.net";
const member = "member@example.invalid";
const outside = "outside@example.invalid";
const memberId = "aaaa0000-0000-0000-0000-000000000001";
const audience = "1234567890-web.apps.googleusercontent.com";
const androidClientId = "1234567890-android-debug.apps.googleusercontent.com";
const encoder = new TextEncoder();
const env = {
  ACCOUNT_ENABLED: "true",
  ACCOUNT_NATIVE_ENABLED: "true",
  ACCOUNT_GOOGLE_ENABLED: "true",
  ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES: audience,
  ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS: androidClientId,
  ACCOUNT_INVITE_DB_ENABLED: "true",
  ACCOUNT_RATE_SECRET: "workers-native-test-secret-1234567890",
  SUPABASE_URL: "https://ntlovpzuiurbhfnxgbql.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-only",
  ACCOUNT_EMAIL_DELIVERY: "resend-api",
  ACCOUNT_AUTH_MAIL_HOOK_READY: "true",
  RESEND_API_KEY: "test-resend-key"
};

let keyMaterial;
async function keys() {
  if (keyMaterial) return keyMaterial;
  const pair = await crypto.subtle.generateKey({
    name: "RSASSA-PKCS1-v1_5", modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256"
  }, true, ["sign", "verify"]);
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  keyMaterial = { ...pair, publicJwk };
  return keyMaterial;
}
function encode(value) {
  const bytes = typeof value === "string" ? encoder.encode(value) : value;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function googleRequest(email = member, nonce = "a".repeat(64)) {
  const { privateKey } = await keys();
  const now = Math.floor(Date.now() / 1000);
  const header = encode(JSON.stringify({ alg: "RS256", kid: "test-kid", typ: "JWT" }));
  const payload = encode(JSON.stringify({
    iss: "https://accounts.google.com", aud: audience, azp: androidClientId,
    exp: now + 3600, iat: now, sub: "google-sub-1", email, email_verified: true,
    nonce: await sha256Hex(nonce)
  }));
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, encoder.encode(`${header}.${payload}`));
  const idToken = `${header}.${payload}.${encode(new Uint8Array(signature))}`;
  return {
    idToken,
    request: new Request(`${origin}/api/account/google-id-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.20",
        "X-Culipassia-Client": "android/0.1.0-alpha.1" },
      body: JSON.stringify({ idToken, nonce, platform: "android", locale: "zh-CN" })
    })
  };
}

function provider({ invited, onLogout, profile = {} }) {
  const { publicJwk } = keyMaterial;
  let metadata = { provider: "google" };
  let nickname = null;
  const calls = [];
  const fetcher = async (target, options = {}) => {
    const url = new URL(target);
    const path = url.pathname;
    const body = options.body && typeof options.body === "string" ? JSON.parse(options.body) : null;
    calls.push({ path, search: url.search, body });
    if (url.host === "www.googleapis.com") {
      return Response.json({ keys: [{ ...publicJwk, kid: "test-kid", alg: "RS256", use: "sig" }] });
    }
    if (path.endsWith("fp_account_take_limit")) return Response.json(true);
    if (path.endsWith("fp_account_invite_check")) return Response.json(invited);
    if (path.endsWith("/auth/v1/token") && url.search.includes("id_token")) {
      return Response.json({ access_token: "google-access-token", refresh_token: "google-refresh-token",
        expires_in: 900, user: { id: memberId, email: member } });
    }
    if (path.endsWith("/auth/v1/token") && url.search.includes("refresh_token")) {
      return Response.json({ access_token: "refresh-access-token", refresh_token: "refresh-refresh-token",
        expires_in: 900, user: { id: memberId, email: member } });
    }
    if (path.endsWith("/auth/v1/user")) {
      return Response.json({ id: memberId, email: invited ? member : outside,
        email_confirmed_at: "2026-12-09T00:00:00Z", app_metadata: metadata,
        user_metadata: { full_name: "Workers Alice" }, identities: [{ provider: "google" }] });
    }
    if (path.includes("/auth/v1/admin/users/") && options.method === "PUT") {
      metadata = { ...metadata, ...body.app_metadata };
      return Response.json({ id: memberId, email: member });
    }
    if (path.endsWith("/auth/v1/logout")) {
      onLogout?.(url.searchParams.get("scope"));
      return new Response(null, { status: 204 });
    }
    if (path.endsWith("/rest/v1/rpc/fp_account_read")) {
      return Response.json({ nickname, snapshot: null, revision: 0, uid: "1234567890", ...profile });
    }
    if (path.endsWith("/rest/v1/rpc/fp_account_nickname")) {
      nickname = body.p_name;
      return Response.json(nickname);
    }
    throw new Error(`unexpected upstream ${path}`);
  };
  return { fetcher, calls };
}

function bearer(action, token = "access-initial", method = "GET", body) {
  return new Request(`${origin}/api/account/${action}`, {
    method,
    headers: { Accept: "application/json", Authorization: `Bearer ${token}`, "CF-Connecting-IP": "192.0.2.20",
      ...(body !== undefined ? { "Content-Type": "application/json", "X-Culipassia-Client": "android/0.1.0-alpha.1" } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
}

describe("native account API in the Cloudflare Workers runtime", () => {
  it("verifies a Google ID token with WebCrypto, provisions the profile and shares one UID", async () => {
    await keys();
    const { request } = await googleRequest(member);
    const { fetcher } = provider({ invited: true });
    const response = await handleAccount(request, env, "google-id-token", fetcher);
    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie()).toEqual([]);
    const body = await response.json();
    expect(body).toMatchObject({ authenticated: true, tokenType: "Bearer",
      accessToken: "google-access-token", refreshToken: "google-refresh-token", expiresIn: 900 });
    expect(body.user).toMatchObject({ authenticated: true, id: memberId, email: member,
      uid: "1234567890", nickname: "Workers Alice", registration: "complete",
      google: true, hasPassword: false, passwordRequired: false });
  });

  it("revokes an uninvited Google session and returns invite_required", async () => {
    await keys();
    const { request } = await googleRequest(outside);
    const logouts = [];
    let profileReads = 0;
    const { fetcher } = provider({ invited: false, onLogout: (scope) => logouts.push(scope) });
    const original = fetcher;
    const wrapped = async (target, options) => {
      if (new URL(target).pathname.endsWith("fp_account_read")) profileReads += 1;
      return original(target, options);
    };
    const response = await handleAccount(request, env, "google-id-token", wrapped);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "invite_required" });
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(logouts).toEqual(["global"]);
    expect(profileReads).toBe(0);
  });

  it("accepts Bearer session/state requests and rotating token refresh with no cookies", async () => {
    await keys();
    let refreshToken = "refresh-token-0";
    const fetcher = async (target, options = {}) => {
      const url = new URL(target);
      const path = url.pathname;
      if (path.endsWith("fp_account_invite_check")) return Response.json(true);
      if (path.endsWith("fp_account_take_limit")) return Response.json(true);
      if (path.endsWith("/auth/v1/user")) {
        return Response.json({ id: memberId, email: member, email_confirmed_at: "2026-12-09T00:00:00Z",
          app_metadata: { provider: "google", food_passport_registration: "complete",
            food_passport_passwordless: true, food_passport_password_required: false },
          user_metadata: { email_locale: "zh-CN" }, identities: [{ provider: "google" }] });
      }
      if (path.endsWith("/auth/v1/token") && url.search.includes("refresh_token")) {
        const input = JSON.parse(options.body);
        if (input.refresh_token !== refreshToken) return Response.json({ error: "invalid_grant" }, { status: 400 });
        refreshToken = "refresh-token-1";
        return Response.json({ access_token: "refresh-access-token", refresh_token: refreshToken,
          expires_in: 900, user: { id: memberId, email: member } });
      }
      if (path.endsWith("/rest/v1/rpc/fp_account_read")) {
        return Response.json({ nickname: "Workers Alice", snapshot: null, revision: 0, uid: "1234567890" });
      }
      throw new Error(`unexpected upstream ${path}`);
    };
    const session = await handleAccount(bearer("session"), env, "session", fetcher);
    expect(session.status).toBe(200);
    expect(session.headers.getSetCookie()).toEqual([]);
    expect(await session.json()).toMatchObject({ authenticated: true, id: memberId, uid: "1234567890" });
    const state = await handleAccount(bearer("state"), env, "state", fetcher);
    expect(state.status).toBe(200);
    expect(state.headers.getSetCookie()).toEqual([]);
    expect(await state.json()).toMatchObject({ uid: "1234567890", nickname: "Workers Alice" });

    const refresh = await handleAccount(new Request(`${origin}/api/account/token-refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.20",
        "X-Culipassia-Client": "android/0.1.0-alpha.1" },
      body: JSON.stringify({ refreshToken: "refresh-token-0" })
    }), env, "token-refresh", fetcher);
    expect(refresh.status).toBe(200);
    expect(refresh.headers.getSetCookie()).toEqual([]);
    expect(await refresh.json()).toMatchObject({ authenticated: true, tokenType: "Bearer",
      accessToken: "refresh-access-token", refreshToken: "refresh-token-1", expiresIn: 900 });

    const mixed = await handleAccount(new Request(`${origin}/api/account/session`, {
      headers: { Authorization: "Bearer access-initial", Cookie: "__Host-fp-access=cookie-token" }
    }), env, "session", fetcher);
    expect(mixed.status).toBe(400);
    expect(await mixed.json()).toEqual({ error: "invalid_auth_mode" });
  });

  it("reports native flags in status only when enabled", async () => {
    const request = new Request(`${origin}/api/account/status`);
    const on = await handleAccount(request, env, "status");
    expect(await on.json()).toMatchObject({ available: true, nativeBearerEnabled: true,
      nativeGoogleIdTokenEnabled: true });
    const off = await handleAccount(new Request(`${origin}/api/account/status`),
      { ...env, ACCOUNT_NATIVE_ENABLED: "false" }, "status");
    expect(await off.json()).toMatchObject({ available: true, nativeBearerEnabled: false,
      nativeGoogleIdTokenEnabled: false });
  });
});
