/* Filled by the static release builder. This worker serves one preview only. */
const PUBLIC_FILES = /* offline-files */ [];
const BUILD = "offline-build-version";
const root = new URL("./", self.location.href);
const prefix = `food-passport-public:${encodeURIComponent(root.href)}:`;
const cacheName = `${prefix}${BUILD}`;
const entryPath = new URL("index.html", root).pathname;
const publicUrls = new Set(PUBLIC_FILES.map((path) => new URL(path === "index.html" ? "./" : path, root).href));

function isHomeResponse(response) {
  return response?.status === 200 && !response.redirected &&
    /^text\/html(?:\s*;|$)/i.test(response.headers.get("content-type") || "");
}

async function navigateHome(url) {
  // Pages redirects index.html to the scope root. Fetch the canonical URL
  // directly so the navigation never receives a followed redirect response.
  url.pathname = root.pathname;
  const response = await fetch(url, { cache: "no-cache", redirect: "error" }).catch(() => null);
  if (isHomeResponse(response)) return response;

  const cache = await caches.open(cacheName);
  const cached = await cache.match(root.href);
  return isHomeResponse(cached) ? cached : Response.error();
}

if (self.registration.scope === root.href && PUBLIC_FILES.length) {
  self.addEventListener("install", (event) => {
    event.waitUntil((async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll([...publicUrls].map((url) => new Request(url, {
        cache: "reload", credentials: "omit", redirect: "error"
      })));
      await self.skipWaiting();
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
        event.respondWith(navigateHome(url));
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
