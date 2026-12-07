/* Filled by the static release builder. This worker serves one preview only. */
const PUBLIC_FILES = /* offline-files */ [];
const BUILD = "offline-build-version";
const root = new URL("./", self.location.href);
const prefix = `food-passport-public:${encodeURIComponent(root.href)}:`;
const cacheName = `${prefix}${BUILD}`;
const publicUrls = new Set(PUBLIC_FILES.map((path) => new URL(path, root).href));
const entry = new URL("index.html", root).href;

if (self.registration.scope === root.href && PUBLIC_FILES.length) {
  self.addEventListener("install", (event) => {
    event.waitUntil((async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll([...publicUrls].map((url) => new Request(url, { cache: "reload", credentials: "omit" })));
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
    url.search = "";
    // WebKit can keep an SVG symbol fragment in the worker request URL.
    url.hash = "";
    const key = request.mode === "navigate" && (url.href === root.href || url.href === entry) ? entry : url.href;
    if (!publicUrls.has(key)) return;
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      return await cache.match(key) || fetch(request);
    })());
  });
}
