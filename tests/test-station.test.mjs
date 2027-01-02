import assert from "node:assert/strict";
import test from "node:test";
import {
  handleTestStationRequest, isTestStationMode, testStationConfig, testStationIdentity
} from "../server/test-station.mjs";
import restrictedWorker from "../server/restricted-pages.mjs";

const HOST = "postcards-test.example.test";
const ORIGIN = `https://${HOST}`;
const SERVICE_KEY = "sb_secret_test_station_only";
const PASSWORD = "test-station-password-2027-very-long";
const SESSION_SECRET = "s".repeat(40);
const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111";

function env(overrides = {}) {
  return {
    TEST_STATION_MODE: "true",
    TEST_STATION_ALLOWED_HOSTS: HOST,
    TEST_STATION_PASSWORD: PASSWORD,
    TEST_STATION_SESSION_SECRET: SESSION_SECRET,
    TEST_STATION_ACCOUNT_ID: ACCOUNT_ID,
    TEST_STATION_ID: "postcards-test-station",
    TEST_STATION_EMAIL: "test-station@local.invalid",
    TEST_STATION_UID: "TEST0001",
    SUPABASE_URL: "https://cvamoknezejnuqloxpat.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    ...overrides
  };
}
function request(method, path, { body, cookie = "", origin = ORIGIN } = {}) {
  const headers = {};
  if (origin) headers.Origin = origin;
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return new Request(ORIGIN + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
function loginCookie(response) {
  return response.headers.get("set-cookie").split(";")[0];
}

test("test station config is fail-closed and never activates on production or Demo hosts", () => {
  assert.equal(isTestStationMode({}), false);
  assert.equal(testStationConfig({}, request("GET", "/")), null);
  for (const url of ["https://culipassia.com/", "https://foodpassport.net/", "https://food-passport-dyk.pages.dev/", "https://food-passport-demo-preview.pages.dev/", "https://other.food-passport-demo-preview.pages.dev/"]) {
    const req = new Request(url);
    assert.equal(testStationConfig(env(), req), null, `production/demo host rejected: ${url}`);
  }
  assert.equal(testStationConfig(env({ TEST_STATION_ALLOWED_HOSTS: "" }), request("GET", "/")), null);
  assert.equal(testStationConfig(env({ TEST_STATION_PASSWORD: "short" }), request("GET", "/")), null);
  assert.equal(testStationConfig(env({ TEST_STATION_SESSION_SECRET: "short" }), request("GET", "/")), null);
  assert.equal(testStationConfig(env({ TEST_STATION_ACCOUNT_ID: "not-a-uuid" }), request("GET", "/")), null);
  assert.equal(testStationConfig(env({ SUPABASE_URL: "https://ntlovpzuiurbhfnxgbql.supabase.co" }), request("GET", "/")), null, "production Supabase is rejected");
  const config = testStationConfig(env(), request("GET", "/"));
  assert.equal(config.accountId, ACCOUNT_ID);
  assert.equal(config.host, HOST);
  assert.deepEqual(testStationIdentity(env()), { id: ACCOUNT_ID, email: "test-station@local.invalid", uid: "TEST0001" });
});

test("test station single-password gate signs HttpOnly session cookies and protects account/state endpoints", async () => {
  const config = env();
  const unauth = await handleTestStationRequest(request("GET", "/"), config);
  assert.equal(unauth.status, 302);
  assert.equal(unauth.headers.get("location"), "/test-access");
  const gate = await handleTestStationRequest(request("GET", "/test-access"), config);
  assert.equal(gate.status, 200);
  assert.match(await gate.text(), /Test password/);
  const wrong = await handleTestStationRequest(request("POST", "/api/test-station/login", { body: { password: "wrong-password-0000" } }), config);
  assert.equal(wrong.status, 401);
  const login = await handleTestStationRequest(request("POST", "/api/test-station/login", { body: { password: PASSWORD } }), config);
  assert.equal(login.status, 200);
  const setCookie = login.headers.get("set-cookie");
  assert.match(setCookie, /^__Host-fp-test-session=/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /SameSite=Lax/);
  const cookie = loginCookie(login);

  const pass = await handleTestStationRequest(request("GET", "/", { cookie }), config);
  assert.equal(pass, null, "authenticated app request continues to normal static serving");
  const status = await (await handleTestStationRequest(request("GET", "/api/account/status", { cookie }), config)).json();
  assert.equal(status.available, true);
  assert.equal(status.googleEnabled, false);
  assert.equal(status.emailUiEnabled, false);
  const session = await (await handleTestStationRequest(request("GET", "/api/account/session", { cookie }), config)).json();
  assert.deepEqual({ id: session.id, email: session.email, nickname: session.nickname, uid: session.uid, authenticated: session.authenticated },
    { id: ACCOUNT_ID, email: "test-station@local.invalid", nickname: "Test Traveler", uid: "TEST0001", authenticated: true });

  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const name = String(url).split("/").at(-1);
    calls.push({ name, body: JSON.parse(init.body), headers: init.headers });
    if (String(url).includes(SERVICE_KEY)) throw new Error("secret leaked into URL");
    if (name === "fp_postcard_test_state_read") return Response.json({ revision: 0, snapshot: null });
    if (name === "fp_postcard_test_state_write") return Response.json({ conflict: false, revision: 1 });
    throw new Error("unexpected " + name);
  };
  try {
    const state = await (await handleTestStationRequest(request("GET", "/api/account/state", { cookie }), config)).json();
    assert.deepEqual(state, { revision: 0, snapshot: null });
    const snapshot = {
      schemaVersion: 3, locale: "zh-CN", passport: null, volumes: [], visits: [], awards: [], placements: [],
      favorites: [], settings: { reminders: false, postcardStyleId: "illustrated_travel_journal", dietaryPreferences: { halal: false, vegetarian: false } },
      favoriteTombstones: [], visitTombstones: []
    };
    const write = await handleTestStationRequest(request("POST", "/api/account/state", { cookie, body: { expectedRevision: 0, snapshot } }), config);
    assert.equal(write.status, 200);
    assert.deepEqual(await write.json(), { conflict: false, revision: 1 });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].headers.apikey, SERVICE_KEY);
    assert.equal(calls[0].body.p_station_id, "postcards-test-station");
    assert.equal(calls[1].body.p_expected, 0);

    const withPhoto = { ...snapshot, visits: [{ id: "v1", note: "x", photoData: "data:image/png;base64,AAAA" }] };
    const rejected = await handleTestStationRequest(request("POST", "/api/account/state", { cookie, body: { expectedRevision: 0, snapshot: withPhoto } }), config);
    assert.equal(rejected.status, 400);
    assert.deepEqual(await rejected.json(), { error: "invalid_snapshot" });
    const crossOrigin = await handleTestStationRequest(request("POST", "/api/account/state", { cookie, origin: "https://evil.example", body: { expectedRevision: 0, snapshot } }), config);
    assert.equal(crossOrigin.status, 403);
  } finally {
    globalThis.fetch = previousFetch;
  }
  const logout = await handleTestStationRequest(request("POST", "/api/account/logout", { cookie, body: {} }), config);
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get("set-cookie"), /Max-Age=0/);
});

test("restricted Pages worker gates the test station, uses the isolated identity and leaves production auth untouched", async () => {
  const testEnv = env({ ASSETS: { fetch: async () => new Response("app shell", { status: 200, headers: { "Content-Type": "text/html" } }) } });
  const login = await restrictedWorker.fetch(request("POST", "/api/test-station/login", { body: { password: PASSWORD } }), testEnv, {});
  assert.equal(login.status, 200);
  const cookie = loginCookie(login);
  const root = await restrictedWorker.fetch(request("GET", "/", { cookie }), testEnv, {});
  assert.equal(root.status, 200);
  assert.equal(await root.text(), "app shell");
  assert.equal(root.headers.get("cache-control"), "no-store");
  assert.equal(root.headers.get("vary"), "Cookie");
  const session = await restrictedWorker.fetch(request("GET", "/api/account/session", { cookie }), testEnv, {});
  assert.equal(session.status, 200);
  assert.equal((await session.json()).id, ACCOUNT_ID);
  const postcards = await restrictedWorker.fetch(request("GET", "/api/v1/postcards", { cookie }), testEnv, {});
  assert.equal(postcards.status, 200);
  const payload = await postcards.json();
  assert.equal(payload.cloud_sync, false);
  assert.deepEqual(payload.jobs, []);
  const unauthApi = await restrictedWorker.fetch(request("GET", "/api/v1/postcards"), testEnv, {});
  assert.equal(unauthApi.status, 401);
  assert.deepEqual(await unauthApi.json(), { error: "test_station_auth_required" });

  // Even with TEST_STATION_MODE=true, the production host is rejected.
  const prodEnv = env({ TEST_STATION_ALLOWED_HOSTS: "culipassia.com" });
  const prodRequest = new Request("https://culipassia.com/", { headers: { Origin: "https://culipassia.com" } });
  const prod = await restrictedWorker.fetch(prodRequest, prodEnv, {});
  assert.equal(prod.status, 503);
});
