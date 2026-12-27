import { preferenceKey, offlineEnabled } from "./release-mode.mjs";

const copies = {
  "zh-CN": {
    ready: "新版本已就绪。本机护照、收藏和打卡记录会保留。",
    now: "立即更新", later: "稍后更新",
    busy: "请先完成当前操作或关闭编辑窗口，再更新。",
    blocked: "请先完成其他标签页中的操作，并关闭仍使用旧版的标签页。",
    offline: "重新联网后即可更新。", retry: "更新尚未生效，可以稍后重试。"
  },
  "en-US": {
    ready: "An update is ready. Your passports, favorites and visits stay on this device.",
    now: "Update now", later: "Later",
    busy: "Finish the current action or close the editing window before updating.",
    blocked: "Finish work in your other tabs and close tabs still running the older version.",
    offline: "Reconnect to update.", retry: "The update is still pending. You can try again later."
  },
  "ja-JP": {
    ready: "新しいバージョンを利用できます。パスポート、お気に入り、訪問記録は端末に残ります。",
    now: "今すぐ更新", later: "後で",
    busy: "現在の操作を完了するか、編集画面を閉じてから更新してください。",
    blocked: "ほかのタブでの操作を完了し、旧バージョンのタブを閉じてください。",
    offline: "ネットに再接続してから更新してください。", retry: "更新はまだ適用されていません。後で再試行できます。"
  }
};

const workerUrl = new URL("../offline-worker.js", import.meta.url);
const scope = new URL("./", workerUrl).href;
const versionUrl = new URL("../version.json", import.meta.url);
const snoozeKey = preferenceKey("food-passport:later-build");

function askWorker(worker, type) {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const finish = answer => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(answer);
    };
    // Bound messaging failures without scheduling any automatic reload.
    const timer = setTimeout(() => finish(null), 2500);
    channel.port1.onmessage = event => finish(event.data);
    try { worker.postMessage({ type }, [channel.port2]); }
    catch { finish(null); }
  });
}

export function mountPwaUpdate(currentBuild, busy) {
  const sw = offlineEnabled ? navigator.serviceWorker : null;
  const banner = document.createElement("aside");
  banner.className = "app-update";
  banner.hidden = true;
  const message = document.createElement("span");
  message.setAttribute("role", "status");
  const actions = document.createElement("div");
  actions.className = "app-update-actions";
  const apply = document.createElement("button"), later = document.createElement("button");
  apply.type = later.type = "button";
  later.className = "app-update-later";
  actions.append(apply, later);
  banner.append(message, actions);
  document.querySelector(".app-shell").prepend(banner);

  const observedWorkers = new WeakSet();
  let registration, observedRegistration, ready, dismissed, confirmation, notice, starting, checking, revision = 0;
  try { dismissed = sessionStorage.getItem(snoozeKey); } catch { /* storage is optional */ }

  function render() {
    const copy = copies[window.__FOOD_PASSPORT_LOCALE || document.documentElement.lang] || copies["zh-CN"];
    banner.hidden = !ready || dismissed === ready.build;
    message.textContent = copy[notice] || copy.ready;
    apply.textContent = copy.now;
    later.textContent = copy.later;
    apply.disabled = Boolean(confirmation) || navigator.onLine === false;
    later.disabled = Boolean(confirmation);
  }

  async function inspect() {
    const stamp = ++revision;
    let found;
    if (sw) {
      const worker = registration?.waiting?.state === "installed" ? registration.waiting : sw.controller;
      const build = worker && (await askWorker(worker, "FOOD_PASSPORT_BUILD"))?.build;
      if (build && build !== currentBuild) found = { worker, build };
    } else if (navigator.onLine !== false) {
      try {
        const response = await fetch(versionUrl, { cache: "no-store", credentials: "same-origin", redirect: "error" });
        const version = response.ok && await response.json();
        if (version?.build && version.build !== currentBuild) found = { build: version.build };
      } catch { /* offline or protected network */ }
    }
    if (stamp !== revision) return;
    if (ready?.build !== found?.build) notice = null;
    ready = found;
    render();
  }

  function observe(worker) {
    if (!worker || observedWorkers.has(worker)) return;
    observedWorkers.add(worker);
    worker.addEventListener("statechange", () => { void inspect(); });
  }

  function warm() {
    sw?.controller?.postMessage({ type: "FOOD_PASSPORT_WARM_STATIC", build: currentBuild });
  }

  function observeRegistration(next) {
    registration = next;
    if (observedRegistration !== next) {
      observedRegistration = next;
      next.addEventListener("updatefound", () => observe(next.installing));
    }
    observe(next.installing);
  }

  async function check() {
    if (document.hidden || navigator.onLine === false || checking) return;
    checking = true;
    try {
      sw?.controller?.postMessage({ type: "FOOD_PASSPORT_PAGE_BUILD", build: currentBuild });
      await inspect();
      if (!registration) return;
      const response = await fetch(versionUrl, { cache: "no-store", credentials: "same-origin", redirect: "error" });
      if (!response.ok) return;
      const { build } = await response.json();
      if (typeof build !== "string" || !/^[a-f0-9]{20}$/.test(build) || build === currentBuild || ready?.build === build) return;
      const target = new URL(workerUrl);
      target.searchParams.set("v", build);
      // A different script URL requests the published build explicitly.
      // It still installs into the same scope and waits for confirmation.
      const pending = registration.installing || registration.waiting;
      if (pending?.scriptURL !== target.href) {
        observeRegistration(await sw.register(target, { scope, updateViaCache: "none" }));
      }
      await inspect();
    } catch { /* retry on the next focus, connection or scheduled check */ }
    finally { checking = false; }
  }

  async function start() {
    if (!sw || starting || registration) return;
    starting = true;
    try {
      const existing = await sw.getRegistration(scope);
      const worker = existing?.active || existing?.waiting || existing?.installing;
      observeRegistration(existing?.scope === scope && worker && new URL(worker.scriptURL).pathname === workerUrl.pathname
        ? existing : await sw.register(workerUrl, { scope, updateViaCache: "none" }));
      warm();
      void check();
    } catch { /* make another attempt after reconnecting */ }
    finally { starting = false; }
  }

  function blocked() {
    if (navigator.onLine === false) return "offline";
    if (busy()) return "busy";
    return null;
  }

  function reload(request) {
    if (confirmation !== request) return;
    notice = blocked();
    if (notice) {
      confirmation = null;
      render();
      return;
    }
    // Keep the confirmation in place until navigation, so another event
    // cannot make a second reload request.
    if (!request.reloading) {
      request.reloading = true;
      location.reload();
    }
  }

  apply.addEventListener("click", async () => {
    if (!ready || confirmation) return;
    notice = blocked();
    if (notice) return render();
    const request = confirmation = { ...ready, reloading: false };
    render();
    if (!sw || request.worker === sw.controller) return reload(request);

    const result = await askWorker(request.worker, "SKIP_WAITING");
    if (confirmation !== request || request.reloading) return;
    if (result?.accepted) {
      // An activation in another tab may already have won the race.
      const active = sw.controller;
      if (active && (await askWorker(active, "FOOD_PASSPORT_BUILD"))?.build === request.build) return reload(request);
    }
    if (confirmation !== request || request.reloading) return;
    if (result?.accepted) {
      setTimeout(() => {
        if (confirmation !== request || request.reloading) return;
        confirmation = null;
        notice = "retry";
        void inspect();
      }, 6000);
      return;
    }
    confirmation = null;
    notice = result?.blocked ? "blocked" : "retry";
    render();
  });

  later.addEventListener("click", () => {
    if (!ready) return;
    confirmation = null;
    dismissed = ready.build;
    try { sessionStorage.setItem(snoozeKey, dismissed); } catch { /* storage is optional */ }
    render();
  });

  sw?.addEventListener("message", event => {
    if (event.data?.type === "FOOD_PASSPORT_PEER") event.ports[0]?.postMessage({ supported: true, build: currentBuild });
    if (event.data?.type === "FOOD_PASSPORT_UPDATED") void inspect();
  });
  sw?.addEventListener("controllerchange", async () => {
    warm();
    const request = confirmation;
    const active = sw.controller;
    if (request && active && (await askWorker(active, "FOOD_PASSPORT_BUILD"))?.build === request.build) reload(request);
    void inspect();
  });
  window.addEventListener("food-passport:language", render);
  window.addEventListener("pageshow", check);
  window.addEventListener("online", () => { notice = null; render(); void start(); check(); });
  window.addEventListener("offline", render);
  document.addEventListener("visibilitychange", check);
  window.addEventListener("focus", check);
  setInterval(check, 5 * 60 * 1000);
  if (sw) {
    const idle = () => typeof requestIdleCallback === "function" ? requestIdleCallback(start, { timeout: 1800 }) : setTimeout(start, 300);
    if (document.readyState === "complete") idle(); else window.addEventListener("load", idle, { once: true });
  } else check();
}
