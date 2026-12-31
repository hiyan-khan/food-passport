// Server-side verification for native Google ID tokens.
// The token is verified before it is forwarded to Supabase GoTrue:
// issuer, audience, expiry/issued-at, nonce (SHA-256 of the raw client nonce),
// RS256 signature against Google's JWKS and a short-lived key cache.
const CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const base64url = /^[A-Za-z0-9_-]+$/;
const MIN_KEY_REFRESH_MS = 30_000;
const MAX_KEY_CACHE_SECONDS = 3_600;
const MIN_KEY_CACHE_SECONDS = 60;

let keyCache = null;

export class GoogleIdTokenError extends Error {
  constructor(category) {
    super(category);
    this.name = "GoogleIdTokenError";
    this.category = category;
  }
}

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(String(value)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function decodeBase64url(segment) {
  if (typeof segment !== "string" || !segment || !base64url.test(segment) || segment.length % 4 === 1) return null;
  try {
    const padded = segment.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - segment.length % 4) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

function decodeJsonSegment(segment) {
  const bytes = decodeBase64url(segment);
  if (!bytes) throw new GoogleIdTokenError("invalid_token");
  try {
    const value = JSON.parse(decoder.decode(bytes));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not_object");
    return value;
  } catch {
    throw new GoogleIdTokenError("invalid_token");
  }
}

function sameHex(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

async function fetchGoogleKeys(fetcher) {
  let response;
  try {
    response = await fetcher(CERTS_URL, {
      method: "GET", redirect: "manual", headers: { Accept: "application/json" }
    });
  } catch {
    throw new GoogleIdTokenError("keys_unavailable");
  }
  if (!response || response.type === "opaqueredirect" ||
      (response.status >= 300 && response.status < 400) || !response.ok) {
    throw new GoogleIdTokenError("keys_unavailable");
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new GoogleIdTokenError("keys_unavailable");
  }
  if (!Array.isArray(data?.keys) || data.keys.length === 0) throw new GoogleIdTokenError("keys_unavailable");
  const keys = new Map();
  for (const jwk of data.keys) {
    if (!jwk || jwk.kty !== "RSA" || (jwk.use && jwk.use !== "sig") ||
        (jwk.alg && jwk.alg !== "RS256") || typeof jwk.kid !== "string" || !jwk.kid ||
        typeof jwk.n !== "string" || typeof jwk.e !== "string") continue;
    try {
      const key = await crypto.subtle.importKey("jwk",
        { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
      keys.set(jwk.kid, key);
    } catch {
      // Skip malformed keys; another usable key may still verify the token.
    }
  }
  if (keys.size === 0) throw new GoogleIdTokenError("keys_unavailable");
  const cacheControl = response.headers?.get?.("Cache-Control") || "";
  const match = /(?:^|,)\s*max-age=(\d+)/i.exec(cacheControl);
  const ttlSeconds = Math.min(MAX_KEY_CACHE_SECONDS, Math.max(MIN_KEY_CACHE_SECONDS,
    match ? Number(match[1]) : 600));
  return { keys, ttlMs: ttlSeconds * 1000 };
}

async function loadKeys(fetcher, useCache, force, nowMs) {
  if (useCache && keyCache && !force && nowMs < keyCache.expiresAt) return keyCache;
  const { keys, ttlMs } = await fetchGoogleKeys(fetcher);
  const record = { keys, fetchedAt: nowMs, expiresAt: nowMs + ttlMs };
  if (useCache) keyCache = record;
  return record;
}

export function clearGoogleKeyCache() {
  keyCache = null;
}

export async function verifyGoogleIdToken({
  idToken, rawNonce, audiences, authorizedParties = null, fetcher = fetch, now = Date.now()
} = {}) {
  if (typeof idToken !== "string" || idToken.length < 32 || idToken.length > 4096) {
    throw new GoogleIdTokenError("invalid_token");
  }
  const parts = idToken.split(".");
  if (parts.length !== 3 || !parts.every((part) => part && base64url.test(part))) {
    throw new GoogleIdTokenError("invalid_token");
  }
  if (!Array.isArray(audiences) || audiences.length === 0) throw new GoogleIdTokenError("keys_unavailable");
  if (typeof rawNonce !== "string" || rawNonce.length < 32 || rawNonce.length > 128) {
    throw new GoogleIdTokenError("invalid_token");
  }
  const header = decodeJsonSegment(parts[0]);
  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid || header.kid.length > 256) {
    throw new GoogleIdTokenError("invalid_token");
  }
  const payload = decodeJsonSegment(parts[1]);
  const nowSec = Math.floor(now / 1000);
  if (typeof payload.iss !== "string" || !ISSUERS.has(payload.iss)) throw new GoogleIdTokenError("invalid_token");
  const tokenAudiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!tokenAudiences.some((value) => typeof value === "string" && audiences.includes(value))) {
    throw new GoogleIdTokenError("invalid_token");
  }
  if (authorizedParties !== null) {
    if (!Array.isArray(authorizedParties) || authorizedParties.length === 0) {
      throw new GoogleIdTokenError("keys_unavailable");
    }
    if (typeof payload.azp !== "string" || !authorizedParties.includes(payload.azp)) {
      throw new GoogleIdTokenError("invalid_token");
    }
  }
  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || nowSec >= payload.exp) {
    throw new GoogleIdTokenError("invalid_token");
  }
  if (payload.nbf !== undefined && (typeof payload.nbf !== "number" || !Number.isFinite(payload.nbf) ||
      payload.nbf > nowSec + 60)) throw new GoogleIdTokenError("invalid_token");
  if (payload.iat !== undefined && (typeof payload.iat !== "number" || !Number.isFinite(payload.iat) ||
      payload.iat > nowSec + 60 || payload.exp - payload.iat > 3660)) {
    throw new GoogleIdTokenError("invalid_token");
  }
  if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 255) {
    throw new GoogleIdTokenError("invalid_token");
  }
  if (payload.email !== undefined &&
      (typeof payload.email !== "string" || payload.email_verified === false || payload.email_verified === "false")) {
    throw new GoogleIdTokenError("invalid_token");
  }
  const expectedNonce = await sha256Hex(rawNonce);
  if (!sameHex(payload.nonce, expectedNonce)) throw new GoogleIdTokenError("invalid_token");
  const signature = decodeBase64url(parts[2]);
  if (!signature || signature.length === 0) throw new GoogleIdTokenError("invalid_token");

  const useCache = fetcher === globalThis.fetch;
  let record = await loadKeys(fetcher, useCache, false, now);
  let key = record.keys.get(header.kid);
  if (!key && useCache && now - record.fetchedAt >= MIN_KEY_REFRESH_MS) {
    // Google rotates signing keys. Refresh at most once per throttle window so
    // random key ids cannot turn verification into an outbound fetch amplifier.
    record = await loadKeys(fetcher, useCache, true, now);
    key = record.keys.get(header.kid);
  }
  if (!key) throw new GoogleIdTokenError("invalid_token");
  let valid = false;
  try {
    valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature,
      encoder.encode(`${parts[0]}.${parts[1]}`));
  } catch {
    valid = false;
  }
  if (!valid) throw new GoogleIdTokenError("invalid_token");
  return payload;
}
