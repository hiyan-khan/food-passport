// Phase 4 isolated real-AI test station: single-password server-side gate plus
// an isolated test identity whose travel/passport state and postcard jobs live
// only in the approved isolated test database. Production account routes are
// never enabled or weakened by this module.

import { validateUserState } from "../app/passport/model.mjs";

const SESSION_COOKIE = "__Host-fp-test-session";
const LOCAL_SESSION_COOKIE = "fp-test-session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const encoder = new TextEncoder();
const PRODUCTION_HOSTS = new Set(["culipassia.com", "www.culipassia.com", "foodpassport.net", "www.foodpassport.net", "food-passport-dyk.pages.dev"]);
const DEMO_SUFFIX = ".food-passport-demo-preview.pages.dev";

function list(value) {
  return String(value || "").split(",").map((item) => item.trim().toLowerCase()).filter(Boolean);
}
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      Vary: "Cookie",
      ...headers
    }
  });
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function base64UrlToBytes(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
async function sign(secret, value) {
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(value));
  return bytesToBase64Url(new Uint8Array(signature));
}
async function verify(secret, value, signature) {
  try {
    return await crypto.subtle.verify("HMAC", await hmacKey(secret), base64UrlToBytes(signature), encoder.encode(value));
  } catch { return false; }
}
async function equalSecret(left, right) {
  const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", encoder.encode(String(left))), crypto.subtle.digest("SHA-256", encoder.encode(String(right)))]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let index = 0; index < x.length; index++) diff |= x[index] ^ y[index];
  return diff === 0;
}
function readCookie(request, name) {
  const prefix = name + "=";
  const part = (request.headers.get("cookie") || "").split(";").map((item) => item.trim()).find((item) => item.startsWith(prefix));
  try { return part ? decodeURIComponent(part.slice(prefix.length)) : ""; } catch { return ""; }
}
function cookieName(request) { return new URL(request.url).protocol === "https:" ? SESSION_COOKIE : LOCAL_SESSION_COOKIE; }
function sessionCookie(request, token, maxAgeSeconds) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${cookieName(request)}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

export function isTestStationMode(env = {}) {
  return env?.TEST_STATION_MODE === "true";
}

export function testStationConfig(env = {}, request = null) {
  if (!isTestStationMode(env)) return null;
  if (!request) return null;
  const url = new URL(request.url);
  const hostname = url.hostname.toLowerCase();
  const host = url.host.toLowerCase();
  const allowed = list(env.TEST_STATION_ALLOWED_HOSTS);
  if (PRODUCTION_HOSTS.has(hostname) || hostname === "food-passport-demo-preview.pages.dev" || hostname.endsWith(DEMO_SUFFIX)) return null;
  if (!allowed.length || !allowed.includes(host)) return null;
  if (typeof env.TEST_STATION_PASSWORD !== "string" || env.TEST_STATION_PASSWORD.length < 12 || env.TEST_STATION_PASSWORD.length > 256) return null;
  if (typeof env.TEST_STATION_SESSION_SECRET !== "string" || env.TEST_STATION_SESSION_SECRET.length < 32 || env.TEST_STATION_SESSION_SECRET === env.TEST_STATION_PASSWORD) return null;
  // A password-only test station is acceptable; optional outer Access can still
  // be layered by Cloudflare without changing this gate.
  const accountId = String(env.TEST_STATION_ACCOUNT_ID || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(accountId)) return null;
  if (String(env.SUPABASE_URL || "") !== "https://cvamoknezejnuqloxpat.supabase.co") return null;
  if (typeof env.SUPABASE_SERVICE_ROLE_KEY !== "string" || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return {
    host, hostname, allowed,
    password: env.TEST_STATION_PASSWORD,
    sessionSecret: env.TEST_STATION_SESSION_SECRET,
    accountId, stationId: String(env.TEST_STATION_ID || "postcards-test-station").slice(0, 100),
    email: String(env.TEST_STATION_EMAIL || "test-station@local.invalid").trim().toLowerCase(),
    nickname: String(env.TEST_STATION_NICKNAME || "Test Traveler").slice(0, 32),
    uid: String(env.TEST_STATION_UID || "TEST0001").slice(0, 24),
    supabaseUrl: String(env.SUPABASE_URL).replace(/\/+$/, ""),
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY
  };
}

export function testStationIdentity(env = {}) {
  return {
    id: String(env.TEST_STATION_ACCOUNT_ID || ""),
    email: String(env.TEST_STATION_EMAIL || "test-station@local.invalid").trim().toLowerCase(),
    uid: String(env.TEST_STATION_UID || "TEST0001")
  };
}

function serviceHeaders(config) {
  const headers = { apikey: config.serviceKey, "Content-Type": "application/json", Accept: "application/json" };
  if (config.serviceKey.startsWith("eyJ")) headers.Authorization = `Bearer ${config.serviceKey}`;
  return headers;
}

async function rpc(config, name, body, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(`${config.supabaseUrl}/rest/v1/rpc/${name}`, {
      method: "POST", redirect: "manual", headers: serviceHeaders(config), body: JSON.stringify(body || {})
    });
  } catch { throw new Error("test_station_store_unavailable"); }
  if (!response || response.type === "opaqueredirect" || !response.ok) throw new Error("test_station_store_unavailable");
  try { return await response.json(); } catch { throw new Error("test_station_store_unavailable"); }
}

export async function readTestStationState(env, stationId = null, fetchImpl = fetch) {
  const request = new Request(`https://${list(env.TEST_STATION_ALLOWED_HOSTS)[0] || "localhost"}/`);
  const config = { supabaseUrl: String(env.SUPABASE_URL).replace(/\/+$/, ""), serviceKey: env.SUPABASE_SERVICE_ROLE_KEY };
  if (!stationId) stationId = String(env.TEST_STATION_ID || "postcards-test-station");
  return rpc(config, "fp_postcard_test_state_read", { p_station_id: stationId }, fetchImpl);
}
export async function writeTestStationState(env, { stationId = null, expectedRevision, snapshot }, fetchImpl = fetch) {
  const config = { supabaseUrl: String(env.SUPABASE_URL).replace(/\/+$/, ""), serviceKey: env.SUPABASE_SERVICE_ROLE_KEY };
  if (!stationId) stationId = String(env.TEST_STATION_ID || "postcards-test-station");
  return rpc(config, "fp_postcard_test_state_write", { p_station_id: stationId, p_expected: expectedRevision, p_snapshot: snapshot }, fetchImpl);
}

// Isolated console store for the test station admin (separate from production
// admin state). Uses service-role-only RPCs added by the Phase 3/4 migration.
export function createTestStationConsoleStore(env = {}, fetcher = fetch) {
  const base = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || typeof key !== "string" || !key) return null;
  const headers = { apikey: key, "Content-Type": "application/json", Accept: "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  async function call(name, body) {
    let response;
    try {
      response = await fetcher(`${base}/rest/v1/rpc/${name}`, { method: "POST", redirect: "manual", headers, body: JSON.stringify(body || {}) });
    } catch { throw new Error("store_unavailable"); }
    if (!response || response.type === "opaqueredirect" || !response.ok) throw new Error("store_unavailable");
    return response.json();
  }
  return {
    async read() {
      const row = await call("fp_postcard_test_console_read", {});
      if (!row || !Number.isSafeInteger(Number(row.version)) || !row.state) throw new Error("store_uninitialized");
      return { version: Number(row.version), state: row.state };
    },
    async write(version, state) {
      return (await call("fp_postcard_test_console_write", { p_version: Number(version), p_state: state })) === true;
    }
  };
}

async function createSessionToken(config, nowMs = Date.now()) {
  const exp = nowMs + SESSION_TTL_MS;
  const nonce = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(16)));
  const payload = `v1.${exp}.${nonce}`;
  const signature = await sign(config.sessionSecret, `culipassia-test-station|${payload}`);
  return `${payload}.${signature}`;
}
async function verifySession(request, config, nowMs = Date.now()) {
  const token = readCookie(request, cookieName(request));
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return false;
  const exp = Number(parts[1]);
  if (!Number.isSafeInteger(exp) || exp <= nowMs || exp > nowMs + SESSION_TTL_MS + 60000) return false;
  const payload = parts.slice(0, 3).join(".");
  if (!await verify(config.sessionSecret, `culipassia-test-station|${payload}`, parts[3])) return false;
  return true;
}

function gateHtml() {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive"><title>Culipassia · Test Station</title>
<style>
:root{color-scheme:light dark;--bg:#f6f1e4;--card:#fffdf7;--ink:#3d2f28;--muted:#7a6a5c;--accent:#2f5149;--line:#e4d8c3}
@media(prefers-color-scheme:dark){:root{--bg:#171c1a;--card:#202a26;--ink:#f2eadb;--muted:#b7aa98;--accent:#e4c28f;--line:#3d4a44}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--ink);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans SC",sans-serif}
.card{width:min(100%,420px);background:var(--card);border:1px solid var(--line);border-radius:22px;padding:28px 24px;box-shadow:0 18px 50px rgba(40,30,20,.08)}
.mark{width:52px;height:52px;border-radius:50%;background:var(--accent);color:var(--card);display:grid;place-items:center;font:700 22px/1 Georgia,serif;margin-bottom:14px}
h1{font-size:22px;margin:0 0 6px;font-weight:600}p{margin:0 0 18px;color:var(--muted);font-size:13px}
label{display:block;font-size:13px;font-weight:600;margin-bottom:6px}input{width:100%;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:transparent;color:var(--ink);font:inherit;font-size:16px}
button{width:100%;margin-top:14px;padding:12px 16px;border:0;border-radius:12px;background:var(--accent);color:#fff;font:inherit;font-weight:650;cursor:pointer}button:disabled{opacity:.55}
.error{min-height:22px;margin-top:10px;color:#b3472e;font-size:13px}.note{margin:16px 0 0;font-size:11px;color:var(--muted)}
</style></head><body><main class="card"><div class="mark" aria-hidden="true">C</div>
<h1>Culipassia · Test Station</h1>
<p>Private real-AI testing environment · 内部真实测试站 · 社内テスト環境</p>
<form id="form"><label for="password">Test password · テストパスワード · 测试密码</label>
<input id="password" name="password" type="password" autocomplete="current-password" required minlength="12" maxlength="256" autofocus>
<button id="submit" type="submit">Enter · 进入 · 入る</button><p id="error" class="error" role="status"></p></form>
<p class="note">Isolated test data only. No production accounts, invitations, email codes or Google login are used here.</p></main>
<script>
const form=document.getElementById('form'),input=document.getElementById('password'),error=document.getElementById('error'),submit=document.getElementById('submit');
form.addEventListener('submit',async(event)=>{event.preventDefault();error.textContent='';submit.disabled=true;try{const response=await fetch('/api/test-station/login',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:input.value})});if(!response.ok){error.textContent=response.status===401?'Incorrect password · パスワードが違います · 密码错误':'暂时无法访问 · 一時的に利用できません · 暂不可用';return;}location.replace('/');}catch{error.textContent='Network error · 通信エラー · 网络错误';}finally{submit.disabled=false;}});
</script></body></html>`;
}

async function readJsonBody(request, maxBytes = 272000) {
  if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) return null;
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > maxBytes) return null;
  let text;
  try { text = await request.text(); } catch { return null; }
  if (text.length > maxBytes) return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch { return null; }
}

function originOk(request) {
  const url = new URL(request.url);
  return request.headers.get("Origin") === url.origin;
}

function validSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return false;
  if (Object.hasOwn(snapshot, "postcards")) return false;
  const text = JSON.stringify(snapshot);
  if (text.length > 262144 || /data:image\//i.test(text)) return false;
  if (text.includes('"photos"') || text.includes('"photoData"')) return false;
  return validateUserState(snapshot).valid;
}

export async function handleTestStationAccount(request, env, config) {
  const url = new URL(request.url);
  const action = url.pathname.split("/").pop();
  const method = request.method;
  if (action === "status" && method === "GET") {
    return json({ available: true, passwordEnabled: false, googleEnabled: false, emailUiEnabled: false,
      captchaRequired: false, captchaSiteKey: "", nativeBearerEnabled: false, nativeGoogleIdTokenEnabled: false });
  }
  if (method !== "GET" && !originOk(request)) return json({ error: "invalid_origin" }, 403);
  if (action === "session" && method === "GET") {
    return json({ authenticated: true, id: config.accountId, email: config.email, nickname: config.nickname,
      uid: config.uid, emailLocale: "zh-CN", registration: "complete", hasPassword: true, google: false,
      passwordRequired: false, passwordSetup: false });
  }
  if (action === "state" && method === "GET") {
    try {
      const record = await readTestStationState(env, config.stationId);
      return json({ revision: Number(record?.revision || 0), snapshot: record?.snapshot || null });
    } catch { return json({ error: "test_station_store_unavailable" }, 503); }
  }
  if (action === "state" && method === "POST") {
    const input = await readJsonBody(request);
    if (!input || !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0 || !validSnapshot(input.snapshot)) {
      return json({ error: "invalid_snapshot" }, 400);
    }
    try {
      const result = await writeTestStationState(env, { stationId: config.stationId, expectedRevision: input.expectedRevision, snapshot: input.snapshot });
      return json(result && typeof result === "object" ? result : { conflict: true });
    } catch { return json({ error: "test_station_store_unavailable" }, 503); }
  }
  if (action === "locale" && method === "POST") {
    const input = await readJsonBody(request, 4096);
    if (!input) return json({ error: "invalid_request" }, 400);
    return json({ ok: true });
  }
  if (action === "nickname" && method === "POST") {
    const input = await readJsonBody(request, 4096);
    if (!input || typeof input.nickname !== "string" || !input.nickname.trim() || input.nickname.length > 32) return json({ error: "invalid_request" }, 400);
    return json({ ok: true });
  }
  if (action === "logout" && method === "POST") {
    return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(request, "", 0) });
  }
  if (["delete-code", "delete"].includes(action)) return json({ error: "test_station_managed" }, 403);
  return json({ error: "invalid_action" }, method === "GET" || method === "POST" ? 404 : 405);
}

export async function handleTestStationRequest(request, env, ctx = null) {
  if (!isTestStationMode(env)) return null;
  const url = new URL(request.url);
  const path = url.pathname;
  const config = testStationConfig(env, request);
  if (!config) {
    if (path.startsWith("/api/")) return json({ error: "test_station_unavailable" }, 503);
    return new Response("Test station unavailable.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow, noarchive" } });
  }
  if (path === "/test-access") {
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { Allow: "GET" } });
    if (await verifySession(request, config)) return new Response(null, { status: 302, headers: { Location: "/", "Cache-Control": "no-store" } });
    return new Response(gateHtml(), { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow, noarchive", "Content-Security-Policy": "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" } });
  }
  if (path === "/api/test-station/status" && request.method === "GET") {
    return json({ enabled: true, authenticated: await verifySession(request, config) });
  }
  if (path === "/api/test-station/login") {
    if (request.method !== "POST") return json({ error: "invalid_action" }, 405);
    if (!originOk(request)) return json({ error: "invalid_origin" }, 403);
    const input = await readJsonBody(request, 2048);
    if (!input || typeof input.password !== "string" || input.password.length > 256) return json({ error: "invalid_password" }, 400);
    if (!await equalSecret(input.password, config.password)) {
      await new Promise((resolve) => setTimeout(resolve, 350));
      return json({ error: "invalid_password" }, 401);
    }
    const token = await createSessionToken(config);
    return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(request, token, Math.floor(SESSION_TTL_MS / 1000)) });
  }
  if (path === "/api/test-station/logout" && request.method === "POST") {
    if (!originOk(request)) return json({ error: "invalid_origin" }, 403);
    return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(request, "", 0) });
  }
  if (!await verifySession(request, config)) {
    if (path.startsWith("/api/")) return json({ error: "test_station_auth_required" }, 401);
    if (request.method === "GET" || request.method === "HEAD") {
      return new Response(null, { status: 302, headers: { Location: "/test-access", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow, noarchive" } });
    }
    return json({ error: "test_station_auth_required" }, 401);
  }
  if (path.startsWith("/api/account/")) {
    const action = path.slice("/api/account/".length);
    if (!/^[a-z-]+$/.test(action)) return json({ error: "not_found" }, 404);
    return handleTestStationAccount(request, env, config);
  }
  if (path.startsWith("/api/account") || path === "/api/account") return json({ error: "not_found" }, 404);
  // Expose config through a non-sensitive helper for restricted-pages routing.
  request.__testStationConfig = config;
  return null;
}

export const TEST_STATION_DEFAULTS = Object.freeze({
  passwordMinLength: 12, cookie: SESSION_COOKIE, sessionTtlMs: SESSION_TTL_MS,
  accountEmail: "test-station@local.invalid", accountNickname: "Test Traveler"
});
