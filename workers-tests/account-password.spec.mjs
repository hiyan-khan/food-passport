import { describe, expect, it } from "vitest";
import { handleAccount } from "../server/account.mjs";

const member = "member@example.invalid";
const memberId = "aaaa0000-0000-0000-0000-000000000001";
const origin = "https://foodpassport.net";
const env = {
  ACCOUNT_ENABLED: "true",
  ACCOUNT_PASSWORD_ENABLED: "true",
  ACCOUNT_RATE_SECRET: "workers-password-flow-secret-1234567890",
  ACCOUNT_PILOT_EMAILS: member,
  SUPABASE_URL: "https://ntlovpzuiurbhfnxgbql.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-only",
  ACCOUNT_EMAIL_DELIVERY: "resend-api",
  ACCOUNT_AUTH_MAIL_HOOK_READY: "true",
  RESEND_API_KEY: "test-resend-key"
};

const post = (action, body = {}, cookie = "") => new Request(`${origin}/api/account/${action}`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Origin: origin,
    "CF-Connecting-IP": "192.0.2.8",
    ...(cookie ? { Cookie: cookie } : {})
  },
  body: JSON.stringify(body)
});
const get = (action, cookie) => new Request(`${origin}/api/account/${action}`, {
  headers: cookie ? { Cookie: cookie } : {}
});
const cookieFrom = (response, name) =>
  response.headers.getSetCookie().find((value) => value.startsWith(`${name}=`))?.split(";")[0] || "";

function provider() {
  const calls = [];
  let appMetadata = { food_passport_registration: "legacy" };
  let password = "";
  let deleted = false;
  const user = () => ({ id: memberId, email: member, app_metadata: appMetadata, user_metadata: {} });
  const fetcher = async (target, options = {}) => {
    const url = new URL(target);
    const body = options.body && typeof options.body === "string" ? JSON.parse(options.body) : null;
    calls.push({ path: url.pathname, search: url.search, method: options.method || "GET", body });
    if (url.pathname.endsWith("fp_account_invite_check")) return Response.json(JSON.parse(options.body).p_email === member);
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users") && (options.method || "GET") === "GET")
      return Response.json({ users: deleted ? [] : [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/admin/generate_link")) {
      const kind = body.type === "recovery" ? "recovery" : "magiclink";
      return Response.json({ email: member, email_otp: "123456", verification_type: kind });
    }
    if (url.host === "api.resend.com") return Response.json({ id: "mail" });
    if (url.pathname.endsWith("/verify")) {
      if (body.token !== "123456") return Response.json({ error: "otp_expired" }, { status: 403 });
      return Response.json({
        access_token: body.type === "recovery" ? "reset-access" : "actor",
        refresh_token: body.type === "recovery" ? "reset-refresh" : "actor-refresh",
        user: user()
      });
    }
    if (url.pathname.endsWith("/token") && url.search.includes("password")) {
      if (body.email !== member || body.password !== password)
        return Response.json({ error: "invalid_grant" }, { status: 400 });
      return Response.json({ access_token: "pw-access", refresh_token: "pw-refresh", user: user() });
    }
    if (url.pathname.endsWith("/user") && (options.method || "GET") === "GET") return Response.json(user());
    if (url.pathname.endsWith("/user") && options.method === "PUT") {
      if (body.current_password !== undefined && body.current_password !== password)
        return Response.json({ msg: "invalid" }, { status: 401 });
      if (typeof body.password === "string") password = body.password;
      return Response.json(user());
    }
    if (url.pathname.endsWith("/logout")) return new Response(null, { status: 204 });
    if (url.pathname.includes("/admin/users/") && options.method === "PUT") {
      if (typeof body.password === "string") password = body.password;
      if (body.app_metadata) appMetadata = { ...appMetadata, ...body.app_metadata };
      return Response.json(user());
    }
    if (url.pathname.includes("/admin/users/") && options.method === "DELETE") {
      deleted = true;
      return Response.json({});
    }
    if (url.pathname.endsWith("/fp_account_read"))
      return Response.json({ nickname: "Alice", uid: "1234567890", snapshot: null, revision: 1 });
    if (url.pathname.endsWith("/fp_account_write")) return Response.json({ conflict: false, revision: 2 });
    if (url.pathname.endsWith("/fp_account_nickname")) return Response.json("Alice");
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
  return { calls, fetcher, user, state: () => ({ appMetadata, password, deleted }) };
}

describe("password account flows in the Cloudflare Workers runtime", () => {
  it("forces an email user to set a password, blocks data reads, then supports change, reset, logout and deletion", async () => {
    const { calls, fetcher, state } = provider();
    const sent = await handleAccount(post("otp", { email: member, locale: "en-US" }), env, "otp", fetcher);
    expect(sent.status).toBe(202);
    const verified = await handleAccount(post("verify", { email: member, code: "123456" }), env, "verify", fetcher);
    expect(verified.status).toBe(200);
    expect(state().appMetadata.food_passport_password_required).toBe(true);
    const access = cookieFrom(verified, "__Host-fp-access");
    expect(access).toContain("__Host-fp-access=actor");
    const setupCookie = cookieFrom(verified, "__Host-fp-setup");
    expect(setupCookie).toContain("__Host-fp-setup=");

    const session = await handleAccount(get("session", `${access}; ${setupCookie}`), env, "session", fetcher);
    const body = await session.json();
    expect(body).toMatchObject({ authenticated: true, hasPassword: false, google: false,
      passwordRequired: true, passwordSetup: true });

    expect((await handleAccount(get("state", access), env, "state", fetcher)).status).toBe(403);
    const blockedWrite = await handleAccount(post("state", { expectedRevision: 1, snapshot: {} }, access),
      env, "state", fetcher);
    expect(blockedWrite.status).toBe(403);

    const linksBeforeSet = calls.filter((call) => call.path.endsWith("/admin/generate_link")).length;
    const firstSet = await handleAccount(post("password-set", { password: "first correct horse battery" },
      `${access}; ${setupCookie}`), env, "password-set", fetcher);
    expect(firstSet.status).toBe(200);
    expect(state().password).toBe("first correct horse battery");
    expect(calls.filter((call) => call.path.endsWith("/admin/generate_link")).length).toBe(linksBeforeSet);
    const replay = await handleAccount(post("password-set", { password: "replay correct horse battery" },
      `${access}; ${setupCookie}`), env, "password-set", fetcher);
    expect([400, 403]).toContain(replay.status);

    const ready = await handleAccount(get("session", access), env, "session", fetcher);
    expect(await ready.json()).toMatchObject({ hasPassword: true, passwordRequired: false });
    const readable = await handleAccount(get("state", access), env, "state", fetcher);
    expect(readable.status).toBe(200);
    expect((await readable.json()).uid).toBe("1234567890");

    const linksBeforeChange = calls.filter((call) => call.path.endsWith("/admin/generate_link")).length;
    const wrong = await handleAccount(post("password-set", { password: "second correct horse battery",
      currentPassword: "wrong current password" }, access), env, "password-set", fetcher);
    expect(wrong.status).toBe(400);
    const changed = await handleAccount(post("password-set", { password: "second correct horse battery",
      currentPassword: "first correct horse battery" }, access), env, "password-set", fetcher);
    expect(changed.status).toBe(200);
    expect(state().password).toBe("second correct horse battery");
    expect(calls.filter((call) => call.path.endsWith("/admin/generate_link")).length).toBe(linksBeforeChange);
    expect(calls.some((call) => call.path.endsWith("/fp_account_write"))).toBe(false);

    const reset = await handleAccount(post("reset", { email: member, locale: "en-US" }), env, "reset", fetcher);
    expect(reset.status).toBe(202);
    const resetVerify = await handleAccount(post("reset-verify", { email: member, code: "123456" }),
      env, "reset-verify", fetcher);
    expect(resetVerify.status).toBe(200);
    const resetAccess = cookieFrom(resetVerify, "__Host-fp-access");
    const resetCookie = cookieFrom(resetVerify, "__Host-fp-reset");
    const resetDone = await handleAccount(post("password-set", {
      password: "third correct horse battery", reset: true }, `${resetAccess}; ${resetCookie}`),
    env, "password-set", fetcher);
    expect(resetDone.status).toBe(200);
    expect(await resetDone.json()).toEqual({ passwordSet: true, signedOut: true });
    expect(state().password).toBe("third correct horse battery");

    const login = await handleAccount(post("password-login", {
      email: member, password: "third correct horse battery" }), env, "password-login", fetcher);
    expect(login.status).toBe(200);
    const passwordAccess = cookieFrom(login, "__Host-fp-access");
    const afterLogin = await handleAccount(get("session", passwordAccess), env, "session", fetcher);
    expect(await afterLogin.json()).toMatchObject({ hasPassword: true, passwordRequired: false });

    const logout = await handleAccount(post("logout", {}, passwordAccess), env, "logout", fetcher);
    expect(logout.status).toBe(200);
    expect(await logout.json()).toEqual({ signedOut: true, sessionRevoked: true });

    const deleteCode = await handleAccount(post("delete-code", { locale: "en-US" }, passwordAccess),
      env, "delete-code", fetcher);
    expect(deleteCode.status).toBe(202);
    const deleteCookie = cookieFrom(deleteCode, "__Host-fp-delete");
    expect(deleteCookie).toContain("__Host-fp-delete=");
    const rejected = await handleAccount(post("delete", { code: "000000" }, `${passwordAccess}; ${deleteCookie}`),
      env, "delete", fetcher);
    expect(rejected.status).toBe(400);
    const deletedResponse = await handleAccount(post("delete", { code: "123456" },
      `${passwordAccess}; ${deleteCookie}`), env, "delete", fetcher);
    expect(deletedResponse.status).toBe(200);
    expect(await deletedResponse.json()).toEqual({ deleted: true });
    expect(state().deleted).toBe(true);
  });

  it("never forces a Google account to set a password", async () => {
    const appMetadata = {
      provider: "google",
      food_passport_registration: "complete",
      food_passport_password_set: false,
      food_passport_password_required: true
    };
    const fetcher = async (target, options = {}) => {
      const url = new URL(target);
      const body = options.body && typeof options.body === "string" ? JSON.parse(options.body) : null;
      if (url.pathname.includes("/admin/users/") && options.method === "PUT") {
        Object.assign(appMetadata, body.app_metadata || {});
        return Response.json({ id: memberId, email: member, app_metadata: appMetadata });
      }
      if (url.pathname.endsWith("/user")) return Response.json({
        id: memberId, email: member, app_metadata: appMetadata, user_metadata: {},
        identities: [{ provider: "google" }]
      });
      if (url.pathname.endsWith("/fp_account_read"))
        return Response.json({ nickname: "Alice", uid: "1234567890", snapshot: null, revision: 1 });
      if (url.pathname.endsWith("fp_account_invite_check")) return Response.json(JSON.parse(options.body).p_email === member);
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
      throw new Error(`unexpected upstream ${url.pathname}`);
    };
    const session = await handleAccount(get("session", "__Host-fp-access=google"), env, "session", fetcher);
    expect(await session.json()).toMatchObject({ google: true, passwordRequired: false });
    expect((await handleAccount(get("state", "__Host-fp-access=google"), env, "state", fetcher)).status)
      .toBe(200);
  });
});
