import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { access, cp, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import test from "node:test";
import { DEMO_BRANCH, DEMO_NAMESPACE, isDemoPreviewUrl, resolveDemoMode } from "../scripts/demo-mode-gate.mjs";
import { demoCopy, demoText } from "../app/demo/controller.mjs";
import { createUserStore, USER_DB_NAME } from "../app/passport/store.mjs";
import { createUserState } from "../app/passport/model.mjs";

const repo = new URL("../", import.meta.url);

test("demo mode is enabled only for the exact preview branch and preview pages host, or explicit local build", () => {
  assert.equal(DEMO_BRANCH, "development/food-travel-postcards-v1");
  assert.equal(DEMO_NAMESPACE, "food-passport-demo-preview");
  assert.deepEqual(resolveDemoMode({}), { demoMode: false, auto: false });
  assert.deepEqual(resolveDemoMode({ FOOD_PASSPORT_DEMO_MODE: "1" }), { demoMode: true, auto: false });
  assert.deepEqual(resolveDemoMode({ FOOD_PASSPORT_DEMO_MODE: "0" }), { demoMode: false, auto: false });
  assert.deepEqual(resolveDemoMode({
    CF_PAGES: "1", CF_PAGES_BRANCH: DEMO_BRANCH, CF_PAGES_URL: "https://abc123.food-passport-preview.pages.dev"
  }), { demoMode: true, auto: true });
  assert.deepEqual(resolveDemoMode({
    CF_PAGES: "1", CF_PAGES_BRANCH: DEMO_BRANCH,
    CF_PAGES_URL: "https://development-food-travel-post.food-passport-preview.pages.dev/"
  }), { demoMode: true, auto: true });
  assert.deepEqual(resolveDemoMode({
    CF_PAGES: "1", CF_PAGES_BRANCH: DEMO_BRANCH, CF_PAGES_URL: "https://abc123.food-passport-preview.pages.dev",
    FOOD_PASSPORT_DEMO_MODE: "0"
  }), { demoMode: false, auto: false });
  for (const env of [
    { CF_PAGES: "1", CF_PAGES_BRANCH: "main", CF_PAGES_URL: "https://abc123.food-passport-preview.pages.dev" },
    { CF_PAGES: "1", CF_PAGES_BRANCH: DEMO_BRANCH, CF_PAGES_URL: "https://abc123.food-passport.pages.dev" },
    { CF_PAGES: "1", CF_PAGES_BRANCH: DEMO_BRANCH, CF_PAGES_URL: "https://food-passport-preview.pages.dev" },
    { CF_PAGES: "1", CF_PAGES_BRANCH: DEMO_BRANCH, CF_PAGES_URL: "https://a.b.food-passport-preview.pages.dev" },
    { CF_PAGES: "1", CF_PAGES_BRANCH: DEMO_BRANCH, CF_PAGES_URL: "http://abc123.food-passport-preview.pages.dev" },
    { CF_PAGES: "1", CF_PAGES_BRANCH: DEMO_BRANCH, CF_PAGES_URL: "https://abc123.food-passport-preview.pages.dev:8443" },
    { CF_PAGES: "1", CF_PAGES_BRANCH: DEMO_BRANCH, CF_PAGES_URL: "https://abc123.food-passport-preview.pages.dev.evil.example" }
  ]) {
    assert.deepEqual(resolveDemoMode(env), { demoMode: false, auto: false }, JSON.stringify(env));
  }
  assert.throws(() => resolveDemoMode({ FOOD_PASSPORT_DEMO_MODE: "yes" }), /must be 1 or 0/);
  assert.throws(() => resolveDemoMode({
    CF_PAGES: "1", CF_PAGES_BRANCH: "main", CF_PAGES_URL: "https://abc123.food-passport-preview.pages.dev",
    FOOD_PASSPORT_DEMO_MODE: "1"
  }), /only allowed on the exact postcards preview branch/);
  assert.throws(() => resolveDemoMode({
    CF_PAGES: "1", CF_PAGES_BRANCH: DEMO_BRANCH, CF_PAGES_URL: "https://food-passport-preview.pages.dev",
    FOOD_PASSPORT_DEMO_MODE: "1"
  }), /only allowed on the exact postcards preview branch/);
  assert.equal(isDemoPreviewUrl("https://x.food-passport-preview.pages.dev"), true);
  assert.equal(isDemoPreviewUrl("https://x.food-passport-preview.pages.dev."), false);
});

test("build-restricted rejects demo mode on a production Pages branch before writing output", async () => {
  const error = await promisify(execFile)(process.execPath, [fileURLToPath(new URL("../scripts/build-restricted.mjs", import.meta.url))], {
    cwd: fileURLToPath(repo),
    env: { ...process.env, CF_PAGES: "1", CF_PAGES_BRANCH: "main", CF_PAGES_URL: "https://abc123.food-passport.pages.dev", FOOD_PASSPORT_DEMO_MODE: "1" }
  }).then(() => null, (reason) => reason);
  assert.ok(error, "production Pages branch must reject explicit demo mode");
  assert.match(`${error.stderr || ""}${error.stdout || ""}${error.message || ""}`, /Demo Mode is only allowed on the exact postcards preview branch/);
});

test("demo storage cleanup only clears a demo namespace and allows a fresh profile", async () => {
  const values = new Map();
  const localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: (key) => { values.delete(key); }
  };
  const formal = createUserStore({ localStorage, indexedDB: null });
  const demo = createUserStore({ localStorage, indexedDB: null, namespace: DEMO_NAMESPACE });
  const other = createUserStore({ localStorage, indexedDB: null, namespace: "food-passport-account-user-1" });
  await formal.saveState({ ...createUserState(), favorites: [{ restaurantId: "formal-restaurant" }] });
  await demo.saveState({ ...createUserState(), favorites: [{ restaurantId: "demo-restaurant" }], visits: [{ id: "demo-visit" }] });
  await other.saveState({ ...createUserState(), favorites: [{ restaurantId: "account-restaurant" }] });
  await assert.rejects(formal.clearDemoState(), /demo_storage_required/);
  await assert.rejects(other.clearDemoState(), /demo_storage_required/);
  await demo.clearDemoState();
  assert.deepEqual((await demo.getState()).favorites, []);
  assert.deepEqual((await demo.getState()).visits, []);
  assert.deepEqual((await formal.getState()).favorites, [{ restaurantId: "formal-restaurant" }]);
  assert.deepEqual((await other.getState()).favorites, [{ restaurantId: "account-restaurant" }]);
  assert.equal(values.has(`food-passport-user-state-v3`), true);
  assert.equal(values.has(`${DEMO_NAMESPACE}:food-passport-user-state-v3`), false);
  await demo.saveState({ ...createUserState(), favorites: [{ restaurantId: "demo-restaurant-again" }] });
  assert.deepEqual((await demo.getState()).favorites, [{ restaurantId: "demo-restaurant-again" }]);
  assert.equal(USER_DB_NAME, "food-passport-private");
});

test("demo controller copy is trilingual, local-only, and contains no network calls", async () => {
  for (const locale of ["zh-CN", "ja-JP", "en-US"]) {
    const copy = demoCopy(locale);
    for (const key of ["title", "nickname", "demoUid", "intro", "isolationHeading", "resetHeading", "resetHelp",
      "resetButton", "resetConfirm", "resetConfirmButton", "resetDone", "resetFailed", "visitHelp", "reviewLocal"]) {
      assert.equal(typeof copy[key], "string", `${locale}.${key}`);
      assert.ok(copy[key].length > 0, `${locale}.${key}`);
    }
    assert.ok(copy.isolation.length >= 3);
    assert.match(demoText(locale, "resetDone"), /./);
  }
  assert.equal(demoText("zh-CN", "missing"), "");
  const source = await readFile(new URL("../app/demo/controller.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|\/api\//);
  const shell = await readFile(new URL("../app/shell.mjs", import.meta.url), "utf8");
  assert.match(shell, /demoModuleUrl \? import\(demoModuleUrl\)/);
  assert.match(shell, /if \(demoMode\) \{\s*window\.__FOOD_PASSPORT_DEMO_MODE = true;/);
  assert.match(shell, /function guestRestricted\(\) \{ return store === guestStore && !acceptance && !demoMode; \}/);
  assert.match(shell, /if \(acceptanceNamespace \|\| demoMode \|\| store !== guestStore\) return;/);
  assert.match(shell, /localOnly: demoMode/);
  assert.match(shell, /await store\.clearDemoState\(\)/);
  const postcards = await readFile(new URL("../app/postcards/ui.mjs", import.meta.url), "utf8");
  assert.match(postcards, /if \(localOnly\) \{ await renderLocalPreview\(\); return; \}/);
  const review = await readFile(new URL("../app/catalog/review.mjs", import.meta.url), "utf8");
  assert.match(review, /__FOOD_PASSPORT_DEMO_MODE === true/);
});

test("release-mode defaults keep demo off and preference keys unprefixed", async () => {
  const release = await import("../app/release-mode.mjs");
  assert.equal(release.demoMode, false);
  assert.equal(release.demoModuleUrl, null);
  assert.equal(release.demoNamespace, null);
  assert.equal(release.preferenceKey("food-passport-locale"), "food-passport-locale");
});

test("generated builds inject demo flags and module only for demo and exclude it everywhere else", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "food-passport-demo-build-test-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  await Promise.all(["app", "assets", "data", "scripts", "index.html", "legacy-migration.html", "sitemap.xml", "manifest.webmanifest"].map((path) =>
    cp(new URL(`../${path}`, import.meta.url), join(directory, path), { recursive: true })));
  const script = join(directory, "scripts/generate-data.mjs");
  const build = (env) => promisify(execFile)(process.execPath, [script, "--offline"], {
    cwd: directory, env: { ...process.env, ...env }
  });

  await assert.rejects(build({ FOOD_PASSPORT_DEMO_MODE: "1" }), /requires FOOD_PASSPORT_ACCOUNT_PILOT=1/);

  const demoEnv = { FOOD_PASSPORT_ACCOUNT_PILOT: "1", FOOD_PASSPORT_DEMO_MODE: "1" };
  await build(demoEnv);
  const files = await readdir(join(directory, "dist"), { recursive: true });
  const namespace = (await readdir(join(directory, "dist"))).find((name) => /^app-[a-f0-9]{12}$/.test(name));
  assert.ok(namespace, "demo build emits a content-addressed app namespace");
  for (const appDir of ["app", namespace]) {
    const moduleSource = await readFile(join(directory, "dist", appDir, "release-mode.mjs"), "utf8");
    assert.match(moduleSource, /demoMode = true/);
    assert.match(moduleSource, /demoModuleUrl = new URL\("\.\/demo\/controller\.mjs", import\.meta\.url\)\.href/);
    assert.match(moduleSource, /demoNamespace = "food-passport-demo-preview"/);
    assert.match(moduleSource, /accountPilot = true/);
    assert.match(moduleSource, /offlineEnabled = true/);
    assert.match(moduleSource, /acceptanceNamespace = null/);
    assert.ok(files.includes(join(appDir, "demo", "controller.mjs")) || files.includes(`${appDir}/demo/controller.mjs`));
    await access(join(directory, "dist", appDir, "demo", "controller.mjs"));
  }
  const demoRelease = await import(`${pathToFileURL(join(directory, "dist", "app", "release-mode.mjs")).href}?demo`);
  assert.equal(demoRelease.demoMode, true);
  assert.equal(demoRelease.demoNamespace, DEMO_NAMESPACE);
  assert.equal(demoRelease.preferenceKey("food-passport-locale"), `${DEMO_NAMESPACE}:food-passport-locale`);
  assert.match(demoRelease.demoModuleUrl, /\/dist\/app\/demo\/controller\.mjs$/);

  await build({ FOOD_PASSPORT_ACCOUNT_PILOT: "1", FOOD_PASSPORT_DEMO_MODE: "0" });
  const cleanFiles = await readdir(join(directory, "dist"), { recursive: true });
  const cleanNamespace = (await readdir(join(directory, "dist"))).find((name) => /^app-[a-f0-9]{12}$/.test(name));
  assert.ok(cleanNamespace && cleanNamespace !== namespace, "non-demo build has its own content-addressed namespace");
  for (const appDir of ["app", cleanNamespace]) {
    assert.equal(cleanFiles.some((name) => /(?:^|[\\/])demo(?:[\\/]|$)/.test(name) && String(name).includes(appDir)), false,
      `non-demo build must exclude demo files from ${appDir}`);
    const moduleSource = await readFile(join(directory, "dist", appDir, "release-mode.mjs"), "utf8");
    assert.match(moduleSource, /demoMode = false/);
    assert.match(moduleSource, /demoModuleUrl = null/);
    assert.match(moduleSource, /demoNamespace = null/);
    assert.match(moduleSource, /accountPilot = true/);
    await assert.rejects(access(join(directory, "dist", appDir, "demo", "controller.mjs")));
  }
  const cleanRelease = await import(`${pathToFileURL(join(directory, "dist", "app", "release-mode.mjs")).href}?clean`);
  assert.equal(cleanRelease.demoMode, false);
  assert.equal(cleanRelease.demoModuleUrl, null);
  assert.equal(cleanRelease.demoNamespace, null);
  assert.equal(cleanRelease.preferenceKey("food-passport-locale"), "food-passport-locale");
});
