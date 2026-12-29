import { accountDirectory } from "./alpha-admin-directory.mjs";
import { adminReview } from "./alpha-review.mjs";
import { handleAccount, handleOAuthCallback } from "./account.mjs";
import { handleInvites } from "./invites.mjs";

const BUILD = "worker-build-placeholder";
const noIndex = "noindex, nofollow, noarchive";
const encoder = new TextEncoder();
const digest = async (value) => new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
const managementPath = (pathname) => pathname === "/_worker.js" ||
  /^\/api\/(?:admin|internal|diagnostic|debug)(?:\/|$)/i.test(pathname) ||
  /^\/(?:admin|internal|diagnostic|debug|private|backups|staging)(?:\/|$)/i.test(pathname);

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
  if (status === 401) headers["WWW-Authenticate"] = 'Basic realm="Culipassia private acceptance", charset="UTF-8"';
  return new Response(message, { status, headers });
}

export default {
  async fetch(request, env, ctx) {
    const password = env.RESTRICTED_SITE_PASSWORD;
    const url = new URL(request.url);
    // The OAuth provider returns the browser here without Basic Auth. Only this
    // exact GET path is handled separately; PKCE and the one-time state protect it.
    if (url.pathname === "/api/account/oauth-callback") {
      if (request.method !== "GET") return blocked("Method not allowed.", 405);
      return handleOAuthCallback(request, env);
    }
    // Invite administration has its own server-side auth (Basic or scoped
    // Bearer token) and must run before the generic management 404.
    if (env.ACCOUNT_INVITE_DB_ENABLED === "true" &&
        (url.pathname === "/api/admin/invites" || url.pathname.startsWith("/api/admin/invites/"))) {
      return handleInvites(request, env, url.pathname, undefined, ctx);
    }
    // The admin console is static but stays behind the existing Basic Auth.
    let adminAsset = false;
    if (url.pathname === "/admin" || url.pathname.startsWith("/admin/")) {
      if (typeof password !== "string" || !/^[A-Za-z0-9_-]{32,128}$/.test(password)) {
        return blocked("Food Passport management interface is not configured.", 503);
      }
      if (!await permitted(request.headers.get("Authorization"), password)) {
        return blocked("Food Passport management interface requires sign-in.", 401);
      }
      if (!["GET", "HEAD"].includes(request.method)) return blocked("Method not allowed.", 405);
      adminAsset = true;
    }
    // Public visitors can use the site and account APIs. Management and
    // diagnostic paths keep the separate Basic Auth boundary.
    if (!adminAsset && managementPath(url.pathname)) {
      if (typeof password !== "string" || !/^[A-Za-z0-9_-]{32,128}$/.test(password)) {
        return blocked("Culipassia management interface is not configured.", 503);
      }
      if (!await permitted(request.headers.get("Authorization"), password)) {
        return blocked("Culipassia management interface requires sign-in.", 401);
      }
      if (url.pathname === "/api/admin/reviews") return adminReview(request, env);
      if (url.pathname === "/api/admin/account-directory") return accountDirectory(request, env);
      return blocked("Not found.", 404);
    }
    // Update metadata and versioned workers are public so an installed PWA can
    // discover and install the exact build it fetched from version.json.
    const updateMetadata = url.pathname === "/version.json" ||
      /^\/offline-worker(?:-[a-z0-9]+)?\.js$/.test(url.pathname);
    const path = url.pathname.match(/^\/api\/account\/([a-z-]+)$/);
    if (path) return handleAccount(request, env, path[1]);
    if (url.pathname.startsWith("/api/") || url.pathname === "/_worker.js") return blocked("Not found.", 404);
    if (adminAsset) {
      const target = new URL(request.url);
      if (target.pathname === "/admin") target.pathname = "/admin/index.html";
      else if (target.pathname.endsWith("/")) target.pathname += "index.html";
      const cleaned = new Headers(request.headers);
      cleaned.delete("Authorization");
      cleaned.delete("Cookie");
      const asset = await env.ASSETS.fetch(new Request(target, { headers: cleaned, method: request.method }));
      const headers = new Headers(asset.headers);
      headers.set("Cache-Control", "no-store");
      headers.set("X-Robots-Tag", noIndex);
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Content-Security-Policy", "frame-ancestors 'none'");
      headers.set("X-Food-Passport-Build", BUILD);
      headers.append("Vary", "Authorization");
      return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
    }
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
