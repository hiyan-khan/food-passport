/* Filled by the static release builder for this registration scope. */
const PUBLIC_FILES = /* offline-files */ [];
const NOINDEX = /* noindex */ false;
const BUILD = "offline-build-version";
const root = new URL("./", self.location.href);
const prefix = `food-passport-public:${encodeURIComponent(root.href)}:`;
const cacheName = `${prefix}${BUILD}`;
const entryPath = new URL("index.html", root).pathname;
const PRIVATE_PREFIX = /^(?:api|admin|auth|private|backups|staging)(?:\/|$)/;
const LEGACY_ORIGIN = ["foodpassport.net", "www.foodpassport.net"].includes(root.hostname);
const SAFE_FILES = PUBLIC_FILES
  .filter((path) => typeof path === "string" && !PRIVATE_PREFIX.test(path) &&
    path !== "version.json" && path !== "offline-worker.js" &&
    !/^offline-worker-[a-f0-9]+\.js$/.test(path) && !path.split("/").includes(".."));
const publicUrls = new Set(SAFE_FILES
  .map((path) => new URL(path === "index.html" ? "./" : path, root).href));

async function warmStaticCache() {
  const cache = await caches.open(cacheName);
  const credentials = NOINDEX ? "same-origin" : "omit";
  const priority = (url) => {
    const path = url.slice(root.href.length);
    if (!path || /^(?:manifest(?:-[a-f0-9]+)?\.webmanifest|assets(?:-[a-f0-9]+)?\/brand\/)/.test(path)) return 0;
    return /^(?:app(?:-[a-f0-9]+)?\/|data(?:-[a-f0-9]+)?\/|assets(?:-[a-f0-9]+)?\/maps\/)/.test(path) ? 1 : 2;
  };
  const saved = new Set((await cache.keys()).map(request => request.url));
  const urls = [...publicUrls].filter(url => !saved.has(url)).sort((left, right) => priority(left) - priority(right));
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  let timer, expired = false;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => {
      expired = true;
      controller?.abort();
      resolve();
    }, 20000);
  });
  const warm = async () => {
    const batchSize = 8;
    for (let offset = 0; offset < urls.length && !expired; offset += batchSize) {
      await Promise.allSettled(urls.slice(offset, offset + batchSize).map(async (url) => {
        const request = new Request(url, { cache: "reload", credentials, redirect: "error", signal: controller?.signal });
        const response = await fetch(request);
        if (response.ok && response.status !== 206 && !expired) await cache.put(request, response);
      }));
    }
  };
  try {
    await Promise.race([warm(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

async function siteWindows() {
  return (await self.clients.matchAll({ type: "window", includeUncontrolled: true }))
    .filter(client => client.url.startsWith(root.href));
}

const clientBuilds = new Map();
function rememberBuild(id, build) {
  if (id && typeof build === "string" && /^[a-f0-9]{20}$/.test(build)) clientBuilds.set(id, build);
}

async function retireStaticCaches() {
  const names = await caches.keys();
  await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName).map(name => caches.delete(name)));
}

function canKeepOpen(client) {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const finish = supported => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(supported);
    };
    const timer = setTimeout(() => finish(false), 900);
    channel.port1.onmessage = event => {
      if (event.data?.supported) rememberBuild(client.id, event.data.build);
      finish(Boolean(event.data?.supported));
    };
    try { client.postMessage({ type: "FOOD_PASSPORT_PEER" }, [channel.port2]); }
    catch { finish(false); }
  });
}

async function confirmActivation(event) {
  const reply = value => event.ports?.[0]?.postMessage(value);
  const windows = await siteWindows();
  const requester = windows.find(client => client.id === event.source?.id);
  if (!requester) return reply({ accepted: false });
  const peers = windows.filter(client => client.id !== requester.id);
  // RC6.23 and early RC6.24 tabs reload on controllerchange. Do not
  // change their controller because someone confirmed in a different tab.
  const supported = await Promise.all(peers.map(canKeepOpen));
  const inspected = new Set(windows.map(client => client.id));
  const current = await siteWindows();
  if (!supported.every(Boolean) || current.some(client => !inspected.has(client.id))) {
    return reply({ blocked: true });
  }
  // Chromium can lose an activation requested in the same turn that the
  // installed transition commits while a registration update job is settling.
  // Let that job settle so automatic legacy repair and manual updates switch
  // controllers reliably instead of leaving the waiting worker stuck.
  await new Promise(resolve => setTimeout(resolve, 300));
  await self.skipWaiting();
  reply({ accepted: true });
}

if (self.registration.scope === root.href && PUBLIC_FILES.length) {
  let warming, pendingWarm;
  // A fresh installation activates naturally. An update waits until all
  // controlled tabs close or a client explicitly confirms the switch.
  self.addEventListener("activate", (event) => {
    event.waitUntil((async () => {
      await self.clients.claim();
      const clients = await siteWindows();
      if (!clients.length) await retireStaticCaches();
      for (const client of clients) client.postMessage({ type: "FOOD_PASSPORT_UPDATED", build: BUILD });
    })());
  });

  self.addEventListener("message", (event) => {
    if (event.data?.type === "FOOD_PASSPORT_BUILD") event.ports?.[0]?.postMessage({ build: BUILD });
    if (event.data?.type === "SKIP_WAITING") event.waitUntil(confirmActivation(event));
    if (event.data?.type === "FOOD_PASSPORT_PAGE_BUILD") rememberBuild(event.source?.id, event.data.build);
    if (event.data?.type === "FOOD_PASSPORT_WARM_STATIC") {
      rememberBuild(event.source?.id, event.data.build);
      // A controller must never warm a different build into its own cache.
      if (event.data.build && event.data.build !== BUILD) return;
      const request = { build: event.data.build };
      if (warming) {
        // A page reloaded by an existing-tab upgrade can request warming with
        // the new build while the previous controller's warm is still running.
        // Keep the latest request so cache retirement and warming are not lost.
        pendingWarm = request;
      } else {
        warming = (async () => {
          let current = request;
          while (current) {
            // Keep caches used by open documents. Only a freshly loaded current
            // document with no peers can retire this scope's older builds.
            if (current.build === BUILD && (await siteWindows()).length <= 1) await retireStaticCaches();
            await warmStaticCache();
            current = pendingWarm;
            pendingWarm = null;
          }
        })().catch(() => {}).finally(() => { warming = null; });
      }
      event.waitUntil(warming);
    }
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
    if (url.pathname === `${root.pathname}admin` || url.pathname.startsWith(`${root.pathname}admin/`) || url.pathname.startsWith(`${root.pathname}api/`) || url.pathname.startsWith(`${root.pathname}auth/`)) return;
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
            "content-type": "text/plain; charset=utf-8", "cache-control": "no-store",
            ...(NOINDEX ? { "x-robots-tag": "noindex, nofollow, noarchive" } : {})
          } });
        })());
      }
      return;
    }
    const pageBuild = clientBuilds.get(event.clientId);
    url.search = "";
    const inCurrentBundle = publicUrls.has(url.href);
    // A document from another build (usually an older tab kept alive while a
    // new worker activates) may only read its own preserved build cache. Never
    // mix its canonical/legacy requests into the current versioned cache.
    if (pageBuild && pageBuild !== BUILD) {
      if (!inCurrentBundle && !url.pathname.startsWith(root.pathname)) return;
      event.respondWith((async () => {
        const previous = await caches.match(url.href, { cacheName: prefix + pageBuild });
        if (previous) return previous;
        return fetch(request);
      })());
      return;
    }
    if (!inCurrentBundle) return;
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      const saved = await cache.match(url.href);
      if (saved) return saved;
      const response = await fetch(request);
      // Complete a partial installation on demand, using only the build's
      // static allowlist and a full, unredirected response for the canonical URL.
      if (response.ok && response.status !== 206 && !response.redirected) {
        event.waitUntil(cache.put(url.href, response.clone()).catch(() => {}));
      }
      return response;
    })());
  });
}
