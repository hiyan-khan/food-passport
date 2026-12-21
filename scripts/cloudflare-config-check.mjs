#!/usr/bin/env node
// Read-only Cloudflare authorization check. Never prints the token.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const envFile = process.env.FOOD_PASSPORT_CLOUDFLARE_ENV || join(homedir(), ".food-passport", "cloudflare.env");
const project = "food-passport";
const legacyDomain = "foodpassport.net";
const newDomain = "culipassia.com";
const migration = process.argv.includes("--migration");
const domain = migration ? newDomain : legacyDomain;

function loadEnv(path) {
  if (!existsSync(path)) return {};
  const env = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const text = line.trim();
    if (!text || text.startsWith("#")) continue;
    const index = text.indexOf("=");
    if (index < 1) continue;
    env[text.slice(0, index).trim()] = text.slice(index + 1).trim().replace(/^(['"])(.*)\1$/, "$2");
  }
  return env;
}

const env = { ...loadEnv(envFile), ...process.env };
const token = env.CLOUDFLARE_API_TOKEN;
const accountId = env.CLOUDFLARE_ACCOUNT_ID;
if (!token || !accountId) {
  console.error(`Missing credentials in ${resolve(envFile)}`);
  process.exit(1);
}

const results = [];
async function call(name, path, { method = "GET", allow404 = false } = {}) {
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
  });
  const body = await response.json().catch(() => ({}));
  const ok = (response.ok && body.success === true) || (allow404 && response.status === 404);
  results.push({ name, ok, status: response.status, errors: body.errors || [] });
  if (!ok) console.log(`FAIL ${name} HTTP ${response.status}`);
  else if (response.status === 404) console.log(`PASS ${name} (not configured)`);
  else console.log(`PASS ${name}`);
  return { ok, status: response.status, body };
}

const verify = await call("token verify", "/user/tokens/verify");
if (verify.ok) console.log(`  status: ${verify.body.result?.status}; expires: ${verify.body.result?.expires_on || "never"}`);

const account = await call("account read", `/accounts/${accountId}`);
if (account.ok) console.log(`  account: ${account.body.result?.name || accountId}`);

const pages = await call("Pages project read", `/accounts/${accountId}/pages/projects/${project}`);
if (pages.ok) {
  console.log(`  project: ${pages.body.result?.name}; production branch: ${pages.body.result?.production_branch}`);
  if (migration) {
    for (const host of [legacyDomain, newDomain]) {
      const result = await call(`Pages custom domain ${host}`, `/accounts/${accountId}/pages/projects/${project}/domains/${host}`);
      if (!result.ok) continue;
      const status = result.body.result?.status;
      console.log(`  domain status: ${status || "unknown"}`);
      if (status !== "active") results.push({ name: `${host} active`, ok: false });
    }
  }
}

const deployments = await call("Pages deployment read", `/accounts/${accountId}/pages/projects/${project}/deployments?per_page=1`);
if (deployments.ok) console.log(`  latest deployment: ${deployments.body.result?.[0]?.id || "none"}`);

const zones = await call("zone read", `/zones?name=${encodeURIComponent(domain)}`);
const zone = zones.ok ? zones.body.result?.[0] : null;
if (zone) console.log(`  zone: ${zone.name} (${zone.id}); status: ${zone.status}`);

let cache = null;
if (zone) {
  cache = await call("cache rules read", `/zones/${zone.id}/rulesets/phases/http_request_cache_settings/entrypoint`, { allow404: true });
  if (cache.ok && cache.status === 404) {
    console.log("  cache rules entrypoint: not configured (no existing cache rules)");
  } else if (cache.ok) {
    const rules = cache.body.result?.rules || [];
    console.log(`  cache ruleset: ${cache.body.result?.id || "entrypoint"}; rules: ${rules.length}`);
    for (const rule of rules) console.log(`    - ${rule.description || rule.id}: ${rule.expression || ""} -> ${rule.action || ""}`);
  }
}

const failed = results.filter((item) => !item.ok);
console.log(failed.length ? `\nFAIL ${failed.length} check(s)` : "\nPASS all read checks");
console.log("Note: Pages write and Cache Rules write are permission grants; they are proven by the next approved deployment/rule change.");
process.exit(failed.length ? 1 : 0);
