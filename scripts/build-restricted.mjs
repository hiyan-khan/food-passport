import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile, cp, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import {assertAdminPreviewBuild,isAdminProjectUrl} from './admin-preview-build-policy.mjs';

const root = new URL("../", import.meta.url);
const file = (name) => fileURLToPath(new URL(name, root));
const adminPreview=process.env.FOOD_PASSPORT_ADMIN_PREVIEW==='1';
if(adminPreview)assertAdminPreviewBuild(process.env);
else if(process.env.CF_PAGES==='1' && isAdminProjectUrl(process.env.CF_PAGES_URL))
  throw new Error('Dedicated admin project requires the admin preview build');
const { outputFiles: [workerBundle] } = await build({
  entryPoints: [file(adminPreview ? "server/admin-preview-pages.mjs" : "server/restricted-pages.mjs")],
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
for (const name of (await readdir(file("console/public"))).sort()) {
  runtimeHash.update(name).update(await readFile(file(`console/public/${name}`)));
}
execFileSync(process.execPath, [file("scripts/generate-data.mjs"), ...(adminPreview ? [] : ["--offline"])], {
  cwd: file("."), env: { ...process.env, FOOD_PASSPORT_ACCOUNT_PILOT: adminPreview ? "0" : "1", FOOD_PASSPORT_RESTRICTED_RUNTIME_HASH: runtimeHash.digest("hex") },
  stdio: "inherit"
});
const version = JSON.parse(await readFile(file("dist/version.json"), "utf8"));
await cp(file("admin"), file("dist/admin"), { recursive: true });
// Only public console assets are copied. Server code and secrets stay in the Worker.
await cp(file("console/public"), file("dist/admin"), { recursive: true });
await writeFile(file("dist/_worker.js"), workerBundle.text.replaceAll("worker-build-placeholder", version.build));
if(adminPreview)await writeFile(file('dist/_routes.json'),JSON.stringify({version:1,include:['/*'],exclude:[]},null,2)+'\n');
