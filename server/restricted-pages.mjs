import { handleAccount } from "./account.mjs";

const noIndex = "noindex, nofollow, noarchive";
const encoder = new TextEncoder();
const digest = async (value) => new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));

async function permitted(header, password) {
  if (!header?.startsWith("Basic ") || header.length > 256) return false;
  const [actual, expected] = await Promise.all([digest(header.slice(6)), digest(btoa(`foodpassport:${password}`))]);
  let difference = 0;
  for (let index = 0; index < actual.length; index++) difference |= actual[index] ^ expected[index];
  return difference === 0;
}

function blocked(message, status) {
  const headers = {
    "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": noIndex
  };
  if (status === 401) headers["WWW-Authenticate"] = 'Basic realm="Food Passport private acceptance", charset="UTF-8"';
  return new Response(message, { status, headers });
}

export default {
  async fetch(request, env) {
    const password = env.RESTRICTED_SITE_PASSWORD;
    if (typeof password !== "string" || !/^[A-Za-z0-9_-]{32,128}$/.test(password)) {
      return blocked("Food Passport private acceptance is not configured.", 503);
    }
    if (!await permitted(request.headers.get("Authorization"), password)) {
      return blocked("Food Passport private acceptance requires sign-in.", 401);
    }
    const url = new URL(request.url);
    const path = url.pathname.match(/^\/api\/account\/([a-z-]+)$/);
    if (path) return handleAccount(request, env, path[1]);
    if (url.pathname.startsWith("/api/") || url.pathname === "/_worker.js") return blocked("Not found.", 404);
    if (!["GET", "HEAD"].includes(request.method)) return blocked("Method not allowed.", 405);
    const headers = new Headers(request.headers);
    headers.delete("Authorization");
    headers.delete("Cookie");
    const asset = await env.ASSETS.fetch(new Request(request, { headers }));
    const protectedHeaders = new Headers(asset.headers);
    protectedHeaders.set("Cache-Control", "private, max-age=0, must-revalidate");
    protectedHeaders.append("Vary", "Authorization");
    protectedHeaders.set("X-Robots-Tag", noIndex);
    protectedHeaders.set("X-Content-Type-Options", "nosniff");
    protectedHeaders.set("Content-Security-Policy", "frame-ancestors 'none'");
    return new Response(asset.body, {
      status: asset.status, statusText: asset.statusText, headers: protectedHeaders
    });
  }
};
