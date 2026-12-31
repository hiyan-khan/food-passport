import assert from "node:assert/strict";
import test from "node:test";
import { auditReleaseAccess, isAccessBlocked, isPublicPackagePath, publicPackagePaths, requestPathFor } from "../scripts/release-access-audit.mjs";

test("access audit enumerates all public package files and excludes admin/internal files", () => {
  const manifest = Object.fromEntries([
    ".nojekyll", "_headers", "_worker.js", "admin/index.html", "admin/ui.mjs",
    "index.html", "legacy-migration.html", "privacy.html", "terms.html", "version.json",
    "offline-worker.js", "offline-worker-00112233445566778899.js", "manifest.webmanifest",
    "manifest-001122334455aa.webmanifest", "favicon.ico", "robots.txt", "sitemap.xml",
    "app-001122334455aa/boot.mjs", "assets-001122334455aa/brand/v1.0/icon.svg",
    "data-001122334455aa/manifest.json", "app/boot.mjs", "assets/passports/marks.svg",
    "data/manifest.json"
  ].map((path) => [path, "0".repeat(64)]));
  const paths = publicPackagePaths(manifest);
  assert.ok(paths.includes("app-001122334455aa/boot.mjs"));
  assert.ok(paths.includes("assets-001122334455aa/brand/v1.0/icon.svg"));
  assert.ok(paths.includes("data-001122334455aa/manifest.json"));
  assert.ok(paths.includes("manifest-001122334455aa.webmanifest"));
  assert.ok(paths.includes("offline-worker-00112233445566778899.js"));
  assert.ok(paths.includes("legacy-migration.html"));
  assert.equal(isPublicPackagePath("admin/index.html"), false);
  assert.equal(isPublicPackagePath("_worker.js"), false);
  assert.equal(isPublicPackagePath("_headers"), false);
  assert.equal(isPublicPackagePath(".nojekyll"), false);
  assert.equal(requestPathFor("index.html"), "/");
  assert.equal(requestPathFor("app-001122334455aa/boot.mjs"), "/app-001122334455aa/boot.mjs");
});

test("access audit fails on blocked public paths on either host and ignores known protected root favicon", async () => {
  const manifest = {
    "index.html": "0".repeat(64),
    "legacy-migration.html": "0".repeat(64),
    "favicon.ico": "0".repeat(64),
    "offline-worker-00112233445566778899.js": "0".repeat(64),
    "app-001122334455aa/theme-boot.js": "0".repeat(64),
    "app-001122334455aa/legacy-migration.mjs": "0".repeat(64),
    "assets-001122334455aa/brand/v1.0/icon.svg": "0".repeat(64),
    "data-001122334455aa/manifest.json": "0".repeat(64),
    "manifest-001122334455aa.webmanifest": "0".repeat(64)
  };
  const accessLogin = "https://tight-poetry-e14f.cloudflareaccess.com/cdn-cgi/access/login/old.example";
  const fetchImpl = async (url) => {
    if (url === "https://old.example/app-001122334455aa/legacy-migration.mjs") {
      return new Response("", { status: 302, headers: { location: `${accessLogin}?kid=test` } });
    }
    if (url.endsWith("/favicon.ico")) {
      return new Response("", { status: 302, headers: { location: `${accessLogin}?kid=test` } });
    }
    if (url.endsWith("/privacy.html")) return new Response("", { status: 308, headers: { location: "/privacy" } });
    return new Response("<!doctype html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
  };
  const report = await auditReleaseAccess({
    manifest,
    bases: ["https://new.example", "https://old.example"],
    fetchImpl,
    concurrency: 4
  });
  assert.equal(report.passed, false);
  assert.equal(report.failures.length, 1);
  assert.equal(report.failures[0].file, "app-001122334455aa/legacy-migration.mjs");
  assert.equal(report.failures[0].base, "https://old.example");
  assert.equal(report.failures[0].reason, "access_blocked");
  assert.equal(report.byBase["https://new.example"].blocked, 1);
  assert.equal(report.byBase["https://new.example"].knownProtectedBlocked, 1);
  assert.equal(report.byBase["https://old.example"].blocked, 2);
  assert.equal(report.knownProtectedBlocked.length, 2);
  assert.equal(isAccessBlocked({ status: 302, headers: new Headers({ location: accessLogin }) }), true);
  assert.equal(isAccessBlocked({ status: 302, headers: new Headers({ location: "https://culipassia.com/" }) }), false);
});
