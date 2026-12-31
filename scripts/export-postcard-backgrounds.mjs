#!/usr/bin/env node
// Regenerates the committed TEXT_ONLY paper background asset pool.
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { backgroundPool, renderBackgroundSvg } from "../app/postcards/backgrounds.mjs";
import { POSTCARD_STYLES, POSTCARD_SCHEMA_VERSION } from "../app/postcards/contract.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pool = backgroundPool();
const entries = [];
await mkdir(resolve(root, "assets/postcards/backgrounds"), { recursive: true });
for (const item of pool) {
  const svg = renderBackgroundSvg(item.styleId, item.variant);
  await writeFile(resolve(root, item.path), svg, "utf8");
  entries.push({ ...item, bytes: Buffer.byteLength(svg), sha256: createHash("sha256").update(svg).digest("hex").toUpperCase() });
}
const manifest = {
  schemaVersion: POSTCARD_SCHEMA_VERSION,
  usage: "TEXT_ONLY deterministic paper texture / abstract decoration pool; 4 variants per style, no AI illustration.",
  styles: POSTCARD_STYLES.map((style) => ({ id: style.id, name: style.name, variants: entries.filter((item) => item.styleId === style.id).map((item) => ({ variant: item.variant, path: item.path, bytes: item.bytes, sha256: item.sha256 })) }))
};
await writeFile(resolve(root, "assets/postcards/backgrounds/manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log(`wrote ${entries.length} postcard backgrounds`);
