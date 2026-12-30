import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile, cp, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = new URL("../", import.meta.url);
const file = (name) => fileURLToPath(new URL(name, root));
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
  cwd: file("."), env: { ...process.env, FOOD_PASSPORT_ACCOUNT_PILOT: "1", FOOD_PASSPORT_RESTRICTED_RUNTIME_HASH: runtimeHash.digest("hex") },
  stdio: "inherit"
});
const version = JSON.parse(await readFile(file("dist/version.json"), "utf8"));
version.adminVersion='2.0';version.webVersion='RC6.26';
version.sourceCommit=execFileSync('git',['-c','safe.directory=*','rev-parse','HEAD'],{cwd:file('.'),encoding:'utf8'}).trim();
await writeFile(file('dist/version.json'),JSON.stringify(version,null,2)+'\n');
await cp(file("console/public"), file("dist/admin"), { recursive: true });
await writeFile(file("dist/_worker.js"), workerBundle.text.replaceAll("worker-build-placeholder", version.build));
