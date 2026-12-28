import assert from "node:assert/strict";
import test from "node:test";
import { handleAccount } from "../server/account.mjs";
import { createUserState } from "../app/passport/model.mjs";
import { sha256Hex } from "../server/google-id-token.mjs";

const origin = "https://foodpassport.net";
const supa = "https://ntlovpzuiurbhfnxgbql.supabase.co";
const member = "native@example.invalid";
const memberId = "aaaa0000-0000-0000-0000-000000000001";
const audience = "1234567890-web.apps.googleusercontent.com";
const androidClientId = "1234567890-android-debug.apps.googleusercontent.com";
const encoder = new TextEncoder();

const keys = await crypto.subtle.generateKey({
  name: "RSASSA-PKCS1-v1_5", modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256"
}, true, ["sign", "verify"]);
const otherKeys = await crypto.subtle.generateKey({
  name: "RSASSA-PKCS1-v1_5", modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256"
}, true, ["sign", "verify"]);
const publicJwk = await crypto.subtle.exportKey("jwk", keys.publicKey);

const env = {
  ACCOUNT_ENABLED: "true",
  ACCOUNT_NATIVE_ENABLED: "true",
  ACCOUNT_GOOGLE_ENABLED: "true",
  ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES: audience,
  ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS: androidClientId,
  ACCOUNT_PASSWORD_ENABLED: "true",
  ACCOUNT_INVITE_DB_ENABLED: "true",
  ACCOUNT_PILOT_EMAILS: member,
  ACCOUNT_RATE_SECRET: "isolated-native-api-test-secret-1234567890",
  SUPABASE_URL: supa,
  SUPABASE_PUBLISHABLE_KEY: "test-publishable",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-only",
  ACCOUNT_EMAIL_DELIVERY: "resend-api",
  ACCOUNT_AUTH_MAIL_HOOK_READY: "true",
  RESEND_API_KEY: "test-resend-key",
  ALPHA_REVIEW_DB_ENABLED: "true"
};

function encode(value) {
  return Buffer.from(typeof value === "string" ? encoder.encode(value) : value).toString("base64url");
}
async function signJwt(header, payload, privateKey = keys.privateKey) {
  const head = encode(JSON.stringify(header));
  const body = encode(JSON.stringify(payload));
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, encoder.encode(`${head}.${body}`));
  return `${head}.${body}.${encode(new Uint8Array(signature))}`;
}
async function googleBody({
  rawNonce = "a".repeat(64), hashedNonce, claims = {}, header, privateKey, idToken, ...input
} = {}) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: "https://accounts.google.com",
    aud: audience,
    azp: androidClientId,
    exp: now + 3600,
    iat: now,
    sub: "google-subject-1",
    email: member,
    email_verified: true,
    nonce: hashedNonce ?? await sha256Hex(rawNonce),
    ...claims
  };
  return {
    idToken: idToken ?? await signJwt(header ?? { alg: "RS256", kid: "test-kid", typ: "JWT" }, payload, privateKey),
    nonce: rawNonce,
    platform: "android",
    locale: "zh-CN",
    ...input
  };
}

function makeProvider(options = {}) {
  const invitedEmails = new Set(options.invitedEmails ?? [member]);
  const state = {
    calls: [], events: [],
    email: options.email ?? member,
    userId: options.userId ?? memberId,
    appMetadata: { provider: options.google === false ? "email" : "google", ...(options.appMetadata || {}) },
    userMetadata: { full_name: "Native Alice", ...(options.userMetadata || {}) },
    identities: options.identities ?? (options.google === false ? [{ provider: "email" }] : [{ provider: "google" }]),
    emailConfirmed: options.emailConfirmed ?? true,
    nickname: options.nickname ?? null,
    uid: options.uid ?? "1234567890",
    snapshot: options.snapshot ?? null,
    revision: options.revision ?? 0,
    password: options.password ?? "",
    deleted: false,
    validAccess: new Set(options.validAccess ?? ["access-initial", "access-other", "google-access"]),
    refreshToken: options.refreshToken ?? "refresh-token-0",
    refreshCounter: 0,
    limitCounts: new Map(),
    scopeLimits: { google_id_token: 1, delete_consume: 1, password_consume: 1,
      reset_consume: 1, setup_consume: 1, ...(options.scopeLimits || {}) },
    denyScopes: new Set(options.denyScopes || []),
    failures: options.failures || {},
    tokenExchanges: 0, refreshExchanges: 0, inviteChecks: 0, certFetches: 0,
    profileReads: 0, nicknameWrites: 0, adminWrites: 0, deletes: 0, verifyCalls: 0, mails: 0,
    logouts: [], idTokenBodies: [], refreshBodies: [], passwordBodies: [],
    reviewSubmits: [], lastWrite: null, lastAdminBody: null
  };
  function user() {
    return {
      id: state.userId, email: state.email,
      ...(state.emailConfirmed ? { email_confirmed_at: "2026-12-09T00:00:00Z" } : {}),
      app_metadata: { ...state.appMetadata },
      user_metadata: { ...state.userMetadata },
      identities: state.identities
    };
  }
  function forced(name) {
    return typeof state.failures[name] === "function" ? state.failures[name]() : null;
  }
  async function fetcher(target, fetchOptions = {}) {
    const url = new URL(target);
    const path = url.pathname;
    const method = fetchOptions.method || "GET";
    const body = fetchOptions.body && typeof fetchOptions.body === "string" ? JSON.parse(fetchOptions.body) : null;
    state.calls.push({ path, method, search: url.search, body });
    if (url.host === "www.googleapis.com" && path === "/oauth2/v3/certs") {
      state.certFetches += 1;
      assert.equal(fetchOptions.redirect, "manual");
      const failure = forced("certs");
      if (failure) return failure;
      return new Response(JSON.stringify({ keys: [{ ...publicJwk, kid: "test-kid", alg: "RS256", use: "sig" }] }),
        { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=600" } });
    }
    if (url.host === "api.resend.com") {
      state.mails += 1;
      return Response.json({ id: "mail" });
    }
    if (path.endsWith("fp_account_take_limit")) {
      for (const key of body.p_keys) {
        assert.match(key, /^[a-z_]+:[0-9a-f]{64}$/);
        const scope = key.split(":")[0];
        if (state.denyScopes.has(scope)) return Response.json(false);
        const count = (state.limitCounts.get(key) || 0) + 1;
        state.limitCounts.set(key, count);
        if (count > (state.scopeLimits[scope] ?? Infinity)) return Response.json(false);
      }
      return Response.json(true);
    }
    if (path.endsWith("fp_account_invite_check")) {
      state.inviteChecks += 1;
      state.events.push("invite");
      const failure = forced("invite");
      if (failure) return failure;
      return Response.json(invitedEmails.has(body.p_email));
    }
    if (path.endsWith("/auth/v1/token")) {
      const grant = url.searchParams.get("grant_type");
      if (grant === "password") {
        state.passwordBodies.push(body);
        if (body.email !== state.email || body.password !== state.password) {
          return Response.json({ error: "invalid_grant" }, { status: 400 });
        }
        state.validAccess.add("pw-access");
        return Response.json({ access_token: "pw-access", refresh_token: "pw-refresh", expires_in: 900, user: user() });
      }
      if (grant === "id_token") {
        state.tokenExchanges += 1;
        state.idTokenBodies.push(body);
        const failure = forced("exchange");
        if (failure) return failure;
        state.validAccess.add("google-access");
        return Response.json({ access_token: "google-access", refresh_token: "google-refresh", expires_in: 900,
          user: { id: state.userId, email: state.email } });
      }
      if (grant === "refresh_token") {
        state.refreshExchanges += 1;
        state.refreshBodies.push(body);
        const failure = forced("refresh");
        if (failure) return failure;
        if (body.refresh_token !== state.refreshToken) {
          return Response.json({ error: "invalid_grant" }, { status: 400 });
        }
        state.refreshCounter += 1;
        const access = `refresh-access-${state.refreshCounter}`;
        state.refreshToken = `refresh-token-${state.refreshCounter}`;
        state.validAccess.add(access);
        return Response.json({ access_token: access, refresh_token: state.refreshToken, expires_in: 900,
          user: { id: state.userId, email: state.email } });
      }
      throw new Error(`unexpected grant ${grant}`);
    }
    if (path.endsWith("/auth/v1/user") && method === "GET") {
      const token = (fetchOptions.headers?.Authorization || "").replace(/^Bearer\s+/, "");
      const failure = forced("user");
      if (failure) return failure;
      if (state.deleted || !state.validAccess.has(token)) {
        return Response.json({ error: "invalid_jwt" }, { status: 401 });
      }
      return Response.json(user());
    }
    if (path.endsWith("/auth/v1/user") && method === "PUT") {
      const failure = forced("userUpdate");
      if (failure) return failure;
      if (body.password !== undefined) {
        if (body.current_password !== undefined && body.current_password !== state.password) {
          return Response.json({ msg: "invalid" }, { status: 401 });
        }
        state.password = body.password;
      }
      if (body.data) state.userMetadata = { ...state.userMetadata, ...body.data };
      return Response.json(user());
    }
    if (path.endsWith("/auth/v1/admin/users") && method === "GET") {
      return Response.json({ users: state.deleted ? [] : [user()] });
    }
    if (path.includes("/auth/v1/admin/users/") && method === "PUT") {
      state.adminWrites += 1;
      state.events.push("admin_update");
      state.lastAdminBody = body;
      const failure = forced("adminUpdate");
      if (failure) return failure;
      if (body.password !== undefined) state.password = body.password;
      if (body.app_metadata) state.appMetadata = { ...state.appMetadata, ...body.app_metadata };
      if (body.user_metadata) state.userMetadata = { ...state.userMetadata, ...body.user_metadata };
      return Response.json(user());
    }
    if (path.includes("/auth/v1/admin/users/") && method === "DELETE") {
      state.deletes += 1;
      state.events.push("delete_user");
      const failure = forced("delete");
      if (failure) return failure;
      state.deleted = true;
      return Response.json({});
    }
    if (path.endsWith("/auth/v1/admin/generate_link")) {
      const failure = forced("generateLink");
      if (failure) return failure;
      return Response.json({ id: state.userId, email: body.email, email_otp: "123456",
        verification_type: body.type === "recovery" ? "recovery" : body.type === "signup" ? "signup" : "magiclink",
        app_metadata: state.appMetadata, user_metadata: state.userMetadata });
    }
    if (path.endsWith("/auth/v1/verify")) {
      state.verifyCalls += 1;
      const failure = forced("verify");
      if (failure) return failure;
      if (body.token !== "123456") return Response.json({ error: "otp_expired" }, { status: 403 });
      state.validAccess.add("verify-access");
      return Response.json({ access_token: "verify-access", refresh_token: "verify-refresh", expires_in: 900, user: user() });
    }
    if (path.endsWith("/auth/v1/logout")) {
      const scope = url.searchParams.get("scope") || "global";
      const token = (fetchOptions.headers?.Authorization || "").replace(/^Bearer\s+/, "");
      state.logouts.push({ scope, token });
      state.events.push(`logout:${scope}`);
      const failure = forced("logout");
      if (failure) return failure;
      return new Response(null, { status: 204 });
    }
    if (path.endsWith("/rest/v1/rpc/fp_account_read")) {
      assert.match(fetchOptions.headers?.Authorization || "", /^Bearer /);
      const failure = forced("profileRead");
      if (failure) return failure;
      if (!invitedEmails.has(state.email)) return Response.json({ message: "account not invited" }, { status: 403 });
      state.profileReads += 1;
      state.events.push("profile_read");
      return Response.json({ nickname: state.nickname, snapshot: state.snapshot, revision: state.revision, uid: state.uid });
    }
    if (path.endsWith("/rest/v1/rpc/fp_account_nickname")) {
      assert.match(fetchOptions.headers?.Authorization || "", /^Bearer /);
      const failure = forced("nickname");
      if (failure) return failure;
      if (!invitedEmails.has(state.email)) return Response.json({ message: "account not invited" }, { status: 403 });
      state.nicknameWrites += 1;
      state.events.push("nickname");
      state.nickname = body.p_name;
      return Response.json(state.nickname);
    }
    if (path.endsWith("/rest/v1/rpc/fp_account_write")) {
      assert.match(fetchOptions.headers?.Authorization || "", /^Bearer /);
      const failure = forced("write");
      if (failure) return failure;
      if (!invitedEmails.has(state.email)) return Response.json({ message: "account not invited" }, { status: 403 });
      state.events.push("state_write");
      if (body.p_expected !== state.revision) return Response.json({ conflict: true, revision: state.revision });
      state.snapshot = body.p_snapshot;
      state.lastWrite = body;
      state.revision += 1;
      return Response.json({ conflict: false, revision: state.revision });
    }
    if (path.endsWith("/rest/v1/rpc/fp_alpha_submit_review")) {
      state.reviewSubmits.push(body);
      return Response.json({ requestId: body.p_request_id, status: "pending" });
    }
    throw new Error(`unexpected upstream ${url.host}${path}`);
  }
  return { fetcher, state, user, invitedEmails };
}

function nativePost(action, body, { token, cookie, originHeader, client = "android/0.1.0-alpha.1",
  ip = "192.0.2.10" } = {}) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "CF-Connecting-IP": ip };
  if (client) headers["X-Culipassia-Client"] = client;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;
  if (originHeader) headers.Origin = originHeader;
  return new Request(`${origin}/api/account/${action}`, {
    method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body ?? {})
  });
}
function nativeGet(action, token, { cookie, ip = "192.0.2.10" } = {}) {
  const headers = { "CF-Connecting-IP": ip };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;
  return new Request(`${origin}/api/account/${action}`, { headers });
}
function webPost(action, body, cookie = "", requestOrigin = origin) {
  return new Request(`${origin}/api/account/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: requestOrigin, "CF-Connecting-IP": "192.0.2.10",
      ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body ?? {})
  });
}
const noCookies = (response) => assert.equal(response.headers.getSetCookie().length, 0);

test("Google ID token login verifies locally, completes invite/profile setup, and is single-use", async () => {
  const { fetcher, state } = makeProvider({
    appMetadata: { provider: "google" }, userMetadata: { full_name: "Native Alice" }
  });
  const input = await googleBody({ rawNonce: "a".repeat(64), locale: "zh-CN" });
  const before = Math.floor(Date.now() / 1000);
  const response = await handleAccount(nativePost("google-id-token", input), env, "google-id-token", fetcher);
  assert.equal(response.status, 200);
  noCookies(response);
  const body = await response.json();
  assert.equal(body.authenticated, true);
  assert.equal(body.tokenType, "Bearer");
  assert.equal(body.accessToken, "google-access");
  assert.equal(body.refreshToken, "google-refresh");
  assert.equal(body.expiresIn, 900);
  assert.ok(body.expiresAt >= before + 900 && body.expiresAt <= before + 905);
  assert.deepEqual(body.user, {
    authenticated: true, id: memberId, email: member, nickname: "Native Alice",
    uid: "1234567890", emailLocale: "zh-CN", registration: "complete",
    hasPassword: false, google: true, passwordRequired: false, passwordSetup: false
  });
  assert.deepEqual(state.idTokenBodies, [{ provider: "google", id_token: input.idToken, nonce: input.nonce }]);
  assert.equal(state.adminWrites, 1);
  assert.equal(state.appMetadata.food_passport_registration, "complete");
  assert.equal(state.appMetadata.food_passport_password_required, false);
  assert.equal(state.appMetadata.food_passport_passwordless, true);
  assert.equal(state.userMetadata.email_locale, "zh-CN");
  assert.equal(state.lastAdminBody.user_metadata.email_locale, "zh-CN");
  assert.equal(state.nicknameWrites, 1);
  assert.equal(state.nickname, "Native Alice");
  assert.equal(state.profileReads, 1);
  assert.equal(state.logouts.length, 0);
  assert.ok(state.events.indexOf("invite") < state.events.indexOf("admin_update"));
  assert.ok(state.events.indexOf("admin_update") < state.events.indexOf("profile_read"));
  assert.ok(state.events.indexOf("profile_read") < state.events.indexOf("nickname"));

  const replay = await handleAccount(nativePost("google-id-token", input), env, "google-id-token", fetcher);
  assert.equal(replay.status, 401);
  assert.deepEqual(await replay.json(), { error: "invalid_credentials" });
  noCookies(replay);
  assert.equal(state.tokenExchanges, 1);
});

test("Concurrent Google ID token submissions share one atomic replay slot", async () => {
  const { fetcher, state } = makeProvider({ appMetadata: { provider: "google" } });
  const input = await googleBody({ rawNonce: "5".repeat(64) });
  const [left, right] = await Promise.all([
    handleAccount(nativePost("google-id-token", input), env, "google-id-token", fetcher),
    handleAccount(nativePost("google-id-token", input), env, "google-id-token", fetcher)
  ]);
  assert.deepEqual([left.status, right.status].sort((a, b) => a - b), [200, 401]);
  const failed = left.status === 401 ? left : right;
  assert.deepEqual(await failed.json(), { error: "invalid_credentials" });
  noCookies(failed);
  assert.equal(state.tokenExchanges, 1);
  assert.equal(state.profileReads, 1);
  assert.equal(state.nicknameWrites, 1);
});

test("Revoked invitations block native mutations before upstream writes", async () => {
  const { fetcher, state } = makeProvider({
    invitedEmails: [],
    appMetadata: { provider: "google", food_passport_registration: "complete",
      food_passport_passwordless: true, food_passport_password_required: false },
    nickname: "Existing Alice", uid: "9876543210"
  });
  const token = "access-initial";
  for (const [action, body] of [
    ["locale", { locale: "en-US" }],
    ["delete-code", { locale: "en-US" }],
    ["password-code", { locale: "en-US" }],
    ["password-set", { password: "new correct horse battery" }]
  ]) {
    const response = await handleAccount(nativePost(action, body, { token }), env, action, fetcher);
    assert.equal(response.status, 403, action);
    assert.deepEqual(await response.json(), { error: "invite_required" }, action);
    noCookies(response);
  }
  assert.equal(state.mails, 0);
  assert.equal(state.adminWrites, 0);
  assert.equal(state.userMetadata.email_locale, undefined);
  assert.equal(state.password, "");
});

test("Every protected native endpoint rejects a revoked invitation while logout stays available", async () => {
  const { fetcher, state } = makeProvider({
    invitedEmails: [],
    appMetadata: { provider: "google", food_passport_registration: "complete",
      food_passport_passwordless: true, food_passport_password_required: false },
    nickname: "Existing Alice", uid: "9876543210"
  });
  const token = "access-initial";
  const calls = [
    ["GET", "session", undefined],
    ["GET", "state", undefined],
    ["POST", "state", { expectedRevision: 0, snapshot: createUserState() }],
    ["POST", "nickname", { nickname: "Blocked" }],
    ["POST", "locale", { locale: "en-US" }],
    ["POST", "review", { requestId: "11111111-1111-4111-8111-111111111111",
      kind: "feedback", message: "Revoked invite must not submit a review." }],
    ["POST", "delete-code", { locale: "en-US" }],
    ["POST", "delete", { code: "123456", challengeToken: "v1.1700000000." + "a".repeat(32) + "." + "b".repeat(64) }],
    ["POST", "password-code", { locale: "en-US" }],
    ["POST", "password-set", { password: "new correct horse battery" }]
  ];
  for (const [method, action, body] of calls) {
    const request = method === "GET" ? nativeGet(action, token) :
      nativePost(action, body, { token });
    const response = await handleAccount(request, env, action, fetcher);
    assert.equal(response.status, 403, action);
    assert.deepEqual(await response.json(), { error: "invite_required" }, action);
    noCookies(response);
  }
  assert.equal(state.profileReads, 0);
  assert.equal(state.nicknameWrites, 0);
  assert.equal(state.adminWrites, 0);
  assert.equal(state.mails, 0);
  assert.equal(state.deletes, 0);
  assert.equal(state.password, "");
  assert.equal(state.userMetadata.email_locale, undefined);
  const logout = await handleAccount(nativePost("logout", {}, { token }), env, "logout", fetcher);
  assert.equal(logout.status, 200);
  noCookies(logout);
  assert.deepEqual(await logout.json(), { signedOut: true, sessionRevoked: true });
});

test("Invite-guarded RPC refusals map to invite_required without exposing upstream details", async () => {
  const denied = () => Response.json({ message: "account not invited" }, { status: 403 });
  for (const [failure, request, action] of [
    ["profileRead", nativeGet("state", "access-initial"), "state"],
    ["profileRead", nativeGet("session", "access-initial"), "session"],
    ["write", nativePost("state", { expectedRevision: 0, snapshot: createUserState() },
      { token: "access-initial" }), "state"],
    ["nickname", nativePost("nickname", { nickname: "Blocked" }, { token: "access-initial" }), "nickname"]
  ]) {
    const { fetcher } = makeProvider({
      appMetadata: { provider: "google", food_passport_registration: "complete",
        food_passport_passwordless: true, food_passport_password_required: false },
      failures: { [failure]: denied }
    });
    const response = await handleAccount(request, env, action, fetcher);
    assert.equal(response.status, 403, `${failure}/${action}`);
    assert.deepEqual(await response.json(), { error: "invite_required" }, `${failure}/${action}`);
    noCookies(response);
  }
});

test("Test mode rejects production Supabase, mismatches, missing origin and non-allowlisted preview hosts", async () => {
  const testUrl = "https://abcdefghijklmnopqrst.supabase.co";
  const statusAt = async (candidate, site = origin) => handleAccount(new Request(`${site}/api/account/status`),
    candidate, "status");
  const base = { ...env, SUPABASE_URL: testUrl };
  assert.equal((await (await statusAt(base)).json()).available, false);
  const configured = { ...base, ACCOUNT_TEST_MODE: "true", ACCOUNT_TEST_SUPABASE_URL: testUrl,
    ACCOUNT_TEST_ALLOWED_HOSTS: "foodpassport.net" };
  const on = await (await statusAt(configured)).json();
  assert.equal(on.available, true);
  assert.equal(on.nativeBearerEnabled, true);
  assert.equal(on.nativeGoogleIdTokenEnabled, true);

  // Test address and host allowlist are mandatory.
  assert.equal((await (await statusAt({ ...configured, ACCOUNT_TEST_SUPABASE_URL: "" })).json()).available, false);
  assert.equal((await (await statusAt({ ...configured, ACCOUNT_TEST_SUPABASE_URL: undefined })).json()).available, false);
  for (const allowed of ["", "other.foodpassport.net", "*.foodpassport.net", "foodpassport.net.evil.example"]) {
    const off = await (await statusAt({ ...configured, ACCOUNT_TEST_ALLOWED_HOSTS: allowed })).json();
    assert.equal(off.available, false, `allowlist ${allowed}`);
  }
  for (const testUrlValue of [
    "https://otherproject1234567890.supabase.co",
    "https://evil.example",
    "http://abcdefghijklmnopqrst.supabase.co",
    `${testUrl}/path`
  ]) {
    const off = await (await statusAt({ ...configured, ACCOUNT_TEST_SUPABASE_URL: testUrlValue })).json();
    assert.equal(off.available, false, testUrlValue);
  }
  for (const candidate of [
    { ...configured, SUPABASE_URL: env.SUPABASE_URL },
    { ...configured, ACCOUNT_TEST_SUPABASE_URL: env.SUPABASE_URL },
    { ...configured, ACCOUNT_TEST_MODE: "yes" },
    { ...configured, ACCOUNT_TEST_MODE: "false" }
  ]) {
    assert.equal((await (await statusAt(candidate)).json()).available, false);
  }

  // A shared Preview env only activates the allowlisted branch hostname.
  assert.equal((await (await statusAt(configured, "https://other.foodpassport.net")).json()).available, false);
  const otherHost = await handleAccount(new Request("https://other.foodpassport.net/api/account/google-id-token", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
  }), configured, "google-id-token");
  assert.equal(otherHost.status, 503);
  assert.deepEqual(await otherHost.json(), { error: "account_unavailable" });
  noCookies(otherHost);
  assert.equal((await (await statusAt(env)).json()).available, true);
});

test("Google ID token login keeps an existing account UID, nickname and snapshot shared with Web", async () => {
  const snapshot = { ...createUserState(), favorites: [{ restaurantId: "web-fav-1" }] };
  const { fetcher, state } = makeProvider({
    appMetadata: { provider: "google", food_passport_registration: "complete", food_passport_passwordless: true },
    userMetadata: { full_name: "Other Name", email_locale: "ja-JP" },
    nickname: "Existing Alice", uid: "9876543210", snapshot, revision: 4
  });
  const input = await googleBody({ rawNonce: "b".repeat(64) });
  const response = await handleAccount(nativePost("google-id-token", input), env, "google-id-token", fetcher);
  assert.equal(response.status, 200);
  noCookies(response);
  const body = await response.json();
  assert.equal(body.user.uid, "9876543210");
  assert.equal(body.user.nickname, "Existing Alice");
  assert.equal(body.user.emailLocale, "ja-JP");
  assert.equal(body.user.hasPassword, false);
  assert.equal(state.adminWrites, 0);
  assert.equal(state.nicknameWrites, 0);
  assert.equal(state.logouts.length, 0);

  const session = await handleAccount(nativeGet("session", body.accessToken), env, "session", fetcher);
  assert.equal(session.status, 200);
  noCookies(session);
  assert.deepEqual(await session.json(), {
    authenticated: true, id: memberId, email: member, nickname: "Existing Alice",
    uid: "9876543210", emailLocale: "ja-JP", registration: "complete",
    hasPassword: false, google: true, passwordRequired: false, passwordSetup: false
  });
  const read = await handleAccount(nativeGet("state", body.accessToken), env, "state", fetcher);
  assert.equal(read.status, 200);
  noCookies(read);
  assert.deepEqual(await read.json(), { nickname: "Existing Alice", snapshot, revision: 4, uid: "9876543210" });

  const web = await handleAccount(new Request(`${origin}/api/account/session`, {
    headers: { Cookie: "__Host-fp-access=google-access" }
  }), env, "session", fetcher);
  assert.equal(web.status, 200);
  const webBody = await web.json();
  assert.equal(webBody.uid, "9876543210");
  assert.equal(webBody.nickname, "Existing Alice");
});

test("Google ID token login rejects wrong nonce, issuer, audience, expiry and signatures before exchange", async () => {
  const { fetcher, state } = makeProvider({ appMetadata: { provider: "google" } });
  const now = Math.floor(Date.now() / 1000);
  const rawNonce = "c".repeat(64);
  const otherHash = await sha256Hex("d".repeat(64));
  const invalid = [
    await googleBody({ rawNonce, hashedNonce: otherHash }),
    await googleBody({ rawNonce: "e".repeat(64), hashedNonce: await sha256Hex("f".repeat(64)) }),
    await googleBody({ rawNonce: "e".repeat(64), claims: { exp: now - 1 } }),
    await googleBody({ rawNonce: "e".repeat(64), claims: { iss: "https://evil.example" } }),
    await googleBody({ rawNonce: "e".repeat(64), claims: { aud: "other-client.apps.googleusercontent.com" } }),
    await googleBody({ rawNonce: "e".repeat(64), claims: { azp: "other-android.apps.googleusercontent.com" } }),
    await googleBody({ rawNonce: "e".repeat(64), claims: { azp: audience } }),
    await googleBody({ rawNonce: "e".repeat(64), claims: { azp: undefined } }),
    await googleBody({ rawNonce: "e".repeat(64), privateKey: otherKeys.privateKey }),
    await googleBody({ rawNonce: "e".repeat(64), header: { alg: "HS256", kid: "test-kid", typ: "JWT" } })
  ];
  for (const input of invalid) {
    const response = await handleAccount(nativePost("google-id-token", input), env, "google-id-token", fetcher);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "invalid_credentials" });
    noCookies(response);
  }
  for (const input of [
    { nonce: rawNonce, platform: "android" },
    { idToken: "x".repeat(100), nonce: "short", platform: "android" },
    { idToken: "x".repeat(100), nonce: rawNonce, platform: "web" },
    { idToken: 123, nonce: rawNonce, platform: "android" }
  ]) {
    const response = await handleAccount(nativePost("google-id-token", input), env, "google-id-token", fetcher);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "invalid_request" });
    noCookies(response);
  }
  assert.equal(state.tokenExchanges, 0);
  assert.equal(state.profileReads, 0);
  assert.equal(state.adminWrites, 0);
  assert.equal(state.logouts.length, 0);
});

test("Google ID token login revokes sessions for uninvited, unknown-invite and non-Google identities", async () => {
  const cases = [
    { invitedEmails: [], status: 403, error: "invite_required", logout: true },
    { invitedEmails: [member], failures: { invite: () => Response.json({ error: "down" }, { status: 503 }) },
      status: 503, error: "account_unavailable", logout: true },
    { invitedEmails: [member], failures: { invite: () => Response.json(null) },
      status: 503, error: "account_unavailable", logout: true },
    { invitedEmails: [member], google: false, appMetadata: { food_passport_registration: "complete" },
      identities: [{ provider: "email" }], status: 401, error: "invalid_credentials", logout: true },
    { invitedEmails: [member], emailConfirmed: false, status: 401, error: "invalid_credentials", logout: true }
  ];
  for (const item of cases) {
    const { fetcher, state } = makeProvider({
      invitedEmails: item.invitedEmails, failures: item.failures, google: item.google,
      appMetadata: item.appMetadata ?? { provider: "google" }, identities: item.identities,
      emailConfirmed: item.emailConfirmed
    });
    const input = await googleBody({ rawNonce: "1".repeat(64) });
    const response = await handleAccount(nativePost("google-id-token", input), env, "google-id-token", fetcher);
    assert.equal(response.status, item.status);
    assert.deepEqual(await response.json(), { error: item.error });
    noCookies(response);
    assert.equal(state.tokenExchanges, 1);
    assert.deepEqual(state.logouts, [{ scope: "global", token: "google-access" }]);
    assert.equal(state.profileReads, 0);
    assert.equal(state.nicknameWrites, 0);
    assert.equal(state.adminWrites, 0);
  }
});

test("Google ID token endpoint honors feature gates, rate limits, key failures and upstream errors", async () => {
  const input = await googleBody({ rawNonce: "2".repeat(64) });
  const disabled = makeProvider();
  const statusOff = await handleAccount(new Request(`${origin}/api/account/status`),
    { ...env, ACCOUNT_NATIVE_ENABLED: "false" }, "status", disabled.fetcher);
  assert.deepEqual(await statusOff.json(), {
    available: true, captchaRequired: false, captchaSiteKey: "", passwordEnabled: true, googleEnabled: true,
    emailUiEnabled: true, nativeBearerEnabled: false, nativeGoogleIdTokenEnabled: false
  });
  assert.equal((await handleAccount(nativePost("google-id-token", input),
    { ...env, ACCOUNT_NATIVE_ENABLED: "false" }, "google-id-token", disabled.fetcher)).status, 503);
  assert.equal((await handleAccount(nativeGet("session", "access-initial"),
    { ...env, ACCOUNT_NATIVE_ENABLED: "false" }, "session", disabled.fetcher)).status, 503);
  const nativePreAuthOff = await handleAccount(nativePost("password-login",
    { email: member, password: "correct horse battery" }),
  { ...env, ACCOUNT_NATIVE_ENABLED: "false" }, "password-login", disabled.fetcher);
  assert.equal(nativePreAuthOff.status, 503);
  assert.deepEqual(await nativePreAuthOff.json(), { error: "account_unavailable" });
  noCookies(nativePreAuthOff);
  assert.equal(disabled.state.calls.length, 0);

  const noAudience = makeProvider();
  const statusNoAud = await handleAccount(new Request(`${origin}/api/account/status`),
    { ...env, ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES: "" }, "status", noAudience.fetcher);
  assert.deepEqual(await statusNoAud.json(), {
    available: true, captchaRequired: false, captchaSiteKey: "", passwordEnabled: true, googleEnabled: true,
    emailUiEnabled: true, nativeBearerEnabled: true, nativeGoogleIdTokenEnabled: false
  });
  const missingAud = await handleAccount(nativePost("google-id-token", input),
    { ...env, ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES: "" }, "google-id-token", noAudience.fetcher);
  assert.equal(missingAud.status, 503);
  assert.deepEqual(await missingAud.json(), { error: "account_unavailable" });
  assert.equal(noAudience.state.calls.length, 0);

  const noAndroid = makeProvider();
  const statusNoAndroid = await handleAccount(new Request(`${origin}/api/account/status`),
    { ...env, ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS: "" }, "status", noAndroid.fetcher);
  assert.deepEqual(await statusNoAndroid.json(), {
    available: true, captchaRequired: false, captchaSiteKey: "", passwordEnabled: true, googleEnabled: true,
    emailUiEnabled: true, nativeBearerEnabled: true, nativeGoogleIdTokenEnabled: false
  });
  const missingAndroid = await handleAccount(nativePost("google-id-token", input),
    { ...env, ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS: "" }, "google-id-token", noAndroid.fetcher);
  assert.equal(missingAndroid.status, 503);
  assert.deepEqual(await missingAndroid.json(), { error: "account_unavailable" });
  assert.equal(noAndroid.state.calls.length, 0);

  const googleOff = makeProvider();
  const statusGoogleOff = await handleAccount(new Request(`${origin}/api/account/status`),
    { ...env, ACCOUNT_GOOGLE_ENABLED: "false" }, "status", googleOff.fetcher);
  assert.equal((await statusGoogleOff.json()).nativeGoogleIdTokenEnabled, false);
  const off = await handleAccount(nativePost("google-id-token", input),
    { ...env, ACCOUNT_GOOGLE_ENABLED: "false" }, "google-id-token", googleOff.fetcher);
  assert.equal(off.status, 403);
  assert.deepEqual(await off.json(), { error: "oauth_unavailable" });

  const enabledStatus = await handleAccount(new Request(`${origin}/api/account/status`), env, "status", disabled.fetcher);
  assert.deepEqual(await enabledStatus.json(), {
    available: true, captchaRequired: false, captchaSiteKey: "", passwordEnabled: true, googleEnabled: true,
    emailUiEnabled: true, nativeBearerEnabled: true, nativeGoogleIdTokenEnabled: true
  });

  const limited = makeProvider({ denyScopes: ["google_id_token_ip"] });
  const rate = await handleAccount(nativePost("google-id-token", input), env, "google-id-token", limited.fetcher);
  assert.equal(rate.status, 429);
  assert.deepEqual(await rate.json(), { error: "rate_limited" });
  assert.equal(limited.state.tokenExchanges, 0);

  const keyFailure = makeProvider({ failures: { certs: () => Response.json({ error: "down" }, { status: 503 }) } });
  const keyDown = await handleAccount(nativePost("google-id-token", input), env, "google-id-token", keyFailure.fetcher);
  assert.equal(keyDown.status, 503);
  assert.deepEqual(await keyDown.json(), { error: "account_unavailable" });
  assert.equal(keyFailure.state.tokenExchanges, 0);

  const exchangeFailure = makeProvider({ failures: { exchange: () => Response.json({ error: "down" }, { status: 500 }) } });
  const exchangeDown = await handleAccount(nativePost("google-id-token", input), env,
    "google-id-token", exchangeFailure.fetcher);
  assert.equal(exchangeDown.status, 503);
  assert.deepEqual(await exchangeDown.json(), { error: "account_unavailable" });
  noCookies(exchangeDown);
});

test("Bearer mode supports session, state, nickname, locale, review and logout without cookies or Origin", async () => {
  const existing = createUserState();
  const snapshot = { ...existing, favorites: [{ restaurantId: "web-fav-1" }] };
  const { fetcher, state } = makeProvider({
    appMetadata: { provider: "google", food_passport_registration: "complete",
      food_passport_passwordless: true, food_passport_password_required: false },
    userMetadata: { email_locale: "ja-JP", full_name: "Native Alice" },
    nickname: "Existing Alice", uid: "9876543210", snapshot, revision: 2
  });
  const token = "access-initial";
  const session = await handleAccount(nativeGet("session", token), env, "session", fetcher);
  assert.equal(session.status, 200);
  noCookies(session);
  assert.deepEqual(await session.json(), {
    authenticated: true, id: memberId, email: member, nickname: "Existing Alice",
    uid: "9876543210", emailLocale: "ja-JP", registration: "complete",
    hasPassword: false, google: true, passwordRequired: false, passwordSetup: false
  });
  const read = await handleAccount(nativeGet("state", token), env, "state", fetcher);
  assert.equal(read.status, 200);
  noCookies(read);
  assert.deepEqual(await read.json(), { nickname: "Existing Alice", snapshot, revision: 2, uid: "9876543210" });

  const next = createUserState();
  const write = await handleAccount(nativePost("state", { expectedRevision: 2, snapshot: next }, { token }),
    env, "state", fetcher);
  assert.equal(write.status, 200);
  noCookies(write);
  assert.deepEqual(await write.json(), { conflict: false, revision: 3 });
  assert.equal(state.lastWrite.p_expected, 2);
  assert.equal(state.lastWrite.p_snapshot.schemaVersion, 3);
  assert.equal(JSON.stringify(state.lastWrite).includes("photoData"), false);
  const invalid = await handleAccount(nativePost("state", { expectedRevision: 3, snapshot: { schemaVersion: 2 } },
    { token }), env, "state", fetcher);
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { error: "invalid_snapshot" });

  const nickname = await handleAccount(nativePost("nickname", { nickname: "New Native Name" }, { token }),
    env, "nickname", fetcher);
  assert.equal(nickname.status, 200);
  noCookies(nickname);
  assert.deepEqual(await nickname.json(), { nickname: "New Native Name" });
  const locale = await handleAccount(nativePost("locale", { locale: "en-US" }, { token }), env, "locale", fetcher);
  assert.equal(locale.status, 200);
  noCookies(locale);
  assert.deepEqual(await locale.json(), { emailLocale: "en-US" });
  const review = await handleAccount(nativePost("review", {
    requestId: "11111111-1111-4111-8111-111111111111",
    kind: "feedback", message: "This is a native review test message."
  }, { token }), env, "review", fetcher);
  assert.equal(review.status, 200);
  noCookies(review);
  assert.deepEqual(await review.json(), { requestId: "11111111-1111-4111-8111-111111111111", status: "pending" });
  assert.equal(state.reviewSubmits.length, 1);

  const unauthorized = await handleAccount(nativeGet("session", "invalid.token.value"), env, "session", fetcher);
  assert.equal(unauthorized.status, 401);
  assert.deepEqual(await unauthorized.json(), { error: "authentication_required" });
  noCookies(unauthorized);

  const logout = await handleAccount(nativePost("logout", {}, { token }), env, "logout", fetcher);
  assert.equal(logout.status, 200);
  noCookies(logout);
  assert.deepEqual(await logout.json(), { signedOut: true, sessionRevoked: true });
  assert.deepEqual(state.logouts, [{ scope: "local", token }]);

  const gated = makeProvider({
    google: false, identities: [{ provider: "email" }],
    appMetadata: { provider: "email", food_passport_registration: "pending",
      food_passport_passwordless: true, food_passport_password_required: true }
  });
  assert.equal((await handleAccount(nativeGet("state", token), env, "state", gated.fetcher)).status, 403);
  assert.equal((await handleAccount(nativePost("nickname", { nickname: "Blocked" }, { token }),
    env, "nickname", gated.fetcher)).status, 403);
});

test("Web cookies and Native Bearer are mutually exclusive while Web CSRF and sessions remain intact", async () => {
  const { fetcher, state } = makeProvider({
    appMetadata: { provider: "google", food_passport_registration: "complete",
      food_passport_passwordless: true, food_passport_password_required: false },
    nickname: "Existing Alice", uid: "9876543210"
  });
  const both = await handleAccount(nativeGet("session", "access-initial", { cookie: "__Host-fp-access=access-initial" }),
    env, "session", fetcher);
  assert.equal(both.status, 400);
  assert.deepEqual(await both.json(), { error: "invalid_auth_mode" });
  noCookies(both);

  const malformed = await handleAccount(nativeGet("session", "not-a-jwt", { cookie: "__Host-fp-access=access-initial" }),
    env, "session", fetcher);
  assert.equal(malformed.status, 400);
  const malformedBearer = await handleAccount(new Request(`${origin}/api/account/session`, {
    headers: { Authorization: "Bearer not-a-jwt" }
  }), env, "session", fetcher);
  assert.equal(malformedBearer.status, 401);
  assert.deepEqual(await malformedBearer.json(), { error: "authentication_required" });

  const input = await googleBody({ rawNonce: "3".repeat(64) });
  const cookieGoogle = await handleAccount(nativePost("google-id-token", input, { cookie: "__Host-fp-access=access-initial" }),
    env, "google-id-token", fetcher);
  assert.equal(cookieGoogle.status, 400);
  const bearerGoogle = await handleAccount(nativePost("google-id-token", input, { token: "access-initial" }),
    env, "google-id-token", fetcher);
  assert.equal(bearerGoogle.status, 400);
  const cookieRefresh = await handleAccount(nativePost("token-refresh", { refreshToken: "refresh-token-0" },
    { cookie: "__Host-fp-access=access-initial" }), env, "token-refresh", fetcher);
  assert.equal(cookieRefresh.status, 400);
  const bearerOtp = await handleAccount(nativePost("otp", { email: member }, { token: "access-initial" }),
    env, "otp", fetcher);
  assert.equal(bearerOtp.status, 400);

  const wrongOrigin = await handleAccount(webPost("otp", { email: member }, "", "https://evil.example"),
    env, "otp", fetcher);
  assert.equal(wrongOrigin.status, 403);
  assert.deepEqual(await wrongOrigin.json(), { error: "invalid_origin" });
  const noOrigin = await handleAccount(nativePost("otp", { email: member }, { client: "" }),
    env, "otp", fetcher);
  assert.equal(noOrigin.status, 403);
  assert.equal(state.inviteChecks, 0);

  const webNickname = await handleAccount(webPost("nickname", { nickname: "Web Alice" },
    "__Host-fp-access=access-initial"), env, "nickname", fetcher);
  assert.equal(webNickname.status, 200);
  assert.deepEqual(await webNickname.json(), { nickname: "Web Alice" });
  const webSession = await handleAccount(new Request(`${origin}/api/account/session`, {
    headers: { Cookie: "__Host-fp-access=access-initial" }
  }), env, "session", fetcher);
  assert.equal(webSession.status, 200);
  assert.equal((await webSession.json()).nickname, "Web Alice");
});

test("Native token refresh rotates sessions, rejects replay and revoked invites, and fails closed", async () => {
  const { fetcher, state } = makeProvider({
    appMetadata: { provider: "google", food_passport_registration: "complete", food_passport_passwordless: true },
    nickname: "Existing Alice", uid: "9876543210"
  });
  const before = Math.floor(Date.now() / 1000);
  const first = await handleAccount(nativePost("token-refresh", { refreshToken: "refresh-token-0" }),
    env, "token-refresh", fetcher);
  assert.equal(first.status, 200);
  noCookies(first);
  const firstBody = await first.json();
  assert.equal(firstBody.authenticated, true);
  assert.equal(firstBody.tokenType, "Bearer");
  assert.equal(firstBody.accessToken, "refresh-access-1");
  assert.equal(firstBody.refreshToken, "refresh-token-1");
  assert.equal(firstBody.expiresIn, 900);
  assert.ok(firstBody.expiresAt >= before + 900 && firstBody.expiresAt <= before + 905);
  assert.equal(Object.hasOwn(firstBody, "user"), false);

  const replay = await handleAccount(nativePost("token-refresh", { refreshToken: "refresh-token-0" }),
    env, "token-refresh", fetcher);
  assert.equal(replay.status, 401);
  assert.deepEqual(await replay.json(), { error: "session_expired" });
  noCookies(replay);
  const second = await handleAccount(nativePost("token-refresh", { refreshToken: "refresh-token-1" }),
    env, "token-refresh", fetcher);
  assert.equal(second.status, 200);
  assert.equal((await second.json()).accessToken, "refresh-access-2");
  assert.equal(state.refreshExchanges, 3);
  for (const invalid of [{}, { refreshToken: "" }, { refreshToken: "short" }, { refreshToken: "has space inside" },
    { refreshToken: 123 }]) {
    const response = await handleAccount(nativePost("token-refresh", invalid), env, "token-refresh", fetcher);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "invalid_request" });
  }
  assert.equal(state.refreshExchanges, 3);

  const limited = makeProvider({ denyScopes: ["token_refresh_ip"] });
  const rate = await handleAccount(nativePost("token-refresh", { refreshToken: "refresh-token-0" }),
    env, "token-refresh", limited.fetcher);
  assert.equal(rate.status, 429);
  assert.deepEqual(await rate.json(), { error: "rate_limited" });
  assert.equal(limited.state.refreshExchanges, 0);

  const revoked = makeProvider({
    invitedEmails: [],
    appMetadata: { provider: "google", food_passport_registration: "complete", food_passport_passwordless: true }
  });
  const denied = await handleAccount(nativePost("token-refresh", { refreshToken: "refresh-token-0" }),
    env, "token-refresh", revoked.fetcher);
  assert.equal(denied.status, 401);
  assert.deepEqual(await denied.json(), { error: "session_expired" });
  noCookies(denied);
  assert.deepEqual(revoked.state.logouts, [{ scope: "global", token: "refresh-access-1" }]);

  const unknown = makeProvider({
    failures: { invite: () => Response.json({ error: "down" }, { status: 503 }) },
    appMetadata: { provider: "google", food_passport_registration: "complete", food_passport_passwordless: true }
  });
  const unknownInvite = await handleAccount(nativePost("token-refresh", { refreshToken: "refresh-token-0" }),
    env, "token-refresh", unknown.fetcher);
  assert.equal(unknownInvite.status, 503);
  assert.deepEqual(await unknownInvite.json(), { error: "account_unavailable" });
  assert.deepEqual(unknown.state.logouts, [{ scope: "global", token: "refresh-access-1" }]);

  const down = makeProvider({
    failures: { refresh: () => Response.json({ error: "down" }, { status: 500 }) },
    appMetadata: { provider: "google", food_passport_registration: "complete", food_passport_passwordless: true }
  });
  const unavailable = await handleAccount(nativePost("token-refresh", { refreshToken: "refresh-token-0" }),
    env, "token-refresh", down.fetcher);
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { error: "account_unavailable" });
  noCookies(unavailable);
});

test("Native pre-auth password and OTP flows return Bearer tokens while Web keeps cookie responses", async () => {
  const { fetcher, state } = makeProvider({
    google: false, identities: [{ provider: "email" }],
    appMetadata: { provider: "email", food_passport_registration: "complete",
      food_passport_password_set: true, food_passport_password_required: false,
      food_passport_passwordless: false },
    userMetadata: { email_locale: "en-US" },
    nickname: "Alice", uid: "9876543210", password: "correct horse battery"
  });
  const login = await handleAccount(nativePost("password-login",
    { email: member, password: "correct horse battery" }), env, "password-login", fetcher);
  assert.equal(login.status, 200);
  noCookies(login);
  const loginBody = await login.json();
  assert.equal(loginBody.authenticated, true);
  assert.equal(loginBody.accessToken, "pw-access");
  assert.equal(loginBody.refreshToken, "pw-refresh");
  assert.equal(loginBody.expiresIn, 900);
  assert.equal(loginBody.user.id, memberId);
  assert.equal(loginBody.user.uid, "9876543210");
  assert.equal(loginBody.user.nickname, "Alice");
  assert.equal(loginBody.user.google, false);
  assert.equal(loginBody.user.hasPassword, true);
  assert.equal(loginBody.user.passwordRequired, false);
  const wrong = await handleAccount(nativePost("password-login",
    { email: member, password: "wrong password" }), env, "password-login", fetcher);
  assert.equal(wrong.status, 400);
  assert.deepEqual(await wrong.json(), { error: "invalid_credentials" });
  noCookies(wrong);

  const web = await handleAccount(webPost("password-login",
    { email: member, password: "correct horse battery" }), env, "password-login", fetcher);
  assert.equal(web.status, 200);
  assert.deepEqual(await web.json(), { authenticated: true });
  assert.ok(web.headers.getSetCookie().some((value) => value.startsWith("__Host-fp-access=pw-access")));
  assert.ok(web.headers.getSetCookie().some((value) => value.startsWith("__Host-fp-refresh=pw-refresh")));

  const sent = await handleAccount(nativePost("otp", { email: member, locale: "ja-JP" }), env, "otp", fetcher);
  assert.equal(sent.status, 202);
  assert.deepEqual(await sent.json(), { accepted: true, retryAfter: 60 });
  noCookies(sent);
  const verified = await handleAccount(nativePost("verify", { email: member, code: "123456" }), env, "verify", fetcher);
  assert.equal(verified.status, 200);
  noCookies(verified);
  const verifyBody = await verified.json();
  assert.equal(verifyBody.authenticated, true);
  assert.equal(verifyBody.accessToken, "verify-access");
  assert.equal(verifyBody.user.uid, "9876543210");
  assert.equal(verifyBody.user.nickname, "Alice");
  assert.equal(verifyBody.user.registration, "complete");
  const invalid = await handleAccount(nativePost("verify", { email: member, code: "000000" }), env, "verify", fetcher);
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { error: "invalid_code" });
  noCookies(invalid);

  const webVerified = await handleAccount(webPost("verify", { email: member, code: "123456" }),
    env, "verify", fetcher);
  assert.equal(webVerified.status, 200);
  assert.deepEqual(await webVerified.json(), { authenticated: true });
  assert.ok(webVerified.headers.getSetCookie().some((value) => value.startsWith("__Host-fp-access=verify-access")));
  assert.equal(state.mails, 1);
});

test("Native delete challenges bind session, code and expiry and consume once", async () => {
  const { fetcher, state } = makeProvider({
    appMetadata: { provider: "google", food_passport_registration: "complete",
      food_passport_passwordless: true, food_passport_password_required: false },
    nickname: "Existing Alice", uid: "9876543210"
  });
  const token = "access-initial";
  const sent = await handleAccount(nativePost("delete-code", { locale: "en-US" }, { token }),
    env, "delete-code", fetcher);
  assert.equal(sent.status, 202);
  noCookies(sent);
  const sentBody = await sent.json();
  assert.equal(sentBody.accepted, true);
  assert.equal(sentBody.retryAfter, 60);
  assert.match(sentBody.challengeToken, /^v1\.\d{10}\.[0-9a-f]{32}\.[0-9a-f]{64}$/);
  assert.equal(state.userMetadata.email_locale, "en-US");
  assert.equal(state.mails, 1);

  const crossSession = await handleAccount(nativePost("delete",
    { code: "123456", challengeToken: sentBody.challengeToken }, { token: "access-other" }),
  env, "delete", fetcher);
  assert.equal(crossSession.status, 400);
  assert.deepEqual(await crossSession.json(), { error: "invalid_code" });
  const wrongCode = await handleAccount(nativePost("delete",
    { code: "000000", challengeToken: sentBody.challengeToken }, { token }), env, "delete", fetcher);
  assert.equal(wrongCode.status, 400);
  const realNow = Date.now;
  Date.now = () => realNow() + 601000;
  try {
    const expired = await handleAccount(nativePost("delete",
      { code: "123456", challengeToken: sentBody.challengeToken }, { token }), env, "delete", fetcher);
    assert.equal(expired.status, 400);
  } finally {
    Date.now = realNow;
  }
  assert.equal(state.verifyCalls, 0);
  assert.equal(state.deletes, 0);

  const deleted = await handleAccount(nativePost("delete",
    { code: "123456", challengeToken: sentBody.challengeToken }, { token }), env, "delete", fetcher);
  assert.equal(deleted.status, 200);
  noCookies(deleted);
  assert.deepEqual(await deleted.json(), { deleted: true });
  assert.equal(state.verifyCalls, 1);
  assert.equal(state.deletes, 1);
  assert.ok([...state.limitCounts.keys()].some((key) => key.startsWith("delete_consume:")));
  const replay = await handleAccount(nativePost("delete",
    { code: "123456", challengeToken: sentBody.challengeToken }, { token }), env, "delete", fetcher);
  assert.equal(replay.status, 401);
  assert.equal(state.deletes, 1);
});

test("Native password code and password-set require a session-bound challenge", async () => {
  const { fetcher, state } = makeProvider({
    google: false, identities: [{ provider: "email" }],
    appMetadata: { provider: "email", food_passport_registration: "complete",
      food_passport_passwordless: true, food_passport_password_required: false },
    nickname: "Alice", uid: "9876543210", password: ""
  });
  const token = "access-initial";
  const code = await handleAccount(nativePost("password-code", { locale: "en-US" }, { token }),
    env, "password-code", fetcher);
  assert.equal(code.status, 202);
  noCookies(code);
  const challengeToken = (await code.json()).challengeToken;
  assert.match(challengeToken, /^v1\.\d{10}\.[0-9a-f]{32}\.[0-9a-f]{64}$/);
  const wrongSession = await handleAccount(nativePost("password-set",
    { password: "new correct horse battery", code: "123456", challengeToken }, { token: "access-other" }),
  env, "password-set", fetcher);
  assert.equal(wrongSession.status, 403);
  assert.deepEqual(await wrongSession.json(), { error: "reauthentication_required" });
  noCookies(wrongSession);
  assert.equal(state.password, "");
  const accepted = await handleAccount(nativePost("password-set",
    { password: "new correct horse battery", code: "123456", challengeToken }, { token }),
  env, "password-set", fetcher);
  assert.equal(accepted.status, 200);
  noCookies(accepted);
  assert.deepEqual(await accepted.json(), { passwordSet: true, hasPassword: true });
  assert.equal(state.password, "new correct horse battery");
  assert.equal(state.appMetadata.food_passport_password_set, true);
  assert.equal(state.appMetadata.food_passport_password_required, false);
  const replay = await handleAccount(nativePost("password-set",
    { password: "another correct horse battery", code: "123456", challengeToken }, { token }),
  env, "password-set", fetcher);
  assert.equal(replay.status, 403);
  assert.equal(state.password, "new correct horse battery");
});

test("Native reset challenge can set a new password once and revokes sessions", async () => {
  const { fetcher, state } = makeProvider({
    google: false, identities: [{ provider: "email" }],
    appMetadata: { provider: "email", food_passport_registration: "complete",
      food_passport_password_set: true, food_passport_password_required: false,
      food_passport_passwordless: false },
    nickname: "Alice", uid: "9876543210", password: "old correct horse battery"
  });
  const verified = await handleAccount(nativePost("reset-verify", { email: member, code: "123456" }),
    env, "reset-verify", fetcher);
  assert.equal(verified.status, 200);
  noCookies(verified);
  const body = await verified.json();
  assert.equal(body.authenticated, true);
  assert.equal(body.reset, true);
  assert.equal(body.accessToken, "verify-access");
  assert.match(body.resetToken, /^v1\.\d{10}\.[0-9a-f]{32}\.[0-9a-f]{64}$/);
  const reset = await handleAccount(nativePost("password-set",
    { password: "new correct horse battery", reset: true, challengeToken: body.resetToken },
    { token: "verify-access" }), env, "password-set", fetcher);
  assert.equal(reset.status, 200);
  noCookies(reset);
  assert.deepEqual(await reset.json(), { passwordSet: true, signedOut: true });
  assert.equal(state.password, "new correct horse battery");
  assert.deepEqual(state.logouts.map((entry) => entry.scope), ["others", "global"]);
});

test("Account failure logs never include tokens, nonces, emails, OTPs or challenge values", async () => {
  const logs = [];
  const original = console.error;
  console.error = (line) => logs.push(String(line));
  try {
    const google = makeProvider({ failures: { exchange: () => Response.json({ error: "down" }, { status: 500 }) } });
    const googleInput = await googleBody({ rawNonce: "4".repeat(64) });
    const googleFailed = await handleAccount(nativePost("google-id-token", googleInput), env,
      "google-id-token", google.fetcher);
    assert.equal(googleFailed.status, 503);
    assert.equal(logs.join(" ").includes(googleInput.idToken), false);
    assert.equal(logs.join(" ").includes(googleInput.nonce), false);
    assert.equal(logs.join(" ").includes(member), false);

    const refresh = makeProvider({ failures: { refresh: () => Response.json({ error: "down" }, { status: 500 }) } });
    const refreshToken = "refresh-secret-value-123456";
    const refreshFailed = await handleAccount(nativePost("token-refresh", { refreshToken }),
      env, "token-refresh", refresh.fetcher);
    assert.equal(refreshFailed.status, 503);
    assert.equal(logs.join(" ").includes(refreshToken), false);

    const deletion = makeProvider({
      failures: { delete: () => Response.json({ error: "down" }, { status: 500 }) },
      appMetadata: { provider: "google", food_passport_registration: "complete", food_passport_passwordless: true }
    });
    const sent = await handleAccount(nativePost("delete-code", { locale: "en-US" }, { token: "access-initial" }),
      env, "delete-code", deletion.fetcher);
    const challengeToken = (await sent.json()).challengeToken;
    const deleteFailed = await handleAccount(nativePost("delete",
      { code: "123456", challengeToken }, { token: "access-initial" }), env, "delete", deletion.fetcher);
    assert.equal(deleteFailed.status, 503);
    const joined = logs.join(" ");
    assert.equal(joined.includes(challengeToken), false);
    assert.equal(joined.includes("123456"), false);
    assert.equal(joined.includes(member), false);
    for (const line of logs) {
      const entry = JSON.parse(line);
      assert.deepEqual(Object.keys(entry).sort(),
        ["category", "event", "exception", "stage", "upstreamStatus"]);
      assert.equal(entry.event, "account_failure");
    }
  } finally {
    console.error = original;
  }
});
