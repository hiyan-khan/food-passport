import assert from "node:assert/strict";
import test from "node:test";
import { GoogleIdTokenError, clearGoogleKeyCache, sha256Hex, verifyGoogleIdToken }
  from "../server/google-id-token.mjs";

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

function encode(value) {
  const bytes = typeof value === "string" ? encoder.encode(value) : value;
  return Buffer.from(bytes).toString("base64url");
}
async function token({ header = { alg: "RS256", kid: "test-kid", typ: "JWT" }, payload, privateKey = keys.privateKey }) {
  const head = encode(JSON.stringify(header));
  const body = encode(JSON.stringify(payload));
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, encoder.encode(`${head}.${body}`));
  return `${head}.${body}.${encode(new Uint8Array(signature))}`;
}
function payload(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: "https://accounts.google.com", aud: audience, exp: now + 3600, iat: now,
    sub: "google-subject-1", email: "native@example.invalid", email_verified: true,
    nonce: "pending", ...overrides
  };
}
async function valid(tag = "nonce-1") {
  const rawNonce = tag.padEnd(64, "0").slice(0, 64);
  const body = payload({ nonce: await sha256Hex(rawNonce) });
  return { idToken: await token({ payload: body }), rawNonce, payload: body };
}
function certs({ kid = "test-kid", jwk = publicJwk, status = 200 } = {}) {
  const fetcher = async (target, options) => {
    assert.equal(target, "https://www.googleapis.com/oauth2/v3/certs");
    assert.equal(options.redirect, "manual");
    if (status !== 200) return Response.json({ error: "unavailable" }, { status });
    return new Response(JSON.stringify({ keys: [{ ...jwk, kid, alg: "RS256", use: "sig" }] }),
      { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=600" } });
  };
  return fetcher;
}

test("Google ID token verifier accepts valid RS256 issuer/audience/expiry/nonce", async () => {
  clearGoogleKeyCache();
  const { idToken, rawNonce, payload: claims } = await valid();
  const verified = await verifyGoogleIdToken({ idToken, rawNonce, audiences: [audience], fetcher: certs() });
  assert.equal(verified.sub, claims.sub);
  assert.equal(verified.aud, audience);
});

test("Google ID token verifier rejects wrong nonce, issuer, audience, expiry and signature", async () => {
  const { idToken, rawNonce } = await valid("nonce-good");
  const cases = [
    ["wrong nonce", { idToken, rawNonce: "x".repeat(64) }],
    ["issuer", { idToken: await token({ payload: payload({ iss: "https://evil.example", nonce: await sha256Hex(rawNonce) }) }), rawNonce }],
    ["audience", { idToken: await token({ payload: payload({ aud: "other-client.apps.googleusercontent.com", nonce: await sha256Hex(rawNonce) }) }), rawNonce }],
    ["expired", { idToken: await token({ payload: payload({ exp: Math.floor(Date.now() / 1000) - 1, nonce: await sha256Hex(rawNonce) }) }), rawNonce }],
    ["future iat", { idToken: await token({ payload: payload({ iat: Math.floor(Date.now() / 1000) + 300, nonce: await sha256Hex(rawNonce) }) }), rawNonce }],
    ["bad signature", { idToken: await token({ payload: payload({ nonce: await sha256Hex(rawNonce) }), privateKey: otherKeys.privateKey }), rawNonce }],
    ["wrong key id", { idToken: await token({ header: { alg: "RS256", kid: "other-kid" }, payload: payload({ nonce: await sha256Hex(rawNonce) }) }), rawNonce }]
  ];
  for (const [label, input] of cases) {
    await assert.rejects(verifyGoogleIdToken({ ...input, audiences: [audience], fetcher: certs() }),
      (error) => error instanceof GoogleIdTokenError && error.category === "invalid_token", label);
  }
});

test("Google ID token verifier rejects non-RS256 algorithms and malformed tokens", async () => {
  const { rawNonce } = await valid("nonce-2");
  const nonce = await sha256Hex(rawNonce);
  for (const header of [{ alg: "none", kid: "test-kid" }, { alg: "HS256", kid: "test-kid" }, { alg: "RS256" }]) {
    const idToken = await token({ header, payload: payload({ nonce }) });
    await assert.rejects(verifyGoogleIdToken({ idToken, rawNonce, audiences: [audience], fetcher: certs() }),
      (error) => error instanceof GoogleIdTokenError && error.category === "invalid_token");
  }
  for (const idToken of ["", "a.b", `${"a".repeat(20)}.${"b".repeat(20)}.${"c".repeat(20)}`, "a".repeat(5000)]) {
    await assert.rejects(verifyGoogleIdToken({ idToken, rawNonce, audiences: [audience], fetcher: certs() }),
      (error) => error instanceof GoogleIdTokenError && error.category === "invalid_token");
  }
});

test("Google ID token verifier enforces authorized party azp when configured", async () => {
  const rawNonce = "azp-nonce".padEnd(64, "0");
  const validClaims = payload({ aud: audience, azp: androidClientId, nonce: await sha256Hex(rawNonce) });
  const verified = await verifyGoogleIdToken({ idToken: await token({ payload: validClaims }), rawNonce,
    audiences: [audience], authorizedParties: [androidClientId], fetcher: certs() });
  assert.equal(verified.azp, androidClientId);
  for (const claims of [
    payload({ aud: audience, nonce: await sha256Hex(rawNonce) }),
    payload({ aud: audience, azp: "other-android.apps.googleusercontent.com", nonce: await sha256Hex(rawNonce) }),
    payload({ aud: audience, azp: audience, nonce: await sha256Hex(rawNonce) })
  ]) {
    await assert.rejects(verifyGoogleIdToken({ idToken: await token({ payload: claims }), rawNonce,
      audiences: [audience], authorizedParties: [androidClientId], fetcher: certs() }),
    (error) => error instanceof GoogleIdTokenError && error.category === "invalid_token");
  }
});

test("Google ID token verifier supports audience arrays and rejects unverified email claim", async () => {
  const rawNonce = "audience-array-nonce".padEnd(64, "0");
  const claims = payload({ aud: ["another-client", audience], nonce: await sha256Hex(rawNonce) });
  const ok = await verifyGoogleIdToken({ idToken: await token({ payload: claims }), rawNonce,
    audiences: [audience], fetcher: certs() });
  assert.equal(ok.sub, claims.sub);
  const unverified = payload({ email_verified: false, nonce: await sha256Hex(rawNonce) });
  await assert.rejects(verifyGoogleIdToken({ idToken: await token({ payload: unverified }), rawNonce,
    audiences: [audience], fetcher: certs() }),
  (error) => error instanceof GoogleIdTokenError && error.category === "invalid_token");
});

test("Google ID token verifier fails closed when Google keys are unavailable", async () => {
  const { idToken, rawNonce } = await valid("nonce-3");
  await assert.rejects(verifyGoogleIdToken({ idToken, rawNonce, audiences: [audience],
    fetcher: certs({ status: 503 }) }),
  (error) => error instanceof GoogleIdTokenError && error.category === "keys_unavailable");
  await assert.rejects(verifyGoogleIdToken({ idToken, rawNonce, audiences: [],
    fetcher: certs() }),
  (error) => error instanceof GoogleIdTokenError && error.category === "keys_unavailable");
});
