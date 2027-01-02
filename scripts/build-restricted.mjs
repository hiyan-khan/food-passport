import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile, cp, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { resolveDemoMode } from "./demo-mode-gate.mjs";

const root = new URL("../", import.meta.url);
const file = (name) => fileURLToPath(new URL(name, root));
const { demoMode } = resolveDemoMode(process.env);
const { outputFiles: [workerBundle] } = await build({
  entryPoints: [file("server/restricted-pages.mjs")],
  outfile: file("dist/_worker.js"),
  absWorkingDir: file("."),
  write: false,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  legalComments: "none"
});
// Give server-only and administrator-only changes their own build ID, so
// release checks and the offline worker can distinguish the full artifact.
const runtimeHash = createHash("sha256").update(workerBundle.contents);
for (const name of (await readdir(file("admin"))).sort()) {
  runtimeHash.update(name).update(await readFile(file(`admin/${name}`)));
}
for (const name of (await readdir(file("console/public"))).sort()) runtimeHash.update(name).update(await readFile(file(`console/public/${name}`)));
execFileSync(process.execPath, [file("scripts/generate-data.mjs"), "--offline"], {
  cwd: file("."), env: { ...process.env, FOOD_PASSPORT_ACCOUNT_PILOT: "1",
    FOOD_PASSPORT_DEMO_MODE: demoMode ? "1" : "0",
    FOOD_PASSPORT_RESTRICTED_RUNTIME_HASH: runtimeHash.digest("hex") },
  stdio: "inherit"
});
const appDirectories = ["app", (await readdir(file("dist"))).find((name) => /^app-[a-f0-9]{12}$/.test(name))];
if (appDirectories.some((name) => !name)) throw new Error("Build is missing the versioned app directory");
for (const directory of appDirectories) {
  const releaseMode = await readFile(file(`dist/${directory}/release-mode.mjs`), "utf8");
  let demoFileExists = true;
  try { await readFile(file(`dist/${directory}/demo/controller.mjs`)); }
  catch { demoFileExists = false; }
  if (demoMode) {
    if (!demoFileExists) throw new Error(`Demo build is missing ${directory}/demo/controller.mjs`);
    if (!releaseMode.includes("demoMode = true") || !releaseMode.includes(`demoNamespace = "food-passport-demo-preview"`) ||
        !releaseMode.includes('demoModuleUrl = new URL("./demo/controller.mjs", import.meta.url).href')) {
      throw new Error(`Demo flags are missing from ${directory}/release-mode.mjs`);
    }
  } else {
    if (demoFileExists) throw new Error(`Non-demo build unexpectedly contains ${directory}/demo/controller.mjs`);
    if (!releaseMode.includes("demoMode = false") || !releaseMode.includes("demoModuleUrl = null") ||
        !releaseMode.includes("demoNamespace = null")) {
      throw new Error(`Non-demo flags are incorrect in ${directory}/release-mode.mjs`);
    }
  }
}
const version = JSON.parse(await readFile(file("dist/version.json"), "utf8"));
version.adminVersion='2.0';version.webVersion='RC6.26';
if (demoMode) version.demoMode = true;
version.sourceCommit=execFileSync('git',['-c','safe.directory=*','rev-parse','HEAD'],{cwd:file('.'),encoding:'utf8'}).trim();
await writeFile(file('dist/version.json'),JSON.stringify(version,null,2)+'\n');
await cp(file("console/public"), file("dist/admin"), { recursive: true });
await writeFile(file("dist/_worker.js"), workerBundle.text.replaceAll("worker-build-placeholder", version.build));
