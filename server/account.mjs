import { validateReview } from "./alpha-review.mjs";
import { accountSnapshot } from "../app/account/sync.mjs";
import { accountEmailLocale } from "./account-locale.mjs";
import { accountEmail, accountMailProfile } from "./account-email.mjs";
import { GoogleIdTokenError, verifyGoogleIdToken } from "./google-id-token.mjs";
import { purgeUserPostcardObjects } from "./postcards/persistence.mjs";

const COOKIE = { access: "__Host-fp-access", refresh: "__Host-fp-refresh", delete: "__Host-fp-delete", password: "__Host-fp-password", setup: "__Host-fp-setup", reset: "__Host-fp-reset", oauth: "__Host-fp-oauth" };
const DAY = 86400;
const DELETE_CODE_AGE = 600;
const OAUTH_AGE = 600;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const codePattern = /^\d{6}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NATIVE_CLIENT = /^(?:android|ios)\/[A-Za-z0-9._+-]{1,40}$/;
const NATIVE_NONCE = /^[A-Za-z0-9_-]{32,128}$/;
const NATIVE_REFRESH = /^[^\s\u0000-\u001f\u007f]{8,2048}$/;
const NATIVE_ONLY = new Set(["google-id-token", "token-refresh"]);
const NATIVE_BEARER_ACTIONS = new Set(["session", "state", "nickname", "locale", "review", "logout",
  "delete-code", "delete", "password-code", "password-set"]);
const NATIVE_PREAUTH_ACTIONS = new Set(["otp", "verify", "register", "reset", "reset-verify", "password-login"]);
const INVITE_GUARDED_ACTIONS = new Set(["locale", "password-code", "password-set", "delete-code",
  "delete", "nickname", "review"]);
const encoder = new TextEncoder();

function respond(data, status = 200, cookies = []) {
  const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "X-Robots-Tag": "noindex, nofollow, noarchive",
    Vary: "Cookie, Authorization" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(JSON.stringify(data), { status, headers });
}

class AccountFailure extends Error {
  constructor(stage, category, status = 0, exception = "AccountFailure") {
    super(category);
    this.name = "AccountFailure";
    this.stage = stage;
    this.category = category;
    this.status = Number.isInteger(status) ? status : 0;
    this.exception = exception;
  }
}
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function reportFailure(error, stage) {
  const failure = error instanceof AccountFailure ? error : null;
  // Deliberately exclude messages, emails, IPs, OTPs, cookies, tokens and keys.
  console.error(JSON.stringify({
    event: "account_failure",
    stage: failure?.stage || stage || "request",
    category: failure?.category || (error instanceof SyntaxError ? "invalid_body" : "unexpected"),
    exception: failure?.exception || error?.name || "Error",
    upstreamStatus: failure?.status || 0
  }));
}

async function upstreamRequest(fetcher, url, options, stage) {
  let response;
  try {
    response = await fetcher(url, options);
  } catch (error) {
    throw new AccountFailure(stage, "transport", 0, error?.name || "Error");
  }
  if (response?.type === "opaqueredirect" || REDIRECT_STATUSES.has(response?.status)) {
    throw new AccountFailure(stage, "upstream_redirect", response?.status || 0, "Redirect");
  }
  return response;
}
function cookie(name, value, age, sameSite = "Strict") {
  return `${name}=${encodeURIComponent(value)}; Max-Age=${age}; Path=/; Secure; HttpOnly; SameSite=${sameSite}`;
}
const oauthCookie = (value, age = OAUTH_AGE) => cookie(COOKIE.oauth, value, age, "Lax");
const clearCookies = () => Object.values(COOKIE).map((name) => cookie(name, "", 0));
function sessionCookies(session) {
  return [cookie(COOKIE.access, session.access_token, Math.max(1, Math.min(3600, Number(session.expires_in) || 900))),
    cookie(COOKIE.refresh, session.refresh_token, 7 * DAY)];
}
function readCookie(request, name) {
  const prefix = name + "=";
  const part = (request.headers.get("cookie") || "").split(";").map((item) => item.trim()).find((item) => item.startsWith(prefix));
  try { return part ? decodeURIComponent(part.slice(prefix.length)) : ""; } catch { return ""; }
}
function hasAccountCookie(request) {
  const parts = (request.headers.get("cookie") || "").split(";").map((item) => item.trim());
  return Object.values(COOKIE).some((name) => parts.some((part) => part.startsWith(name + "=")));
}
function readBearer(request) {
  const value = request.headers.get("Authorization");
  if (value === null) return { present: false, valid: false, token: "" };
  const match = /^Bearer\s+([A-Za-z0-9._~+/=-]{8,4096})$/i.exec(value.trim());
  if (!match) return { present: true, valid: false, token: "" };
  return { present: true, valid: true, token: match[1] };
}
async function deletionKey(secret) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
function challengeMessage(purpose, id, email, code, nonce, issuedAt, binding) {
  return encoder.encode(`food-passport:${purpose}:v2|${id}|${email}|${code}|${nonce}|${issuedAt}|${binding}`);
}
async function sessionBinding(token) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(`session|${token}`));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function base64url(bytes) {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function randomBase64url(size = 32) {
  return base64url(crypto.getRandomValues(new Uint8Array(size)));
}
function randomHex(size = 32) {
  return Array.from(crypto.getRandomValues(new Uint8Array(size)),
    (byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function codeChallenge(verifier) {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(verifier))));
}
function oauthRedirect(location, cookies = []) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store",
    Vary: "Cookie", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow, noarchive" });
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(null, { status: 302, headers });
}
function oauthFailure() {
  return oauthRedirect("/?account_error=oauth", [oauthCookie("", 0)]);
}
async function challenge(secret, purpose, id, email, code, binding = "") {
  const issuedAt = Math.floor(Date.now() / 1000);
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const signature = await crypto.subtle.sign("HMAC", await deletionKey(secret),
    challengeMessage(purpose, id, email, code, nonce, issuedAt, binding));
  return `v1.${issuedAt}.${nonce}.${Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}
async function validChallenge(secret, request, cookieName, purpose, id, email, code, binding = "") {
  const match = /^v1\.(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(readCookie(request, cookieName));
  if (!match || !codePattern.test(code || "")) return false;
  const issuedAt = Number(match[1]), age = Math.floor(Date.now() / 1000) - issuedAt;
  if (age < 0 || age > DELETE_CODE_AGE) return false;
  const signature = Uint8Array.from(match[3].match(/../g), (part) => parseInt(part, 16));
  const valid = await crypto.subtle.verify("HMAC", await deletionKey(secret), signature,
    challengeMessage(purpose, id, email, code, match[2], issuedAt, binding));
  return valid ? match[2] : false;
}
const deletionChallenge = (secret, id, email, code) => challenge(secret, "delete", id, email, code);
const validDeletionChallenge = (secret, request, id, email, code) =>
  validChallenge(secret, request, COOKIE.delete, "delete", id, email, code);
const passwordChallenge = async (secret, id, email, code, token) =>
  challenge(secret, "password", id, email, code, await sessionBinding(token));
const validPasswordChallenge = async (secret, request, id, email, code, token) =>
  validChallenge(secret, request, COOKIE.password, "password", id, email, code, await sessionBinding(token));
function resetMessage(id, email, nonce, issuedAt, binding) {
  return encoder.encode(`food-passport:reset:v2|${id}|${email}|${nonce}|${issuedAt}|${binding}`);
}
async function resetChallenge(secret, id, email, token) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const signature = await crypto.subtle.sign("HMAC", await deletionKey(secret),
    resetMessage(id, email, nonce, issuedAt, await sessionBinding(token)));
  return `v1.${issuedAt}.${nonce}.${Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}
async function validResetChallenge(secret, request, id, email, token) {
  const match = /^v1\.(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(readCookie(request, COOKIE.reset));
  if (!match) return null;
  const issuedAt = Number(match[1]), age = Math.floor(Date.now() / 1000) - issuedAt;
  if (age < 0 || age > DELETE_CODE_AGE) return null;
  const signature = Uint8Array.from(match[3].match(/../g), (part) => parseInt(part, 16));
  const ok = await crypto.subtle.verify("HMAC", await deletionKey(secret), signature,
    resetMessage(id, email, match[2], issuedAt, await sessionBinding(token)));
  return ok ? match[2] : null;
}
function setupMessage(id, email, nonce, issuedAt, binding) {
  return encoder.encode(`food-passport:setup:v1|${id}|${email}|${nonce}|${issuedAt}|${binding}`);
}
async function setupChallenge(secret, id, email, token) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const signature = await crypto.subtle.sign("HMAC", await deletionKey(secret),
    setupMessage(id, email, nonce, issuedAt, await sessionBinding(token)));
  return `v1.${issuedAt}.${nonce}.${Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}
async function validSetupChallenge(secret, request, id, email, token) {
  const match = /^v1\.(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(readCookie(request, COOKIE.setup));
  if (!match) return null;
  const issuedAt = Number(match[1]), age = Math.floor(Date.now() / 1000) - issuedAt;
  if (age < 0 || age > DELETE_CODE_AGE) return null;
  const signature = Uint8Array.from(match[3].match(/../g), (part) => parseInt(part, 16));
  const ok = await crypto.subtle.verify("HMAC", await deletionKey(secret), signature,
    setupMessage(id, email, match[2], issuedAt, await sessionBinding(token)));
  return ok ? match[2] : null;
}
async function bearerChallenge(secret, value, purpose, id, email, code, token) {
  const match = /^v1\.(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(typeof value === "string" ? value : "");
  if (!match || !codePattern.test(code || "")) return false;
  const issuedAt = Number(match[1]), age = Math.floor(Date.now() / 1000) - issuedAt;
  if (age < 0 || age > DELETE_CODE_AGE) return false;
  const signature = Uint8Array.from(match[3].match(/../g), (part) => parseInt(part, 16));
  const ok = await crypto.subtle.verify("HMAC", await deletionKey(secret), signature,
    challengeMessage(purpose, id, email, code, match[2], issuedAt, await sessionBinding(token)));
  return ok ? match[2] : false;
}
async function bearerResetChallenge(secret, value, id, email, token) {
  const match = /^v1\.(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(typeof value === "string" ? value : "");
  if (!match) return null;
  const issuedAt = Number(match[1]), age = Math.floor(Date.now() / 1000) - issuedAt;
  if (age < 0 || age > DELETE_CODE_AGE) return null;
  const signature = Uint8Array.from(match[3].match(/../g), (part) => parseInt(part, 16));
  const ok = await crypto.subtle.verify("HMAC", await deletionKey(secret), signature,
    resetMessage(id, email, match[2], issuedAt, await sessionBinding(token)));
  return ok ? match[2] : null;
}
function allowedEmail(value) {
  if (typeof value !== "string") return "";
  const email = value.trim().toLowerCase();
  return email.length <= 255 ? email : "";
}
function validPassword(value) { return typeof value === "string" && value.length >= 8 && value.length <= 256; }
function signupPassword() {
  // GoTrue requires a password for admin/generate_link type=signup. This value
  // is never stored, returned or logged by the gateway; Supabase only keeps the
  // derived hash. Accounts stay OTP-only until the user sets a real password.
  const groups = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%^&*_-+="];
  const all = groups.join("");
  const random = crypto.getRandomValues(new Uint32Array(32));
  const chars = groups.map((group, index) => group[random[index] % group.length]);
  for (let index = groups.length; index < random.length; index += 1)
    chars.push(all[random[index] % all.length]);
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const swap = random[index] % (index + 1);
    [chars[index], chars[swap]] = [chars[swap], chars[index]];
  }
  return chars.join("");
}
const unsafeNickname = /[\u0000-\u001f\u007f\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]/u;
export function validNickname(value) {
  if (typeof value !== "string") return false;
  const name = value.trim();
  return Boolean(name) && [...name].length <= 32 && !unsafeNickname.test(name);
}
function defaultNickname(user, email) {
  const raw = [user.user_metadata?.full_name, user.user_metadata?.name,
    user.user_metadata?.preferred_username, email.split("@")[0]]
    .find((value) => typeof value === "string" && value.trim()) || "Culipassia";
  const clean = raw.replace(unsafeNickname, "").trim();
  return [...clean].slice(0, 32).join("").trim() || "Culipassia";
}

function registrationState(value) {
  return ["pending", "password_set", "complete"].includes(value) ? value : "legacy";
}
const PRODUCTION_SUPABASE_HOST = "ntlovpzuiurbhfnxgbql.supabase.co";
const HOSTNAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
function requestHostname(request) {
  try { return new URL(request.url).hostname.toLowerCase(); } catch { return ""; }
}
function hostList(value) {
  return [...new Set(String(value || "").split(",").map((item) => item.trim().toLowerCase())
    .filter((item) => HOSTNAME_PATTERN.test(item)))];
}
function supabaseHostAllowed(hostname, env, testMode) {
  if (!testMode) return hostname === PRODUCTION_SUPABASE_HOST;
  // Test mode must never point at the production Supabase project.
  if (hostname === PRODUCTION_SUPABASE_HOST) return false;
  if (typeof env.ACCOUNT_TEST_SUPABASE_URL !== "string" || !env.ACCOUNT_TEST_SUPABASE_URL) return false;
  try {
    const testOrigin = new URL(env.ACCOUNT_TEST_SUPABASE_URL);
    if (testOrigin.protocol !== "https:" || testOrigin.username || testOrigin.password ||
        testOrigin.hostname.toLowerCase() === PRODUCTION_SUPABASE_HOST ||
        testOrigin.pathname !== "/" || testOrigin.search || testOrigin.hash ||
        !/^[a-z0-9-]+\.supabase\.co$/i.test(testOrigin.hostname)) return false;
    return testOrigin.hostname.toLowerCase() === hostname;
  } catch {
    return false;
  }
}
function clientIdList(value) {
  return [...new Set(String(value || "").split(",").map((item) => item.trim())
    .filter((item) => /^[A-Za-z0-9._-]{10,256}$/.test(item)))];
}
function liveConfig(env, requestHost = "") {
  if (env.ACCOUNT_ENABLED !== "true" || env.ACCOUNT_RATE_SECRET?.length < 32 || !env.ACCOUNT_RATE_SECRET ||
      !env.SUPABASE_PUBLISHABLE_KEY || !env.SUPABASE_SERVICE_ROLE_KEY ||
      env.ACCOUNT_EMAIL_DELIVERY !== "resend-api" || env.ACCOUNT_AUTH_MAIL_HOOK_READY !== "true" || !env.RESEND_API_KEY) return null;
  try {
    const rawTestMode = env.ACCOUNT_TEST_MODE;
    if (rawTestMode !== undefined && rawTestMode !== "true" && rawTestMode !== "false") return null;
    const testMode = rawTestMode === "true";
    const origin = new URL(env.SUPABASE_URL);
    if (origin.protocol !== "https:" || !supabaseHostAllowed(origin.hostname.toLowerCase(), env, testMode) ||
        origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) return null;
    if (testMode) {
      // Shared preview projects can carry the same env for every branch; only
      // explicitly allowlisted hostnames may enable the test account backend.
      const allowedHosts = hostList(env.ACCOUNT_TEST_ALLOWED_HOSTS);
      if (!allowedHosts.length || !allowedHosts.includes(requestHost.toLowerCase())) return null;
    }
    // Turnstile is optional. When enabled it must be configured completely;
    // never silently fall back to an unprotected login.
    const captchaRequired = env.TURNSTILE_ENABLED === "true";
    if (captchaRequired && (!env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET_KEY)) return null;
    const databaseInvites = env.ACCOUNT_INVITE_DB_ENABLED === "true";
    const users = new Set((env.ACCOUNT_PILOT_EMAILS || "").split(",").map(allowedEmail).filter((email) => emailPattern.test(email)));
    if (!databaseInvites && !users.size) return null;
    return { origin: origin.origin, users, databaseInvites, captchaRequired,
      captchaSiteKey: captchaRequired ? env.TURNSTILE_SITE_KEY : "",
      passwordEnabled: env.ACCOUNT_PASSWORD_ENABLED === "true",
      googleEnabled: env.ACCOUNT_GOOGLE_ENABLED === "true",
      emailUiEnabled: env.ACCOUNT_EMAIL_UI_ENABLED !== "false",
      nativeEnabled: env.ACCOUNT_NATIVE_ENABLED === "true",
      googleIdTokenAudiences: clientIdList(env.ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES),
      googleAndroidClientIds: clientIdList(env.ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS),
      googleIosClientIds: clientIdList(env.ACCOUNT_GOOGLE_IOS_CLIENT_IDS) };
  } catch { return null; }
}

async function jsonBody(request, maxBytes) {
  if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json") || !request.body ||
      Number(request.headers.get("Content-Length")) > maxBytes) throw new SyntaxError("invalid_body");
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let data = "", bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) { await reader.cancel(); throw new SyntaxError("invalid_body"); }
      data += decoder.decode(value, { stream: true });
    }
    const parsed = JSON.parse(data + decoder.decode());
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new SyntaxError("invalid_body");
    return parsed;
  } finally { reader.releaseLock(); }
}

export async function handleOAuthCallback(request, env, fetcher = fetch) {
  let stage = "oauth_callback";
  const config = liveConfig(env, requestHostname(request));
  const fail = () => oauthFailure();
  async function revokeSession(accessToken) {
    stage = "oauth_revoke";
    await upstreamRequest(fetcher, `${config.origin}/auth/v1/logout?scope=global`, {
      method: "POST", redirect: "manual",
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${accessToken}` }
    }, "oauth_revoke").catch(() => {});
  }
  // true = invited, false = explicitly not invited, null = lookup failed/unknown.
  // Only an explicit false shows the invite-only message; unknown fails closed.
  async function inviteCheck(email) {
    if (!config.databaseInvites) return config.users.has(email);
    try {
      const response = await upstreamRequest(fetcher, `${config.origin}/rest/v1/rpc/fp_account_invite_check`, {
        method: "POST", redirect: "manual",
        headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, "Content-Type": "application/json",
          Accept: "application/json",
          ...(env.SUPABASE_SERVICE_ROLE_KEY.startsWith("eyJ") ?
            { Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` } : {}) },
        body: JSON.stringify({ p_email: email })
      }, "allowlist");
      if (!response.ok) return null;
      const value = await response.json();
      return value === true ? true : value === false ? false : null;
    } catch {
      return null;
    }
  }
  try {
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405,
      headers: { "Cache-Control": "no-store", Allow: "GET" } });
    if (!config?.googleEnabled) return fail();
    const url = new URL(request.url);
    if (url.searchParams.get("error")) return fail();
    const code = url.searchParams.get("code") || "";
    const state = url.searchParams.get("state") || "";
    if (!code || code.length > 2048 || !/^[0-9a-f]{64}$/.test(state)) return fail();
    const stored = readCookie(request, COOKIE.oauth).split(".");
    const issuedAt = Number(stored[0]);
    const age = Math.floor(Date.now() / 1000) - issuedAt;
    if (stored.length !== 3 || stored[1] !== state || !Number.isInteger(issuedAt) ||
        age < 0 || age > OAUTH_AGE || !/^[A-Za-z0-9_-]{43,128}$/.test(stored[2])) return fail();

    // The state is consumed server-side; clearing the cookie is not enough to
    // prevent replay of the same callback URL.
    stage = "oauth_state";
    const key = await crypto.subtle.importKey("raw", encoder.encode(env.ACCOUNT_RATE_SECRET),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const digest = await crypto.subtle.sign("HMAC", key, encoder.encode(`oauth_state|${state}`));
    const bucket = `oauth_state:${Array.from(new Uint8Array(digest),
      (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
    const consumed = await upstreamRequest(fetcher, `${config.origin}/rest/v1/rpc/fp_account_take_limit`, {
      method: "POST", redirect: "manual",
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, "Content-Type": "application/json",
        Accept: "application/json",
        ...(env.SUPABASE_SERVICE_ROLE_KEY.startsWith("eyJ") ?
          { Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` } : {}) },
      body: JSON.stringify({ p_keys: [bucket], p_minutes: 15, p_limit: 1 })
    }, "oauth_state");
    if (!consumed.ok || !await consumed.json()) return fail();

    stage = "oauth_exchange";
    const exchanged = await upstreamRequest(fetcher, `${config.origin}/auth/v1/token?grant_type=pkce`, {
      method: "POST", redirect: "manual",
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json",
        Accept: "application/json" },
      body: JSON.stringify({ auth_code: code, code_verifier: stored[2] })
    }, "oauth_exchange");
    if (!exchanged.ok) return fail();
    let session;
    try { session = await exchanged.json(); } catch { return fail(); }
    if (!session.access_token || !session.refresh_token || !uuidPattern.test(session.user?.id || "")) return fail();

    stage = "oauth_user";
    const profileResponse = await upstreamRequest(fetcher, `${config.origin}/auth/v1/user`, {
      redirect: "manual", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${session.access_token}`, Accept: "application/json" }
    }, "oauth_user");
    if (!profileResponse.ok) return fail();
    let user;
    try { user = await profileResponse.json(); } catch { return fail(); }
    const email = allowedEmail(user.email);
    const identities = Array.isArray(user.identities) ? user.identities : [];
    const google = user.app_metadata?.provider === "google" ||
      identities.some((identity) => identity?.provider === "google");
    const verified = Boolean(user.email_confirmed_at || user.confirmed_at);
    if (!google || !verified || !emailPattern.test(email)) {
      await revokeSession(session.access_token);
      return fail();
    }
    // Invite qualification happens before any metadata, profile, nickname or
    // UID write. Uninvited identities are signed out and never reach an RPC.
    const invited = await inviteCheck(email);
    if (invited !== true) {
      await revokeSession(session.access_token);
      if (invited === false) return oauthRedirect("/?account_error=invite_required", [oauthCookie("", 0)]);
      return fail();
    }

    const metadata = user.app_metadata || {};
    if (metadata.food_passport_registration !== "complete" ||
        metadata.food_passport_password_required === true) {
      stage = "oauth_registration";
      const saved = await upstreamRequest(fetcher, `${config.origin}/auth/v1/admin/users/${user.id}`, {
        method: "PUT", redirect: "manual",
        headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, "Content-Type": "application/json",
          Accept: "application/json",
          ...(env.SUPABASE_SERVICE_ROLE_KEY.startsWith("eyJ") ?
            { Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` } : {}) },
        body: JSON.stringify({ app_metadata: { ...metadata, food_passport_registration: "complete",
          food_passport_password_required: false,
          ...(metadata.food_passport_password_set === true ? {} : { food_passport_passwordless: true }) } })
      }, "oauth_registration");
      if (!saved.ok) {
        await revokeSession(session.access_token);
        return fail();
      }
    }

    stage = "oauth_profile";
    const read = await upstreamRequest(fetcher, `${config.origin}/rest/v1/rpc/fp_account_read`, {
      method: "POST", redirect: "manual",
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "application/json", Accept: "application/json" },
      body: "{}"
    }, "oauth_profile");
    if (!read.ok) return fail();
    let profile;
    try { profile = await read.json(); } catch { return fail(); }
    if (!profile?.nickname) {
      const name = defaultNickname(user, email);
      stage = "oauth_nickname";
      const named = await upstreamRequest(fetcher, `${config.origin}/rest/v1/rpc/fp_account_nickname`, {
        method: "POST", redirect: "manual",
        headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ p_name: name })
      }, "oauth_nickname");
      if (!named.ok) return fail();
    }

    return oauthRedirect("/?account=oauth", [...sessionCookies(session), oauthCookie("", 0)]);
  } catch (error) {
    reportFailure(error, stage);
    return fail();
  }
}

export async function handleAccount(request, env, action, fetcher = fetch) {
  let stage = "request";
  const config = liveConfig(env, requestHostname(request));
  const hasAuthHeader = request.headers.has("Authorization");
  const hasCookies = hasAccountCookie(request);
  const bearer = readBearer(request);
  if (hasAuthHeader && hasCookies) return respond({ error: "invalid_auth_mode" }, 400);
  if (hasAuthHeader && !bearer.valid) return respond({ error: "invalid_auth_mode" }, 400);
  if (action === "status" && request.method === "GET") return respond({ available: Boolean(config),
    captchaRequired: Boolean(config?.captchaRequired), captchaSiteKey: config?.captchaSiteKey || "",
    passwordEnabled: Boolean(config?.passwordEnabled), googleEnabled: Boolean(config?.googleEnabled),
    emailUiEnabled: config ? config.emailUiEnabled : true,
    nativeBearerEnabled: Boolean(config?.nativeEnabled),
    nativeGoogleIdTokenEnabled: Boolean(config?.nativeEnabled && config.googleEnabled &&
      config.googleIdTokenAudiences.length > 0 && config.googleAndroidClientIds.length > 0) });
  if (!config) {
    reportFailure(new AccountFailure("config", "unavailable"), stage);
    return respond({ error: "account_unavailable" }, 503);
  }
  if (NATIVE_ONLY.has(action) && (hasAuthHeader || hasCookies)) return respond({ error: "invalid_auth_mode" }, 400);
  const bearerMode = hasAuthHeader && bearer.valid;
  if (bearerMode && !NATIVE_BEARER_ACTIONS.has(action)) return respond({ error: "invalid_auth_mode" }, 400);
  if ((bearerMode || NATIVE_ONLY.has(action)) && !config.nativeEnabled) {
    reportFailure(new AccountFailure("native", "unavailable"), "native");
    return respond({ error: "account_unavailable" }, 503);
  }
  const nativeClient = NATIVE_CLIENT.test(request.headers.get("X-Culipassia-Client") || "");
  const nativePreAuthCandidate = !bearerMode && !NATIVE_ONLY.has(action) && NATIVE_PREAUTH_ACTIONS.has(action) &&
    !hasCookies && !request.headers.has("Origin") && nativeClient;
  if (nativePreAuthCandidate && !config.nativeEnabled) {
    reportFailure(new AccountFailure("native", "unavailable"), "native");
    return respond({ error: "account_unavailable" }, 503);
  }
  const nativePreAuth = nativePreAuthCandidate && config.nativeEnabled;
  const mutations = new Set(["otp", "verify", "register", "reset", "reset-verify", "password-login", "password-code", "password-set",
    "oauth-start", "nickname", "locale", "state", "logout", "delete-code", "delete", "review"]);
  const read = request.method === "GET" && ["session", "state"].includes(action);
  if (!read && (request.method !== "POST" || (!mutations.has(action) && !NATIVE_ONLY.has(action)))) {
    return respond({ error: "invalid_action" }, 405);
  }
  if (!read && !bearerMode && !nativePreAuth && !NATIVE_ONLY.has(action) &&
      request.headers.get("Origin") !== new URL(request.url).origin) {
    return respond({ error: "invalid_origin" }, 403);
  }

  const exposedKey = env.SUPABASE_PUBLISHABLE_KEY, serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const upstream = (pathname, { token, body, method = body === undefined ? "GET" : "POST", admin = false, requestStage = "upstream" } = {}) => {
    const key = admin ? serviceKey : exposedKey;
    const headers = { apikey: key, Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    // JWT-style service_role keys need a bearer. New secret keys use apikey.
    if (admin && serviceKey.startsWith("eyJ")) headers.Authorization = `Bearer ${serviceKey}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    // Workers only supports "follow" and "manual"; reject redirects explicitly.
    return upstreamRequest(fetcher, config.origin + pathname, { method, headers, redirect: "manual",
      body: body === undefined ? undefined : JSON.stringify(body) }, requestStage);
  };
  const rpc = (name, body, options) => upstream(`/rest/v1/rpc/${name}`, { ...options, body });
  const isGoogleUser = (user) => user.app_metadata?.provider === "google" ||
    (Array.isArray(user.identities) && user.identities.some((identity) => identity?.provider === "google")) ||
    (Array.isArray(user.app_metadata?.providers) && user.app_metadata.providers.includes("google"));
  const hasRealPassword = (user) => user.app_metadata?.food_passport_password_set === true ||
    (user.app_metadata?.food_passport_registration === "complete" &&
      user.app_metadata?.food_passport_passwordless !== true);
  async function syncPasswordGate(user) {
    const required = config.passwordEnabled && !hasRealPassword(user) && !isGoogleUser(user);
    const current = user.app_metadata?.food_passport_password_required;
    if (required === current) return required;
    if (!required && current !== true) return required;
    stage = "password_gate";
    const saved = await upstream(`/auth/v1/admin/users/${user.id}`, {
      method: "PUT", admin: true, requestStage: "password_gate", body: {
        app_metadata: { ...(user.app_metadata || {}), food_passport_password_required: required }
      }
    });
    if (!saved.ok) throw new AccountFailure("password_gate", "upstream_rejected", saved.status);
    return required;
  }
  async function findAuthUser(email) {
    // GoTrue's admin filter is a substring match. Re-check exact email locally
    // so a similar address cannot satisfy the existence check.
    const response = await upstream(`/auth/v1/admin/users?page=1&per_page=50&filter=${encodeURIComponent(email)}`,
      { admin: true, requestStage: "user_lookup" });
    if (!response.ok) throw new AccountFailure("user_lookup", "upstream_rejected", response.status);
    let users;
    try {
      const value = await response.json();
      users = Array.isArray(value) ? value : value?.users;
    } catch {
      throw new AccountFailure("user_lookup", "invalid_json", response.status);
    }
    return Array.isArray(users) ? users.find((user) => allowedEmail(user.email) === email) || null : null;
  }

  async function bucket(scope, value) {
    const key = await crypto.subtle.importKey("raw", encoder.encode(env.ACCOUNT_RATE_SECRET),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const hash = await crypto.subtle.sign("HMAC", key, encoder.encode(`${scope}|${value}`));
    return `${scope}:${Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  }
  async function take(entries, minutes, limit, requestStage = "rate_limit") {
    const keys = await Promise.all(entries.map(([scope, value]) => bucket(scope, value)));
    const response = await rpc("fp_account_take_limit", { p_keys: keys, p_minutes: minutes, p_limit: limit },
      { admin: true, requestStage });
    if (!response.ok) throw new AccountFailure(requestStage, "upstream_rejected", response.status);
    try {
      return await response.json() === true;
    } catch {
      throw new AccountFailure(requestStage, "invalid_json", response.status);
    }
  }
  // Fail closed: a lookup error denies the request instead of opening signups.
  async function inviteLookup(email) {
    if (!config.databaseInvites) return config.users.has(email);
    const response = await upstream("/rest/v1/rpc/fp_account_invite_check",
      { admin: true, requestStage: "allowlist", body: { p_email: email } });
    if (!response.ok) throw new AccountFailure("allowlist", "upstream_rejected", response.status);
    let value;
    try {
      value = await response.json();
    } catch {
      throw new AccountFailure("allowlist", "invalid_json", response.status);
    }
    return value === true;
  }
  // Native login needs to distinguish an explicit rejection from an unknown
  // upstream result so it can revoke the fresh session and fail closed.
  async function inviteStatus(email) {
    if (!config.databaseInvites) return config.users.has(email);
    const response = await upstream("/rest/v1/rpc/fp_account_invite_check",
      { admin: true, requestStage: "allowlist", body: { p_email: email } });
    if (!response.ok) return null;
    try {
      const value = await response.json();
      return value === true ? true : value === false ? false : null;
    } catch {
      return null;
    }
  }
  async function authUser(token) {
    stage = "session";
    const response = await upstream("/auth/v1/user", { token, requestStage: "session" });
    if (response?.status >= 500) throw new AccountFailure("session", "auth_unavailable", response.status);
    if (!response?.ok) return null;
    try {
      return await response.json();
    } catch {
      throw new AccountFailure("session", "invalid_json", response.status);
    }
  }
  async function readAccountProfile(token) {
    stage = "state_read";
    const response = await rpc("fp_account_read", {}, { token, requestStage: "state_read" });
    if (!response.ok) throw new AccountFailure("state_read", "upstream_rejected", response.status);
    try {
      return await response.json();
    } catch {
      throw new AccountFailure("state_read", "invalid_json", response.status);
    }
  }
  function profileFor(user, record) {
    const google = isGoogleUser(user);
    const hasPassword = hasRealPassword(user);
    return {
      authenticated: true,
      id: user.id,
      email: allowedEmail(user.email),
      nickname: record?.nickname || null,
      uid: record?.uid || null,
      emailLocale: accountEmailLocale(user.user_metadata?.email_locale),
      registration: registrationState(user.app_metadata?.food_passport_registration),
      hasPassword,
      google,
      passwordRequired: config.passwordEnabled && !hasPassword && !google,
      passwordSetup: false
    };
  }
  function tokenPayload(session, userProfile = null) {
    const expiresIn = Math.max(1, Math.min(3600, Number(session.expires_in) || 900));
    const payload = {
      authenticated: true,
      tokenType: "Bearer",
      accessToken: session.access_token,
      refreshToken: session.refresh_token,
      expiresIn,
      expiresAt: Math.floor(Date.now() / 1000) + expiresIn
    };
    if (userProfile) payload.user = userProfile;
    return payload;
  }
  async function nativeLoginPayload(session) {
    const user = await authUser(session.access_token);
    if (!user) return null;
    const email = allowedEmail(user.email);
    if (!uuidPattern.test(user.id || "") || !emailPattern.test(email)) return null;
    if (session.user?.id && user.id !== session.user.id) return null;
    const record = await readAccountProfile(session.access_token);
    return { user, record, payload: tokenPayload(session, profileFor(user, record)) };
  }
  async function revokeGlobal(token) {
    try {
      await upstream("/auth/v1/logout?scope=global", { method: "POST", token, requestStage: "oauth_revoke" });
    } catch (error) {
      reportFailure(error, "oauth_revoke");
    }
  }
  const address = request.headers.get("CF-Connecting-IP") || "unavailable";
  // Cloudflare Turnstile protects the email-sending entry point only. Other
  // authenticated actions keep their existing rate limits and session checks.
  async function verifyCaptcha(token) {
    if (!config.captchaRequired) return true;
    if (typeof token !== "string" || token.length < 10 || token.length > 4096) return false;
    // Reserve the token atomically before contacting Turnstile. This prevents
    // two concurrent requests from both consuming the same one-time token.
    stage = "captcha_consume";
    if (!await take([["captcha_consume", token]], 10, 1, "captcha_consume")) return false;
    stage = "captcha";
    let result;
    try {
      result = await upstreamRequest(fetcher, "https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token, remoteip: address }).toString(),
        redirect: "manual"
      }, "captcha");
    } catch (error) {
      reportFailure(error, "captcha");
      return null;
    }
    if (!result.ok) {
      reportFailure(new AccountFailure("captcha", "upstream_rejected", result.status), "captcha");
      return null;
    }
    try {
      return (await result.json())?.success === true;
    } catch {
      reportFailure(new AccountFailure("captcha", "invalid_json", result.status), "captcha");
      return null;
    }
  }
  async function issueOtp(email, createUser, locale, purpose = "login", userId = "", sessionToken = "",
    { native = false } = {}) {
    // Always acknowledge a syntactically valid request using the same shape.
    // The authoritative invite list lives in Supabase; lookup failures deny.
    stage = "rate_limit_ip";
    const allowed = await take([["otp_ip", address]], 10, 12, "rate_limit_ip");
    stage = "rate_limit_email";
    const cooldown = await take([["otp_email", email]], 1, 1, "rate_limit_email");
    stage = "allowlist";
    let permitted = false;
    try {
      permitted = await inviteLookup(email);
    } catch (error) {
      reportFailure(error, "allowlist");
    }
    stage = "rate_limit_budget";
    if (!(allowed && cooldown && permitted &&
        await take([["otp_hour", "pilot"]], 60, 20, "rate_limit_hour") &&
        await take([["otp_day", "pilot"]], 1440, 90, "rate_limit_day"))) {
      return respond({ accepted: true, retryAfter: 60 }, 202);
    }
    const preferred = accountEmailLocale(locale);
    if (purpose === "login" || purpose === "reset") {
      stage = "user_lookup";
      const existing = await findAuthUser(email);
      if (!existing) {
        // An invited email with no Auth user is a returning deleted account or
        // a first-time invited account. In passwordless mode, use the normal
        // sign-in entry to create it instead of acknowledging without mail.
        if (purpose === "login" && !config.passwordEnabled) {
          purpose = "register";
          createUser = true;
        } else {
          return respond({ accepted: true, retryAfter: 60 }, 202);
        }
      }
    }
    const linkType = purpose === "reset" ? "recovery" : purpose === "register" ? "signup" : "magiclink";
    const linkData = { email_locale: preferred };
    stage = "generate_link";
    let result = await upstream("/auth/v1/admin/generate_link", { admin: true, requestStage: "generate_link", body: {
      type: linkType, email, data: linkData,
      ...(linkType === "signup" ? { password: signupPassword() } : {})
    } });
    if (purpose === "register" && result.status === 422) {
      // The email already has an Auth user: treat registration as a normal
      // OTP sign-in and do not overwrite its metadata.
      result = await upstream("/auth/v1/admin/generate_link", { admin: true, requestStage: "generate_link", body: {
        type: "magiclink", email, data: { email_locale: preferred }
      } });
    }
    if (!result.ok && purpose !== "register" && [400, 404, 422].includes(result.status))
      return respond({ accepted: true, retryAfter: 60 }, 202);
    if (!result.ok) throw new AccountFailure("generate_link", "upstream_rejected", result.status);
    let generated;
    try {
      generated = await result.json();
    } catch {
      throw new AccountFailure("generate_link", "invalid_json", result.status);
    }
    const generatedEmail = allowedEmail(generated.email);
    const kind = generated.verification_type;
    if (generatedEmail !== email || !codePattern.test(generated.email_otp || "") ||
        !(purpose === "reset" ? kind === "recovery" : ["signup", "magiclink"].includes(kind)) ||
        (purpose !== "reset" && !createUser && kind !== "magiclink")) {
      throw new AccountFailure("generate_link_validation", "invalid_provider_response", result.status);
    }
    if (purpose === "register" && kind === "signup") {
      if (!uuidPattern.test(generated.id || ""))
        throw new AccountFailure("registration_state", "invalid_provider_response", result.status);
      stage = "registration_state";
      const saved = await upstream(`/auth/v1/admin/users/${generated.id}`, { method: "PUT", admin: true,
        requestStage: "registration_state", body: { app_metadata: {
          ...(generated.app_metadata || {}), food_passport_registration: "pending",
          ...(config.passwordEnabled ? {} : { food_passport_passwordless: true })
        } } });
      if (!saved.ok) throw new AccountFailure("registration_state", "upstream_rejected", saved.status);
    }
    stage = "email_render";
    let message;
    try {
      message = accountEmail(preferred, purpose === "delete" ? "delete" : purpose === "reset" ? "reset" :
        kind === "signup" ? "signup" : "login", generated.email_otp);
    } catch {
      throw new AccountFailure("email_render", "invalid_provider_otp", result.status);
    }
    stage = "resend";
    const delivered = await upstreamRequest(fetcher, "https://api.resend.com/emails", { method: "POST", redirect: "manual",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: accountMailProfile(env).from, to: [email],
        subject: message.subject, html: message.html, text: message.text }) }, "resend");
    if (!delivered.ok) throw new AccountFailure("resend", "upstream_rejected", delivered.status);
    stage = "delete_challenge";
    const cookies = [];
    let challengeToken = "";
    if (purpose === "delete") {
      if (native) {
        challengeToken = await challenge(env.ACCOUNT_RATE_SECRET, "delete", userId, email,
          generated.email_otp, await sessionBinding(sessionToken));
      } else {
        cookies.push(cookie(COOKIE.delete,
          await deletionChallenge(env.ACCOUNT_RATE_SECRET, userId, email, generated.email_otp), DELETE_CODE_AGE));
      }
    } else if (purpose === "password") {
      const value = await passwordChallenge(env.ACCOUNT_RATE_SECRET, userId, email,
        generated.email_otp, sessionToken);
      if (native) challengeToken = value;
      else cookies.push(cookie(COOKIE.password, value, DELETE_CODE_AGE));
    }
    return respond({ accepted: true, retryAfter: 60, ...(native && challengeToken ? { challengeToken } : {}) },
      202, cookies);
  }
  async function verifyOtp(email, code, type = "email") {
    stage = "verify";
    if (!await take([["verify_ip", address], ["verify_email", email]], 10, 8, "verify_rate_limit") ||
        !(await inviteLookup(email))) return null;
    const response = await upstream("/auth/v1/verify", { requestStage: "verify",
      body: { email, token: code, type } });
    if (response.status >= 500) throw new AccountFailure("verify", "auth_unavailable", response.status);
    if (!response.ok) return null;
    let session;
    try {
      session = await response.json();
    } catch {
      throw new AccountFailure("verify", "invalid_json", response.status);
    }
    if (!session.access_token || !session.refresh_token || !uuidPattern.test(session.user?.id || "")) return null;
    await syncPasswordGate(session.user);
    return session;
  }
  async function actor(mode = "web", nativeToken = "") {
    stage = "session";
    let token = "", cookies = [];
    let result = null;
    if (mode === "native") {
      token = nativeToken;
      result = await upstream("/auth/v1/user", { token, requestStage: "session" });
    } else {
      token = readCookie(request, COOKIE.access);
      result = token ? await upstream("/auth/v1/user", { token, requestStage: "session" }) : null;
      const refresh = readCookie(request, COOKIE.refresh);
      if ((!result || [401, 403].includes(result.status)) && refresh) {
        stage = "refresh";
        const response = await upstream("/auth/v1/token?grant_type=refresh_token",
          { requestStage: "refresh", body: { refresh_token: refresh } });
        if (response.status >= 500) throw new AccountFailure("refresh", "auth_unavailable", response.status);
        if (!response.ok) return null;
        let session;
        try {
          session = await response.json();
        } catch {
          throw new AccountFailure("refresh", "invalid_json", response.status);
        }
        if (!session.access_token || !session.refresh_token) return null;
        token = session.access_token;
        cookies = sessionCookies(session);
        stage = "session";
        result = await upstream("/auth/v1/user", { token, requestStage: "session" });
      }
    }
    if (result?.status >= 500) throw new AccountFailure("session", "auth_unavailable", result.status);
    if (!result?.ok) return null;
    let user;
    try {
      user = await result.json();
    } catch {
      throw new AccountFailure("session", "invalid_json", result.status);
    }
    const email = allowedEmail(user.email);
    // Session reads stay available during a Supabase outage; revoked invites
    // are stopped by the token hook and the account RPC invite guard.
    if (!uuidPattern.test(user.id || "") || (!config.databaseInvites && !config.users.has(email))) return null;
    const google = isGoogleUser(user);
    const hasPassword = hasRealPassword(user);
    let passwordRequired = config.passwordEnabled && !hasPassword && !google;
    // Existing signed-in sessions never pass through OTP verification, so the
    // session read repairs the durable gate before the client can continue.
    if (action === "session" &&
        passwordRequired !== (user.app_metadata?.food_passport_password_required ?? false)) {
      passwordRequired = await syncPasswordGate(user);
      if (user.app_metadata) user.app_metadata.food_passport_password_required = passwordRequired;
    }
    return { id: user.id, email, token, cookies, google, emailLocale: accountEmailLocale(user.user_metadata?.email_locale),
      registration: registrationState(user.app_metadata?.food_passport_registration),
      hasPassword, passwordRequired,
      appMetadata: user.app_metadata || {}, userMetadata: user.user_metadata || {} };
  }
  try {
    stage = "body";
    const input = read ? {} : await jsonBody(request, action === "state" ? 272000 :
      action === "review" ? 10000 : action === "google-id-token" ? 8192 : 4096);
    if (action === "google-id-token") {
      stage = "google_id_token_validate";
      if (!config.googleEnabled) return respond({ error: "oauth_unavailable" }, 403);
      const { idToken, nonce, platform } = input;
      if ((platform !== "android" && platform !== "ios") ||
          typeof nonce !== "string" || !NATIVE_NONCE.test(nonce) ||
          typeof idToken !== "string" || idToken.length < 32 || idToken.length > 4096) {
        return respond({ error: "invalid_request" }, 400);
      }
      const authorizedParties = platform === "android" ? config.googleAndroidClientIds : config.googleIosClientIds;
      if (config.googleIdTokenAudiences.length === 0 || authorizedParties.length === 0) {
        reportFailure(new AccountFailure("google_id_token_config", "unavailable"), stage);
        return respond({ error: "account_unavailable" }, 503);
      }
      stage = "google_id_token_rate_limit";
      if (!await take([["google_id_token_ip", address]], 10, 20, "google_id_token_rate_limit")) {
        return respond({ error: "rate_limited" }, 429);
      }
      stage = "google_id_token_verify";
      try {
        await verifyGoogleIdToken({ idToken, rawNonce: nonce, audiences: config.googleIdTokenAudiences,
          authorizedParties, fetcher, now: Date.now() });
      } catch (error) {
        if (error instanceof GoogleIdTokenError && error.category === "invalid_token") {
          return respond({ error: "invalid_credentials" }, 401);
        }
        reportFailure(new AccountFailure("google_id_token_verify", "keys_unavailable"), stage);
        return respond({ error: "account_unavailable" }, 503);
      }
      stage = "google_id_token_replay";
      if (!await take([["google_id_token", idToken]], 65, 1, "google_id_token_replay")) {
        return respond({ error: "invalid_credentials" }, 401);
      }
      stage = "google_id_token_exchange";
      const exchanged = await upstream("/auth/v1/token?grant_type=id_token", {
        requestStage: "google_id_token_exchange",
        body: { provider: "google", id_token: idToken, nonce }
      });
      if (exchanged.status === 429) return respond({ error: "rate_limited" }, 429);
      if ([400, 401, 403, 422].includes(exchanged.status)) {
        return respond({ error: "invalid_credentials" }, 401);
      }
      if (!exchanged.ok) {
        throw new AccountFailure("google_id_token_exchange", "upstream_rejected", exchanged.status);
      }
      let session;
      try {
        session = await exchanged.json();
      } catch {
        throw new AccountFailure("google_id_token_exchange", "invalid_json", exchanged.status);
      }
      if (!session?.access_token || !session?.refresh_token || !uuidPattern.test(session.user?.id || "")) {
        throw new AccountFailure("google_id_token_exchange", "invalid_provider_response", exchanged.status);
      }
      let revoked = false;
      const revoke = async () => {
        if (revoked) return;
        revoked = true;
        await revokeGlobal(session.access_token);
      };
      try {
        const user = await authUser(session.access_token);
        if (!user || user.id !== session.user.id) {
          await revoke();
          return respond({ error: "invalid_credentials" }, 401);
        }
        const email = allowedEmail(user.email);
        const verified = Boolean(user.email_confirmed_at || user.confirmed_at);
        if (!isGoogleUser(user) || !verified || !emailPattern.test(email)) {
          await revoke();
          return respond({ error: "invalid_credentials" }, 401);
        }
        stage = "allowlist";
        const invited = await inviteStatus(email);
        if (invited !== true) {
          if (invited === null) reportFailure(new AccountFailure("allowlist", "upstream_rejected"), stage);
          await revoke();
          return invited === false ? respond({ error: "invite_required" }, 403) :
            respond({ error: "account_unavailable" }, 503);
        }
        let metadata = user.app_metadata || {};
        let userMetadata = null;
        if (metadata.food_passport_registration !== "complete" ||
            metadata.food_passport_password_required === true) {
          stage = "google_registration";
          const appMetadata = { ...metadata, food_passport_registration: "complete",
            food_passport_password_required: false,
            ...(metadata.food_passport_password_set === true ? {} : { food_passport_passwordless: true }) };
          if (!user.user_metadata?.email_locale) {
            userMetadata = { ...(user.user_metadata || {}), email_locale: accountEmailLocale(input.locale) };
          }
          const saved = await upstream(`/auth/v1/admin/users/${user.id}`, {
            method: "PUT", admin: true, requestStage: "google_registration",
            body: { app_metadata: appMetadata, ...(userMetadata ? { user_metadata: userMetadata } : {}) }
          });
          if (!saved.ok) throw new AccountFailure("google_registration", "upstream_rejected", saved.status);
          metadata = appMetadata;
        }
        stage = "google_profile";
        let record = await readAccountProfile(session.access_token);
        if (!record?.nickname) {
          stage = "google_nickname";
          const name = defaultNickname(user, email);
          const named = await rpc("fp_account_nickname", { p_name: name },
            { token: session.access_token, requestStage: "google_nickname" });
          if (!named.ok) throw new AccountFailure("google_nickname", "upstream_rejected", named.status);
          let savedName;
          try { savedName = await named.json(); } catch { savedName = name; }
          record = { ...record, nickname: typeof savedName === "string" && savedName ? savedName : name };
        }
        const profile = profileFor({ ...user, app_metadata: metadata,
          ...(userMetadata ? { user_metadata: userMetadata } : {}) }, record);
        return respond(tokenPayload(session, profile), 200);
      } catch (error) {
        await revoke();
        throw error;
      }
    }
    if (action === "token-refresh") {
      stage = "token_refresh_validate";
      const refresh = input.refreshToken;
      if (typeof refresh !== "string" || !NATIVE_REFRESH.test(refresh)) {
        return respond({ error: "invalid_request" }, 400);
      }
      stage = "token_refresh_rate_limit";
      if (!await take([["token_refresh_ip", address]], 10, 120, "token_refresh_rate_limit") ||
          !await take([["token_refresh", refresh]], 10, 20, "token_refresh_rate_limit")) {
        return respond({ error: "rate_limited" }, 429);
      }
      stage = "token_refresh";
      const refreshed = await upstream("/auth/v1/token?grant_type=refresh_token", {
        requestStage: "token_refresh", body: { refresh_token: refresh }
      });
      if (refreshed.status === 429) return respond({ error: "rate_limited" }, 429);
      if ([400, 401, 403, 422].includes(refreshed.status)) {
        return respond({ error: "session_expired" }, 401);
      }
      if (!refreshed.ok) throw new AccountFailure("token_refresh", "upstream_rejected", refreshed.status);
      let session;
      try {
        session = await refreshed.json();
      } catch {
        throw new AccountFailure("token_refresh", "invalid_json", refreshed.status);
      }
      if (typeof session?.access_token !== "string" || !session.access_token ||
          typeof session?.refresh_token !== "string" || !session.refresh_token ||
          !uuidPattern.test(session.user?.id || "")) {
        throw new AccountFailure("token_refresh", "invalid_provider_response", refreshed.status);
      }
      let revoked = false;
      const revoke = async () => {
        if (revoked) return;
        revoked = true;
        await revokeGlobal(session.access_token);
      };
      try {
        const user = await authUser(session.access_token);
        if (!user || user.id !== session.user.id) {
          await revoke();
          return respond({ error: "session_expired" }, 401);
        }
        const email = allowedEmail(user.email);
        if (!emailPattern.test(email)) {
          await revoke();
          return respond({ error: "session_expired" }, 401);
        }
        stage = "allowlist";
        const invited = await inviteStatus(email);
        if (invited !== true) {
          if (invited === null) reportFailure(new AccountFailure("allowlist", "upstream_rejected"), stage);
          await revoke();
          return invited === false ? respond({ error: "session_expired" }, 401) :
            respond({ error: "account_unavailable" }, 503);
        }
        return respond(tokenPayload(session), 200);
      } catch (error) {
        await revoke();
        throw error;
      }
    }
    if (action === "oauth-start") {
      if (!config.googleEnabled) return respond({ error: "oauth_unavailable" }, 403);
      stage = "oauth_start_rate_limit";
      if (!await take([["oauth_start", address]], 10, 20, "oauth_start_rate_limit"))
        return respond({ error: "rate_limited" }, 429);
      const state = randomHex();
      const verifier = randomBase64url();
      const issuedAt = Math.floor(Date.now() / 1000);
      const url = new URL(`${config.origin}/auth/v1/authorize`);
      // Supabase owns the OAuth `state` parameter. Carry our CSRF nonce inside
      // redirect_to instead, paired with the HttpOnly PKCE cookie.
      url.search = new URLSearchParams({ provider: "google",
        redirect_to: `${new URL(request.url).origin}/api/account/oauth-callback?state=${state}`,
        code_challenge: await codeChallenge(verifier), code_challenge_method: "s256",
        scopes: "openid email profile" }).toString();
      return respond({ url: url.toString() }, 200, [oauthCookie(`${issuedAt}.${state}.${verifier}`)]);
    }
    if (action === "otp" || action === "verify") {
      stage = "email_validate";
      const email = allowedEmail(input.email);
      if (!emailPattern.test(email)) return respond({ error: "invalid_email" }, 400);
      if (action === "otp") {
        const captcha = await verifyCaptcha(input.captchaToken);
        if (captcha === null) return respond({ error: "captcha_unavailable" }, 503);
        if (!captcha) return respond({ error: "captcha_required" }, 403);
        return await issueOtp(email, false, input.locale);
      }
      stage = "verify_code";
      if (!codePattern.test(input.code || "")) return respond({ error: "invalid_code" }, 400);
      const session = await verifyOtp(email, input.code);
      if (!session) return respond({ error: "invalid_code" }, 400);
      if (nativePreAuth) {
        const login = await nativeLoginPayload(session);
        if (!login) return respond({ error: "authentication_required" }, 401);
        return respond(login.payload, 200);
      }
      const cookies = sessionCookies(session);
      if (config.passwordEnabled && !hasRealPassword(session.user) && !isGoogleUser(session.user)) {
        cookies.push(cookie(COOKIE.setup,
          await setupChallenge(env.ACCOUNT_RATE_SECRET, session.user.id, email, session.access_token),
          DELETE_CODE_AGE));
      }
      return respond({ authenticated: true }, 200, cookies);
    }
    if (action === "register") {
      stage = "email_validate";
      const email = allowedEmail(input.email);
      if (!emailPattern.test(email)) return respond({ error: "invalid_email" }, 400);
      const captcha = await verifyCaptcha(input.captchaToken);
      if (captcha === null) return respond({ error: "captcha_unavailable" }, 503);
      if (!captcha) return respond({ error: "captcha_required" }, 403);
      return await issueOtp(email, true, input.locale, "register");
    }
    if (action === "reset" || action === "reset-verify" || action === "password-login") {
      if (!config.passwordEnabled) return respond({ error: "password_unavailable" }, 403);
      stage = "email_validate";
      const email = allowedEmail(input.email);
      if (!emailPattern.test(email)) return respond({ error: "invalid_email" }, 400);
      if (action === "reset") {
        const captcha = await verifyCaptcha(input.captchaToken);
        if (captcha === null) return respond({ error: "captcha_unavailable" }, 503);
        if (!captcha) return respond({ error: "captcha_required" }, 403);
        return await issueOtp(email, false, input.locale, "reset");
      }
      if (action === "reset-verify") {
        stage = "reset_verify_code";
        if (!codePattern.test(input.code || "")) return respond({ error: "invalid_code" }, 400);
        const session = await verifyOtp(email, input.code, "recovery");
        if (!session) return respond({ error: "invalid_code" }, 400);
        if (nativePreAuth) {
          const login = await nativeLoginPayload(session);
          if (!login) return respond({ error: "authentication_required" }, 401);
          const reset = await resetChallenge(env.ACCOUNT_RATE_SECRET, session.user.id, email, session.access_token);
          return respond({ ...login.payload, reset: true, resetToken: reset }, 200);
        }
        const reset = await resetChallenge(env.ACCOUNT_RATE_SECRET, session.user.id, email, session.access_token);
        return respond({ authenticated: true, reset: true }, 200,
          [...sessionCookies(session), cookie(COOKIE.reset, reset, DELETE_CODE_AGE)]);
      }
      // Password login. Supabase validates the password and, when configured,
      // the Turnstile token in gotrue_meta_security. Pages keeps its own
      // invite check and IP/email rate limits.
      stage = "password_validate";
      if (!validPassword(input.password)) return respond({ error: "invalid_credentials" }, 400);
      if (config.captchaRequired && (typeof input.captchaToken !== "string" || !input.captchaToken))
        return respond({ error: "captcha_required" }, 403);
      stage = "password_rate_limit";
      const allowed = await take([["password_ip", address]], 10, 10, "password_rate_limit") &&
        await take([["password_email", email]], 10, 8, "password_rate_limit");
      if (!allowed) return respond({ error: "rate_limited" }, 429);
      stage = "password_login";
      const result = await upstream("/auth/v1/token?grant_type=password", { requestStage: "password_login", body: {
        email, password: input.password,
        ...(input.captchaToken ? { gotrue_meta_security: { captcha_token: input.captchaToken } } : {})
      } });
      const cleared = nativePreAuth ? [] : clearCookies();
      if ([400, 401].includes(result.status)) return respond({ error: "invalid_credentials" }, 400, cleared);
      if (result.status === 429) return respond({ error: "rate_limited" }, 429, cleared);
      if (!result.ok) throw new AccountFailure("password_login", "upstream_rejected", result.status);
      let session;
      try {
        session = await result.json();
      } catch {
        throw new AccountFailure("password_login", "invalid_json", result.status);
      }
      const sessionEmail = allowedEmail(session.user?.email) || email;
      if (!session.access_token || !session.refresh_token || !uuidPattern.test(session.user?.id || "") ||
          !(await inviteLookup(sessionEmail))) return respond({ error: "authentication_required" }, 401, cleared);
      if (nativePreAuth) {
        const login = await nativeLoginPayload(session);
        if (!login) return respond({ error: "authentication_required" }, 401);
        return respond(login.payload, 200);
      }
      return respond({ authenticated: true }, 200, sessionCookies(session));
    }
    const user = await actor(bearerMode ? "native" : "web", bearer.token);
    if (user && bearerMode) user.cookies = [];
    const clearedCookies = bearerMode ? [] : clearCookies();
    if (!user && action === "logout" && !bearerMode) {
      return respond({ signedOut: true, sessionRevoked: false }, 200, clearedCookies);
    }
    if (!user) return action === "session" && !bearerMode ?
      respond({ authenticated: false }, 200, clearedCookies) :
      respond({ error: "authentication_required" }, 401, clearedCookies);
    if (INVITE_GUARDED_ACTIONS.has(action) && !await inviteLookup(user.email))
      return respond({ error: "invite_required" }, 403, user.cookies);
    if (action === "state" &&
        (["pending", "password_set"].includes(user.registration) || user.passwordRequired))
      return respond({ error: "registration_incomplete" }, 403, user.cookies);
    if (action === "review") {
      if (env.ALPHA_REVIEW_DB_ENABLED !== "true") return respond({ error: "unavailable" }, 503, user.cookies);
      if (["pending", "password_set"].includes(user.registration) || user.passwordRequired || !await inviteLookup(user.email))
        return respond({ error: "registration_incomplete" }, 403, user.cookies);
      const review = validateReview(input);
      if (!review) return respond({ error: "invalid_request" }, 400, user.cookies);
      if (!await take([["alpha_review", user.id]], 60, 10, "review_rate_limit"))
        return respond({ error: "rate_limited" }, 429, user.cookies);
      const response = await rpc("fp_alpha_submit_review", { p_request_id: review.requestId, p_account_id: user.id,
        p_kind: review.kind, p_restaurant_id: review.restaurantId, p_message: review.message }, { admin: true, requestStage: "review_submit" });
      if (!response.ok) return respond({ error: "upstream_failed" }, 502, user.cookies);
      const result = await response.json();
      return respond(result, result?.error ? 409 : 200, user.cookies);
    }
    if (action === "password-code") {
      if (!config.passwordEnabled) return respond({ error: "password_unavailable" }, 403, user.cookies);
      const captcha = await verifyCaptcha(input.captchaToken);
      if (captcha === null) return respond({ error: "captcha_unavailable" }, 503, user.cookies);
      if (!captcha) return respond({ error: "captcha_required" }, 403, user.cookies);
      stage = "password_code";
      const preferred = accountEmailLocale(input.locale);
      const response = await issueOtp(user.email, false, preferred, "password", user.id, user.token,
        { native: bearerMode });
      for (const value of user.cookies) response.headers.append("Set-Cookie", value);
      return response;
    }
    if (action === "password-set") {
      if (!config.passwordEnabled) return respond({ error: "password_unavailable" }, 403, user.cookies);
      stage = "password_policy";
      if (!validPassword(input.password)) return respond({ error: "weak_password" }, 400, user.cookies);
      if (input.currentPassword !== undefined && input.currentPassword !== null &&
          (typeof input.currentPassword !== "string" || input.currentPassword.length > 256))
        return respond({ error: "invalid_credentials" }, 400, user.cookies);
      const resetNonce = input.reset === true
        ? (bearerMode
          ? await bearerResetChallenge(env.ACCOUNT_RATE_SECRET, input.challengeToken, user.id, user.email, user.token)
          : await validResetChallenge(env.ACCOUNT_RATE_SECRET, request, user.id, user.email, user.token))
        : null;
      if (input.reset === true && !resetNonce)
        return respond({ error: "reauthentication_required" }, 403, user.cookies);
      if (resetNonce && !await take([["reset_consume", resetNonce]], 15, 1, "reset_consume"))
        return respond({ error: "reauthentication_required" }, 403, user.cookies);
      const firstSet = !user.hasPassword;
      const setupNonce = firstSet && !resetNonce && !bearerMode
        ? await validSetupChallenge(env.ACCOUNT_RATE_SECRET, request, user.id, user.email, user.token) : null;
      if (firstSet && !resetNonce && !setupNonce) {
        // A pending placeholder must prove mailbox ownership too; registration
        // state alone is never sufficient to set the first real password.
        stage = "password_challenge";
        const passwordNonce = bearerMode
          ? await bearerChallenge(env.ACCOUNT_RATE_SECRET, input.challengeToken, "password",
            user.id, user.email, input.code || "", user.token)
          : await validPasswordChallenge(env.ACCOUNT_RATE_SECRET, request,
            user.id, user.email, input.code || "", user.token);
        // The 15-minute fixed window outlives the 10-minute challenge TTL, so a
        // window reset cannot make the same challenge valid again.
        if (!passwordNonce || !await take([["password_consume", passwordNonce]], 15, 1, "password_consume"))
          return respond({ error: "reauthentication_required" }, 403, user.cookies);
      }
      if (!firstSet && !resetNonce && !input.currentPassword)
        return respond({ error: "reauthentication_required" }, 403, user.cookies);
      stage = "password_set_rate_limit";
      if (!await take([["password_set", user.id]], 10, 10, "password_set_rate_limit"))
        return respond({ error: "rate_limited" }, 429, user.cookies);
      if (setupNonce && !await take([["setup_consume", setupNonce]], 15, 1, "setup_consume"))
        return respond({ error: "reauthentication_required" }, 403, user.cookies);
      if (resetNonce) {
        stage = "password_revoke_others";
        const revoked = await upstream("/auth/v1/logout?scope=others",
          { method: "POST", token: user.token, requestStage: "password_revoke_others" });
        if (!revoked.ok) throw new AccountFailure("password_revoke_others", "upstream_rejected", revoked.status);
      }
      stage = "password_set";
      // Supabase stores an unknown placeholder password for passwordless
      // signups. Only that first real password may use the admin API; accounts
      // that already have a password must prove it through the normal endpoint.
      const result = firstSet
        ? await upstream(`/auth/v1/admin/users/${user.id}`, { method: "PUT", admin: true,
          requestStage: "password_set", body: { password: input.password } })
        : await upstream("/auth/v1/user", { method: "PUT", token: user.token, requestStage: "password_set", body: {
          password: input.password,
          ...(input.currentPassword ? { current_password: input.currentPassword } : {})
        } });
      if ([400, 401, 403].includes(result.status))
        return respond({ error: "invalid_credentials" }, 400, user.cookies);
      if (result.status === 422) {
        let message = "";
        try { message = String((await result.json())?.msg || ""); } catch { /* opaque provider error */ }
        return respond({ error: /weak|strength|length|character/i.test(message) ? "weak_password" : "password_rejected" },
          400, user.cookies);
      }
      if (!result.ok) throw new AccountFailure("password_set", "upstream_rejected", result.status);
      stage = "password_metadata";
      let metadata;
      for (let attempt = 0; attempt < 2; attempt++) {
        metadata = await upstream(`/auth/v1/admin/users/${user.id}`, {
          method: "PUT", admin: true, requestStage: "password_metadata", body: {
            app_metadata: { ...user.appMetadata, food_passport_password_set: true,
              food_passport_password_required: false,
              ...(user.registration === "pending" ? { food_passport_registration: "password_set" } : {}) }
          }
        });
        if (metadata.ok) break;
      }
      if (!metadata.ok) {
        // The password may already be active. Burn the challenge, report
        // failure, and require a fresh OTP; never retry the old challenge.
        reportFailure(new AccountFailure("password_metadata", "upstream_rejected", metadata.status), stage);
        return respond({ error: "account_unavailable" }, 503, bearerMode ? [] :
          [...user.cookies, cookie(COOKIE.password, "", 0), cookie(COOKIE.setup, "", 0), cookie(COOKIE.reset, "", 0)]);
      }
      if (resetNonce) {
        stage = "password_revoke";
        const revoked = await upstream("/auth/v1/logout?scope=global",
          { method: "POST", token: user.token, requestStage: "password_revoke" });
        if (!revoked.ok) throw new AccountFailure("password_revoke", "upstream_rejected", revoked.status);
        return respond({ passwordSet: true, signedOut: true }, 200, bearerMode ? [] :
          [...clearedCookies, cookie(COOKIE.password, "", 0), cookie(COOKIE.reset, "", 0)]);
      }
      return respond({ passwordSet: true, hasPassword: true }, 200, bearerMode ? [] :
        [...user.cookies, cookie(COOKIE.password, "", 0), cookie(COOKIE.setup, "", 0)]);
    }
    if (action === "delete-code") {
      // This authenticated path can update metadata before requesting a deletion OTP.
      stage = "locale";
      const preferred = accountEmailLocale(input.locale);
      const saved = await upstream("/auth/v1/user", { method: "PUT", token: user.token, requestStage: "locale",
        body: { data: { ...user.userMetadata, email_locale: preferred } } });
      if (!saved.ok) throw new AccountFailure("locale", "upstream_rejected", saved.status);
      const response = await issueOtp(user.email, false, preferred, "delete", user.id, user.token,
        { native: bearerMode });
      for (const value of user.cookies) response.headers.append("Set-Cookie", value);
      return response;
    }
    if (action === "logout") {
      stage = "logout";
      const response = await upstream("/auth/v1/logout?scope=local",
        { method: "POST", token: user.token, requestStage: "logout" });
      return respond({ signedOut: true, sessionRevoked: response.ok }, 200, clearedCookies);
    }
    if (action === "delete") {
      // A regular sign-in OTP cannot authorize deletion, even if Auth would accept it.
      stage = "delete_challenge";
      if (bearerMode) {
        const deleteNonce = await bearerChallenge(env.ACCOUNT_RATE_SECRET, input.challengeToken,
          "delete", user.id, user.email, input.code, user.token);
        if (!deleteNonce) return respond({ error: "invalid_code" }, 400, user.cookies);
        const fresh = await verifyOtp(user.email, input.code);
        if (fresh?.user.id !== user.id) return respond({ error: "invalid_code" }, 400, user.cookies);
        if (!await take([["delete_consume", deleteNonce]], 15, 1, "delete_consume"))
          return respond({ error: "invalid_code" }, 400, user.cookies);
        stage = "delete_user";
        const result = await upstream(`/auth/v1/admin/users/${user.id}`,
          { method: "DELETE", admin: true, requestStage: "delete_user" });
        if (!result.ok) throw new AccountFailure("delete_user", "upstream_rejected", result.status);
        if (env.POSTCARDS_CLOUD_STORAGE_ENABLED === "true") await purgeUserPostcardObjects(env, user.id, fetcher).catch(() => {});
        return respond({ deleted: true }, 200, []);
      }
      if (!await validDeletionChallenge(env.ACCOUNT_RATE_SECRET, request, user.id, user.email, input.code))
        return respond({ error: "invalid_code" }, 400, user.cookies);
      const fresh = await verifyOtp(user.email, input.code);
      if (fresh?.user.id !== user.id) return respond({ error: "invalid_code" }, 400, user.cookies);
      stage = "delete_user";
      const result = await upstream(`/auth/v1/admin/users/${user.id}`,
        { method: "DELETE", admin: true, requestStage: "delete_user" });
      if (!result.ok) throw new AccountFailure("delete_user", "upstream_rejected", result.status);
      if (env.POSTCARDS_CLOUD_STORAGE_ENABLED === "true") await purgeUserPostcardObjects(env, user.id, fetcher).catch(() => {});
      return respond({ deleted: true }, 200, clearedCookies);
    }
    if (action === "session" || action === "state" && read) {
      stage = "state_read";
      const response = await rpc("fp_account_read", {}, { token: user.token, requestStage: "state_read" });
      if (!response.ok) {
        if (response.status === 401) return respond({ error: "authentication_required" }, 401, user.cookies);
        if (response.status === 403) return respond({ error: "invite_required" }, 403, user.cookies);
        throw new AccountFailure("state_read", "upstream_rejected", response.status);
      }
      let record;
      try {
        record = await response.json();
      } catch {
        throw new AccountFailure("state_read", "invalid_json", response.status);
      }
      return respond(action === "session" ? { authenticated: true, id: user.id, email: user.email,
        nickname: record.nickname || null, uid: record.uid || null,
        emailLocale: user.emailLocale, registration: user.registration, hasPassword: user.hasPassword,
        google: user.google, passwordRequired: user.passwordRequired,
        passwordSetup: !bearerMode && user.passwordRequired &&
          Boolean(await validSetupChallenge(env.ACCOUNT_RATE_SECRET, request, user.id, user.email, user.token)) } : record,
      200, user.cookies);
    }
    if (action === "locale") {
      stage = "locale";
      const preferred = accountEmailLocale(input.locale);
      const response = await upstream("/auth/v1/user", { method: "PUT", token: user.token, requestStage: "locale",
        body: { data: { ...user.userMetadata, email_locale: preferred } } });
      if (!response.ok) throw new AccountFailure("locale", "upstream_rejected", response.status);
      return respond({ emailLocale: preferred }, 200, user.cookies);
    }
    if (action === "nickname") {
      if (user.passwordRequired) return respond({ error: "registration_incomplete" }, 403, user.cookies);
      stage = "nickname";
      const name = typeof input.nickname === "string" ? input.nickname.trim() : "";
      if (!validNickname(name)) return respond({ error: "invalid_nickname" }, 400, user.cookies);
      // The DB gate intentionally rejects pending/password_set writes. Finish
      // registration before the nickname RPC, using this authenticated,
      // server-validated path only; ordinary writes remain gated.
      if ((user.hasPassword && user.registration !== "complete") ||
          (user.registration === "pending" && user.appMetadata?.food_passport_passwordless === true)) {
        stage = "registration_complete";
        const saved = await upstream(`/auth/v1/admin/users/${user.id}`, { method: "PUT", admin: true,
          requestStage: "registration_complete", body: { app_metadata: {
            ...user.appMetadata, food_passport_registration: "complete",
            food_passport_password_required: false
          } } });
        if (!saved.ok) throw new AccountFailure("registration_complete", "upstream_rejected", saved.status);
      }
      const result = await rpc("fp_account_nickname", { p_name: name }, { token: user.token, requestStage: "nickname" });
      if (!result.ok) {
        if (result.status === 401) return respond({ error: "authentication_required" }, 401, user.cookies);
        if (result.status === 403) return respond({ error: "invite_required" }, 403, user.cookies);
        throw new AccountFailure("nickname", "upstream_rejected", result.status);
      }
      let nickname;
      try {
        nickname = await result.json();
      } catch {
        throw new AccountFailure("nickname", "invalid_json", result.status);
      }
      return respond({ nickname }, 200, user.cookies);
    }
    if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0 || !input.snapshot) {
      return respond({ error: "invalid_snapshot" }, 400, user.cookies);
    }
    let snapshot;
    try { snapshot = accountSnapshot(input.snapshot); }
    catch { return respond({ error: "invalid_snapshot" }, 400, user.cookies); }
    // The worker sends only the allowlisted account fields to the database.
    stage = "state_write";
    const response = await rpc("fp_account_write", { p_expected: input.expectedRevision, p_snapshot: snapshot },
      { token: user.token, requestStage: "state_write" });
    if (!response.ok) {
      // Authentication and account creation succeeded; a rejected snapshot is
      // a sync problem, not an account outage. Let the client keep the session.
      if (response.status === 400) return respond({ error: "invalid_snapshot" }, 400, user.cookies);
      if (response.status === 401) return respond({ error: "authentication_required" }, 401, user.cookies);
      if (response.status === 403) return respond({ error: "invite_required" }, 403, user.cookies);
      throw new AccountFailure("state_write", "upstream_rejected", response.status);
    }
    let saved;
    try {
      saved = await response.json();
    } catch {
      throw new AccountFailure("state_write", "invalid_json", response.status);
    }
    return respond(saved, 200, user.cookies);
  } catch (error) {
    reportFailure(error, stage);
    return error instanceof SyntaxError ? respond({ error: "invalid_body" }, 400) : respond({ error: "account_unavailable" }, 503);
  }
}

