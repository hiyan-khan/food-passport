import { execFileSync } from "node:child_process";
import { readFile, writeFile, cp } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = new URL("../", import.meta.url);
const file = (name) => fileURLToPath(new URL(name, root));
execFileSync(process.execPath, [file("scripts/generate-data.mjs"), "--offline"], {
  cwd: file("."), env: { ...process.env, FOOD_PASSPORT_ACCOUNT_PILOT: "1" }, stdio: "inherit"
});
await build({
  entryPoints: [file("server/restricted-pages.mjs")],
  outfile: file("dist/_worker.js"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  legalComments: "none"
});
const version = JSON.parse(await readFile(file("dist/version.json"), "utf8"));
await cp(file("admin"), file("dist/admin"), { recursive: true });
const worker = file("dist/_worker.js");
await writeFile(worker, (await readFile(worker, "utf8")).replaceAll("worker-build-placeholder", version.build));
