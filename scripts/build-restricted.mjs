import { execFileSync } from "node:child_process";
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
