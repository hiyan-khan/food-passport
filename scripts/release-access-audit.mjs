#!/usr/bin/env node
// Pre-release Cloudflare Access audit for every public file in a registered
// release package. Runs against production hosts before Wrangler uploads the
// build, so missing content-addressed bypass rules fail the release before
// users can receive HTML that references blocked assets.
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const INTERNAL_FILES = new Set([".nojekyll", "_headers", "_worker.js"]);
const PRIVATE_PREFIX = /^(?:api|auth|private|backups|staging)(?:\/|$)/;
const ACCESS_LOGIN = /cloudflareaccess\.com\/cdn-cgi\/access\/login/;
// Root favicon.ico predates the versioned icon links and is intentionally
// covered by the existing Access rule (index.html references versioned brand
// icons instead); the offline worker tolerates an individual precache miss.
export const KNOWN_PROTECTED_PATHS = Object.freeze(["favicon.ico"]);
export const DEFAULT_BASES = Object.freeze(["https://culipassia.com", "https://foodpassport.net"]);

export function isPublicPackagePath(path) {
  if (typeof path !== "string" || !path) return false;
  if (INTERNAL_FILES.has(path)) return false;
  if (path === "admin" || path.startsWith("admin/")) return false;
  if (PRIVATE_PREFIX.test(path)) return false;
  return true;
}
export function publicPackagePaths(manifest) {
  return Object.keys(manifest || {}).filter(isPublicPackagePath).sort();
}
export function requestPathFor(file) {
  return file === "index.html" ? "/" : `/${file}`;
}
export function isAccessBlocked(response) {
  const status = Number(response?.status);
  const location = response?.headers?.get?.("location") || "";
  if (status === 401 || status === 403) return true;
  if ([301, 302, 303, 307, 308].includes(status) && ACCESS_LOGIN.test(location)) return true;
  return false;
}

export async function auditReleaseAccess({
  manifest,
  bases = DEFAULT_BASES,
  knownProtected = KNOWN_PROTECTED_PATHS,
  fetchImpl = fetch,
  concurrency = 16,
  timeoutMs = 15000,
  onProgress
} = {}) {
  const publicPaths = publicPackagePaths(manifest);
  const knownSet = new Set(knownProtected.filter((path) => publicPaths.includes(path)));
  const targets = [];
  for (const base of bases) {
    for (const file of publicPaths) targets.push({ base, file, path: requestPathFor(file) });
  }
  const results = new Array(targets.length);
  let cursor = 0, completed = 0;
  async function worker() {
    for (;;) {
      const index = cursor++;
      if (index >= targets.length) return;
      const target = targets[index];
      const signal = typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(timeoutMs) : undefined;
      try {
        const response = await fetchImpl(target.base + target.path, {
          redirect: "manual", cache: "no-store", headers: { "Cache-Control": "no-store" }, signal
        });
        const location = response.headers?.get?.("location") || "";
        let contentType = response.headers?.get?.("content-type") || "";
        let bytes = 0;
        try {
          const buffer = await response.arrayBuffer();
          bytes = buffer.byteLength;
        } catch { /* body is not required for the access decision */ }
        results[index] = {
          ...target,
          url: target.base + target.path,
          status: response.status,
          location: location ? location.split("?")[0] : "",
          contentType,
          bytes,
          blocked: isAccessBlocked(response),
          knownProtected: knownSet.has(target.file)
        };
      } catch (error) {
        results[index] = { ...target, url: target.base + target.path, blocked: false, knownProtected: knownSet.has(target.file), error: error?.message || String(error) };
      }
      completed++;
      if (onProgress && (completed % 200 === 0 || completed === targets.length)) onProgress({ completed, total: targets.length });
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, targets.length || 1)) }, worker));
  const failures = [];
  const knownProtectedBlocked = [];
  const errors = [];
  const serverErrors = [];
  const byBase = {};
  for (const base of bases) byBase[base] = { probes: 0, blocked: 0, knownProtectedBlocked: 0, errors: 0 };
  for (const result of results) {
    const bucket = byBase[result.base];
    bucket.probes++;
    if (result.error) { errors.push(result); bucket.errors++; continue; }
    if (result.status >= 500) serverErrors.push(result);
    if (result.blocked) {
      bucket.blocked++;
      if (result.knownProtected) { knownProtectedBlocked.push(result); bucket.knownProtectedBlocked++; }
      else failures.push({ ...result, reason: "access_blocked" });
    }
  }
  for (const result of errors) failures.push({ ...result, reason: "network_error" });
  for (const result of serverErrors) failures.push({ ...result, reason: "server_error" });
  return {
    publicPaths,
    knownProtected: [...knownSet],
    bases: [...bases],
    probes: results.length,
    passed: failures.length === 0,
    failures,
    knownProtectedBlocked,
    errors,
    serverErrors,
    byBase,
    results
  };
}

function parseCli(args) {
  const bases = [];
  const extraProtected = [];
  let concurrency = 16;
  let timeoutMs = 15000;
  let releaseId = null;
  for (let index = 0; index < args.length; index++) {
    const value = args[index];
    if (value === "--base") { bases.push(args[++index]); continue; }
    if (value === "--allow-protected") { extraProtected.push(args[++index]); continue; }
    if (value === "--concurrency") { concurrency = Number(args[++index]); continue; }
    if (value === "--timeout-ms") { timeoutMs = Number(args[++index]); continue; }
    if (value.startsWith("--")) continue;
    if (!releaseId) releaseId = value;
  }
  return { releaseId, bases, extraProtected, concurrency, timeoutMs };
}

async function main() {
  const parsed = parseCli(process.argv.slice(2));
  if (!parsed.releaseId) {
    console.error("Usage: node scripts/release-access-audit.mjs <release-id> [--base https://...] [--concurrency 16] [--allow-protected path]");
    process.exit(2);
  }
  const catalog = JSON.parse((await readFile(join(root, "release", "releases.json"), "utf8")).replace(/^\uFEFF/, ""));
  const release = catalog.releases?.[parsed.releaseId];
  if (!release) {
    console.error(`Unknown release ${parsed.releaseId}. Available: ${Object.keys(catalog.releases || {}).join(", ")}`);
    process.exit(2);
  }
  const manifest = JSON.parse((await readFile(join(root, "release", release.manifest), "utf8")).replace(/^\uFEFF/, ""));
  const bases = parsed.bases.length ? parsed.bases : [...DEFAULT_BASES];
  console.log(`ACCESS AUDIT ${parsed.releaseId}`);
  console.log(`  manifest: release/${release.manifest} (${Object.keys(manifest).length} files)`);
  console.log(`  hosts: ${bases.join(", ")}`);
  const report = await auditReleaseAccess({
    manifest, bases,
    knownProtected: [...KNOWN_PROTECTED_PATHS, ...parsed.extraProtected],
    concurrency: parsed.concurrency,
    timeoutMs: parsed.timeoutMs,
    onProgress: ({ completed, total }) => { if (process.stdout.isTTY) process.stdout.write(`\r  probed ${completed}/${total}`); }
  });
  if (process.stdout.isTTY) process.stdout.write("\n");
  console.log(`  public files: ${report.publicPaths.length}; probes: ${report.probes}`);
  for (const base of bases) {
    const bucket = report.byBase[base];
    console.log(`  ${base}: probes=${bucket.probes} blocked=${bucket.blocked} errors=${bucket.errors} knownProtectedBlocked=${bucket.knownProtectedBlocked}`);
  }
  if (report.knownProtectedBlocked.length) {
    console.log(`  known protected (not release blockers): ${[...new Set(report.knownProtectedBlocked.map((item) => `/${item.file}`))].join(", ")}`);
  }
  if (!report.passed) {
    console.error(`FAIL access audit: ${report.failures.length} unexpected blocked/failed public resource probes`);
    for (const item of report.failures.slice(0, 60)) {
      console.error(`  ${item.reason}: ${item.url}${item.error ? ` (${item.error})` : ` -> ${item.status} ${item.location || item.contentType || ""}`}`);
    }
    if (report.failures.length > 60) console.error(`  ... and ${report.failures.length - 60} more`);
    process.exit(1);
  }
  console.log("PASS access audit: every public package path is reachable outside Access on all checked hosts");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error?.stack || error); process.exit(1); });
}
