(function () {
  "use strict";
  const BASE_KEY = "food-passport-theme";
  const VALID = ["system", "light", "dark"];
  const THEME_COLOR = { dark: "#05090f", light: "#f4efe3" };
  const root = document.documentElement;
  const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: light)") : null;
  const listeners = new Set();
  let storageKey = BASE_KEY;
  let preference = "system";
  let resolved = "dark";

  function storage() {
    try { return window.localStorage; } catch { return null; }
  }
  function normalize(value) {
    return VALID.includes(value) ? value : "system";
  }
  function discoverKey() {
    const store = storage();
    if (!store) return BASE_KEY;
    try {
      let prefixed = null;
      for (let index = 0; index < store.length; index++) {
        const key = store.key(index);
        if (key && key !== BASE_KEY && key.endsWith(":" + BASE_KEY)) prefixed = key;
      }
      return prefixed || BASE_KEY;
    } catch { return BASE_KEY; }
  }
  function readPreference() {
    try { return normalize(storage()?.getItem(storageKey)); }
    catch { return "system"; }
  }
  function systemTheme() {
    return media?.matches ? "light" : "dark";
  }
  function resolve(value) {
    return value === "system" ? systemTheme() : value;
  }
  function syncMeta() {
    const meta = document.querySelector?.('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", THEME_COLOR[resolved] || THEME_COLOR.dark);
  }
  function syncBrand() {
    if (!document.querySelectorAll) return;
    document.querySelectorAll(".brand-logo").forEach((image) => {
      const source = image.getAttribute("src");
      if (!source || !/web_navbar_logo_(?:dark|light)\.svg/.test(source)) return;
      const next = source.replace(/web_navbar_logo_(?:dark|light)\.svg/, `web_navbar_logo_${resolved === "light" ? "light" : "dark"}.svg`);
      if (next !== source) image.setAttribute("src", next);
    });
    document.querySelectorAll(".brand-lockup").forEach((image) => {
      const source = image.getAttribute("src") || "";
      if (resolved === "light") {
        if (!image.dataset.brandDarkSrc) image.dataset.brandDarkSrc = source;
        const next = image.dataset.brandDarkSrc.replace(
          /01_Standard_Logo\/culipassia_(?:horizontal|vertical)_for_dark_bg_transparent\.svg$/,
          "03_Web_Favicon/web_navbar_logo_light.svg"
        );
        if (next !== image.getAttribute("src")) image.setAttribute("src", next);
      } else if (image.dataset.brandDarkSrc && image.getAttribute("src") !== image.dataset.brandDarkSrc) {
        image.setAttribute("src", image.dataset.brandDarkSrc);
      }
    });
  }
  function emit() {
    try { window.dispatchEvent(new CustomEvent("food-passport:theme", { detail: { preference, resolved } })); } catch { /* older engines */ }
    for (const listener of [...listeners]) {
      try { listener({ preference, resolved }); } catch { /* ignore listener errors */ }
    }
  }
  function apply(value, { persist = false, silent = false } = {}) {
    preference = normalize(value);
    resolved = resolve(preference);
    root.dataset.theme = resolved;
    root.dataset.themePreference = preference;
    if (root.style) root.style.colorScheme = resolved;
    if (persist) {
      try { storage()?.setItem(storageKey, preference); } catch { /* private browsing */ }
    }
    syncMeta();
    syncBrand();
    if (!silent) emit();
    return preference;
  }

  storageKey = discoverKey();
  apply(readPreference(), { silent: true });
  const onSystemChange = () => {
    if (preference === "system") apply("system");
    else { syncMeta(); syncBrand(); }
  };
  if (media?.addEventListener) media.addEventListener("change", onSystemChange);
  else if (media?.addListener) media.addListener(onSystemChange);
  let brandSyncQueued = false;
  function queueBrandSync() {
    if (brandSyncQueued) return;
    brandSyncQueued = true;
    const flush = () => { brandSyncQueued = false; syncBrand(); };
    if (typeof queueMicrotask === "function") queueMicrotask(flush);
    else Promise.resolve().then(flush);
  }
  if (typeof MutationObserver === "function" && document.documentElement) {
    new MutationObserver(queueBrandSync).observe(document.documentElement, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", syncBrand, { once: true });
  else syncBrand();

  window.FoodPassportTheme = {
    preference: () => preference,
    resolved: () => resolved,
    set(value) { return apply(value, { persist: true }); },
    configure(prefix = "") {
      const nextKey = `${prefix}${BASE_KEY}`;
      if (nextKey !== storageKey) {
        storageKey = nextKey;
        apply(readPreference());
      }
      return storageKey;
    },
    sync() { syncMeta(); syncBrand(); },
    onChange(listener) {
      if (typeof listener !== "function") return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
})();
