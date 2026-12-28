import assert from "node:assert/strict";
import test from "node:test";
import { accountSnapshot, attachLocalPhotos, hasAccountData, mergeGuestIntoAccount, reconcileAccount, replaceAccountWithGuest, sameAccountSnapshot, syncAccount } from "../app/account/sync.mjs";

test("sync compares PostgreSQL JSONB snapshots independently of object key order", () => {
  const snapshot = accountSnapshot(createUserState());
  const reverseKeys = (value) => Array.isArray(value) ? value.map(reverseKeys) :
    value && typeof value === "object"
      ? Object.fromEntries(Object.entries(value).reverse().map(([key, child]) => [key, reverseKeys(child)]))
      : value;
  assert.equal(sameAccountSnapshot(snapshot, reverseKeys(snapshot)), true);
  assert.equal(sameAccountSnapshot(snapshot, { ...snapshot, locale: "different" }), false);
});
import { claimPassport, createUserState, placeAward, reprintStamp, toggleFavorite } from "../app/passport/model.mjs";
import { createUserStore, parseBackup } from "../app/passport/store.mjs";
import { accountMergePlan, accountStoreFor, hasGuestData } from "../app/account/controller.mjs";
import { accountCopy } from "../app/account/copy.mjs";
import { handleAccount, handleOAuthCallback, validNickname } from "../server/account.mjs";
import { accountEmailLocale } from "../server/account-locale.mjs";
import { accountEmail, accountMailProfile } from "../server/account-email.mjs";

test("new-domain sender is opt-in with matching reply and site addresses", () => {
  assert.equal(accountMailProfile().from, "Culipassia <noreply@foodpassport.net>");
  assert.equal(accountMailProfile({ ACCOUNT_EMAIL_FROM_DOMAIN: "unverified.example" }).from, accountMailProfile().from);
  assert.deepEqual(accountMailProfile({ ACCOUNT_EMAIL_FROM_DOMAIN: "culipassia.com" }), {
    from: "Culipassia <noreply@culipassia.com>",
    siteUrl: "https://culipassia.com/", feedbackEmail: "feedback@culipassia.com"
  });
  // staging.culipassia.com is accepted only in explicit test mode and keeps
  // canonical site/feedback links instead of pointing at the sending subdomain.
  assert.equal(accountMailProfile({ ACCOUNT_EMAIL_FROM_DOMAIN: "staging.culipassia.com" }).from,
    "Culipassia <noreply@foodpassport.net>");
  assert.deepEqual(accountMailProfile({ ACCOUNT_TEST_MODE: "true", ACCOUNT_EMAIL_FROM_DOMAIN: "staging.culipassia.com" }), {
    from: "Culipassia <noreply@staging.culipassia.com>",
    siteUrl: "https://culipassia.com/", feedbackEmail: "feedback@culipassia.com"
  });
  assert.deepEqual(accountMailProfile({ ACCOUNT_TEST_MODE: "true", ACCOUNT_EMAIL_FROM_DOMAIN: "culipassia.com" }), {
    from: "Culipassia <noreply@culipassia.com>",
    siteUrl: "https://culipassia.com/", feedbackEmail: "feedback@culipassia.com"
  });
});
import restrictedPages from "../server/restricted-pages.mjs";

// RC6.20 moved the invite check to Supabase. Tests keep the allowlist in
// ACCOUNT_PILOT_EMAILS, so this adapter answers the lookup and forwards
// everything else to each test's fetcher.
function inviteAware(fetcher, env) {
  const allow = new Set(String(env?.ACCOUNT_PILOT_EMAILS || "").split(",")
    .map((value) => value.trim().toLowerCase()).filter(Boolean));
  return async (target, options) => {
    let path = "";
    try { path = new URL(target).pathname; } catch { return fetcher(target, options); }
    if (path.endsWith("fp_account_invite_check")) {
      const input = options?.body ? JSON.parse(options.body) : {};
      return Response.json(allow.has(String(input.p_email || "").trim().toLowerCase()));
    }
    return fetcher(target, options);
  };
}
const handleAccountWithInvites = (request, env, action, fetcher) =>
  handleAccount(request, { ...env, ACCOUNT_INVITE_DB_ENABLED: "true" }, action, inviteAware(fetcher, env));
const handleOAuthWithInvites = (request, env, fetcher) =>
  handleOAuthCallback(request, { ...env, ACCOUNT_INVITE_DB_ENABLED: "true" }, inviteAware(fetcher, env));

test("nickname validation blocks bidi and invisible format controls", () => {
  assert.equal(validNickname("Alice"), true);
  assert.equal(validNickname("山田 太郎"), true);
  assert.equal(validNickname("A\u202eB"), false);
  assert.equal(validNickname("A\u200bB"), false);
  assert.equal(validNickname("A\u2066B\u2069"), false);
  assert.equal(validNickname("A\u0000B"), false);
  assert.equal(validNickname("   "), false);
  assert.equal(validNickname("x".repeat(33)), false);
});

test("public site is open while management paths retain Basic Auth", async () => {
  let assets = 0;
  const ASSETS = { fetch: async (request) => {
    assets++;
    assert.equal(request.headers.has("Authorization"), false);
    assert.equal(request.headers.has("Cookie"), false);
    return new Response("public application");
  } };
  const password = "a".repeat(36);
  const page = await restrictedPages.fetch(new Request("https://foodpassport.net/"), { ASSETS, ...env });
  assert.equal(page.status, 200);
  assert.equal(await page.text(), "public application");
  assert.equal(page.headers.get("X-Robots-Tag"), "noindex, nofollow, noarchive");
  assert.equal(page.headers.get("Cache-Control"), "no-store");
  const status = await restrictedPages.fetch(new Request("https://foodpassport.net/api/account/status"),
    { ASSETS, ...env });
  assert.equal(status.status, 200);
  const version = await restrictedPages.fetch(new Request("https://foodpassport.net/version.json"), { ASSETS, ...env });
  const offline = await restrictedPages.fetch(new Request("https://foodpassport.net/offline-worker.js"), { ASSETS, ...env });
  assert.equal(version.status, 200);
  assert.equal(version.headers.get("Cache-Control"), "no-store");
  assert.equal(offline.status, 200);
  assert.equal(offline.headers.get("Cache-Control"), "no-cache");
  for (const pathname of ["/_worker.js", "/api/admin/users", "/api/internal/status", "/private/export"]) {
    const request = new Request("https://foodpassport.net" + pathname);
    assert.equal((await restrictedPages.fetch(request, { ASSETS, ...env })).status, 503);
    const denied = await restrictedPages.fetch(request, { ASSETS, ...env, RESTRICTED_SITE_PASSWORD: password });
    assert.equal(denied.status, 401);
    assert.match(denied.headers.get("X-Robots-Tag"), /noindex/);
    const accepted = await restrictedPages.fetch(new Request("https://foodpassport.net" + pathname, {
      headers: { Authorization: "Basic " + btoa("foodpassport:" + password) }
    }), { ASSETS, ...env, RESTRICTED_SITE_PASSWORD: password });
    assert.equal(accepted.status, 404);
  }
  const callback = await restrictedPages.fetch(new Request("https://foodpassport.net/api/account/oauth-callback"),
    { ASSETS, ...env });
  assert.equal(callback.status, 302);
  assert.equal(assets, 3);
});

const stamp = "journey:begins";
const at = "2026-12-08T03:00:00Z";
function book(device = "first") {
  return claimPassport(createUserState(), { continentId: "europe", now: at, idFactory: (kind) => `${kind}-${device}` });
}
function stamped(device) {
  const state = book(device);
  return placeAward(state, { awardId: stamp, pageIndex: 0, x: .2, y: .4 }, { now: at, idFactory: () => `p-${device}` }).state;
}

test("guest merge prompt is skipped for an empty guest profile", () => {
  assert.equal(hasGuestData(createUserState()), false);
  assert.equal(hasGuestData(stamped("guest")), true);
  const favorite = toggleFavorite(createUserState(), { restaurantId: "venue", addedAt: at });
  assert.equal(hasGuestData(favorite), true);
});

test("guest migration keeps the cloud position for a special stamp and preserves both originals", async () => {
  const guest = accountSnapshot(stamped("guest"));
  const remote = accountSnapshot(stamped("cloud"));
  remote.placements[0].x = .8;
  const merged = mergeGuestIntoAccount(guest, remote);
  assert.equal(merged.placements[0].x, .8);
  let written = false;
  await syncAccount(async () => ({ snapshot: remote, revision: 1 }),
    async () => { written = true; }, createUserState(), accountSnapshot(createUserState()), { guest });
  assert.equal(written, false);
  assert.equal(guest.placements[0].x, .2);
  assert.equal(remote.placements[0].x, .8);
});
test("guest merge is idempotent and does not mutate account isolation", () => {
  const guestState = stamped("guest");
  guestState.favorites.push({ restaurantId: "guest-favorite", addedAt: at });
  const guest = accountSnapshot(guestState);
  const empty = accountSnapshot(createUserState());
  const once = mergeGuestIntoAccount(guest, empty);
  const twice = mergeGuestIntoAccount(guest, once);
  assert.deepEqual(twice, once);
  assert.deepEqual(once.favorites, guest.favorites);
  assert.equal(empty.favorites.length, 0);
  assert.equal(guest.favorites.length, 1);
  const otherAccount = mergeGuestIntoAccount(accountSnapshot(createUserState()), empty);
  assert.equal(otherAccount.favorites.length, 0);
  assert.equal(otherAccount.visits.length, 0);
});

function reprintRequest(state, id) {
  return { placementId: state.placements[0].id, volumeId: state.volumes[0].id, pageIndex: 2, x: .63, y: .54, reprintId: id };
}

test("one reprint preserves stable identifiers, old inputs, and retry identity", async () => {
  const initial = stamped("first");
  const request = reprintRequest(initial, "request-1");
  assert.equal(reprintStamp(initial, { ...request, volumeId: "another-book" }).placed, false);
  assert.equal(reprintStamp(initial, { ...request, x: NaN }).placed, false);
  assert.equal(initial.placements[0].x, .2);
  const values = new Map();
  const localStorage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) };
  const store = createUserStore({ indexedDB: null, localStorage });
  await store.saveState(initial);
  const result = await store.commitReprint(request);
  assert.equal(result.placed, true);
  assert.equal(result.placement.id, initial.placements[0].id);
  assert.equal(result.placement.pageId, result.state.volumes[0].pageIds[2]);
  assert.deepEqual(result.state.awards, initial.awards);
  assert.deepEqual(result.state.visits, initial.visits);
  assert.equal((await store.commitReprint({ ...request, x: .9 })).placement.x, .63);
  assert.equal((await store.commitReprint({ ...request, reprintId: "another-request" })).placed, false);
  await assert.rejects(store.saveState(initial), /stamp_reprint_conflict/);
  assert.equal(parseBackup(await store.exportJson()).data.placements[0].reprintId, "request-1");
});

test("a delayed second device cannot revive a spent stamp or a deleted favorite", async () => {
  const base = accountSnapshot(toggleFavorite(stamped("first"), "venue", { now: at }));
  const left = reprintStamp(base, reprintRequest(base, "first-operation"), { now: at }).state;
  const right = reprintStamp(base, { ...reprintRequest(base, "second-operation"), x: .7 }, { now: at }).state;
  let remote = reconcileAccount(base, toggleFavorite(left, "venue"), base), revision = 2;
  const result = await syncAccount(async () => ({ snapshot: remote, revision }), async ({ snapshot, expectedRevision }) => {
    if (expectedRevision !== revision) return { conflict: true, revision };
    remote = snapshot;
    return { conflict: false, revision: ++revision };
  }, right, base);
  assert.deepEqual(result.state.favorites, []);
  assert.equal(result.state.placements[0].reprintId, "first-operation");
  assert.equal(result.state.placements[0].x, .63);
  assert.deepEqual(reconcileAccount(accountSnapshot(createUserState()), base, remote).favorites, []);
});

test("account sync retries a concurrent revision and keeps photos on the originating device", async () => {
  const base = accountSnapshot(stamped("first"));
  const local = { ...base, visits: [{ id: "visit", restaurantId: "venue", visitedOn: "2026-12-08", note: "A note", photoData: "data:image/png;base64,AA" }] };
  assert.ok(!JSON.stringify(accountSnapshot(local)).includes("data:image"));
  let expected = 1, writes = 0;
  const result = await syncAccount(async () => ({ snapshot: base, revision: expected }), async (payload) => {
    assert.equal(payload.expectedRevision, expected);
    assert.ok(!("photoData" in payload.snapshot.visits[0]));
    if (++writes === 1) { expected++; return { conflict: true }; }
    return { conflict: false };
  }, local, base);
  assert.equal(writes, 2);
  assert.equal(result.state.visits[0].photoData, local.visits[0].photoData);
  assert.ok(!attachLocalPhotos(result.baseline).visits[0].photoData);
  const anotherBook = accountSnapshot(stamped("second"));
  const merged = reconcileAccount(accountSnapshot(createUserState()), anotherBook, base);
  assert.equal(merged.volumes.length, 1);
  assert.equal(merged.placements.length, 1);
  assert.equal(merged.placements[0].id, base.placements[0].id);
});

const url = "https://pilot.example.invalid";
const supa = "https://ntlovpzuiurbhfnxgbql.supabase.co";
const member = "alice@example.invalid";
const memberId = "aaaa0000-0000-0000-0000-000000000001";
const env = { ACCOUNT_ENABLED: "true", ACCOUNT_RATE_SECRET: "isolated-test-key-never-deployed-1234",
  ACCOUNT_PILOT_EMAILS: member, SUPABASE_URL: supa, SUPABASE_PUBLISHABLE_KEY: "test-publishable",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-only", ACCOUNT_EMAIL_DELIVERY: "resend-api",
  ACCOUNT_AUTH_MAIL_HOOK_READY: "true", RESEND_API_KEY: "test-resend-key" };

function post(name, value, cookie = "", origin = url, site = url) {
  return new Request(`${site}/api/account/${name}`, { method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin, Cookie: cookie, "CF-Connecting-IP": "192.0.2.8" },
    body: JSON.stringify(value) });
}

async function startOAuth(feature, fetcher, site = url) {
  const request = post("oauth-start", {}, "", site, site);
  const response = await handleAccountWithInvites(request, feature, "oauth-start", fetcher);
  const body = await response.json();
  const target = new URL(body.url);
  const redirect = new URL(target.searchParams.get("redirect_to"));
  const cookie = response.headers.getSetCookie()
    .find((value) => value.startsWith("__Host-fp-oauth="))?.split(";")[0];
  return { response, target, redirect, cookie, state: redirect.searchParams.get("state") };
}

test("disabled and cross-origin pilot paths never reach a mail or account provider", async () => {
  let calls = 0;
  const fetcher = async () => { calls++; throw new Error("unexpected"); };
  assert.equal((await handleAccountWithInvites(post("otp", { email: member }), {}, "otp", fetcher)).status, 503);
  assert.equal((await handleAccountWithInvites(post("otp", { email: member }),
    { ...env, SUPABASE_URL: "https://wrong-project.supabase.co" }, "otp", fetcher)).status, 503);
  assert.equal((await handleAccountWithInvites(post("otp", { email: member }),
    { ...env, ACCOUNT_AUTH_MAIL_HOOK_READY: "false" }, "otp", fetcher)).status, 503);
  assert.equal((await handleAccountWithInvites(post("otp", { email: member }, "", "https://other.example.invalid"), env, "otp", fetcher)).status, 403);
  assert.equal(calls, 0);
});

test("account dialog copy is complete in all three locales", () => {
  const keys = ["accountInfo", "dataBackup", "security", "dangerZone", "welcomeTitle", "welcomeBody",
    "privacyNote", "verifyTitle", "sentTo", "changeEmail", "back", "emailLabel", "merge", "separate",
    "useCloud", "useLocal", "mergeHelp", "mergeConflictTitle", "mergeConflictHelp", "confirmUseCloud", "confirmUseLocal",
    "mergeRemoteChanged", "mergeWriteFailed", "mergeBackupFailed", "mergeComplete",
    "sync", "syncFailed", "export", "logout", "deleteStart", "deleteConfirm", "deleteHelp", "codeError", "genericError",
    "serviceError", "sessionExpired", "originError", "rateLimited", "captchaError", "captchaUnavailable", "credentialsError",
    "passwordLogin", "googleLogin", "googleUnavailable", "googleFirstTitle", "googleFirstHelp", "emailRecovery", "passwordLoginTitle", "passwordLoginHelp", "passwordForgot", "password", "passwordCurrent",
    "passwordNew", "passwordConfirm", "passwordSave", "passwordChange", "passwordSetTitle", "passwordHint",
    "passwordResetTitle", "passwordResetHelp", "passwordResetSend", "passwordResetSent", "passwordResetVerified",
    "passwordChanged", "passwordMismatch", "passwordTooShort", "passwordRejected", "passwordUnavailable", "passwordResetDone", "passwordSet",
    "reauthRequired", "passwordCodeSent", "passwordCurrentRequired",
    "useCode", "uidLabel", "copyUid", "uidCopied", "copyFailed", "register", "registerTitle", "registerHelp",
    "registerSend", "registerVerifyTitle", "registerSent", "registerCompleteTitle", "registerCompleteHelp",
    "registerNicknameHelp", "registerPasswordlessHelp", "registerComplete", "registerCompleteDone", "emailLanguage", "emailLanguageSaved",
    "backHome", "settings", "signInRegister", "showPassword", "hidePassword",
    "emailError", "nicknameError", "networkError", "unavailable",
    "guestLoginTitle", "guestLoginHelp", "returnToExplore", "inviteRequiredTitle", "inviteRequired"];
  for (const locale of ["zh-CN", "ja-JP", "en-US"]) {
    const copy = accountCopy(locale);
    for (const key of keys) assert.equal(typeof copy[key], "string", `${locale}.${key}`);
  }
  assert.equal(accountCopy("zh-CN").inviteRequired,
    "Culipassia 目前处于 Alpha 内测阶段，暂仅向受邀用户开放注册。你仍然可以自由探索全球美食。");
  assert.match(accountCopy("ja-JP").inviteRequired, /Alpha.*招待されたユーザーのみ登録できます/);
  assert.match(accountCopy("en-US").inviteRequired, /Alpha closed testing.*invited users/);
});

test("account email language accepts three locales and falls back to English", () => {
  for (const locale of ["zh-CN", "ja-JP", "en-US"]) assert.equal(accountEmailLocale(locale), locale);
  for (const locale of ["zh-TW", "fr-FR", "", null, {}]) assert.equal(accountEmailLocale(locale), "en-US");
});

test("server renders one language and the correct purpose around a Supabase OTP", () => {
  const ja = accountEmail("ja-JP", "delete", "123456");
  assert.match(ja.subject, /アカウント削除/);
  assert.match(ja.html, /lang="ja-JP"/);
  assert.match(ja.html, /123456/);
  assert.doesNotMatch(ja.html, /If you did not request|如果你没有/);
  const fallback = accountEmail("fr-FR", "login", "123456");
  assert.equal(fallback.subject, "Culipassia | Sign-in code");
  assert.throws(() => accountEmail("en-US", "login", "12345"), /invalid_provider_otp/);
});

test("OTP proxy accepts only the pilot, handles expiry and replay, and supplies HttpOnly sessions", async () => {
  const paths = [];
  let code = "123456";
  const fetcher = async (target, options) => {
    const path = new URL(target).pathname;
    const input = options.body && JSON.parse(options.body);
    paths.push(path);
    if (path.endsWith("fp_account_take_limit")) {
      assert.ok(input.p_keys.every((key) => /^[a-z_]+:[0-9a-f]{64}$/.test(key)));
      assert.equal(JSON.stringify(input).includes(member), false);
      return Response.json(true);
    }
    if (path.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (path.endsWith("/admin/generate_link")) { assert.equal(input.email, member); assert.equal(input.data.email_locale, "ja-JP");
      return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink" }); }
    if (new URL(target).host === "api.resend.com") { assert.equal(input.to[0], member); assert.match(input.subject, /ログイン確認/); return Response.json({ id: "mail" }); }
    if (path.endsWith("/verify")) {
      if (input.token !== code) return Response.json({ reason: "expired" }, { status: 403 });
      code = null;
      return Response.json({ access_token: "provider-access", refresh_token: "provider-refresh", user: { id: memberId } });
    }
    throw new Error("unexpected");
  };
  const outside = await handleAccountWithInvites(post("otp", { email: "outside@example.invalid" }), env, "otp", fetcher);
  const inside = await handleAccountWithInvites(post("otp", { email: member, locale: "ja-JP" }), env, "otp", fetcher);
  assert.deepEqual(await outside.json(), await inside.json());
  assert.equal(paths.filter((path) => path.endsWith("/admin/generate_link")).length, 1);
  assert.equal((await handleAccountWithInvites(post("verify", { email: member, code: "999999" }), env, "verify", fetcher)).status, 400);
  const success = await handleAccountWithInvites(post("verify", { email: member, code: "123456" }), env, "verify", fetcher);
  assert.deepEqual(await success.json(), { authenticated: true });
  for (const cookie of success.headers.getSetCookie()) assert.match(cookie, /Path=\/; Secure; HttpOnly; SameSite=Strict/);
  assert.equal((await handleAccountWithInvites(post("verify", { email: member, code: "123456" }), env, "verify", fetcher)).status, 400);
});

test("ordinary email-code login never creates an Auth user", async () => {
  let mails = 0;
  const fetcher = async (target) => {
    const url = new URL(target);
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/admin/generate_link")) return Response.json({ error: "user_not_found" }, { status: 422 });
    if (url.host === "api.resend.com") { mails++; return Response.json({ id: "mail" }); }
    throw new Error("unexpected upstream");
  };
  const response = await handleAccountWithInvites(post("otp", { email: member }), env, "otp", fetcher);
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { accepted: true, retryAfter: 60 });
  assert.equal(mails, 0);
});

test("deleted invited email can re-register through the normal OTP entry and finish without a password", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "false" };
  let appMetadata = { provider: "email" };
  const userMetadata = { email_locale: "en-US" };
  let mails = 0, signupCalls = 0, placeholderPassword = "";
  const fetcher = async (target, options) => {
    const url = new URL(target);
    const body = options.body ? JSON.parse(options.body) : null;
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [] });
    if (url.pathname.endsWith("/admin/generate_link")) {
      signupCalls++;
      assert.equal(body.type, "signup");
      placeholderPassword = body.password;
      return Response.json({ id: memberId, email: member, email_otp: "123456", verification_type: "signup",
        app_metadata: appMetadata, user_metadata: userMetadata });
    }
    if (url.host === "api.resend.com") { mails++; return Response.json({ id: "mail" }); }
    if (url.pathname.includes("/admin/users/") && options.method === "PUT") {
      appMetadata = { ...appMetadata, ...body.app_metadata };
      return Response.json({ id: memberId, email: member, app_metadata: appMetadata, user_metadata: userMetadata });
    }
    if (url.pathname.endsWith("/verify")) return Response.json({ access_token: "a", refresh_token: "r",
      user: { id: memberId, email: member, app_metadata: appMetadata, user_metadata: userMetadata } });
    if (url.pathname.endsWith("/user")) return Response.json({ id: memberId, email: member,
      app_metadata: appMetadata, user_metadata: userMetadata });
    if (url.pathname.endsWith("/fp_account_read")) return Response.json({ nickname: null, snapshot: null, revision: 0, uid: "1234567890" });
    if (url.pathname.endsWith("/fp_account_nickname")) return Response.json("New Name");
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
  const sent = await handleAccountWithInvites(post("otp", { email: member }), feature, "otp", fetcher);
  assert.equal(sent.status, 202);
  assert.equal(signupCalls, 1);
  assert.equal(mails, 1);
  assert.equal(placeholderPassword.length, 32);
  assert.match(placeholderPassword, /[A-Z]/);
  assert.match(placeholderPassword, /[a-z]/);
  assert.match(placeholderPassword, /[0-9]/);
  assert.match(placeholderPassword, /[^A-Za-z0-9]/);
  assert.equal((await sent.clone().text()).includes(placeholderPassword), false);
  assert.equal(sent.headers.getSetCookie().length, 0);
  assert.equal(appMetadata.food_passport_registration, "pending");
  assert.equal(appMetadata.food_passport_passwordless, true);

  const verified = await handleAccountWithInvites(post("verify", { email: member, code: "123456" }), feature, "verify", fetcher);
  assert.equal(verified.status, 200);
  const session = await handleAccountWithInvites(new Request(`${url}/api/account/session`, { headers: {
    Cookie: "__Host-fp-access=actor" } }), feature, "session", fetcher);
  const sessionBody = await session.json();
  assert.equal(sessionBody.registration, "pending");
  assert.equal(sessionBody.hasPassword, false);

  const nickname = await handleAccountWithInvites(post("nickname", { nickname: "New Name" }, "__Host-fp-access=actor"),
    feature, "nickname", fetcher);
  assert.equal(nickname.status, 200);
  assert.equal(appMetadata.food_passport_registration, "complete");
  assert.equal(appMetadata.food_passport_passwordless, true);
  assert.equal(appMetadata.food_passport_password_set, undefined);

  const finished = await handleAccountWithInvites(new Request(`${url}/api/account/session`, { headers: {
    Cookie: "__Host-fp-access=actor" } }), feature, "session", fetcher);
  const finishedBody = await finished.json();
  assert.equal(finishedBody.registration, "complete");
  assert.equal(finishedBody.hasPassword, false);
});

test("each new signup gets an independent strong placeholder password that is never exposed", async () => {
  const bob = "bob@example.invalid";
  const feature = { ...env, ACCOUNT_PILOT_EMAILS: `${member},${bob}` };
  const ids = new Map([[member, memberId], [bob, "bbbb0000-0000-0000-0000-000000000002"]]);
  const passwords = [];
  const fetcher = async (target, options) => {
    const targetUrl = new URL(target);
    const body = options.body ? JSON.parse(options.body) : null;
    if (targetUrl.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (targetUrl.pathname.endsWith("/admin/generate_link")) {
      assert.equal(body.type, "signup");
      assert.equal(typeof body.password, "string");
      passwords.push(body.password);
      return Response.json({ id: ids.get(body.email), email: body.email, email_otp: "123456",
        verification_type: "signup", app_metadata: {} });
    }
    if (targetUrl.pathname.includes("/admin/users/") && options.method === "PUT") return Response.json({});
    if (targetUrl.host === "api.resend.com") return Response.json({ id: "mail" });
    throw new Error(`unexpected upstream ${targetUrl.pathname}`);
  };
  for (const email of [member, bob]) {
    const response = await handleAccountWithInvites(post("register", { email }), feature, "register", fetcher);
    assert.equal(response.status, 202);
    assert.equal((await response.clone().text()).includes(passwords.at(-1)), false);
    assert.equal(response.headers.getSetCookie().length, 0);
  }
  assert.equal(passwords.length, 2);
  assert.notEqual(passwords[0], passwords[1]);
  for (const password of passwords) {
    assert.equal(password.length, 32);
    assert.match(password, /[A-Z]/);
    assert.match(password, /[a-z]/);
    assert.match(password, /[0-9]/);
    assert.match(password, /[^A-Za-z0-9]/);
  }
});

test("signup passwords are not logged when account creation fails", async () => {
  let password = "";
  const logs = [];
  const originalError = console.error;
  console.error = (line) => logs.push(String(line));
  try {
    const fetcher = async (target, options) => {
      const targetUrl = new URL(target);
      if (targetUrl.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
      if (targetUrl.pathname.endsWith("/admin/generate_link")) {
        password = JSON.parse(options.body).password;
        return Response.json({ error: "server_error" }, { status: 500 });
      }
      throw new Error(`unexpected upstream ${targetUrl.pathname}`);
    };
    const response = await handleAccountWithInvites(post("register", { email: member }), env, "register", fetcher);
    assert.equal(response.status, 503);
    assert.equal((await response.text()).includes(password), false);
  } finally {
    console.error = originalError;
  }
  assert.equal(password.length, 32);
  assert.equal(logs.join("\n").includes(password), false);
  assert.match(logs.join("\n"), /account_failure/);
});

test("duplicate registration falls back to login without resetting the placeholder password", async () => {
  let existing = false, mails = 0;
  const passwords = [];
  const accountWrites = [];
  const fetcher = async (target, options) => {
    const targetUrl = new URL(target);
    const body = options.body ? JSON.parse(options.body) : null;
    if (targetUrl.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (targetUrl.pathname.endsWith("/admin/generate_link")) {
      if (body.type === "signup") {
        passwords.push(body.password);
        if (existing) return Response.json({ error: "email_exists" }, { status: 422 });
        existing = true;
        return Response.json({ id: memberId, email: member, email_otp: "123456",
          verification_type: "signup", app_metadata: {}, user_metadata: {} });
      }
      assert.equal(body.type, "magiclink");
      assert.equal(body.password, undefined);
      return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink",
        user_metadata: {} });
    }
    if (targetUrl.pathname.includes("/admin/users/") && options.method === "PUT") {
      accountWrites.push(body);
      return Response.json({});
    }
    if (targetUrl.host === "api.resend.com") { mails++; return Response.json({ id: "mail" }); }
    throw new Error(`unexpected upstream ${targetUrl.pathname}`);
  };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await handleAccountWithInvites(post("register", { email: member }), env, "register", fetcher);
    assert.equal(response.status, 202);
  }
  assert.equal(passwords.length, 2);
  assert.notEqual(passwords[0], passwords[1]);
  assert.equal(mails, 2);
  assert.equal(accountWrites.some((body) => body.password !== undefined), false);
});

test("uninvited registration never calls generate_link or sends mail", async () => {
  let providers = 0;
  const fetcher = async (target) => {
    const targetUrl = new URL(target);
    if (targetUrl.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    providers += 1;
    throw new Error(`unexpected upstream ${targetUrl.pathname}`);
  };
  const response = await handleAccountWithInvites(post("register", { email: "outside@example.invalid" }), env, "register", fetcher);
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { accepted: true, retryAfter: 60 });
  const verified = await handleAccountWithInvites(post("verify", { email: "outside@example.invalid", code: "123456" }),
    env, "verify", fetcher);
  assert.equal(verified.status, 400);
  assert.equal(providers, 0);
});

test("Turnstile gates only the OTP send when enabled, and the ungated flow stays intact", async () => {
  const gated = { ...env, TURNSTILE_ENABLED: "true", TURNSTILE_SITE_KEY: "public-site-key", TURNSTILE_SECRET_KEY: "private-secret-key" };
  let captchaOutcome = "pass", mails = 0;
  const captchaCalls = [];
  const fetcher = async (target, options) => {
    const url = new URL(target);
    if (url.host === "challenges.cloudflare.com") {
      const form = new URLSearchParams(options.body);
      captchaCalls.push({ secret: form.get("secret"), response: form.get("response"), remoteip: form.get("remoteip") });
      if (captchaOutcome === "network") throw new TypeError("offline");
      if (captchaOutcome === "error") return Response.json({}, { status: 500 });
      return Response.json({ success: captchaOutcome === "pass" });
    }
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/admin/generate_link")) return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink" });
    if (url.host === "api.resend.com") { mails++; return Response.json({ id: "mail" }); }
    if (url.pathname.endsWith("/verify")) return Response.json({ access_token: "a", refresh_token: "r", user: { id: memberId } });
    throw new Error("unexpected upstream");
  };

  const status = await (await handleAccountWithInvites(new Request(`${url}/api/account/status`), gated, "status", fetcher)).json();
  assert.deepEqual(status, { available: true, captchaRequired: true, captchaSiteKey: "public-site-key",
    passwordEnabled: false, googleEnabled: false, emailUiEnabled: true,
    nativeBearerEnabled: false, nativeGoogleIdTokenEnabled: false });
  assert.equal(JSON.stringify(status).includes("private-secret-key"), false);
  const hiddenUi = await (await handleAccount(new Request(`${url}/api/account/status`),
    { ...gated, ACCOUNT_EMAIL_UI_ENABLED: "false" }, "status", fetcher)).json();
  assert.equal(hiddenUi.emailUiEnabled, false);

  const missing = await handleAccountWithInvites(post("otp", { email: member }), gated, "otp", fetcher);
  assert.equal(missing.status, 403);
  assert.deepEqual(await missing.json(), { error: "captcha_required" });
  const short = await handleAccountWithInvites(post("otp", { email: member, captchaToken: "short" }), gated, "otp", fetcher);
  assert.equal(short.status, 403);
  assert.equal(captchaCalls.length, 0);
  assert.equal(mails, 0);

  captchaOutcome = "fail";
  const rejected = await handleAccountWithInvites(post("otp", { email: member, captchaToken: "token-from-widget" }), gated, "otp", fetcher);
  assert.equal(rejected.status, 403);
  assert.equal(mails, 0);
  assert.equal(captchaCalls.at(-1).secret, "private-secret-key");
  assert.equal(captchaCalls.at(-1).response, "token-from-widget");
  assert.equal(captchaCalls.at(-1).remoteip, "192.0.2.8");

  captchaOutcome = "network";
  const offline = await handleAccountWithInvites(post("otp", { email: member, captchaToken: "token-from-widget" }), gated, "otp", fetcher);
  assert.equal(offline.status, 503);
  assert.deepEqual(await offline.json(), { error: "captcha_unavailable" });
  captchaOutcome = "error";
  assert.equal((await handleAccountWithInvites(post("otp", { email: member, captchaToken: "token-from-widget" }), gated, "otp", fetcher)).status, 503);
  assert.equal(mails, 0);

  captchaOutcome = "pass";
  const accepted = await handleAccountWithInvites(post("otp", { email: member, captchaToken: "token-from-widget" }), gated, "otp", fetcher);
  assert.equal(accepted.status, 202);
  assert.equal(mails, 1);
  const verified = await handleAccountWithInvites(post("verify", { email: member, code: "123456" }), gated, "verify", fetcher);
  assert.equal(verified.status, 200);
  assert.equal(captchaCalls.length, 4);

  // Half-configured Turnstile fails closed instead of silently disabling it.
  const broken = { ...env, TURNSTILE_ENABLED: "true" };
  const brokenStatus = await (await handleAccountWithInvites(new Request(`${url}/api/account/status`), broken, "status", fetcher)).json();
  assert.deepEqual(brokenStatus, { available: false, captchaRequired: false, captchaSiteKey: "",
    passwordEnabled: false, googleEnabled: false, emailUiEnabled: true,
    nativeBearerEnabled: false, nativeGoogleIdTokenEnabled: false });
  assert.equal((await handleAccountWithInvites(post("otp", { email: member, captchaToken: "token-from-widget" }), broken, "otp", fetcher)).status, 503);

  // When Turnstile is not enabled the original OTP request path is unchanged.
  const plainStatus = await (await handleAccountWithInvites(new Request(`${url}/api/account/status`), env, "status", fetcher)).json();
  assert.equal(plainStatus.captchaRequired, false);
  captchaOutcome = "pass";
  assert.equal((await handleAccountWithInvites(post("otp", { email: member }), env, "otp", fetcher)).status, 202);
  assert.equal(captchaCalls.length, 4);
});

test("password login, set, change, reset, and UID stay inside the invited Pages gateway", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  const calls = [];
  let password = "correct horse battery";
  const fetcher = async (target, options) => {
    const url = new URL(target);
    const body = options.body && JSON.parse(options.body);
    calls.push({ path: url.pathname, search: url.search, method: options.method, body });
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/token") && url.search.includes("password")) {
      if (body.email !== member || body.password !== password) return Response.json({ error: "invalid_grant" }, { status: 400 });
      return Response.json({ access_token: "password-access", refresh_token: "password-refresh",
        user: { id: memberId, email: member } });
    }
    if (url.pathname.endsWith("/admin/generate_link")) {
      assert.equal(body.type, "recovery");
      return Response.json({ email: member, email_otp: "123456", verification_type: "recovery" });
    }
    if (url.host === "api.resend.com") return Response.json({ id: "mail" });
    if (url.pathname.endsWith("/verify")) {
      if (body.type !== "recovery" || body.token !== "123456") return Response.json({}, { status: 403 });
      return Response.json({ access_token: "reset-access", refresh_token: "reset-refresh",
        user: { id: memberId, email: member } });
    }
    if (url.pathname.endsWith("/user") && options.method === "PUT") {
      if (body.current_password && body.current_password !== password) return Response.json({ msg: "invalid" }, { status: 401 });
      if (body.password) password = body.password;
      return Response.json({ id: memberId, email: member });
    }
    if (url.pathname.endsWith("/user")) return Response.json({ id: memberId, email: member,
      user_metadata: { email_locale: "en-US" }, app_metadata: { food_passport_password_set: true } });
    if (url.pathname.includes("/admin/users/") && options.method === "PUT")
      return Response.json({ id: memberId, email: member });
    if (url.pathname.endsWith("/fp_account_read")) return Response.json({ revision: 1, nickname: "Alice",
      uid: "1234567890", snapshot: null });
    throw new Error(`unexpected upstream ${url.pathname}`);
  };

  const status = await (await handleAccountWithInvites(new Request(`${url}/api/account/status`), feature, "status", fetcher)).json();
  assert.equal(status.passwordEnabled, true);
  assert.equal((await handleAccountWithInvites(post("password-login", { email: member, password }), env, "password-login", fetcher)).status, 403);

  assert.equal((await handleAccountWithInvites(post("password-login", { email: member, password: "wrong password" }), feature,
    "password-login", fetcher)).status, 400);
  const login = await handleAccountWithInvites(post("password-login", { email: member, password }), feature, "password-login", fetcher);
  assert.equal(login.status, 200);
  assert.deepEqual(await login.json(), { authenticated: true });
  for (const cookie of login.headers.getSetCookie()) assert.match(cookie, /Path=\/; Secure; HttpOnly; SameSite=Strict/);
  const tokenCall = calls.find((call) => call.path.endsWith("/token") && call.search.includes("password"));
  assert.equal(tokenCall.body.gotrue_meta_security, undefined);

  const weak = await handleAccountWithInvites(post("password-set", { password: "short" }, "__Host-fp-access=actor"),
    feature, "password-set", fetcher);
  assert.equal(weak.status, 400);
  assert.deepEqual(await weak.json(), { error: "weak_password" });
  const changed = await handleAccountWithInvites(post("password-set", { password: "new correct horse battery",
    currentPassword: password }, "__Host-fp-access=actor"), feature, "password-set", fetcher);
  assert.equal(changed.status, 200);
  const puts = calls.filter((call) => call.path.endsWith("/user") && call.method === "PUT");
  const put = puts.find((call) => call.body?.password) || puts.at(-1);
  assert.deepEqual(put.body, { password: "new correct horse battery", current_password: "correct horse battery" });
  assert.equal(calls.some((call) => call.path.includes("/admin/users/") && call.body?.password), false);
  assert.equal(password, "new correct horse battery");
  assert.equal(calls.filter((call) => call.path.endsWith("/admin/generate_link")).length, 0);

  const reset = await handleAccountWithInvites(post("reset", { email: member, locale: "en-US" }), feature, "reset", fetcher);
  assert.equal(reset.status, 202);
  assert.deepEqual(await reset.json(), { accepted: true, retryAfter: 60 });
  const recovery = calls.find((call) => call.path.endsWith("/admin/generate_link"));
  assert.equal(recovery.body.type, "recovery");
  const verify = await handleAccountWithInvites(post("reset-verify", { email: member, code: "123456" }), feature, "reset-verify", fetcher);
  assert.equal(verify.status, 200);
  assert.deepEqual(await verify.json(), { authenticated: true, reset: true });
  assert.ok(verify.headers.getSetCookie().some((cookie) => cookie.startsWith("__Host-fp-access=reset-access")));
  assert.ok(verify.headers.getSetCookie().some((cookie) => cookie.startsWith("__Host-fp-reset=")));

  const session = await handleAccountWithInvites(new Request(`${url}/api/account/session`, { headers: {
    Cookie: "__Host-fp-access=actor" } }), feature, "session", fetcher);
  const sessionBody = await session.json();
  assert.equal(sessionBody.uid, "1234567890");
  assert.equal(sessionBody.nickname, "Alice");
});

test("password login forwards a Turnstile token to Supabase only when CAPTCHA is enabled", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true", TURNSTILE_ENABLED: "true",
    TURNSTILE_SITE_KEY: "public-site-key", TURNSTILE_SECRET_KEY: "private-secret-key" };
  const calls = [];
  const fetcher = async (target, options) => {
    const url = new URL(target);
    const body = options.body && JSON.parse(options.body);
    calls.push({ path: url.pathname, search: url.search, body });
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/token") && url.search.includes("password"))
      return Response.json({ access_token: "a", refresh_token: "r", user: { id: memberId, email: member } });
    throw new Error("unexpected upstream");
  };
  assert.equal((await handleAccountWithInvites(post("password-login", { email: member, password: "correct horse battery" }),
    feature, "password-login", fetcher)).status, 403);
  assert.equal((await handleAccountWithInvites(post("password-login", { email: member, password: "correct horse battery",
    captchaToken: "turnstile-password-token" }), feature, "password-login", fetcher)).status, 200);
  assert.deepEqual(calls.find((call) => call.path.endsWith("/token")).body.gotrue_meta_security,
    { captcha_token: "turnstile-password-token" });
});

test("Supabase CAPTCHA does not block the existing Pages OTP verify step", async () => {
  const gated = { ...env, TURNSTILE_ENABLED: "true", TURNSTILE_SITE_KEY: "public-site-key",
    TURNSTILE_SECRET_KEY: "private-secret-key" };
  const verifyBodies = [];
  const fetcher = async (target, options) => {
    const url = new URL(target);
    if (url.host === "challenges.cloudflare.com") return Response.json({ success: true });
    const body = options.body && JSON.parse(options.body);
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/admin/generate_link"))
      return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink" });
    if (url.host === "api.resend.com") return Response.json({ id: "mail" });
    if (url.pathname.endsWith("/verify")) {
      verifyBodies.push(body);
      return Response.json({ access_token: "otp-access", refresh_token: "otp-refresh",
        user: { id: memberId, email: member } });
    }
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
  const sent = await handleAccountWithInvites(post("otp", { email: member, captchaToken: "pages-turnstile-token" }),
    gated, "otp", fetcher);
  assert.equal(sent.status, 202);
  const verified = await handleAccountWithInvites(post("verify", { email: member, code: "123456" }), gated, "verify", fetcher);
  assert.equal(verified.status, 200);
  // GoTrue's /verify route is not behind the CAPTCHA middleware; the Pages OTP
  // exchange must not send a second, already-consumed CAPTCHA token.
  assert.deepEqual(verifyBodies, [{ email: member, token: "123456", type: "email" }]);
  assert.ok(verified.headers.getSetCookie().some((cookie) => cookie.startsWith("__Host-fp-access=otp-access")));
});

test("password failures are uniform, rate-limited, and never log identifiers or secrets", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  const logs = [];
  const original = console.error;
  console.error = (line) => logs.push(String(line));
  try {
    let limit = false, attempts = 0;
    const fetcher = async (target, options) => {
      const url = new URL(target);
      if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(!limit);
      if (url.pathname.endsWith("/token") && url.search.includes("password")) {
        attempts++;
        return Response.json({ error: "invalid_grant" }, { status: 401 });
      }
      throw new Error("unexpected upstream");
    };
    limit = true;
    const limited = await handleAccountWithInvites(post("password-login", { email: member, password: "correct horse battery" }),
      feature, "password-login", fetcher);
    assert.equal(limited.status, 429);
    assert.equal(attempts, 0);
    limit = false;
    const denied = await handleAccountWithInvites(post("password-login", { email: member, password: "wrong password value" }),
      feature, "password-login", fetcher);
    assert.equal(denied.status, 400);
    assert.deepEqual(await denied.json(), { error: "invalid_credentials" });
    assert.equal(attempts, 1);
    for (const line of logs) {
      assert.doesNotMatch(line, /alice@example|wrong password|correct horse|192\.0\.2\.8/);
    }
    const parsed = logs.map((line) => JSON.parse(line));
    assert.ok(parsed.every((entry) => entry.event === "account_failure" &&
      ["password_rate_limit", "password_login"].includes(entry.stage)));
  } finally {
    console.error = original;
  }
});

test("reset codes can be used once and unknown invited addresses get the same acknowledgement", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  let verifyCalls = 0;
  const fetcher = async (target, options) => {
    const url = new URL(target);
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/admin/generate_link")) {
      if ((options.body && JSON.parse(options.body).email) === "unknown@example.invalid")
        return Response.json({ error: "user_not_found" }, { status: 422 });
      return Response.json({ email: member, email_otp: "123456", verification_type: "recovery" });
    }
    if (url.host === "api.resend.com") return Response.json({ id: "mail" });
    if (url.pathname.endsWith("/verify")) {
      verifyCalls++;
      if (verifyCalls > 1) return Response.json({ error: "otp_expired" }, { status: 403 });
      return Response.json({ access_token: "a", refresh_token: "r", user: { id: memberId, email: member } });
    }
    if (url.pathname.includes("/admin/users/") && options.method === "PUT")
      return Response.json({ id: memberId, email: member });
    throw new Error("unexpected upstream");
  };
  const first = await handleAccountWithInvites(post("reset-verify", { email: member, code: "123456" }), feature, "reset-verify", fetcher);
  const replay = await handleAccountWithInvites(post("reset-verify", { email: member, code: "123456" }), feature, "reset-verify", fetcher);
  assert.equal(first.status, 200);
  assert.equal(replay.status, 400);
  assert.deepEqual(await replay.json(), { error: "invalid_code" });
  const accepted = await handleAccountWithInvites(post("reset", { email: "unknown@example.invalid" }), feature, "reset", fetcher);
  assert.equal(accepted.status, 202);
  assert.deepEqual(await accepted.json(), { accepted: true, retryAfter: 60 });
});

test("a consumed reset challenge cannot be replayed concurrently", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  let resetConsumptions = 0, passwordWrites = 0;
  const fetcher = async (target, options) => {
    const url = new URL(target);
    const body = options.body ? JSON.parse(options.body) : null;
    if (url.pathname.endsWith("fp_account_take_limit")) {
      const keys = body?.p_keys || [];
      if (keys.some((key) => key.startsWith("reset_consume:"))) return Response.json(++resetConsumptions === 1);
      return Response.json(true);
    }
    if (url.pathname.endsWith("/user") && options.method === "GET")
      return Response.json({ id: memberId, email: member, app_metadata: {} });
    if (url.pathname.endsWith("/verify")) return Response.json({ access_token: "a", refresh_token: "r",
      user: { id: memberId, email: member, app_metadata: {} } });
    if (url.pathname.endsWith("/user") && options.method === "PUT") {
      passwordWrites++;
      return Response.json({ id: memberId, email: member });
    }
    if (url.pathname.includes("/admin/users/") && options.method === "PUT") {
      if (body?.password) passwordWrites++;
      return Response.json({ id: memberId, email: member });
    }
    if (url.pathname.endsWith("/logout")) return new Response(null, { status: 204 });
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
  const verified = await handleAccountWithInvites(post("reset-verify", { email: member, code: "123456" }), feature,
    "reset-verify", fetcher);
  const resetCookie = verified.headers.getSetCookie().find((value) => value.startsWith("__Host-fp-reset="))?.split(";")[0];
  const request = () => handleAccountWithInvites(post("password-set", { password: "new correct horse battery", reset: true },
    `__Host-fp-access=a; ${resetCookie}`), feature, "password-set", fetcher);
  const first = await request();
  const replay = await request();
  assert.equal(first.status, 200);
  assert.equal(replay.status, 403);
  assert.deepEqual(await replay.json(), { error: "reauthentication_required" });
  assert.equal(passwordWrites, 1);
});

test("password metadata failure can be retried without losing the password setup", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  let metadataFails = true, passwordWrites = 0;
  const fetcher = async (target, options) => {
    const url = new URL(target);
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/user") && options.method === "GET")
      return Response.json({ id: memberId, email: member,
        app_metadata: { food_passport_registration: "password_set", food_passport_password_set: true } });
    if (url.pathname.endsWith("/user") && options.method === "PUT") {
      passwordWrites++;
      return Response.json({ id: memberId, email: member });
    }
    if (url.pathname.includes("/admin/users/") && options.method === "PUT") {
      return metadataFails ? Response.json({ error: "fail" }, { status: 500 }) :
        Response.json({ id: memberId, email: member });
    }
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
  const request = () => handleAccountWithInvites(post("password-set", { password: "new correct horse battery",
    currentPassword: "old correct horse battery" }, "__Host-fp-access=actor"), feature, "password-set", fetcher);
  assert.equal((await request()).status, 503);
  metadataFails = false;
  const recovered = await request();
  assert.equal(recovered.status, 200);
  assert.equal(passwordWrites, 2);
});

test("password set requires a session and rejects a wrong current password", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  const fetcher = async (target, options) => {
    const url = new URL(target);
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/user") && options.method === "GET")
      return Response.json({ id: memberId, email: member, app_metadata: { food_passport_password_set: true } });
    if (url.pathname.endsWith("/user") && options.method === "PUT")
      return Response.json({ msg: "current password required" }, { status: 401 });
    throw new Error("unexpected upstream");
  };
  assert.equal((await handleAccountWithInvites(post("password-set", { password: "new correct horse battery" }), feature,
    "password-set", fetcher)).status, 401);
  const denied = await handleAccountWithInvites(post("password-set", { password: "new correct horse battery",
    currentPassword: "wrong current" }, "__Host-fp-access=actor"), feature, "password-set", fetcher);
  assert.equal(denied.status, 400);
  assert.deepEqual(await denied.json(), { error: "invalid_credentials" });
});

test("registration tracks pending, password-set and complete states without creating a second identity", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  let appMetadata = { provider: "email" };
  const userMetadata = { email_locale: "ja-JP" };
  const calls = [];
  const fetcher = async (target, options) => {
    const url = new URL(target);
    const body = options.body && JSON.parse(options.body);
    calls.push({ path: url.pathname, method: options.method, body });
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/admin/generate_link")) {
      assert.deepEqual(body.data, { email_locale: "ja-JP" });
      if (body.type === "signup") return Response.json({ id: memberId, email: member, email_otp: "123456",
        verification_type: "signup", app_metadata: appMetadata, user_metadata: userMetadata });
      assert.equal(body.type, "magiclink");
      return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink",
        user_metadata: userMetadata });
    }
    if (url.host === "api.resend.com") return Response.json({ id: "mail" });
    if (url.pathname.endsWith("/verify")) return Response.json({ access_token: "a", refresh_token: "r",
      user: { id: memberId, email: member, app_metadata: appMetadata, user_metadata: userMetadata } });
    if (url.pathname.includes("/admin/users/") && options.method === "PUT") {
      appMetadata = { ...appMetadata, ...body.app_metadata };
      return Response.json({ id: memberId, email: member, app_metadata: appMetadata, user_metadata: userMetadata });
    }
    if (url.pathname.endsWith("/user") && options.method === "PUT")
      return Response.json({ id: memberId, email: member, app_metadata: appMetadata, user_metadata: userMetadata });
    if (url.pathname.endsWith("/user")) return Response.json({ id: memberId, email: member,
      app_metadata: appMetadata, user_metadata: userMetadata });
    if (url.pathname.endsWith("/fp_account_read")) return Response.json({ nickname: null, uid: "1234567890", snapshot: null, revision: 0 });
    if (url.pathname.endsWith("/fp_account_nickname")) return Response.json("Alice");
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
  const sent = await handleAccountWithInvites(post("register", { email: member, locale: "ja-JP" }), feature, "register", fetcher);
  assert.equal(sent.status, 202);
  const verified = await handleAccountWithInvites(post("verify", { email: member, code: "123456" }), feature, "verify", fetcher);
  assert.equal(verified.status, 200);

  const session = await handleAccountWithInvites(new Request(`${url}/api/account/session`, { headers: {
    Cookie: "__Host-fp-access=actor" } }), feature, "session", fetcher);
  assert.equal((await session.json()).registration, "pending");
  const pendingWrite = await handleAccountWithInvites(post("state", { expectedRevision: 0, snapshot: {} },
    "__Host-fp-access=actor"), feature, "state", fetcher);
  assert.equal(pendingWrite.status, 403);
  assert.deepEqual(await pendingWrite.json(), { error: "registration_incomplete" });

  const deniedFirstSet = await handleAccountWithInvites(post("password-set", { password: "new correct horse battery" },
    "__Host-fp-access=actor"), feature, "password-set", fetcher);
  assert.equal(deniedFirstSet.status, 403);
  const code = await handleAccountWithInvites(post("password-code", { locale: "ja-JP" }, "__Host-fp-access=actor"),
    feature, "password-code", fetcher);
  assert.equal(code.status, 202);
  const passwordCookie = code.headers.getSetCookie().find((value) => value.startsWith("__Host-fp-password="))?.split(";")[0];
  assert.ok(passwordCookie);
  const passwordSet = await handleAccountWithInvites(post("password-set", { password: "new correct horse battery",
    code: "123456" }, `__Host-fp-access=actor; ${passwordCookie}`), feature, "password-set", fetcher);
  assert.equal(passwordSet.status, 200);
  const passwordWrite = calls.find((call) => call.path.includes("/admin/users/") && call.body?.password);
  assert.equal(passwordWrite.path, `/auth/v1/admin/users/${memberId}`);
  assert.equal(appMetadata.food_passport_registration, "password_set");
  assert.equal(appMetadata.food_passport_password_set, true);
  const halfFinishedWrite = await handleAccountWithInvites(post("state", { expectedRevision: 0, snapshot: {} },
    "__Host-fp-access=actor"), feature, "state", fetcher);
  assert.equal(halfFinishedWrite.status, 403);
  const nickname = await handleAccountWithInvites(post("nickname", { nickname: "Alice" }, "__Host-fp-access=actor"),
    feature, "nickname", fetcher);
  assert.equal(nickname.status, 200);
  assert.equal(appMetadata.food_passport_registration, "complete");
  assert.equal(calls.some((call) => call.path.endsWith("/fp_account_write")), false);
  const finished = await handleAccountWithInvites(new Request(`${url}/api/account/session`, { headers: {
    Cookie: "__Host-fp-access=actor" } }), feature, "session", fetcher);
  assert.equal((await finished.json()).registration, "complete");
  assert.equal(calls.filter((call) => call.path.endsWith("/admin/generate_link")).length, 2);
});

test("registration for an existing Auth user falls back to a normal login without resetting metadata", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  const links = [];
  const fetcher = async (target, options) => {
    const url = new URL(target);
    const body = options.body && JSON.parse(options.body);
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/admin/generate_link")) {
      links.push(body);
      if (body.type === "signup") return Response.json({ error: "user_already_exists" }, { status: 422 });
      return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink",
        user_metadata: { email_locale: "en-US" } });
    }
    if (url.host === "api.resend.com") return Response.json({ id: "mail" });
    throw new Error("unexpected upstream");
  };
  const sent = await handleAccountWithInvites(post("register", { email: member }), feature, "register", fetcher);
  assert.equal(sent.status, 202);
  assert.equal(links.length, 2);
  assert.equal(links[0].type, "signup");
  assert.deepEqual(links[0].data, { email_locale: "en-US" });
  assert.equal(links[1].type, "magiclink");
  assert.equal(links[1].data.food_passport_registration, undefined);
});

test("legacy accounts must reauthenticate by email before setting their first password", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  const fetcher = async (target, options) => {
    const url = new URL(target);
    const body = options.body && JSON.parse(options.body);
    if (url.pathname.endsWith("/user") && options.method === "GET")
      return Response.json({ id: memberId, email: member, user_metadata: { email_locale: "en-US" } });
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/admin/generate_link"))
      return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink" });
    if (url.host === "api.resend.com") return Response.json({ id: "mail" });
    if (url.pathname.includes("/admin/users/") && options.method === "PUT")
      return Response.json({ id: memberId, email: member });
    if (url.pathname.endsWith("/user") && options.method === "PUT")
      return Response.json({ id: memberId, email: member });
    throw new Error("unexpected upstream");
  };
  const denied = await handleAccountWithInvites(post("password-set", { password: "new correct horse battery" },
    "__Host-fp-access=actor"), feature, "password-set", fetcher);
  assert.equal(denied.status, 403);
  assert.deepEqual(await denied.json(), { error: "reauthentication_required" });
  const challenge = await handleAccountWithInvites(post("password-code", { locale: "en-US" }, "__Host-fp-access=actor"),
    feature, "password-code", fetcher);
  assert.equal(challenge.status, 202);
  const passwordCookie = challenge.headers.getSetCookie().find((value) => value.startsWith("__Host-fp-password="))?.split(";")[0];
  assert.ok(passwordCookie);
  const accepted = await handleAccountWithInvites(post("password-set", { password: "new correct horse battery", code: "123456" },
    `__Host-fp-access=actor; ${passwordCookie}`), feature, "password-set", fetcher);
  assert.equal(accepted.status, 200);
  assert.deepEqual(await accepted.json(), { passwordSet: true, hasPassword: true });
});

test("first password challenge is bound to session, account and expiry", async () => {
  const bob = "bob@example.invalid", bobId = "bbbb0000-0000-0000-0000-000000000002";
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true", ACCOUNT_PILOT_EMAILS: `${member},${bob}` };
  let passwordWrites = 0;
  const fetcher = async (target, options) => {
    const url = new URL(target);
    const body = options.body ? JSON.parse(options.body) : null;
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/user") && options.method === "GET") {
      const auth = options.headers?.Authorization || "";
      return auth.includes("bob-token") ?
        Response.json({ id: bobId, email: bob, app_metadata: { food_passport_registration: "pending" } }) :
        Response.json({ id: memberId, email: member, app_metadata: { food_passport_registration: "pending" } });
    }
    if (url.pathname.endsWith("/admin/generate_link"))
      return Response.json({ email: body.email, email_otp: "123456", verification_type: "magiclink" });
    if (url.host === "api.resend.com") return Response.json({ id: "mail" });
    if (url.pathname.includes("/admin/users/") && options.method === "PUT") {
      if (body?.password) passwordWrites++;
      return Response.json({ id: memberId, email: member });
    }
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
  const code = await handleAccountWithInvites(post("password-code", {}, "__Host-fp-access=actor"), feature, "password-code", fetcher);
  const passwordCookie = code.headers.getSetCookie().find((value) => value.startsWith("__Host-fp-password="))?.split(";")[0];
  assert.ok(passwordCookie);
  const wrongSession = await handleAccountWithInvites(post("password-set", { password: "new correct horse battery", code: "123456" },
    `__Host-fp-access=rotated; ${passwordCookie}`), feature, "password-set", fetcher);
  assert.equal(wrongSession.status, 403);
  const wrongAccount = await handleAccountWithInvites(post("password-set", { password: "new correct horse battery", code: "123456" },
    `__Host-fp-access=bob-token; ${passwordCookie}`), feature, "password-set", fetcher);
  assert.equal(wrongAccount.status, 403);
  const realNow = Date.now;
  Date.now = () => realNow() + 601000;
  try {
    const expired = await handleAccountWithInvites(post("password-set", { password: "new correct horse battery", code: "123456" },
      `__Host-fp-access=actor; ${passwordCookie}`), feature, "password-set", fetcher);
    assert.equal(expired.status, 403);
  } finally {
    Date.now = realNow;
  }
  assert.equal(passwordWrites, 0);
});

test("first password challenge consumption is atomic under concurrency", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  const consumed = new Set();
  let passwordWrites = 0, metadataWrites = 0;
  const fetcher = async (target, options) => {
    const url = new URL(target);
    const body = options.body ? JSON.parse(options.body) : null;
    if (url.pathname.endsWith("fp_account_take_limit")) {
      const keys = body?.p_keys || [];
      const nonce = keys.find((key) => key.startsWith("password_consume:"));
      if (!nonce) return Response.json(true);
      if (consumed.has(nonce)) return Response.json(false);
      consumed.add(nonce);
      return Response.json(true);
    }
    if (url.pathname.endsWith("/user") && options.method === "GET")
      return Response.json({ id: memberId, email: member, app_metadata: { food_passport_registration: "pending" } });
    if (url.pathname.endsWith("/admin/generate_link"))
      return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink" });
    if (url.host === "api.resend.com") return Response.json({ id: "mail" });
    if (url.pathname.includes("/admin/users/") && options.method === "PUT") {
      if (body?.password) passwordWrites++; else metadataWrites++;
      return Response.json({ id: memberId, email: member });
    }
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
  const code = await handleAccountWithInvites(post("password-code", {}, "__Host-fp-access=actor"), feature, "password-code", fetcher);
  const passwordCookie = code.headers.getSetCookie().find((value) => value.startsWith("__Host-fp-password="))?.split(";")[0];
  const request = () => handleAccountWithInvites(post("password-set", { password: "new correct horse battery", code: "123456" },
    `__Host-fp-access=actor; ${passwordCookie}`), feature, "password-set", fetcher);
  const results = await Promise.all([request(), request()]);
  assert.deepEqual(results.map((response) => response.status).sort(), [200, 403]);
  assert.equal(passwordWrites, 1);
  assert.equal(metadataWrites, 1);
});

test("first password metadata failure burns the challenge and accepts a fresh one", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  let metadataFails = true, passwordWrites = 0;
  const consumed = new Set();
  const fetcher = async (target, options) => {
    const url = new URL(target);
    const body = options.body ? JSON.parse(options.body) : null;
    if (url.pathname.endsWith("fp_account_take_limit")) {
      const keys = body?.p_keys || [];
      const nonce = keys.find((key) => key.startsWith("password_consume:"));
      if (!nonce) return Response.json(true);
      if (consumed.has(nonce)) return Response.json(false);
      consumed.add(nonce);
      return Response.json(true);
    }
    if (url.pathname.endsWith("/user") && options.method === "GET")
      return Response.json({ id: memberId, email: member, app_metadata: { food_passport_registration: "pending" } });
    if (url.pathname.endsWith("/admin/generate_link"))
      return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink" });
    if (url.host === "api.resend.com") return Response.json({ id: "mail" });
    if (url.pathname.includes("/admin/users/") && options.method === "PUT") {
      if (body?.password) passwordWrites++;
      if (body?.app_metadata && metadataFails) return Response.json({ error: "fail" }, { status: 500 });
      return Response.json({ id: memberId, email: member });
    }
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
  const firstCode = await handleAccountWithInvites(post("password-code", {}, "__Host-fp-access=actor"), feature, "password-code", fetcher);
  const firstCookie = firstCode.headers.getSetCookie().find((value) => value.startsWith("__Host-fp-password="))?.split(";")[0];
  const failed = await handleAccountWithInvites(post("password-set", { password: "new correct horse battery", code: "123456" },
    `__Host-fp-access=actor; ${firstCookie}`), feature, "password-set", fetcher);
  assert.equal(failed.status, 503);
  assert.ok(failed.headers.getSetCookie().some((value) => value.startsWith("__Host-fp-password=") && value.includes("Max-Age=0")));
  const stale = await handleAccountWithInvites(post("password-set", { password: "another correct horse battery", code: "123456" },
    `__Host-fp-access=actor; ${firstCookie}`), feature, "password-set", fetcher);
  assert.equal(stale.status, 403);
  assert.equal(passwordWrites, 1);
  const secondCode = await handleAccountWithInvites(post("password-code", {}, "__Host-fp-access=actor"), feature, "password-code", fetcher);
  const secondCookie = secondCode.headers.getSetCookie().find((value) => value.startsWith("__Host-fp-password="))?.split(";")[0];
  assert.notEqual(secondCookie, firstCookie);
  metadataFails = false;
  const recovered = await handleAccountWithInvites(post("password-set", { password: "new correct horse battery", code: "123456" },
    `__Host-fp-access=actor; ${secondCookie}`), feature, "password-set", fetcher);
  assert.equal(recovered.status, 200);
  assert.equal(passwordWrites, 2);
});

test("password-code CAPTCHA tokens are consumed atomically and cannot be replayed", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true", TURNSTILE_ENABLED: "true",
    TURNSTILE_SITE_KEY: "public-site-key", TURNSTILE_SECRET_KEY: "private-secret-key" };
  const consumed = new Set();
  let captchaCalls = 0, mails = 0;
  const fetcher = async (target, options) => {
    const url = new URL(target);
    if (url.host === "challenges.cloudflare.com") { captchaCalls++; return Response.json({ success: true }); }
    const body = options.body ? JSON.parse(options.body) : null;
    if (url.pathname.endsWith("fp_account_take_limit")) {
      const keys = body?.p_keys || [];
      const nonce = keys.find((key) => key.startsWith("captcha_consume:"));
      if (!nonce) return Response.json(true);
      if (consumed.has(nonce)) return Response.json(false);
      consumed.add(nonce);
      return Response.json(true);
    }
    if (url.pathname.endsWith("/user") && options.method === "GET")
      return Response.json({ id: memberId, email: member, app_metadata: { food_passport_registration: "pending" } });
    if (url.pathname.endsWith("/admin/generate_link"))
      return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink" });
    if (url.host === "api.resend.com") { mails++; return Response.json({ id: "mail" }); }
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
  const token = "turnstile-password-code-token";
  const first = await handleAccountWithInvites(post("password-code", { captchaToken: token }, "__Host-fp-access=actor"),
    feature, "password-code", fetcher);
  assert.equal(first.status, 202);
  const replay = await handleAccountWithInvites(post("password-code", { captchaToken: token }, "__Host-fp-access=actor"),
    feature, "password-code", fetcher);
  assert.equal(replay.status, 403);
  assert.deepEqual(await replay.json(), { error: "captcha_required" });
  assert.equal(captchaCalls, 1);
  assert.equal(mails, 1);
});

test("session exposes only the permanent numeric UID, not an editable public ID", async () => {
  const fetcher = async (target) => {
    const path = new URL(target).pathname;
    if (path.endsWith("/user")) return Response.json({ id: memberId, email: member,
      app_metadata: { food_passport_registration: "complete", food_passport_password_set: true },
      identities: [{ provider: "email" }] });
    if (path.endsWith("/fp_account_read")) return Response.json({ nickname: "Alice",
      uid: "1234567890", snapshot: null, revision: 1 });
    throw new Error(`unexpected upstream ${path}`);
  };
  const response = await handleAccountWithInvites(new Request(`${url}/api/account/session`, {
    headers: { Cookie: "__Host-fp-access=actor" } }), env, "session", fetcher);
  const body = await response.json();
  assert.equal(body.uid, "1234567890");
  assert.equal(Object.hasOwn(body, "publicId"), false);
});

test("Google OAuth start uses PKCE and carries its CSRF nonce in redirect_to", async () => {
  const feature = { ...env, ACCOUNT_GOOGLE_ENABLED: "true" };
  const fetcher = async (target) => {
    if (new URL(target).pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    throw new Error("unexpected upstream");
  };
  const site = "https://culipassia.com";
  const started = await startOAuth(feature, fetcher, site);
  assert.equal(started.response.status, 200);
  assert.equal(started.target.pathname, "/auth/v1/authorize");
  assert.equal(started.target.searchParams.get("provider"), "google");
  assert.equal(started.target.searchParams.get("code_challenge_method"), "s256");
  assert.equal(started.target.searchParams.get("code_challenge").length, 43);
  assert.equal(started.target.searchParams.get("scopes"), "openid email profile");
  assert.equal(started.target.searchParams.get("state"), null);
  assert.equal(started.target.origin, env.SUPABASE_URL);
  assert.equal(started.redirect.origin, site);
  assert.equal(started.redirect.pathname, "/api/account/oauth-callback");
  assert.equal(started.state.length, 64);
  const oauthHeader = started.response.headers.getSetCookie()
    .find((value) => value.startsWith("__Host-fp-oauth="));
  assert.match(oauthHeader, /SameSite=Lax/);
  assert.match(oauthHeader, /Secure/);
  assert.doesNotMatch(oauthHeader, /Domain=/i);
  assert.match(oauthHeader, /Max-Age=600/);
  const status = await (await handleAccountWithInvites(new Request(`${url}/api/account/status`), feature,
    "status", fetcher)).json();
  assert.equal(status.googleEnabled, true);
});

test("Google OAuth callback validates state, links the same user, sets nickname and is one-time", async () => {
  const feature = { ...env, ACCOUNT_GOOGLE_ENABLED: "true", ACCOUNT_PASSWORD_ENABLED: "true" };
  let appMetadata = { provider: "google" };
  let nickname = null, nicknameWrites = 0, adminWrites = 0, exchanges = 0;
  const consumed = new Set();
  const fetcher = async (target, options) => {
    const targetUrl = new URL(target);
    const body = options.body ? JSON.parse(options.body) : null;
    if (targetUrl.pathname.endsWith("fp_account_take_limit")) {
      const key = (body?.p_keys || []).find((value) => value.startsWith("oauth_state:"));
      if (!key) return Response.json(true);
      if (consumed.has(key)) return Response.json(false);
      consumed.add(key);
      return Response.json(true);
    }
    if (targetUrl.pathname.endsWith("/token") && targetUrl.search.includes("pkce")) {
      exchanges++;
      assert.equal(body.auth_code, "auth-code");
      assert.equal(body.code_verifier.length, 43);
      return Response.json({ access_token: "google-access", refresh_token: "google-refresh", expires_in: 3600,
        user: { id: memberId, email: member } });
    }
    if (targetUrl.pathname.endsWith("/auth/v1/user")) return Response.json({ id: memberId, email: member,
      email_confirmed_at: "2026-12-09T00:00:00Z", app_metadata: appMetadata,
      user_metadata: { full_name: "Alice Google" }, identities: [{ provider: "google" }] });
    if (targetUrl.pathname.includes("/admin/users/")) {
      adminWrites++;
      appMetadata = { ...appMetadata, ...body.app_metadata };
      return Response.json({ id: memberId, email: member, app_metadata: appMetadata });
    }
    if (targetUrl.pathname.endsWith("/fp_account_read"))
      return Response.json({ nickname, uid: "1234567890", snapshot: null, revision: 0 });
    if (targetUrl.pathname.endsWith("/fp_account_nickname")) {
      nicknameWrites++;
      nickname = body.p_name;
      return Response.json(nickname);
    }
    throw new Error(`unexpected upstream ${targetUrl.pathname}`);
  };
  const started = await startOAuth(feature, fetcher);
  const callbackUrl = `${url}/api/account/oauth-callback?code=auth-code&state=${started.state}`;
  const wrongState = await handleOAuthWithInvites(new Request(
    `${url}/api/account/oauth-callback?code=auth-code&state=${"0".repeat(64)}`,
    { headers: { Cookie: started.cookie } }), feature, fetcher);
  assert.equal(wrongState.status, 302);
  assert.match(wrongState.headers.get("Location"), /account_error=oauth/);
  const callback = await handleOAuthWithInvites(new Request(callbackUrl, { headers: { Cookie: started.cookie } }),
    feature, fetcher);
  assert.equal(callback.status, 302);
  assert.equal(callback.headers.get("Location"), "/?account=oauth");
  const cookies = callback.headers.getSetCookie();
  assert.ok(cookies.some((value) => value.startsWith("__Host-fp-access=google-access")));
  assert.ok(cookies.some((value) => value.startsWith("__Host-fp-refresh=google-refresh")));
  assert.ok(cookies.some((value) => value.startsWith("__Host-fp-oauth=") && value.includes("Max-Age=0")));
  assert.equal(appMetadata.food_passport_registration, "complete");
  assert.equal(appMetadata.food_passport_passwordless, true);
  assert.equal(nicknameWrites, 1);
  assert.equal(nickname, "Alice Google");
  assert.equal(adminWrites, 1);

  const session = await handleAccountWithInvites(new Request(`${url}/api/account/session`, {
    headers: { Cookie: "__Host-fp-access=google-access" } }), feature, "session", fetcher);
  const sessionBody = await session.json();
  assert.equal(sessionBody.google, true);
  assert.equal(sessionBody.hasPassword, false);
  assert.equal(sessionBody.passwordRequired, false);
  assert.equal(sessionBody.nickname, "Alice Google");
  assert.equal(sessionBody.uid, "1234567890");

  const replay = await handleOAuthWithInvites(new Request(callbackUrl, { headers: { Cookie: started.cookie } }),
    feature, fetcher);
  assert.equal(replay.status, 302);
  assert.match(replay.headers.get("Location"), /account_error=oauth/);
  const realNow = Date.now;
  Date.now = () => realNow() + 601000;
  try {
    const expired = await handleOAuthWithInvites(new Request(callbackUrl, { headers: { Cookie: started.cookie } }),
      feature, fetcher);
    assert.equal(expired.status, 302);
    assert.match(expired.headers.get("Location"), /account_error=oauth/);
  } finally {
    Date.now = realNow;
  }
  assert.equal(exchanges, 1);
});

test("Google OAuth linking preserves existing nickname, UID and data", async () => {
  const feature = { ...env, ACCOUNT_GOOGLE_ENABLED: "true" };
  let nicknameWrites = 0, adminWrites = 0;
  const consumed = new Set();
  const site = "https://culipassia.com";
  const snapshot = { ...createUserState(), favorites: [{ restaurantId: "existing-favorite" }],
    visitTombstones: ["existing-deleted-visit"] };
  const existing = { nickname: "Existing Alice", uid: "1234567890", snapshot, revision: 4 };
  const user = { id: memberId, email: member, email_confirmed_at: "2026-12-09T00:00:00Z",
    app_metadata: { provider: "email", food_passport_registration: "complete",
      food_passport_password_set: true },
    user_metadata: { full_name: "Google Name" },
    identities: [{ provider: "email" }, { provider: "google" }] };
  const fetcher = async (target, options) => {
    const targetUrl = new URL(target);
    const body = options.body ? JSON.parse(options.body) : null;
    if (targetUrl.pathname.endsWith("fp_account_take_limit")) {
      const key = (body?.p_keys || []).find((value) => value.startsWith("oauth_state:"));
      if (!key) return Response.json(true);
      if (consumed.has(key)) return Response.json(false);
      consumed.add(key);
      return Response.json(true);
    }
    if (targetUrl.pathname.endsWith("/token") && targetUrl.search.includes("pkce"))
      return Response.json({ access_token: "existing-access", refresh_token: "existing-refresh",
        expires_in: 3600, user: { id: memberId, email: member } });
    if (targetUrl.pathname.endsWith("/auth/v1/user")) return Response.json(user);
    if (targetUrl.pathname.includes("/admin/users/")) { adminWrites++; return Response.json({}); }
    if (targetUrl.pathname.endsWith("/fp_account_read"))
      return Response.json(existing);
    if (targetUrl.pathname.endsWith("/fp_account_nickname")) { nicknameWrites++; return Response.json("wrong"); }
    throw new Error(`unexpected upstream ${targetUrl.pathname}`);
  };
  const started = await startOAuth(feature, fetcher, site);
  const callback = await handleOAuthCallback(new Request(
    `${site}/api/account/oauth-callback?code=auth-code&state=${started.state}`,
    { headers: { Cookie: started.cookie } }), feature, fetcher);
  assert.equal(callback.status, 302);
  assert.ok(callback.headers.getSetCookie().some((value) => value.startsWith("__Host-fp-access=existing-access")));
  const cookie = "__Host-fp-access=existing-access";
  for (const origin of [url, site]) {
    const request = new Request(`${origin}/api/account/state`, { headers: { Cookie: cookie } });
    const read = await handleAccount(request, feature, "state", fetcher);
    assert.equal(read.status, 200);
    const data = await read.json();
    for (const key of ["uid", "nickname", "snapshot", "revision"]) assert.deepEqual(data[key], existing[key]);
  }
  assert.equal(nicknameWrites, 0);
  assert.equal(adminWrites, 0);
});

test("Google OAuth rejects non-Google identities and redirects uninvited Google users to the invite-only notice", async () => {
  const feature = { ...env, ACCOUNT_GOOGLE_ENABLED: "true" };
  let logouts = 0, adminWrites = 0, profileReads = 0, nicknameWrites = 0;
  const makeFetcher = (user) => async (target, options) => {
    const targetUrl = new URL(target);
    if (targetUrl.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (targetUrl.pathname.endsWith("/token") && targetUrl.search.includes("pkce"))
      return Response.json({ access_token: "bad-access", refresh_token: "bad-refresh", expires_in: 3600,
        user: { id: memberId, email: user.email } });
    if (targetUrl.pathname.endsWith("/auth/v1/user")) return Response.json(user);
    if (targetUrl.pathname.endsWith("/logout")) { logouts++; return new Response(null, { status: 204 }); }
    if (targetUrl.pathname.includes("/admin/users")) { adminWrites++; return Response.json({ id: memberId, email: user.email }); }
    if (targetUrl.pathname.endsWith("/fp_account_read")) { profileReads++; return Response.json({ nickname: null, uid: null, snapshot: null, revision: 0 }); }
    if (targetUrl.pathname.endsWith("/fp_account_nickname")) { nicknameWrites++; return Response.json("unexpected"); }
    throw new Error(`unexpected upstream ${targetUrl.pathname}`);
  };
  const reject = async (user) => {
    const fetcher = makeFetcher(user);
    const started = await startOAuth(feature, fetcher);
    return handleOAuthWithInvites(new Request(
      `${url}/api/account/oauth-callback?code=auth-code&state=${started.state}`,
      { headers: { Cookie: started.cookie } }), feature, fetcher);
  };
  const nonGoogle = await reject({ id: memberId, email: member, email_confirmed_at: "2026-12-09T00:00:00Z",
    app_metadata: { provider: "github" }, identities: [{ provider: "github" }] });
  assert.equal(nonGoogle.status, 302);
  assert.match(nonGoogle.headers.get("Location"), /account_error=oauth/);
  assert.equal(nonGoogle.headers.getSetCookie().some((value) => value.startsWith("__Host-fp-access=")), false);
  const unverified = await reject({ id: memberId, email: member,
    app_metadata: { provider: "google" }, identities: [{ provider: "google" }] });
  assert.equal(unverified.status, 302);
  assert.match(unverified.headers.get("Location"), /account_error=oauth/);
  const outside = await reject({ id: memberId, email: "outside@example.invalid",
    email_confirmed_at: "2026-12-09T00:00:00Z", app_metadata: { provider: "google" },
    identities: [{ provider: "google" }] });
  assert.equal(outside.status, 302);
  assert.equal(outside.headers.get("Location"), "/?account_error=invite_required");
  assert.equal(outside.headers.getSetCookie().some((value) => value.startsWith("__Host-fp-access=")), false);
  assert.equal(outside.headers.getSetCookie().some((value) => value.startsWith("__Host-fp-refresh=")), false);
  assert.ok(outside.headers.getSetCookie().some((value) => value.startsWith("__Host-fp-oauth=") &&
    value.includes("Max-Age=0")));
  assert.equal(logouts, 3);
  assert.equal(adminWrites, 0);
  assert.equal(profileReads, 0);
  assert.equal(nicknameWrites, 0);
});

test("OAuth invite lookup failures fail closed as generic oauth before any profile or UID write", async () => {
  const feature = { ...env, ACCOUNT_GOOGLE_ENABLED: "true", ACCOUNT_INVITE_DB_ENABLED: "true" };
  const run = async (inviteResult) => {
    let logouts = 0, adminWrites = 0, profileReads = 0, nicknameWrites = 0, inviteCalls = 0;
    const fetcher = async (target, options) => {
      const targetUrl = new URL(target);
      if (targetUrl.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
      if (targetUrl.pathname.endsWith("fp_account_invite_check")) { inviteCalls++; return inviteResult(); }
      if (targetUrl.pathname.endsWith("/token") && targetUrl.search.includes("pkce"))
        return Response.json({ access_token: "invite-access", refresh_token: "invite-refresh", expires_in: 3600,
          user: { id: memberId, email: "outside@example.invalid" } });
      if (targetUrl.pathname.endsWith("/auth/v1/user")) return Response.json({ id: memberId,
        email: "outside@example.invalid", email_confirmed_at: "2026-12-09T00:00:00Z",
        app_metadata: { provider: "google" }, identities: [{ provider: "google" }] });
      if (targetUrl.pathname.endsWith("/logout")) { logouts++; return new Response(null, { status: 204 }); }
      if (targetUrl.pathname.includes("/admin/users")) { adminWrites++; return Response.json({ id: memberId }); }
      if (targetUrl.pathname.endsWith("/fp_account_read")) { profileReads++; return Response.json({ nickname: null, uid: null, snapshot: null, revision: 0 }); }
      if (targetUrl.pathname.endsWith("/fp_account_nickname")) { nicknameWrites++; return Response.json("x"); }
      throw new Error(`unexpected upstream ${targetUrl.pathname}`);
    };
    const started = await startOAuth(feature, fetcher);
    const response = await handleOAuthCallback(new Request(
      `${url}/api/account/oauth-callback?code=auth-code&state=${started.state}`,
      { headers: { Cookie: started.cookie } }), feature, fetcher);
    return { response, logouts, adminWrites, profileReads, nicknameWrites, inviteCalls };
  };
  const unknownCases = [
    ["upstream error", () => new Response(JSON.stringify({ error: "unavailable" }), { status: 503 })],
    ["network failure", () => { throw new TypeError("network"); }],
    ["null", () => Response.json(null)],
    ["string truthy", () => Response.json("true")],
    ["object", () => Response.json({ invited: true })],
    ["numeric one", () => Response.json(1)]
  ];
  for (const [label, inviteResult] of unknownCases) {
    const result = await run(inviteResult);
    assert.equal(result.response.status, 302, label);
    assert.match(result.response.headers.get("Location"), /account_error=oauth/, label);
    assert.equal(result.logouts, 1, label);
    assert.equal(result.inviteCalls, 1, label);
    assert.equal(result.adminWrites + result.profileReads + result.nicknameWrites, 0, label);
    assert.equal(result.response.headers.getSetCookie().some((value) => value.startsWith("__Host-fp-access=")), false, label);
  }
  const explicitFalse = await run(() => Response.json(false));
  assert.equal(explicitFalse.response.status, 302);
  assert.equal(explicitFalse.response.headers.get("Location"), "/?account_error=invite_required");
  assert.equal(explicitFalse.logouts, 1);
  assert.equal(explicitFalse.inviteCalls, 1);
  assert.equal(explicitFalse.adminWrites + explicitFalse.profileReads + explicitFalse.nicknameWrites, 0);
});

test("OAuth callback is public and only GET is handled", async () => {
  const feature = { ...env, ACCOUNT_GOOGLE_ENABLED: "true" };
  let assets = 0;
  const ASSETS = { fetch: async () => { assets++; return new Response("private"); } };
  const callback = await restrictedPages.fetch(new Request(`${url}/api/account/oauth-callback`), { ...feature, ASSETS });
  assert.equal(callback.status, 302);
  assert.match(callback.headers.get("Location"), /account_error=oauth/);
  const sibling = await restrictedPages.fetch(new Request(`${url}/api/account/oauth-callbackx`), { ...feature, ASSETS });
  assert.equal(sibling.status, 405);
  const postCallback = await restrictedPages.fetch(new Request(`${url}/api/account/oauth-callback`, { method: "POST" }),
    { ...feature, ASSETS });
  assert.equal(postCallback.status, 405);
  assert.equal(assets, 0);
});

test("password-enabled email accounts without a password are forced to set one", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  let appMetadata = { food_passport_registration: "legacy" };
  let gateWrites = 0;
  const fetcher = async (target, options = {}) => {
    const path = new URL(target).pathname;
    const body = options.body && JSON.parse(options.body);
    if (path.includes("/admin/users/") && options.method === "PUT") {
      gateWrites++;
      appMetadata = { ...appMetadata, ...body.app_metadata };
      return Response.json({ id: memberId, email: member, app_metadata: appMetadata });
    }
    if (path.endsWith("/user")) return Response.json({ id: memberId, email: member,
      app_metadata: appMetadata });
    if (path.endsWith("/fp_account_read"))
      return Response.json({ nickname: "Alice", uid: "1234567890", snapshot: null, revision: 1 });
    if (path.endsWith("/fp_account_write")) return Response.json({ conflict: false, revision: 2 });
    throw new Error(`unexpected upstream ${path}`);
  };
  const session = await handleAccountWithInvites(new Request(`${url}/api/account/session`, {
    headers: { Cookie: "__Host-fp-access=actor" } }), feature, "session", fetcher);
  const body = await session.json();
  assert.equal(body.passwordRequired, true);
  assert.equal(body.google, false);
  assert.equal(gateWrites, 1);
  assert.equal(appMetadata.food_passport_password_required, true);
  const state = await handleAccountWithInvites(post("state", { expectedRevision: 1, snapshot: {} },
    "__Host-fp-access=actor"), feature, "state", fetcher);
  assert.equal(state.status, 403);
  const readState = await handleAccountWithInvites(new Request(`${url}/api/account/state`, {
    headers: { Cookie: "__Host-fp-access=actor" } }), feature, "state", fetcher);
  assert.equal(readState.status, 403);
  assert.deepEqual(await readState.json(), { error: "registration_incomplete" });
  const nickname = await handleAccountWithInvites(post("nickname", { nickname: "Alice" }, "__Host-fp-access=actor"),
    feature, "nickname", fetcher);
  assert.equal(nickname.status, 403);
});

test("email verification grants one password setup authorization without a second email", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  let appMetadata = { food_passport_registration: "legacy" };
  let password = "", mails = 0;
  const fetcher = async (target, options = {}) => {
    const url = new URL(target);
    const body = options.body ? JSON.parse(options.body) : null;
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/admin/generate_link")) {
      mails++;
      return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink" });
    }
    if (url.host === "api.resend.com") return Response.json({ id: "mail" });
    if (url.pathname.endsWith("/verify")) return Response.json({ access_token: "actor", refresh_token: "actor-refresh",
      user: { id: memberId, email: member, app_metadata: appMetadata } });
    if (url.pathname.endsWith("/user") && (options.method || "GET") === "GET")
      return Response.json({ id: memberId, email: member, app_metadata: appMetadata });
    if (url.pathname.endsWith("/user") && options.method === "PUT") {
      if (typeof body.password === "string") password = body.password;
      return Response.json({ id: memberId, email: member });
    }
    if (url.pathname.includes("/admin/users/") && options.method === "PUT") {
      if (typeof body.password === "string") password = body.password;
      if (body.app_metadata) appMetadata = { ...appMetadata, ...body.app_metadata };
      return Response.json({ id: memberId, email: member });
    }
    if (url.pathname.endsWith("/fp_account_read"))
      return Response.json({ nickname: "Alice", uid: "1234567890", snapshot: null, revision: 1 });
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
  const cookieFrom = (response, name) =>
    response.headers.getSetCookie().find((value) => value.startsWith(`${name}=`))?.split(";")[0] || "";

  assert.equal((await handleAccountWithInvites(post("otp", { email: member }), feature, "otp", fetcher)).status, 202);
  assert.equal(mails, 1);
  const verified = await handleAccountWithInvites(post("verify", { email: member, code: "123456" }), feature, "verify", fetcher);
  assert.equal(verified.status, 200);
  const access = cookieFrom(verified, "__Host-fp-access");
  const setup = cookieFrom(verified, "__Host-fp-setup");
  assert.ok(access);
  assert.ok(setup, "verification issues a setup authorization");
  const session = await handleAccountWithInvites(new Request(`${url}/api/account/session`, { headers: { Cookie: `${access}; ${setup}` } }),
    feature, "session", fetcher);
  assert.equal((await session.json()).passwordSetup, true);
  const expiredClock = Date.now;
  Date.now = () => expiredClock() + 601000;
  const expired = await handleAccountWithInvites(post("password-set", { password: "12345678" }, `${access}; ${setup}`),
    feature, "password-set", fetcher);
  Date.now = expiredClock;
  assert.equal(expired.status, 403);
  assert.deepEqual(await expired.json(), { error: "reauthentication_required" });
  const weak = await handleAccountWithInvites(post("password-set", { password: "1234567" }, `${access}; ${setup}`),
    feature, "password-set", fetcher);
  assert.equal(weak.status, 400);
  assert.deepEqual(await weak.json(), { error: "weak_password" });
  const set = await handleAccountWithInvites(post("password-set", { password: "12345678" }, `${access}; ${setup}`),
    feature, "password-set", fetcher);
  assert.equal(set.status, 200);
  assert.equal(password, "12345678");
  assert.equal(mails, 1, "setting the first password does not send another email");
  const ready = await handleAccountWithInvites(new Request(`${url}/api/account/session`, { headers: { Cookie: access } }),
    feature, "session", fetcher);
  assert.equal((await ready.json()).hasPassword, true);
  const replay = await handleAccountWithInvites(post("password-set", { password: "another eight chars" }, `${access}; ${setup}`),
    feature, "password-set", fetcher);
  assert.equal([400, 403].includes(replay.status), true);
  assert.equal(password, "12345678");
});

test("Google verification never receives a password setup authorization", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  const appMetadata = { provider: "google", food_passport_registration: "complete" };
  const fetcher = async (target, options = {}) => {
    const url = new URL(target);
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/admin/generate_link"))
      return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink" });
    if (url.host === "api.resend.com") return Response.json({ id: "mail" });
    if (url.pathname.endsWith("/verify")) return Response.json({ access_token: "actor", refresh_token: "actor-refresh",
      user: { id: memberId, email: member, app_metadata: appMetadata, identities: [{ provider: "google" }] } });
    if (url.pathname.includes("/admin/users/") && options.method === "PUT")
      return Response.json({ id: memberId, email: member });
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
  const verified = await handleAccountWithInvites(post("verify", { email: member, code: "123456" }), feature, "verify", fetcher);
  assert.equal(verified.status, 200);
  assert.equal(verified.headers.getSetCookie().some((value) => value.startsWith("__Host-fp-setup=")), false);
});

test("one password setup grant cannot be consumed twice concurrently", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  let appMetadata = { food_passport_registration: "legacy" };
  let consumedSetup = false, passwordWrites = 0;
  const fetcher = async (target, options = {}) => {
    const url = new URL(target);
    const body = options.body ? JSON.parse(options.body) : null;
    if (url.pathname.endsWith("fp_account_take_limit")) {
      const keys = body?.p_keys || [];
      const setup = keys.find((key) => key.startsWith("setup_consume:"));
      if (!setup) return Response.json(true);
      if (consumedSetup) return Response.json(false);
      consumedSetup = true;
      return Response.json(true);
    }
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/admin/generate_link"))
      return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink" });
    if (url.host === "api.resend.com") return Response.json({ id: "mail" });
    if (url.pathname.endsWith("/verify")) return Response.json({ access_token: "actor", refresh_token: "actor-refresh",
      user: { id: memberId, email: member, app_metadata: appMetadata } });
    if (url.pathname.endsWith("/user") && (options.method || "GET") === "GET")
      return Response.json({ id: memberId, email: member, app_metadata: appMetadata });
    if (url.pathname.endsWith("/user") && options.method === "PUT") {
      passwordWrites++;
      return Response.json({ id: memberId, email: member });
    }
    if (url.pathname.includes("/admin/users/") && options.method === "PUT") {
      if (body?.password) passwordWrites++;
      if (body?.app_metadata) appMetadata = { ...appMetadata, ...body.app_metadata };
      return Response.json({ id: memberId, email: member });
    }
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
  const verified = await handleAccountWithInvites(post("verify", { email: member, code: "123456" }), feature, "verify", fetcher);
  const access = verified.headers.getSetCookie().find((value) => value.startsWith("__Host-fp-access="))?.split(";")[0];
  const setup = verified.headers.getSetCookie().find((value) => value.startsWith("__Host-fp-setup="))?.split(";")[0];
  const request = () => handleAccountWithInvites(post("password-set", { password: "12345678" }, `${access}; ${setup}`),
    feature, "password-set", fetcher);
  const results = await Promise.all([request(), request()]);
  assert.deepEqual(results.map((response) => response.status).sort(), [200, 403]);
  assert.equal(passwordWrites, 1);
});

test("password reset revokes existing sessions and clears cookies", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  const calls = [];
  let resetConsumed = 0;
  const fetcher = async (target, options) => {
    const url = new URL(target);
    const body = options.body && JSON.parse(options.body);
    calls.push({ path: url.pathname, search: url.search, method: options.method });
    if (url.pathname.endsWith("/user") && options.method === "GET")
      return Response.json({ id: memberId, email: member, app_metadata: { food_passport_password_set: true } });
    if (url.pathname.endsWith("fp_account_take_limit")) {
      if (body?.p_keys?.some((key) => key.startsWith("reset_consume:"))) {
        resetConsumed++;
        return Response.json(resetConsumed <= 1);
      }
      return Response.json(true);
    }
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/verify"))
      return Response.json({ access_token: "reset-access", refresh_token: "reset-refresh",
        user: { id: memberId, email: member, app_metadata: { food_passport_password_set: true } } });
    if (url.pathname.includes("/admin/users/") && options.method === "PUT")
      return Response.json({ id: memberId, email: member });
    if (url.pathname.endsWith("/user") && options.method === "PUT")
      return Response.json({ id: memberId, email: member });
    if (url.pathname.endsWith("/logout") && url.search.includes("scope=others"))
      return new Response(null, { status: 204 });
    if (url.pathname.endsWith("/logout") && url.search.includes("global"))
      return new Response(null, { status: 204 });
    throw new Error("unexpected upstream");
  };
  const verified = await handleAccountWithInvites(post("reset-verify", { email: member, code: "123456" }), feature, "reset-verify", fetcher);
  assert.equal(verified.status, 200);
  const resetCookie = verified.headers.getSetCookie().find((value) => value.startsWith("__Host-fp-reset="))?.split(";")[0];
  assert.ok(resetCookie);
  const response = await handleAccountWithInvites(post("password-set", { password: "new correct horse battery",
    reset: true }, `__Host-fp-access=reset-access; ${resetCookie}`), feature, "password-set", fetcher);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { passwordSet: true, signedOut: true });
  assert.ok(calls.some((call) => call.path.endsWith("/logout") && call.search.includes("scope=others")));
  assert.ok(calls.some((call) => call.path.endsWith("/logout") && call.search.includes("global")));
  for (const cookie of response.headers.getSetCookie()) assert.match(cookie, /Max-Age=0/);
  const replay = await handleAccountWithInvites(post("password-set", { password: "another correct horse battery",
    reset: true }, `__Host-fp-access=reset-access; ${resetCookie}`), feature, "password-set", fetcher);
  assert.equal(replay.status, 403);
  assert.deepEqual(await replay.json(), { error: "reauthentication_required" });
});

test("user-editable metadata cannot mark registration complete or bypass password setup", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  let appMetadata = { food_passport_registration: "pending" };
  const fetcher = async (target, options = {}) => {
    const url = new URL(target);
    const body = options.body && JSON.parse(options.body);
    if (url.pathname.includes("/admin/users/") && options.method === "PUT") {
      appMetadata = { ...appMetadata, ...body.app_metadata };
      return Response.json({ id: memberId, email: member, app_metadata: appMetadata });
    }
    if (url.pathname.endsWith("/user")) return Response.json({ id: memberId, email: member,
      user_metadata: { food_passport_registration: "complete", food_passport_password_set: true },
      app_metadata: appMetadata });
    if (url.pathname.endsWith("/fp_account_read")) return Response.json({ nickname: null, uid: "1234567890", snapshot: null, revision: 0 });
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
  const session = await handleAccountWithInvites(new Request(`${url}/api/account/session`, { headers: {
    Cookie: "__Host-fp-access=actor" } }), feature, "session", fetcher);
  const body = await session.json();
  assert.equal(body.registration, "pending");
  assert.equal(body.hasPassword, false);
});

test("password, deletion and registration challenges cannot be used across purposes", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  const fetcher = async (target, options) => {
    const url = new URL(target);
    if (url.pathname.endsWith("/user") && options.method === "GET")
      return Response.json({ id: memberId, email: member, app_metadata: { food_passport_registration: "legacy" } });
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/admin/generate_link"))
      return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink" });
    if (url.host === "api.resend.com") return Response.json({ id: "mail" });
    if (url.pathname.endsWith("/user") && options.method === "PUT") return Response.json({ id: memberId, email: member });
    throw new Error("unexpected upstream");
  };
  const passwordCode = await handleAccountWithInvites(post("password-code", {}, "__Host-fp-access=actor"), feature, "password-code", fetcher);
  const passwordCookie = passwordCode.headers.getSetCookie().find((value) => value.startsWith("__Host-fp-password="))?.split(";")[0];
  assert.ok(passwordCookie);
  const deleteWithPassword = await handleAccountWithInvites(post("delete", { code: "123456" },
    `__Host-fp-access=actor; ${passwordCookie}`), feature, "delete", fetcher);
  assert.equal(deleteWithPassword.status, 400);

  const deleteCode = await handleAccountWithInvites(post("delete-code", { locale: "en-US" }, "__Host-fp-access=actor"),
    feature, "delete-code", fetcher);
  const deleteCookie = deleteCode.headers.getSetCookie().find((value) => value.startsWith("__Host-fp-delete="))?.split(";")[0];
  assert.ok(deleteCookie);
  const passwordWithDelete = await handleAccountWithInvites(post("password-set", { password: "new correct horse battery",
    code: "123456" }, `__Host-fp-access=actor; ${deleteCookie}`), feature, "password-set", fetcher);
  assert.equal(passwordWithDelete.status, 403);
  assert.deepEqual(await passwordWithDelete.json(), { error: "reauthentication_required" });
});

test("pending registration resumes through email-code login without creating a new identity", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  const calls = [];
  const fetcher = async (target, options) => {
    const url = new URL(target);
    const body = options.body && JSON.parse(options.body);
    calls.push({ path: url.pathname, body });
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (url.pathname.endsWith("/admin/generate_link")) {
      assert.equal(body.type, "magiclink");
      return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink" });
    }
    if (url.host === "api.resend.com") return Response.json({ id: "mail" });
    if (url.pathname.endsWith("/verify")) return Response.json({ access_token: "a", refresh_token: "r",
      user: { id: memberId, email: member, app_metadata: { food_passport_registration: "pending" } } });
    if (url.pathname.includes("/admin/users/") && options.method === "PUT")
      return Response.json({ id: memberId, email: member });
    if (url.pathname.endsWith("/user")) return Response.json({ id: memberId, email: member,
      app_metadata: { food_passport_registration: "pending" } });
    if (url.pathname.endsWith("/fp_account_read")) return Response.json({ nickname: null, uid: "1234567890", snapshot: null, revision: 0 });
    throw new Error("unexpected upstream");
  };
  const sent = await handleAccountWithInvites(post("otp", { email: member }), feature, "otp", fetcher);
  assert.equal(sent.status, 202);
  const verified = await handleAccountWithInvites(post("verify", { email: member, code: "123456" }), feature, "verify", fetcher);
  assert.equal(verified.status, 200);
  const session = await handleAccountWithInvites(new Request(`${url}/api/account/session`, { headers: {
    Cookie: "__Host-fp-access=actor" } }), feature, "session", fetcher);
  assert.equal((await session.json()).registration, "pending");
  assert.equal(calls.filter((call) => call.path.endsWith("/admin/generate_link")).length, 1);
});

test("clients cannot advance registration state or complete it without a server-set password", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  const calls = [];
  const fetcher = async (target, options) => {
    const url = new URL(target);
    calls.push({ path: url.pathname, method: options.method });
    if (url.pathname.endsWith("/user")) return Response.json({ id: memberId, email: member,
      app_metadata: { food_passport_registration: "pending" } });
    if (url.pathname.endsWith("/fp_account_nickname")) return Response.json("Alice");
    if (url.pathname.endsWith("/fp_account_read")) return Response.json({ nickname: "Alice", uid: "1234567890", snapshot: null, revision: 1 });
    throw new Error("unexpected upstream");
  };
  const step = await handleAccountWithInvites(post("registration-step", { step: "complete" }, "__Host-fp-access=actor"),
    feature, "registration-step", fetcher);
  assert.equal(step.status, 405);
  const nickname = await handleAccountWithInvites(post("nickname", { nickname: "Alice" }, "__Host-fp-access=actor"),
    feature, "nickname", fetcher);
  assert.equal(nickname.status, 403);
  assert.deepEqual(await nickname.json(), { error: "registration_incomplete" });
  assert.equal(calls.filter((call) => call.path.includes("/admin/users/")).length, 0);
});

test("password metadata and global logout failures are not reported as success", async () => {
  const feature = { ...env, ACCOUNT_PASSWORD_ENABLED: "true" };
  const base = async (target, options, failStage) => {
    const url = new URL(target);
    if (url.pathname.endsWith("/user") && options.method === "GET")
      return Response.json({ id: memberId, email: member, app_metadata: { food_passport_password_set: true } });
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/verify")) return Response.json({ access_token: "a", refresh_token: "r",
      user: { id: memberId, email: member, app_metadata: { food_passport_password_set: true } } });
    if (url.pathname.endsWith("/user") && options.method === "PUT") return Response.json({ id: memberId, email: member });
    if (url.pathname.includes("/admin/users/") && options.method === "PUT")
      return failStage === "metadata" ? Response.json({ error: "fail" }, { status: 500 }) :
        Response.json({ id: memberId, email: member });
    if (url.pathname.endsWith("/logout") && url.search.includes("scope=global"))
      return failStage === "logout" ? Response.json({ error: "fail" }, { status: 500 }) : new Response(null, { status: 204 });
    if (url.pathname.endsWith("/logout") && url.search.includes("scope=others")) return new Response(null, { status: 204 });
    throw new Error("unexpected upstream");
  };
  const metadataFailure = await handleAccountWithInvites(post("password-set", { password: "new correct horse battery",
    currentPassword: "old correct horse battery" }, "__Host-fp-access=actor"), feature, "password-set",
    (target, options) => base(target, options, "metadata"));
  assert.equal(metadataFailure.status, 503);

  const verified = await handleAccountWithInvites(post("reset-verify", { email: member, code: "123456" }), feature, "reset-verify",
    (target, options) => base(target, options, "logout"));
  const resetCookie = verified.headers.getSetCookie().find((value) => value.startsWith("__Host-fp-reset="))?.split(";")[0];
  const logoutFailure = await handleAccountWithInvites(post("password-set", { password: "new correct horse battery",
    reset: true }, `__Host-fp-access=a; ${resetCookie}`), feature, "password-set",
    (target, options) => base(target, options, "logout"));
  assert.equal(logoutFailure.status, 503);
});

test("invited but unregistered email stays generic when password registration is enabled", async () => {
  const fetcher = async (target) => {
    const url = new URL(target);
    if (url.pathname.endsWith("fp_account_take_limit")) return Response.json(true);
    if (url.pathname.endsWith("/admin/users")) return Response.json({ users: [] });
    throw new Error(`unexpected upstream ${url.pathname}`);
  };
  const response = await handleAccountWithInvites(post("otp", { email: member }),
    { ...env, ACCOUNT_PASSWORD_ENABLED: "true" }, "otp", fetcher);
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { accepted: true, retryAfter: 60 });
});

test("unauthenticated guests cannot read or write private account data, reviews, or account settings", async () => {
  let calls = 0;
  const fetcher = async () => { calls++; throw new Error("unexpected upstream"); };
  const feature = { ...env, ALPHA_REVIEW_DB_ENABLED: "true", ACCOUNT_PASSWORD_ENABLED: "true" };
  const actions = [
    ["GET", "state"], ["GET", "session"],
    ["POST", "state", { expectedRevision: 0, snapshot: createUserState() }],
    ["POST", "nickname", { nickname: "Guest" }], ["POST", "locale", { locale: "en-US" }],
    ["POST", "review", { requestId: "req-1", kind: "feedback", message: "guest message" }],
    ["POST", "delete-code", { locale: "en-US" }], ["POST", "delete", { code: "123456" }],
    ["POST", "password-set", { password: "12345678" }], ["POST", "password-code", {}]
  ];
  for (const [method, action, body] of actions) {
    const request = method === "GET" ? new Request(`${url}/api/account/${action}`) : post(action, body || {});
    const response = await handleAccountWithInvites(request, feature, action, fetcher);
    if (action === "session" && method === "GET") {
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { authenticated: false });
    } else {
      assert.equal(response.status, 401, `${method} ${action}`);
      assert.deepEqual(await response.json(), { error: "authentication_required" }, `${method} ${action}`);
    }
  }
  const logout = await handleAccountWithInvites(post("logout", {}), feature, "logout", fetcher);
  assert.equal(logout.status, 200);
  assert.deepEqual(await logout.json(), { signedOut: true, sessionRevoked: false });
  assert.equal(calls, 0);
});

test("protected account writes use the authenticated JWT, reject photos in projection, and delete only the verified actor", async () => {
  const calls = [];
  const fetcher = async (target, options) => {
    const path = new URL(target).pathname;
    const input = options.body && JSON.parse(options.body);
    calls.push([path, options.method, options.headers, input]);
    if (path.endsWith("/user")) return Response.json({ id: memberId, email: member });
    if (path.endsWith("/fp_account_write")) return Response.json({ conflict: false, revision: 2 });
    if (path.endsWith("/fp_account_take_limit")) return Response.json(true);
    if (path.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (path.endsWith("/verify")) return Response.json({ access_token: "fresh", refresh_token: "next", user: { id: memberId } });
    if (path.endsWith("/admin/generate_link")) return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink" });
    if (new URL(target).host === "api.resend.com") return Response.json({ id: "mail" });
    if (path.includes("/admin/users/")) return Response.json({});
    throw new Error("unexpected upstream");
  };
  const snapshot = { ...stamped("first"), visits: [{ id: "v1", restaurantId: "venue", photoData: "data:image/png;base64,AA" }] };
  const cookie = "__Host-fp-access=actor-token";
  const saved = await handleAccountWithInvites(post("state", { expectedRevision: 1, snapshot, user_id: "someone else" }, cookie), env, "state", fetcher);
  assert.equal(saved.status, 200);
  const [, , headers, body] = calls.find(([path]) => path.endsWith("fp_account_write"));
  assert.equal(headers.Authorization, "Bearer actor-token");
  assert.ok(!("photoData" in body.p_snapshot.visits[0]));
  assert.ok(!("user_id" in body));
  assert.equal((await handleAccountWithInvites(post("state", { expectedRevision: 1, snapshot }), env, "state", fetcher)).status, 401);
  // A normal login OTP has no signed deletion challenge and never reaches Auth verify.
  const verifyCount = calls.filter(([path]) => path.endsWith("/verify")).length;
  assert.equal((await handleAccountWithInvites(post("delete", { code: "123456", user_id: "someone else" }, cookie), env, "delete", fetcher)).status, 400);
  assert.equal(calls.filter(([path]) => path.endsWith("/verify")).length, verifyCount);
  const challenge = await handleAccountWithInvites(post("delete-code", { locale: "en-US" }, cookie), env, "delete-code", fetcher);
  assert.equal(challenge.status, 202);
  const deleteCookie = challenge.headers.getSetCookie().find((value) => value.startsWith("__Host-fp-delete="))?.split(";")[0];
  assert.ok(deleteCookie);
  assert.equal((await handleAccountWithInvites(post("delete", { code: "654321" }, `${cookie}; ${deleteCookie}`), env, "delete", fetcher)).status, 400);
  assert.equal((await handleAccountWithInvites(post("delete", { code: "123456", user_id: "someone else" }, `${cookie}; ${deleteCookie}`), env, "delete", fetcher)).status, 200);
  assert.equal(calls.find(([path]) => path.includes("/admin/users/"))[0], `/auth/v1/admin/users/${memberId}`);
});

test("verified account saves locale, deletion requests its language, and unsupported values use English", async () => {
  const calls = [];
  const fetcher = async (target, options) => {
    const path = new URL(target).pathname;
    const body = options.body && JSON.parse(options.body);
    calls.push({ path, method: options.method, body, headers: options.headers });
    if (path.endsWith("/user")) return Response.json({ id: memberId, email: member,
      user_metadata: { email_locale: "zh-CN" } });
    if (path.endsWith("/fp_account_take_limit")) return Response.json(true);
    if (path.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (path.endsWith("/admin/generate_link")) return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink" });
    if (new URL(target).host === "api.resend.com") return Response.json({ id: "mail" });
    throw new Error("unexpected upstream");
  };
  const cookie = "__Host-fp-access=actor-token";
  const update = await handleAccountWithInvites(post("locale", { locale: "ja-JP" }, cookie), env, "locale", fetcher);
  assert.deepEqual(await update.json(), { emailLocale: "ja-JP" });
  assert.equal(calls.find((call) => call.method === "PUT").headers.Authorization, "Bearer actor-token");
  assert.deepEqual(calls.find((call) => call.method === "PUT").body, { data: { email_locale: "ja-JP" } });
  const deletion = await handleAccountWithInvites(post("delete-code", { locale: "fr-FR" }, cookie), env, "delete-code", fetcher);
  assert.equal(deletion.status, 202);
  assert.deepEqual(calls.filter((call) => call.method === "PUT").at(-1).body, { data: { email_locale: "en-US" } });
  assert.deepEqual(calls.find((call) => call.path.endsWith("/admin/generate_link")).body,
    { type: "magiclink", email: member, data: { email_locale: "en-US" } });
  assert.match(calls.find((call) => call.path === "/emails").body.subject, /Account deletion code/);
});

test("deletion challenge cannot authorize another account or a later login code", async () => {
  let verified = 0;
  const otherId = "bbbb0000-0000-0000-0000-000000000002";
  const second = { ...env, ACCOUNT_PILOT_EMAILS: `${member},bob@example.invalid` };
  const fetcher = async (target, options) => {
    const path = new URL(target).pathname;
    if (path.endsWith("/user")) return Response.json(options.headers.Authorization === "Bearer bob-token" ?
      { id: otherId, email: "bob@example.invalid" } : { id: memberId, email: member });
    if (path.endsWith("/fp_account_take_limit")) return Response.json(true);
    if (path.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (path.endsWith("/admin/generate_link")) return Response.json({ email: member, email_otp: "123456", verification_type: "magiclink" });
    if (new URL(target).host === "api.resend.com") return Response.json({ id: "mail" });
    if (path.endsWith("/verify")) { verified++; return Response.json({ access_token: "fresh", refresh_token: "next", user: { id: memberId } }); }
    throw new Error("unexpected upstream");
  };
  const requested = await handleAccountWithInvites(post("delete-code", { locale: "zh-CN" }, "__Host-fp-access=alice-token"), second, "delete-code", fetcher);
  const challenge = requested.headers.getSetCookie().find((value) => value.startsWith("__Host-fp-delete="))?.split(";")[0];
  assert.ok(challenge);
  const wrongOwner = await handleAccountWithInvites(post("delete", { code: "123456" }, `__Host-fp-access=bob-token; ${challenge}`), second, "delete", fetcher);
  assert.equal(wrongOwner.status, 400);
  const wrongCode = await handleAccountWithInvites(post("delete", { code: "654321" }, `__Host-fp-access=alice-token; ${challenge}`), second, "delete", fetcher);
  assert.equal(wrongCode.status, 400);
  assert.equal(verified, 0);
});

test("simultaneous OTP requests keep each request's locale separate at the Pages boundary", async () => {
  const sent = [];
  const two = { ...env, ACCOUNT_PILOT_EMAILS: `${member},bob@example.invalid` };
  const fetcher = async (target, options) => {
    const path = new URL(target).pathname;
    if (path.endsWith("/fp_account_take_limit")) return Response.json(true);
    if (path.endsWith("/admin/users")) return Response.json({ users: [
      { id: memberId, email: member }, { id: "bbbb0000-0000-0000-0000-000000000002", email: "bob@example.invalid" }
    ] });
    if (path.endsWith("/admin/generate_link")) { const input = JSON.parse(options.body); sent.push(input);
      return Response.json({ email: input.email, email_otp: "123456", verification_type: "magiclink" }); }
    if (new URL(target).host === "api.resend.com") return Response.json({ id: "mail" });
    throw new Error("unexpected upstream");
  };
  const responses = await Promise.all([
    handleAccountWithInvites(post("otp", { email: member, locale: "zh-CN" }), two, "otp", fetcher),
    handleAccountWithInvites(post("otp", { email: "bob@example.invalid", locale: "ja-JP" }), two, "otp", fetcher)
  ]);
  assert.deepEqual(responses.map((response) => response.status), [202, 202]);
  assert.deepEqual(Object.fromEntries(sent.map(({ email, data }) => [email, data.email_locale])),
    { [member]: "zh-CN", "bob@example.invalid": "ja-JP" });
});

test("gateway refuses mismatched provider OTPs and never sends for non-invited mail", async () => {
  const calls = [];
  const fetcher = async (target, options) => {
    const path = new URL(target).pathname;
    calls.push(path);
    if (path.endsWith("/fp_account_take_limit")) return Response.json(true);
    if (path.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (path.endsWith("/admin/generate_link")) return Response.json({
      email: "other@example.invalid", email_otp: "123456", verification_type: "magiclink"
    });
    throw new Error("mail must not be sent");
  };
  const outsider = await handleAccountWithInvites(post("otp", { email: "outsider@example.invalid", locale: "ja-JP" }),
    env, "otp", fetcher);
  assert.equal(outsider.status, 202);
  assert.equal(calls.includes("/auth/v1/admin/generate_link"), false);
  const mismatched = await handleAccountWithInvites(post("otp", { email: member, locale: "ja-JP" }), env, "otp", fetcher);
  assert.equal(mismatched.status, 503);
  assert.equal(calls.includes("/emails"), false);
  assert.equal(calls.includes("/auth/v1/otp"), false);
});

test("Pages enforces its own 20 per hour mail budget before Resend", async () => {
  let generated = 0;
  const fetcher = async (target, options) => {
    const path = new URL(target).pathname;
    if (path.endsWith("/fp_account_take_limit")) {
      const input = JSON.parse(options.body);
      if (input.p_minutes === 60 && input.p_limit === 20) return Response.json(false);
      return Response.json(true);
    }
    if (path.endsWith("/admin/generate_link") || new URL(target).host === "api.resend.com") generated++;
    throw new Error("hourly mail budget must block provider calls");
  };
  const response = await handleAccountWithInvites(post("otp", { email: member, locale: "en-US" }), env, "otp", fetcher);
  assert.equal(response.status, 202);
  assert.equal(generated, 0);
});

test("new account stores return normalized dietary preferences", async () => {
  const localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const store = createUserStore({ indexedDB: null, localStorage, namespace: "food-passport-account-user-1" });
  const state = await store.getState();
  assert.deepEqual(state.settings.dietaryPreferences, { halal: false, vegetarian: false });
});

test("deferred guest merge creates an account store instead of reusing the guest store", () => {
  const guest = { namespace: undefined };
  const account = { namespace: "food-passport-account-user-1" };
  let options;
  const created = accountStoreFor(guest, guest, { id: "user-1" }, (value) => { options = value; return account; });
  assert.equal(created, account);
  assert.deepEqual(options, { namespace: "food-passport-account-user-1" });
  assert.equal(accountStoreFor(account, guest, { id: "user-1" }, () => {
    throw new Error("must reuse the current account store");
  }), account);
  const otherAccount = { namespace: "food-passport-account-user-2" };
  assert.equal(accountStoreFor(otherAccount, guest, { id: "user-1" }, () => account), account);
});

test("logout revokes the local session and clears all account cookies", async () => {
  const calls = [];
  const fetcher = async (target, options) => {
    const path = new URL(target).pathname;
    calls.push({ path, options });
    if (path.endsWith("/auth/v1/user")) return Response.json({ id: memberId, email: member });
    if (path.endsWith("/auth/v1/logout")) return Response.json({});
    throw new Error("unexpected upstream");
  };
  const response = await handleAccountWithInvites(post("logout", {}, "__Host-fp-access=access-token"), env, "logout", fetcher);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { signedOut: true, sessionRevoked: true });
  assert.equal(calls.find((call) => call.path.endsWith("/auth/v1/logout")).options.headers.Authorization,
    "Bearer access-token");
  const cookies = response.headers.getSetCookie();
  for (const name of ["__Host-fp-access", "__Host-fp-refresh", "__Host-fp-delete",
    "__Host-fp-password", "__Host-fp-setup", "__Host-fp-reset"]) {
    assert.ok(cookies.some((cookie) => cookie.startsWith(`${name}=`) && /Max-Age=0/.test(cookie)));
  }
});

test("session restores from a refresh token and rotates both cookies", async () => {
  const calls = [];
  const fetcher = async (target, options) => {
    const path = new URL(target).pathname;
    calls.push({ path, options });
    if (path.endsWith("/auth/v1/token")) {
      assert.deepEqual(JSON.parse(options.body), { refresh_token: "refresh-token" });
      return Response.json({ access_token: "new-access", refresh_token: "new-refresh", expires_in: 900 });
    }
    if (path.endsWith("/auth/v1/user")) return Response.json({
      id: memberId, email: member, user_metadata: { email_locale: "ja-JP" }
    });
    if (path.endsWith("/fp_account_read")) return Response.json({ revision: 0, snapshot: null, nickname: "Test" });
    throw new Error("unexpected upstream");
  };
  const request = new Request(`${url}/api/account/session`, {
    headers: { Cookie: "__Host-fp-refresh=refresh-token" }
  });
  const response = await handleAccountWithInvites(request, env, "session", fetcher);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    authenticated: true, id: memberId, email: member, nickname: "Test", uid: null,
    emailLocale: "ja-JP", registration: "legacy", hasPassword: false, google: false, passwordRequired: false,
    passwordSetup: false
  });
  const cookies = response.headers.getSetCookie();
  assert.ok(cookies.some((cookie) => cookie.startsWith("__Host-fp-access=new-access")));
  assert.ok(cookies.some((cookie) => cookie.startsWith("__Host-fp-refresh=new-refresh")));
  assert.equal(calls.find((call) => call.path.endsWith("/auth/v1/user")).options.headers.Authorization,
    "Bearer new-access");
});

test("upstream calls use redirect manual and never follow redirects", async () => {
  const seen = [];
  const fetcher = async (target, options) => {
    seen.push(options.redirect);
    const path = new URL(target).pathname;
    if (path.endsWith("/fp_account_take_limit")) return Response.json(true);
    if (path.endsWith("/admin/users")) return Response.json({ users: [{ id: memberId, email: member }] });
    if (path.endsWith("/admin/generate_link")) return Response.json({
      email: member, email_otp: "123456", verification_type: "magiclink"
    });
    if (new URL(target).host === "api.resend.com") return Response.json({ id: "mail" });
    throw new Error("unexpected upstream");
  };
  const accepted = await handleAccountWithInvites(post("otp", { email: member, locale: "en-US" }), env, "otp", fetcher);
  assert.equal(accepted.status, 202);
  assert.ok(seen.length > 0);
  assert.ok(seen.every((mode) => mode === "manual"));

  const redirected = await handleAccountWithInvites(post("otp", { email: member, locale: "en-US" }), env, "otp",
    async () => new Response(null, { status: 302, headers: { Location: "https://example.invalid/" } }));
  assert.equal(redirected.status, 503);
});

test("failure diagnostics record stage and exception type without identifiers", async () => {
  const original = console.error;
  const lines = [];
  console.error = (line) => lines.push(String(line));
  try {
    const response = await handleAccountWithInvites(post("otp", { email: member, locale: "en-US" }), env, "otp",
      async () => { throw new TypeError("fetch failed for " + member); });
    assert.equal(response.status, 503);
  } finally {
    console.error = original;
  }
  const entry = JSON.parse(lines.at(-1));
  assert.deepEqual(Object.keys(entry).sort(),
    ["category", "event", "exception", "stage", "upstreamStatus"]);
  assert.equal(entry.event, "account_failure");
  assert.equal(entry.stage, "rate_limit_ip");
  assert.equal(entry.category, "transport");
  assert.equal(entry.exception, "TypeError");
  assert.equal(entry.upstreamStatus, 0);
  const joined = lines.join(" ");
  assert.equal(joined.includes(member), false);
  assert.equal(joined.includes("192.0.2.8"), false);
  assert.equal(joined.includes("123456"), false);
});
test("effective guest data ignores blank passports, defaults and starter journey awards", () => {
  const base = createUserState();
  assert.equal(hasGuestData(base), false);
  assert.equal(hasGuestData({ ...base, passport: { id: "p", claimedAt: "2026-01-01", activeVolumeId: null, starterContinentId: null },
    volumes: [{ id: "v", number: 1, continentId: "asia", themeId: "asia", pageCount: 1, pageIds: ["v-page"], activePage: 0 }],
    awards: [{ id: "journey:begins", type: "journey", subjectId: "journey-begins", status: "pending" }] }), false);
  assert.equal(hasGuestData({ ...base, settings: { reminders: true, dietaryPreferences: { halal: true, vegetarian: false } } }), false);
  assert.equal(hasGuestData({ ...base, visits: [{ id: "visit", restaurantId: "jp-1" }] }), true);
  assert.equal(hasGuestData({ ...base, favorites: [{ restaurantId: "jp-1" }] }), true);
  assert.equal(hasGuestData({ ...base, placements: [{ id: "p", awardId: "award" }] }), true);
});

test("cloud tombstones count as account data", () => {
  const base = accountSnapshot(createUserState());
  assert.equal(hasAccountData(base), false);
  assert.equal(hasAccountData({ ...base, visitTombstones: ["visit-1"] }), true);
  assert.equal(hasAccountData({ ...base, favoriteTombstones: ["jp-1"] }), true);
  assert.equal(hasAccountData({ ...base, awards: [{ id: "journey:begins", type: "journey",
    subjectId: "journey-begins", status: "pending" }] }), false);
});
test("five automatic merge plans follow the cloud/guest data rules", () => {
  const empty = createUserState();
  const guestVisit = { ...empty, visits: [{ id: "v1", restaurantId: "r1", visitedOn: "2026-01-01" }] };
  const cloudVisit = accountSnapshot({ ...empty, visits: [{ id: "v2", restaurantId: "r2", visitedOn: "2026-01-02" }] });
  const sameCloud = accountSnapshot(guestVisit);
  assert.equal(accountMergePlan(empty, accountSnapshot(empty)), "cloud");
  assert.equal(accountMergePlan(empty, cloudVisit), "cloud");
  assert.equal(accountMergePlan(guestVisit, accountSnapshot(empty)), "migrate");
  assert.equal(accountMergePlan(guestVisit, sameCloud), "dedupe");
  assert.equal(accountMergePlan(guestVisit, cloudVisit), "choose");
});
test("local replacement cannot revive tombstoned visits or overwrite a special award", () => {
  const base = accountSnapshot(createUserState());
  const remote = {
    ...base,
    visitTombstones: ["visit-deleted"],
    awards: [{ id: "journey:begins", type: "journey", subjectId: "journey-begins",
      status: "pending", titleKey: "journeyBegins", awardedAt: "2026-01-01T00:00:00Z" }]
  };
  const guest = {
    ...base,
    visits: [{ id: "visit-deleted", restaurantId: "jp-1", visitedOn: "2026-01-01" }],
    awards: [{ id: "journey:begins", type: "journey", subjectId: "journey-begins",
      status: "placed", titleKey: "guest", awardedAt: "2026-01-02T00:00:00Z" }]
  };
  const replacement = replaceAccountWithGuest(remote, guest);
  assert.equal(replacement.visits.some((visit) => visit.id === "visit-deleted"), false);
  assert.equal(replacement.visitTombstones.includes("visit-deleted"), true);
  assert.equal(replacement.awards.find((award) => award.id === "journey:begins").titleKey, "journeyBegins");
});

test("a rejected cloud snapshot keeps the authenticated session", async () => {
  const fetcher = async (target) => {
    const path = new URL(target).pathname;
    if (path.endsWith("/user")) return Response.json({ id: memberId, email: member,
      app_metadata: { food_passport_registration: "complete" } });
    if (path.endsWith("/fp_account_read")) return Response.json({ nickname: "Alice", uid: "1234567890", snapshot: null, revision: 0 });
    if (path.endsWith("/fp_account_write")) return Response.json({ code: "22023", message: "invalid visit tombstone" }, { status: 400 });
    throw new Error(`unexpected upstream ${path}`);
  };
  const state = await handleAccount(post("state", { expectedRevision: 0, snapshot: createUserState() },
    "__Host-fp-access=actor"), env, "state", fetcher);
  assert.equal(state.status, 400);
  assert.deepEqual(await state.json(), { error: "invalid_snapshot" });

  const session = await handleAccount(new Request(`${url}/api/account/session`, {
    headers: { Cookie: "__Host-fp-access=actor" } }), env, "session", fetcher);
  assert.equal(session.status, 200);
  assert.equal((await session.json()).authenticated, true);
});
test("geographic region awards keep continentId through account snapshots", () => {
  const state = createUserState();
  state.awards = [{ id: "geo-region:andes", type: "geographic-region", subjectId: "andes",
    continentId: "south-america", title: "Andes", status: "pending", awardedAt: "2026-12-12T00:00:00Z" }];
  const snapshot = accountSnapshot(state);
  assert.equal(snapshot.awards[0].continentId, "south-america");
  assert.equal(snapshot.awards[0].type, "geographic-region");
});

test("invite lookup failures deny OTP and registration without opening signups", async () => {
  let generate = 0;
  const fetcher = async (target) => {
    const path = new URL(target).pathname;
    if (path.endsWith("fp_account_take_limit")) return Response.json(true);
    if (path.endsWith("fp_account_invite_check")) return Response.json({ error: "unavailable" }, { status: 500 });
    if (path.endsWith("/admin/generate_link")) { generate++; return Response.json({ error: "unexpected" }, { status: 500 }); }
    throw new Error("unexpected upstream");
  };
  const original = console.error;
  console.error = () => {};
  try {
    const otp = await handleAccount(post("otp", { email: member }), { ...env, ACCOUNT_INVITE_DB_ENABLED: "true" }, "otp", fetcher);
    const register = await handleAccount(post("register", { email: member }), { ...env, ACCOUNT_INVITE_DB_ENABLED: "true" }, "register", fetcher);
    assert.equal(otp.status, 202);
    assert.equal(register.status, 202);
    assert.equal(generate, 0);
  } finally {
    console.error = original;
  }
});

test("admin console and invite API stay behind the management boundary", async () => {
  let requested = "";
  const ASSETS = { fetch: async (request) => {
    requested = new URL(request.url).pathname;
    return new Response("admin shell", { headers: { "Content-Type": "text/html" } });
  } };
  const password = "a".repeat(36);
  const feature = { ...env, RESTRICTED_SITE_PASSWORD: password, ASSETS };
  for (const pathname of ["/admin", "/admin/"]) {
    const denied = await restrictedPages.fetch(new Request("https://foodpassport.net" + pathname), feature);
    assert.equal(denied.status, 401);
    assert.match(denied.headers.get("WWW-Authenticate"), /Basic realm/);
  }
  const allowed = await restrictedPages.fetch(new Request("https://foodpassport.net/admin", {
    headers: { Authorization: "Basic " + btoa("foodpassport:" + password) }
  }), feature);
  assert.equal(allowed.status, 200);
  assert.equal(await allowed.text(), "admin shell");
  assert.equal(requested, "/admin/index.html");
  assert.equal(allowed.headers.get("Cache-Control"), "no-store");
  assert.match(allowed.headers.get("X-Robots-Tag"), /noindex/);

  const inviteDenied = await restrictedPages.fetch(new Request("https://foodpassport.net/api/admin/invites"), feature);
  assert.equal(inviteDenied.status, 401);
  assert.match(inviteDenied.headers.get("WWW-Authenticate"), /Basic realm/);
});
