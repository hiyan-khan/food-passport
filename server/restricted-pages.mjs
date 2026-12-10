import { handleAccount, handleOAuthCallback } from "./account.mjs";

const BUILD = "worker-build-placeholder";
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
    "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": noIndex,
    "X-Food-Passport-Build": BUILD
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
    const url = new URL(request.url);
    // The OAuth provider returns the browser here without Basic Auth. Only this
    // exact GET path is exempt; PKCE, state and the one-time check protect it.
    if (url.pathname === "/api/account/oauth-callback") {
      if (request.method !== "GET") return blocked("Method not allowed.", 405);
      return handleOAuthCallback(request, env);
    }
    // Update metadata must be reachable without Basic Auth so an installed PWA
    // can discover a new worker and build. It contains no account data.
    const updateMetadata = url.pathname === "/version.json" || url.pathname === "/offline-worker.js";
    if (!updateMetadata && !await permitted(request.headers.get("Authorization"), password)) {
      return blocked("Food Passport private acceptance requires sign-in.", 401);
    }
    const path = url.pathname.match(/^\/api\/account\/([a-z-]+)$/);
    if (path) return handleAccount(request, env, path[1]);
    if (url.pathname.startsWith("/api/") || url.pathname === "/_worker.js") return blocked("Not found.", 404);
    if (!["GET", "HEAD"].includes(request.method)) return blocked("Method not allowed.", 405);
    const headers = new Headers(request.headers);
    headers.delete("Authorization");
    headers.delete("Cookie");
    const asset = await env.ASSETS.fetch(new Request(request, { headers }));
    const protectedHeaders = new Headers(asset.headers);
    const pathname = url.pathname;
    if (updateMetadata) {
      protectedHeaders.set("Cache-Control", pathname === "/version.json" ? "no-store" : "no-cache");
    } else if (pathname === "/" || pathname === "/index.html" || pathname.endsWith(".html")) {
      // Never let Safari or an old worker reuse a previous HTML shell.
      protectedHeaders.set("Cache-Control", "no-store");
    } else if (/\.(?:mjs|css|webmanifest)$/.test(pathname)) {
      // Revalidate code and styles so HTML, CSS and JS cannot mix builds.
      protectedHeaders.set("Cache-Control", "no-cache");
    } else {
      protectedHeaders.set("Cache-Control", "private, max-age=0, must-revalidate");
    }
    if (!updateMetadata) protectedHeaders.append("Vary", "Authorization");
    protectedHeaders.set("X-Robots-Tag", noIndex);
    protectedHeaders.set("X-Content-Type-Options", "nosniff");
    protectedHeaders.set("Content-Security-Policy", "frame-ancestors 'none'");
    protectedHeaders.set("X-Food-Passport-Build", BUILD);
    return new Response(asset.body, {
      status: asset.status, statusText: asset.statusText, headers: protectedHeaders
    });
  }
};
