/* Filled by the static release builder for this registration scope. */
const PUBLIC_FILES = /* offline-files */ [];
const HOME_HTML = /* offline-home */ null;
const NOINDEX = /* noindex */ false;
const BUILD = "offline-build-version";
const root = new URL("./", self.location.href);
const prefix = `food-passport-public:${encodeURIComponent(root.href)}:`;
const cacheName = `${prefix}${BUILD}`;
const entryPath = new URL("index.html", root).pathname;
const publicUrls = new Set(PUBLIC_FILES.map((path) => new URL(path === "index.html" ? "./" : path, root).href));

if (self.registration.scope === root.href && PUBLIC_FILES.length && HOME_HTML) {
  self.addEventListener("install", (event) => {
    event.waitUntil((async () => {
      const cache = await caches.open(cacheName);
      // A restricted launch may use a first-party Access cookie. Only the
      // build's static allowlist is eligible for precaching.
      const credentials = NOINDEX ? "same-origin" : "omit";
      await cache.addAll([...publicUrls].map((url) => new Request(url, { cache: "reload", credentials, redirect: "error" })));
    })());
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil((async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name.startsWith(prefix) && name !== cacheName).map((name) => caches.delete(name)));
      await self.clients.claim();
    })());
  });

  self.addEventListener("fetch", (event) => {
    const { request } = event;
    if (request.method !== "GET" || request.headers.has("range") || request.headers.has("authorization")) return;
    const url = new URL(request.url);
    if (url.origin !== root.origin) return;
    // WebKit can keep an SVG symbol fragment in the worker request URL.
    url.hash = "";
    if (request.mode === "navigate") {
      if (url.pathname === root.pathname || url.pathname === entryPath) {
        // Keep the launch document with its worker version. WebKit can reject
        // navigation responses carrying the URL or body of a cached redirect.
        event.respondWith(new Response(HOME_HTML, { headers: {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": "frame-ancestors 'none'",
          "referrer-policy": "strict-origin-when-cross-origin",
          "x-content-type-options": "nosniff",
          ...(NOINDEX ? { "x-robots-tag": "noindex, nofollow, noarchive" } : {})
        } }));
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
