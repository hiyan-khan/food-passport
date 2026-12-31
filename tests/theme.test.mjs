import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = (await readFile(new URL("../app/theme-boot.js", import.meta.url), "utf8")).toString();

function harness({ stored = {}, systemLight = false } = {}) {
  const values = new Map(Object.entries(stored));
  const localStorage = {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; },
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
  const mediaListeners = [];
  let matches = systemLight;
  const media = {
    get matches() { return matches; },
    addEventListener(type, listener) { if (type === "change") mediaListeners.push(listener); }
  };
  const root = { dataset: {}, style: {} };
  const meta = {
    attrs: {},
    setAttribute(name, value) { this.attrs[name] = value; }
  };
  const element = (src) => ({
    dataset: {}, attrs: { src },
    getAttribute(name) { return this.attrs[name] ?? null; },
    setAttribute(name, value) { this.attrs[name] = String(value); }
  });
  const brandLogo = element("./assets/brand/v1.0/03_Web_Favicon/web_navbar_logo_dark.svg");
  const brandLockup = element("./assets/brand/v1.0/01_Standard_Logo/culipassia_vertical_for_dark_bg_transparent.svg");
  const events = [];
  const document = {
    documentElement: root,
    readyState: "complete",
    addEventListener() {},
    querySelector(selector) { return selector.includes("theme-color") ? meta : null; },
    querySelectorAll(selector) {
      if (selector === ".brand-logo") return [brandLogo];
      if (selector === ".brand-lockup") return [brandLockup];
      return [];
    }
  };
  const window = {
    localStorage,
    matchMedia: () => media,
    dispatchEvent(event) { events.push(event); return true; },
    addEventListener() {}
  };
  class CustomEvent {
    constructor(type, init) { this.type = type; this.detail = init?.detail; }
  }
  vm.runInNewContext(source, { window, document, CustomEvent, console });
  return {
    api: window.FoodPassportTheme, root, meta, events, values, brandLogo, brandLockup,
    setSystemLight(value) { matches = value; for (const listener of [...mediaListeners]) listener({ matches: value }); }
  };
}

test("theme boot follows the system preference until an explicit theme is chosen", () => {
  const state = harness({ systemLight: false });
  assert.equal(state.api.preference(), "system");
  assert.equal(state.api.resolved(), "dark");
  assert.equal(state.root.dataset.theme, "dark");
  assert.equal(state.root.dataset.themePreference, "system");
  assert.equal(state.meta.attrs.content, "#05090f");
  assert.match(state.brandLogo.attrs.src, /web_navbar_logo_dark\.svg$/);
  assert.match(state.brandLockup.attrs.src, /culipassia_vertical_for_dark_bg_transparent\.svg$/);

  state.setSystemLight(true);
  assert.equal(state.api.resolved(), "light");
  assert.equal(state.root.dataset.theme, "light");
  assert.equal(state.meta.attrs.content, "#f4efe3");
  assert.match(state.brandLogo.attrs.src, /web_navbar_logo_light\.svg$/);
  assert.match(state.brandLockup.attrs.src, /web_navbar_logo_light\.svg$/);

  state.api.set("dark");
  state.setSystemLight(true);
  assert.equal(state.api.preference(), "dark");
  assert.equal(state.root.dataset.theme, "dark");
  assert.match(state.brandLogo.attrs.src, /web_navbar_logo_dark\.svg$/);
  assert.match(state.brandLockup.attrs.src, /culipassia_vertical_for_dark_bg_transparent\.svg$/);
});

test("theme preference persists and the media listener resumes for system", () => {
  const state = harness({ systemLight: false });
  state.api.set("light");
  assert.equal(state.values.get("food-passport-theme"), "light");
  assert.equal(state.root.dataset.theme, "light");
  assert.equal(state.events.at(-1).type, "food-passport:theme");
  assert.equal(state.events.at(-1).detail.preference, "light");
  assert.equal(state.events.at(-1).detail.resolved, "light");

  const reloaded = harness({ stored: { "food-passport-theme": "light" }, systemLight: false });
  assert.equal(reloaded.api.preference(), "light");
  assert.equal(reloaded.api.resolved(), "light");
  reloaded.api.set("system");
  assert.equal(reloaded.root.dataset.theme, "dark");
  reloaded.setSystemLight(true);
  assert.equal(reloaded.root.dataset.theme, "light");
});

test("theme storage supports namespace isolation without overwriting the base preference", () => {
  const state = harness({ stored: { "food-passport-theme": "dark" } });
  state.api.configure("acceptance-test:");
  assert.equal(state.api.preference(), "system");
  state.api.set("light");
  assert.equal(state.values.get("food-passport-theme"), "dark");
  assert.equal(state.values.get("acceptance-test:food-passport-theme"), "light");

  const isolated = harness({ stored: { "acceptance-test:food-passport-theme": "light" }, systemLight: false });
  assert.equal(isolated.api.preference(), "light");
  assert.equal(isolated.root.dataset.theme, "light");
  isolated.api.set("bogus");
  assert.equal(isolated.api.preference(), "system");
});
