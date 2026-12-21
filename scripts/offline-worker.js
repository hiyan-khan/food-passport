/* Filled by the static release builder for this registration scope. */
const PUBLIC_FILES = /* offline-files */ [];
const NOINDEX = /* noindex */ false;
const BUILD = "offline-build-version";
const root = new URL("./", self.location.href);
const prefix = `food-passport-public:${encodeURIComponent(root.href)}:`;
const cacheName = `${prefix}${BUILD}`;
const entryPath = new URL("index.html", root).pathname;
const PRIVATE_PREFIX = /^(?:api|auth|private|backups|staging)(?:\/|$)/;
const LEGACY_ORIGIN = ["foodpassport.net", "www.foodpassport.net"].includes(root.hostname);
const publicUrls = new Set(PUBLIC_FILES
  .filter((path) => !PRIVATE_PREFIX.test(path) && path !== "version.json" &&
    path !== "offline-worker.js" && !path.split("/").includes(".."))
  .map((path) => new URL(path === "index.html" ? "./" : path, root).href));

if (self.registration.scope === root.href && PUBLIC_FILES.length) {
  self.addEventListener("install", (event) => {
    event.waitUntil((async () => {
      const cache = await caches.open(cacheName);
      // A restricted launch may use a first-party Access cookie. Only the
      // build's static allowlist is eligible for precaching.
      const credentials = NOINDEX ? "same-origin" : "omit";
      const requests = [...publicUrls].map((url) => new Request(url, { cache: "reload", credentials, redirect: "error" }));
      try {
        await cache.addAll(requests);
      } catch {
        // A PWA without a current Basic Auth credential must still install the
        // new worker. Cache whatever is reachable and let navigation/network
        // recover the rest instead of staying on an old worker forever.
        await Promise.allSettled(requests.map(async (request) => {
          try {
            const response = await fetch(request);
            if (response.ok && response.status !== 206) await cache.put(request, response);
          } catch { /* offline or unauthorized asset */ }
        }));
      }
      // Activate only after the new cache attempt. Without this, an installed
      // iOS home-screen app can keep an old worker indefinitely.
      await self.skipWaiting();
    })());
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil((async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name.startsWith(prefix) && name !== cacheName).map((name) => caches.delete(name)));
      await self.clients.claim();
      const clients = await self.clients.matchAll({ type: "window" });
      for (const client of clients) client.postMessage({ type: "FOOD_PASSPORT_UPDATED" });
    })());
  });

  self.addEventListener("message", (event) => {
    if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
    if (event.data?.type === "FOOD_PASSPORT_SIGNED_OUT") {
      event.waitUntil(caches.delete(cacheName));
    }
  });

  self.addEventListener("fetch", (event) => {
    const { request } = event;
    if (request.method !== "GET" || request.headers.has("range") || request.headers.has("authorization")) return;
    const url = new URL(request.url);
    if (url.origin !== root.origin) return;
    // Defense in depth: never let a mistaken build list cache account/API
    // responses. Only the static public bundle is eligible.
    if (url.pathname.startsWith(`${root.pathname}api/`) || url.pathname.startsWith(`${root.pathname}auth/`)) return;
    // WebKit can keep an SVG symbol fragment in the worker request URL.
    url.hash = "";
    if (request.mode === "navigate") {
      // Old installed PWAs must allow the edge 301 to reach the browser.
      if (LEGACY_ORIGIN) return;
      if (url.pathname === root.pathname || url.pathname === entryPath) {
        // Network-first for navigations: never hide a new deployment behind
        // an old HTML shell. Preserve 401/403 challenges; cached HTML is only
        // an offline fallback after a real network failure.
        event.respondWith((async () => {
          try {
            const response = await fetch(request);
            if (response.type === "opaqueredirect" || (response.status !== 0 && response.status < 500)) return response;
          } catch { /* offline */ }
          // Restricted acceptance must not serve HTML that was protected by
          // Basic Auth after authorization expires. Guest IndexedDB/photos are
          // untouched; only the protected HTML shell is withheld.
          if (NOINDEX) return new Response("Offline", { status: 503, headers: {
            "content-type": "text/plain; charset=utf-8", "cache-control": "no-store",
            "x-robots-tag": "noindex, nofollow, noarchive"
          } });
          // Serve only an authenticated, precached index. The public worker
          // must never embed or expose the protected HTML shell.
          const cache = await caches.open(cacheName);
          const cached = await cache.match(new URL("./", root).href) || await cache.match(new URL("index.html", root).href);
          if (cached) {
            const headers = new Headers(cached.headers);
            if (NOINDEX) headers.set("x-robots-tag", "noindex, nofollow, noarchive");
            return new Response(cached.body, { status: cached.status, headers });
          }
          return new Response("Offline", { status: 503, headers: {
            "content-type": "text/plain; charset=utf-8",
            "cache-control": "no-store",
            ...(NOINDEX ? { "x-robots-tag": "noindex, nofollow, noarchive" } : {})
          } });
        })());
      }
      return;
    }
    url.search = "";
    if (!publicUrls.has(url.href)) return;
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      return await cache.match(url.href) || fetch(request);
    })());
  });
}
