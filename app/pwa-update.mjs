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

const siteRoot = new URL("../", import.meta.url);
const scope = siteRoot.href;
const versionUrl = new URL("../version.json", import.meta.url);
const snoozeKey = preferenceKey("food-passport:later-build");
const VERSIONED_WORKER = /\/offline-worker-([a-f0-9]{20})\.js$/;

function versionedWorkerUrl(build) {
  return new URL(`offline-worker-${build}.js`, siteRoot);
}

function versionedWorkerBuild(worker) {
  try {
    if (!worker) return null;
    return new URL(worker.scriptURL).pathname.match(VERSIONED_WORKER)?.[1] || null;
  } catch {
    return null;
  }
}

function isVersionedWorker(worker, build) {
  return Boolean(worker && build && versionedWorkerBuild(worker) === build);
}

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

async function workerBuild(worker) {
  return worker ? (await askWorker(worker, "FOOD_PASSPORT_BUILD"))?.build || null : null;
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
  const repairInFlight = new WeakSet();
  let registration, observedRegistration, ready, dismissed, confirmation, notice, starting, checking, revision = 0;
  let onlineBuild = null, warmedController = null;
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

  function observe(worker) {
    if (!worker || observedWorkers.has(worker)) return;
    observedWorkers.add(worker);
    worker.addEventListener("statechange", () => { void inspect(); });
  }

  async function repair(worker) {
    if (repairInFlight.has(worker)) return;
    repairInFlight.add(worker);
    const result = await askWorker(worker, "SKIP_WAITING");
    if (!result?.accepted) repairInFlight.delete(worker);
  }

  async function inspect() {
    const stamp = ++revision;
    let found = null;
    if (sw) {
      const controller = sw.controller;
      const controllerBuild = await workerBuild(controller);
      const controllerCurrent = Boolean(controller) && controllerBuild === currentBuild &&
        isVersionedWorker(controller, currentBuild);
      const waiting = registration?.waiting?.state === "installed" ? registration.waiting : null;
      const resolvedWaitingBuild = waiting ? await workerBuild(waiting) : null;
      const versionedWaiting = waiting && isVersionedWorker(waiting, resolvedWaitingBuild) ? waiting : null;
      if (versionedWaiting && resolvedWaitingBuild === currentBuild && !controllerCurrent) {
        // A worker for the build this page already runs is a cache-isolation
        // repair for a legacy/older controller, never a user-visible update.
        void repair(versionedWaiting);
      } else if (versionedWaiting && resolvedWaitingBuild && resolvedWaitingBuild !== currentBuild) {
        found = { worker: versionedWaiting, build: resolvedWaitingBuild };
      } else if (controller && controllerBuild && controllerBuild !== currentBuild &&
                 isVersionedWorker(controller, controllerBuild) && onlineBuild === controllerBuild) {
        // Another tab already activated the online build; this older page only
        // needs a reload onto the release the versioned controller is running.
        found = { worker: controller, build: controllerBuild };
      }
    } else if (navigator.onLine !== false && onlineBuild && onlineBuild !== currentBuild) {
      found = { build: onlineBuild };
    }
    if (stamp !== revision) return;
    if (ready?.build !== found?.build || ready?.worker !== found?.worker) notice = null;
    ready = found;
    render();
  }

  async function warm() {
    const controller = sw?.controller;
    if (!controller || controller === warmedController) return;
    const build = await workerBuild(controller);
    if (build !== currentBuild) return;
    warmedController = controller;
    controller.postMessage({ type: "FOOD_PASSPORT_WARM_STATIC", build: currentBuild });
  }

  function observeRegistration(next) {
    registration = next;
    if (observedRegistration !== next) {
      observedRegistration = next;
      next.addEventListener("updatefound", () => {
        observe(next.installing);
        void inspect();
      });
    }
    observe(next.installing);
    observe(next.waiting);
  }

  async function check() {
    if (document.hidden || navigator.onLine === false || checking) return;
    checking = true;
    try {
      sw?.controller?.postMessage({ type: "FOOD_PASSPORT_PAGE_BUILD", build: currentBuild });
      let online = null;
      try {
        const response = await fetch(versionUrl, { cache: "no-store", credentials: "same-origin", redirect: "error" });
        if (response.ok) {
          const version = await response.json();
          if (typeof version?.build === "string" && /^[a-f0-9]{20}$/.test(version.build)) online = version.build;
        }
      } catch { /* offline or protected network */ }
      onlineBuild = online;
      if (!sw) {
        await inspect();
        return;
      }
      const controller = sw.controller;
      const controllerBuild = await workerBuild(controller);
      const controllerCurrent = Boolean(controller) && controllerBuild === currentBuild &&
        isVersionedWorker(controller, currentBuild);
      if (online === currentBuild) {
        if (!controllerCurrent) {
          const pending = [registration?.installing, registration?.waiting]
            .filter(worker => worker && versionedWorkerBuild(worker));
          const hasCurrentPending = pending.some(worker => versionedWorkerBuild(worker) === currentBuild);
          if (!hasCurrentPending && pending.length === 0) {
            observeRegistration(await sw.register(versionedWorkerUrl(currentBuild), { scope, updateViaCache: "none" }));
          }
        }
        await inspect();
        await warm();
        return;
      }
      if (online) {
        const controllerIsOnline = controller && isVersionedWorker(controller, online) && controllerBuild === online;
        if (!controllerIsOnline) {
          const target = versionedWorkerUrl(online);
          const pending = [registration?.installing, registration?.waiting].filter(Boolean);
          if (!pending.some(worker => worker.scriptURL === target.href)) {
            observeRegistration(await sw.register(target, { scope, updateViaCache: "none" }));
          }
        }
      }
      await inspect();
      await warm();
    } catch { /* retry on the next focus, connection or scheduled check */ }
    finally { checking = false; }
  }

  async function start() {
    if (!sw || starting || registration) return;
    starting = true;
    try {
      const existing = await sw.getRegistration(scope);
      const activeVersioned = existing?.scope === scope && versionedWorkerBuild(existing.active);
      const pendingVersioned = existing?.scope === scope && [existing?.installing, existing?.waiting]
        .some(worker => worker && versionedWorkerBuild(worker));
      if (existing?.scope === scope && (activeVersioned || pendingVersioned)) {
        observeRegistration(existing);
      } else {
        observeRegistration(await sw.register(versionedWorkerUrl(currentBuild), { scope, updateViaCache: "none" }));
      }
      void warm();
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
      if (active && (await workerBuild(active)) === request.build) return reload(request);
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
  sw?.addEventListener("controllerchange", () => {
    warmedController = null;
    const active = sw.controller;
    active?.postMessage({ type: "FOOD_PASSPORT_PAGE_BUILD", build: currentBuild });
    void (async () => {
      const build = await workerBuild(active);
      const request = confirmation;
      if (request && active && build === request.build) return reload(request);
      if (build === currentBuild) await warm();
      await check();
      await inspect();
    })();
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
