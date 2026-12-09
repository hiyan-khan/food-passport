#!/usr/bin/env node
// Compare the build served by the custom domain, project alias and a fixed
// deployment. Version metadata is public in RC6; no Basic Auth credential is
// read or printed by this script.
const urls = {
  domain: process.env.FOOD_PASSPORT_DOMAIN_URL || "https://foodpassport.net",
  alias: process.env.FOOD_PASSPORT_ALIAS_URL || "https://food-passport-dyk.pages.dev",
  fixed: process.env.FOOD_PASSPORT_FIXED_URL || "https://e2008bce.food-passport-dyk.pages.dev"
};
const expected = process.env.FOOD_PASSPORT_EXPECT_BUILD || process.argv[2] || "";
const stamp = Date.now();
let failed = false;
const results = {};
for (const [name, base] of Object.entries(urls)) {
  const versionUrl = `${base}/version.json?check=${stamp}`;
  const workerUrl = `${base}/offline-worker.js?check=${stamp}`;
  try {
    const [versionResponse, workerResponse] = await Promise.all([
      fetch(versionUrl, { headers: { "Cache-Control": "no-cache", Pragma: "no-cache" } }),
      fetch(workerUrl, { headers: { "Cache-Control": "no-cache", Pragma: "no-cache" } })
    ]);
    const version = versionResponse.ok ? await versionResponse.json() : null;
    const worker = workerResponse.ok ? await workerResponse.text() : "";
    const workerBuild = worker.match(/const BUILD = "([^"]+)"/)?.[1] || null;
    results[name] = {
      versionStatus: versionResponse.status,
      versionCache: versionResponse.headers.get("cache-control") || "",
      versionCfCache: versionResponse.headers.get("cf-cache-status") || "",
      workerStatus: workerResponse.status,
      workerCache: workerResponse.headers.get("cache-control") || "",
      workerCfCache: workerResponse.headers.get("cf-cache-status") || "",
      build: version?.build || null,
      manifestVersion: version?.manifestVersion || null,
      workerBuild
    };
    const pass = versionResponse.status === 200 && workerResponse.status === 200 &&
      Boolean(results[name].build) && results[name].build === results[name].workerBuild;
    if (!pass) failed = true;
    console.log(`${pass ? "PASS" : "FAIL"} ${name}: build=${results[name].build || "-"} ` +
      `worker=${workerBuild || "-"} version=${versionResponse.status} worker=${workerResponse.status} ` +
      `cf=${results[name].versionCfCache || "-"}`);
  } catch (error) {
    failed = true;
    results[name] = { error: error.message };
    console.log(`FAIL ${name}: ${error.message}`);
  }
}
const builds = Object.values(results).map((value) => value.build).filter(Boolean);
const unique = [...new Set(builds)];
if (unique.length !== 1) {
  failed = true;
  console.log(`FAIL build mismatch: ${unique.join(", ") || "no builds"}`);
} else {
  console.log(`PASS all endpoints serve build ${unique[0]}`);
}
if (expected && unique[0] !== expected) {
  failed = true;
  console.log(`FAIL expected build ${expected}, got ${unique[0] || "none"}`);
}
console.log(JSON.stringify(results, null, 2));
if (failed) process.exitCode = 1;
