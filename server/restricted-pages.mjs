import { productionAdmin } from "../console/production.mjs";

import { handleAccount, handleOAuthCallback } from "./account.mjs";
import { handlePostcards } from "./postcards.mjs";
import { handleTestStationRequest, isTestStationMode, testStationIdentity } from "./test-station.mjs";


const BUILD = "worker-build-placeholder";
const noIndex = "noindex, nofollow, noarchive";
const managementPath = (pathname) => pathname === "/_worker.js" ||
  /^\/api\/(?:admin|internal|diagnostic|debug)(?:\/|$)/i.test(pathname) ||
  /^\/(?:admin|internal|diagnostic|debug|private|backups|staging)(?:\/|$)/i.test(pathname);

function blocked(message, status) {
  const headers = {
    "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": noIndex,
    "X-Food-Passport-Build": BUILD
  };
  return new Response(message, { status, headers });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (isTestStationMode(env)) {
      const gate = await handleTestStationRequest(request, env, ctx);
      if (gate) return gate;
      if (url.pathname === "/admin" || url.pathname.startsWith("/admin/"))
        return productionAdmin(request, env, ctx);
      if (managementPath(url.pathname)) return blocked("Not found.", 404);
      if (url.pathname === "/api/account/oauth-callback") return blocked("Not found.", 404);
      if (url.pathname === "/api/v1/postcards" || url.pathname.startsWith("/api/v1/postcards/")) {
        return handlePostcards(request, env, ctx, { authenticate: async () => testStationIdentity(env) });
      }
      if (url.pathname.startsWith("/api/")) return blocked("Not found.", 404);
      if (!["GET", "HEAD"].includes(request.method)) return blocked("Method not allowed.", 405);
      const headers = new Headers(request.headers);
      headers.delete("Authorization");
      headers.delete("Cookie");
      const asset = await env.ASSETS.fetch(new Request(request, { headers }));
      const protectedHeaders = new Headers(asset.headers);
      protectedHeaders.set("Cache-Control", "no-store");
      protectedHeaders.set("Vary", "Cookie");
      protectedHeaders.set("X-Robots-Tag", noIndex);
      protectedHeaders.set("X-Content-Type-Options", "nosniff");
      protectedHeaders.set("Content-Security-Policy", "frame-ancestors 'none'");
      protectedHeaders.set("X-Food-Passport-Build", BUILD);
      return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers: protectedHeaders });
    }
    if (url.pathname === "/admin" || url.pathname.startsWith("/admin/"))
      return productionAdmin(request, env, ctx);
    if (managementPath(url.pathname)) return blocked("Not found.", 404);
    if (url.pathname === "/api/account/oauth-callback") {
      if (request.method !== "GET") return blocked("Method not allowed.", 405);
      return handleOAuthCallback(request, env);
    }
    // Update metadata and versioned workers are public so an installed PWA can
    // discover and install the exact build it fetched from version.json.
    const updateMetadata = url.pathname === "/version.json" ||
      /^\/offline-worker(?:-[a-z0-9]+)?\.js$/.test(url.pathname);
    const path = url.pathname.match(/^\/api\/account\/([a-z-]+)$/);
    if (path) return handleAccount(request, env, path[1]);
    if (url.pathname === "/api/v1/postcards" || url.pathname.startsWith("/api/v1/postcards/")) {
      return handlePostcards(request, env, ctx);
    }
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
