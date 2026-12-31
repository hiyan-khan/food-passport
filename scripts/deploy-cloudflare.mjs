#!/usr/bin/env node
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { auditReleaseAccess, KNOWN_PROTECTED_PATHS } from "./release-access-audit.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const releaseFile = join(root, "release", "releases.json");
const wranglerBin = join(root, "node_modules", "wrangler", "bin", "wrangler.js");
const projectName = "food-passport";
const domain = "culipassia.com";
const oldDomain = "foodpassport.net";
const pagesSuffix = "food-passport-dyk.pages.dev";

function fail(message) {
  console.error(`\nERROR: ${message}\n`);
  process.exit(1);
}
function hashFile(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex").toUpperCase();
}
function stripAnsi(value) {
  return value.replace(/\x1b\[[0-9;]*m/g, "");
}
function quotePowerShell(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}
function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const text = line.trim();
    if (!text || text.startsWith("#")) continue;
    const index = text.indexOf("=");
    if (index < 1) continue;
    const key = text.slice(0, index).trim();
    const value = text.slice(index + 1).trim().replace(/^(['"])(.*)\1$/, "$2");
    if (!process.env[key]) process.env[key] = value;
  }
}
function envFileFrom(args) {
  const index = args.indexOf("--env-file");
  if (index >= 0 && args[index + 1]) return resolve(args[index + 1]);
  return process.env.FOOD_PASSPORT_CLOUDFLARE_ENV || join(homedir(), ".food-passport", "cloudflare.env");
}
function credentials(args) {
  loadEnvFile(envFileFrom(args));
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !accountId) {
    fail([
      "Cloudflare credentials are not configured.",
      "Create a minimum-permission API token: Account -> Cloudflare Pages: Edit.",
      "Store it locally outside the repository, for example:",
      "  %USERPROFILE%\\.food-passport\\cloudflare.env",
      "with exactly these keys:",
      "  CLOUDFLARE_API_TOKEN=...",
      "  CLOUDFLARE_ACCOUNT_ID=...",
      "Do not paste the token into chat, code, Git or logs."
    ].join("\n"));
  }
  return { token, accountId };
}
async function cloudflareApi(token, path) {
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }
  });
  const text = await response.text();
  let body;
  try { body = JSON.parse(text); } catch { body = null; }
  if (!response.ok || body?.success === false) {
    const messages = (body?.errors || []).map((error) => error.message).filter(Boolean).join("; ");
    fail(`Cloudflare API ${response.status} for ${path}${messages ? `: ${messages}` : ""}`);
  }
  return body.result;
}
async function projectState(args) {
  const { token, accountId } = credentials(args);
  const project = await cloudflareApi(token, `/accounts/${accountId}/pages/projects/${projectName}`);
  if (project?.name !== projectName) fail(`Unexpected Pages project: ${project?.name || "(missing)"}`);
  const domains = project.domains || [];
  if (!domains.includes(domain) || !domains.includes(oldDomain)) fail(`Project ${projectName} does not list ${domain}; domains=${domains.join(", ")}`);
  return { token, accountId, project, domains };
}
function releaseState(id) {
  const catalog = JSON.parse(readFileSync(releaseFile, "utf8"));
  const release = catalog.releases?.[id];
  if (!release) fail(`Unknown release ${id}. Available: ${Object.keys(catalog.releases || {}).join(", ")}`);
  const zip = resolve(root, release.zip);
  if (!existsSync(zip)) fail(`Release ZIP missing: ${zip}`);
  const sha = hashFile(zip);
  if (sha !== release.sha256.toUpperCase()) fail(`ZIP SHA-256 mismatch: expected ${release.sha256}, got ${sha}`);
  const manifestPath = join(root, "release", release.manifest);
  if (!existsSync(manifestPath)) fail(`File manifest missing: ${manifestPath}`);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  return { catalog, release, zip, sha, manifest, manifestPath };
}
function walkFiles(dir, base = dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkFiles(path, base));
    else if (entry.isFile()) files.push(path.slice(base.length + 1).replaceAll("\\", "/"));
  }
  return files;
}
function extract(zip) {
  const temp = mkdtempSync(join(tmpdir(), "food-passport-deploy-"));
  try {
    if (process.platform === "win32") {
      execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
        `Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory(${quotePowerShell(zip)}, ${quotePowerShell(temp)})`], { stdio: "pipe" });
    } else {
      execFileSync("unzip", ["-q", zip, "-d", temp], { stdio: "pipe" });
    }
  } catch (error) {
    rmSync(temp, { recursive: true, force: true });
    throw error;
  }
  return temp;
}
function verifyExtracted(id, state) {
  const temp = extract(state.zip);
  try {
    for (const forbidden of ["functions", "wrangler.toml", "wrangler.jsonc", "wrangler.json"]) {
      if (existsSync(join(temp, forbidden))) fail(`Refusing to deploy: forbidden path in extracted package: ${forbidden}`);
    }
    const files = walkFiles(temp);
    const expected = Object.keys(state.manifest);
    if (files.length !== state.release.fileCount || expected.length !== state.release.fileCount) {
      fail(`File count mismatch: ZIP=${files.length}, manifest=${expected.length}, expected=${state.release.fileCount}`);
    }
    const actual = new Set(files);
    for (const path of expected) {
      if (!actual.has(path)) fail(`Missing file after extraction: ${path}`);
      const digest = hashFile(join(temp, path));
      if (digest !== state.manifest[path].toUpperCase()) fail(`Extracted file hash mismatch: ${path}`);
    }
    for (const path of files) if (!Object.hasOwn(state.manifest, path)) fail(`Unexpected extracted file: ${path}`);
    if (!existsSync(join(temp, "_worker.js"))) fail("_worker.js missing from extracted package");
    if (!existsSync(join(temp, "index.html"))) fail("index.html missing from extracted package");
    const sourceBlobs = state.release.sourceBlobs || {};
    const git = process.env.GIT_EXE || "git";
    for (const [path, expectedBlob] of Object.entries(sourceBlobs)) {
      if (!existsSync(join(temp, path))) fail(`Source-check file missing: ${path}`);
      let blob;
      try {
        blob = execFileSync(git, ["-C", root, "hash-object", join(temp, path)], { encoding: "utf8" }).trim();
      } catch {
        console.warn(`WARN: git unavailable; skipped source blob check for ${path}`);
        continue;
      }
      if (blob !== expectedBlob) fail(`Source blob mismatch: ${path} (expected ${expectedBlob}, got ${blob})`);
    }
    return { temp, files: files.length, workerSha: hashFile(join(temp, "_worker.js")) };
  } catch (error) {
    rmSync(temp, { recursive: true, force: true });
    throw error;
  }
}
function runWrangler(args, { cwd = root, inherit = false, commandArgs = [] } = {}) {
  const { token, accountId } = credentials(commandArgs);
  const child = spawn(process.execPath, [wranglerBin, ...args], {
    cwd,
    env: { ...process.env, CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: accountId },
    stdio: inherit ? "inherit" : ["ignore", "pipe", "pipe"]
  });
  if (inherit) return child;
  let stdout = "", stderr = "";
  child.stdout.on("data", (chunk) => { stdout += chunk; });
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  return new Promise((resolvePromise) => {
    child.on("close", (code) => resolvePromise({ code, stdout: stripAnsi(stdout), stderr: stripAnsi(stderr) }));
  });
}
function deploymentId(output) {
  const byLabel = output.match(/Deployment ID:\s*([0-9a-f-]{36})/i);
  if (byLabel) return byLabel[1];
  const byUrl = output.match(/https:\/\/([0-9a-f-]+)\.food-passport-dyk\.pages\.dev/i);
  return byUrl?.[1] || null;
}
async function resolveDeploymentId(value, token, accountId) {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return value;
  const list = await cloudflareApi(token, `/accounts/${accountId}/pages/projects/${projectName}/deployments?per_page=20`);
  const match = Array.isArray(list)
    ? list.find((item) => item.id === value || item.id.startsWith(value) || String(item.url || "").includes(value))
    : null;
  if (!match) fail(`Could not resolve deployment ID from ${value}`);
  return match.id;
}
async function checkUrls(id) {
  const short = id.includes("-") ? id.split("-")[0] : id;
  const urls = [
    `https://${domain}/`,
    `https://${domain}/api/account/status`,
    `https://${domain}/admin/`,
    `https://${domain}/api/diagnostic/status`,
    `https://${oldDomain}/`,
    `https://${oldDomain}/api/account/status`,
    `https://${short}.${pagesSuffix}/`,
    `https://${short}.${pagesSuffix}/api/account/status`,
    `https://${pagesSuffix}/`
  ];
  let ok = true;
  for (const url of urls) {
    try {
      const response = await fetch(url, { redirect: "manual" });
      const robots = response.headers.get("x-robots-tag") || "";
      const cache = response.headers.get("cache-control") || "";
      const location = response.headers.get("location");
      const target = location ? new URL(location, url) : null;
      const accessProtected = response.status === 302 && target?.hostname === "tight-poetry-e14f.cloudflareaccess.com" && target.pathname.startsWith("/cdn-cgi/access/login/");
      const oldEntry = url === `https://${oldDomain}/`;
      const officialRedirect = oldEntry && response.status === 301 && target?.href === `https://${domain}/`;
      const hostname = new URL(url).hostname;
      const management = /^\/(?:admin|api\/diagnostic)(?:\/|$)/.test(new URL(url).pathname);
      const publicResponse = response.status === 200 && /noindex/.test(robots) && /no-store/.test(cache);
      const protectedResponse = /no-store/.test(cache) && /noindex/.test(robots) &&
        (new URL(url).pathname === "/admin/" ? response.status === 200 : response.status === 404);
      const pass = oldEntry ? officialRedirect : hostname.endsWith(".pages.dev") ? accessProtected :
        management ? (accessProtected || protectedResponse) : publicResponse;
      if (!pass) ok = false;
      console.log(`${pass ? "PASS" : "FAIL"} ${response.status} ${url}`);
      console.log(`     robots=${robots || "-"} cache=${cache || "-"}`);
    } catch (error) {
      ok = false;
      console.log(`FAIL network ${url}: ${error.message}`);
    }
  }
  if (!ok) process.exitCode = 1;
  return ok;
}
async function commandVerify(args) {
  const id = args[0];
  if (!id) fail("Usage: node scripts/deploy-cloudflare.mjs verify <release-id>");
  const state = releaseState(id);
  const result = verifyExtracted(id, state);
  console.log(`PASS release ${id}`);
  console.log(`  source commit: ${state.release.commit}`);
  console.log(`  ZIP: ${state.zip}`);
  console.log(`  ZIP SHA-256: ${state.sha}`);
  console.log(`  files: ${result.files}`);
  console.log(`  _worker.js SHA-256: ${result.workerSha}`);
  rmSync(result.temp, { recursive: true, force: true });
}
async function runReleaseAccessAudit(state, args = []) {
  const bases = [];
  for (let index = 0; index < args.length; index++) {
    if (args[index] === "--base" && args[index + 1]) bases.push(args[index + 1]);
  }
  const hosts = bases.length ? bases : [`https://${domain}`, `https://${oldDomain}`];
  console.log("ACCESS AUDIT");
  console.log(`  hosts: ${hosts.join(", ")}`);
  const report = await auditReleaseAccess({
    manifest: state.manifest,
    bases: hosts,
    knownProtected: KNOWN_PROTECTED_PATHS,
    concurrency: 20,
    onProgress: ({ completed, total }) => { if (process.stdout.isTTY) process.stdout.write(`\r  probed ${completed}/${total}`); }
  });
  if (process.stdout.isTTY) process.stdout.write("\n");
  for (const base of hosts) {
    const bucket = report.byBase[base];
    console.log(`  ${base}: public=${report.publicPaths.length} probes=${bucket.probes} blocked=${bucket.blocked} errors=${bucket.errors}`);
  }
  if (report.knownProtectedBlocked.length) {
    console.log(`  known protected (not release blockers): ${[...new Set(report.knownProtectedBlocked.map((item) => `/${item.file}`))].join(", ")}`);
  }
  if (!report.passed) {
    for (const item of report.failures.slice(0, 40)) {
      console.log(`  BLOCKED ${item.reason}: ${item.url}${item.error ? ` (${item.error})` : ` -> ${item.status} ${item.location || item.contentType || ""}`}`);
    }
    if (report.failures.length > 40) console.log(`  ... and ${report.failures.length - 40} more`);
    fail(`Access audit failed for ${state.release.commit}: ${report.failures.length} public resource probes blocked or failed. Update Cloudflare Access public path rules before deploying.`);
  }
  console.log(`PASS access audit: ${report.publicPaths.length} public package paths across ${hosts.length} host(s)`);
}

async function commandAccessAudit(args) {
  const id = args[0];
  if (!id) fail("Usage: node scripts/deploy-cloudflare.mjs access-audit <release-id> [--base https://...]");
  const state = releaseState(id);
  await runReleaseAccessAudit(state, args.slice(1));
}

async function commandDeploy(args, { rollback = false } = {}) {
  const id = args[0];
  const yes = args.includes("--yes");
  if (!id) fail(`Usage: node scripts/deploy-cloudflare.mjs ${rollback ? "rollback" : "deploy"} <release-id> --yes`);
  const state = releaseState(id);
  // Rollback must stay available even when production Access rules are the
  // very thing being recovered from; new deployments fail closed on audit.
  if (!rollback) await runReleaseAccessAudit(state, args.slice(1));
  const { token, accountId, project } = await projectState(args);
  const branch = project.production_branch || project.source?.production_branch;
  if (!branch) fail("Cannot determine Pages production branch. Stop and inspect the project in Cloudflare.");
  const verified = verifyExtracted(id, state);
  console.log(`${rollback ? "ROLLBACK" : "DEPLOY"} PLAN`);
  console.log(`  project: ${projectName}`);
  console.log(`  domain: ${domain}`);
  console.log(`  account: ${project.account_id || "(from token)"}`);
  console.log(`  production branch: ${branch}`);
  console.log(`  release: ${id} / ${state.release.commit}`);
  console.log(`  ZIP SHA-256: ${state.sha}`);
  console.log(`  extracted files: ${verified.files}`);
  console.log(`  _worker.js SHA-256: ${verified.workerSha}`);
  if (!yes) {
    rmSync(verified.temp, { recursive: true, force: true });
    console.log("\nDry run only. Re-run with --yes to deploy to production.");
    return;
  }
  const message = `Food Passport ${id.toUpperCase()} ${state.release.commit}${rollback ? " rollback" : ""}`;
  const result = await runWrangler([
    "pages", "deploy", verified.temp,
    "--project-name", projectName,
    "--branch", branch,
    "--commit-hash", state.release.commit,
    "--commit-message", message,
    "--commit-dirty=true",
    "--no-bundle"
  ], { cwd: verified.temp, commandArgs: args });
  rmSync(verified.temp, { recursive: true, force: true });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.code !== 0) fail(`Wrangler exited with code ${result.code}`);
  const rawId = deploymentId(result.stdout + "\n" + result.stderr);
  if (!rawId) fail("Deployment finished but no Deployment ID was found in Wrangler output.");
  const idOut = await resolveDeploymentId(rawId, token, accountId);
  console.log(`\nDEPLOYED ${idOut}`);
  console.log(`Fixed URL: https://${idOut.split("-")[0]}.${pagesSuffix}/`);
  await checkUrls(idOut);
}
async function commandCheck(args) {
  const id = args[0];
  if (!id) fail("Usage: node scripts/deploy-cloudflare.mjs check <deployment-id>");
  const ok = await checkUrls(id);
  if (ok) console.log("\nPASS all anonymous access checks");
}
async function commandLogs(args) {
  const id = args[0];
  if (!id) fail("Usage: node scripts/deploy-cloudflare.mjs logs <deployment-id>");
  const child = runWrangler(["pages", "deployment", "tail", id, "--project-name", projectName, "--format", "pretty"],
    { inherit: true, commandArgs: args });
  child.on("close", (code) => { process.exitCode = code || 0; });
}
async function commandAuth(args) {
  const { accountId, project, domains } = await projectState(args);
  const branch = project.production_branch || project.source?.production_branch || "(not reported)";
  console.log("PASS Cloudflare authorization");
  console.log(`  account id: ${accountId}`);
  console.log(`  project: ${project.name}`);
  console.log(`  domains: ${domains.join(", ")}`);
  console.log(`  production branch: ${branch}`);
}
async function commandList() {
  const catalog = JSON.parse(readFileSync(releaseFile, "utf8"));
  for (const [id, release] of Object.entries(catalog.releases || {})) {
    console.log(`${id}\t${release.commit}\t${release.sha256}\t${release.deployment || "not deployed"}\t${release.zip}`);
  }
}
const [command, ...args] = process.argv.slice(2);
try {
  if (command === "verify") await commandVerify(args);
  else if (command === "access-audit") await commandAccessAudit(args);
  else if (command === "deploy") await commandDeploy(args);
  else if (command === "rollback") await commandDeploy(args, { rollback: true });
  else if (command === "check") await commandCheck(args);
  else if (command === "logs") await commandLogs(args);
  else if (command === "auth-check") await commandAuth(args);
  else if (command === "list") await commandList();
  else {
    console.log(`Usage: node scripts/deploy-cloudflare.mjs <command> [args]
  auth-check            Verify token, account, project and production branch
  list                  List known release packages
  verify <id>           Verify ZIP SHA-256, files and _worker.js
  access-audit <id>     Probe every public package path on both domains for Access blocks
  deploy <id> --yes     Audit Access, verify and deploy a registered release to production
  rollback <id> --yes   Redeploy a known-good release to production
  check <deployment-id> Check anonymous Access redirects on both domains and fixed URL
  logs <deployment-id>  Tail deployment logs`);
  }
} catch (error) {
  fail(error?.message || String(error));
}
