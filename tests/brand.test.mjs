import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { relative as relativePath } from "node:path";
import { fileURLToPath } from "node:url";
import { brandIcon } from "../app/brand.mjs";

const root = new URL("../", import.meta.url);
const brand = "assets/brand/v1.0/";
const provenance = "docs/brand/v1.0/";
const read = path => readFile(new URL(path, root));

test("vendored brand assets and license files match the release SHA256", async () => {
  const lines = (await read(provenance + "09_Quality_Assurance/SHA256SUMS.txt")).toString().trim().split(/\r?\n/);
  const hashes = new Map(lines.map(line => [line.slice(66), line.slice(0, 64)]));
  assert.equal(hashes.size, 170);
  for (const directory of [brand, provenance]) {
    const files = await readdir(new URL(directory, root), { recursive: true, withFileTypes: true });
    for (const file of files.filter(entry => entry.isFile())) {
      if (file.name === "SHA256SUMS.txt") continue;
      const prefix = fileURLToPath(new URL(directory, root));
      const path = relativePath(prefix, file.parentPath).replaceAll("\\", "/");
      const relative = [path, file.name].filter(Boolean).join("/");
      const digest = createHash("sha256").update(await read(directory + relative)).digest("hex");
      assert.equal(digest, hashes.get(relative), relative);
    }
  }
});

test("manifest preserves the installed PWA identity and declares exact official any and maskable dimensions", async () => {
  const manifest = JSON.parse(await read("manifest.webmanifest"));
  assert.deepEqual([manifest.id, manifest.start_url, manifest.scope], ["./", "./", "./"]);
  assert.deepEqual(manifest.icons.map(icon => [icon.purpose, icon.sizes]),
    [["any", "192x192"], ["any", "512x512"], ["maskable", "192x192"], ["maskable", "512x512"]]);
  for (const icon of manifest.icons) {
    assert.equal(icon.type, "image/png");
    assert.ok(icon.src.startsWith("./" + brand));
    const png = await read(icon.src);
    const [width, height] = icon.sizes.split("x").map(Number);
    assert.equal(png.toString("ascii", 1, 4), "PNG");
    assert.equal(png.readUInt32BE(16), width);
    assert.equal(png.readUInt32BE(20), height);
  }
});

test("home references only official icons and a canonical Open Graph image, without preview startup code", async () => {
  const html = (await read("index.html")).toString();
  const icons = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]+href="\.\/([^"]+)"/g)];
  assert.equal(icons.length, 6);
  for (const [, path] of icons) {
    assert.ok(path.startsWith(brand));
    assert.ok((await read(path)).length);
  }
  const ico = await read(brand + "03_Web_Favicon/favicon.ico");
  assert.equal(ico.readUInt16LE(4), 3);
  assert.deepEqual([ico[6], ico[22], ico[38]], [16, 32, 48]);
  const [, socialPath] = html.match(/property="og:image" content="https:\/\/culipassia\.com\/([^"]+)"/);
  const social = await read(socialPath);
  assert.equal(social.readUInt32BE(16), 1024);
  assert.equal(social.readUInt32BE(20), 1024);
  assert.match(html, /class="brand-logo" src="[^"]+web_navbar_logo_dark\.svg"/);
  assert.doesNotMatch(html, /brand-preview|assets\/icons|food-passport-mark/);
});

test("account and profile placeholders use the official standalone Culipassia icon instead of FP branding", async () => {
  const brand = (await read("app/brand.mjs")).toString();
  const controller = (await read("app/account/controller.mjs")).toString();
  const shell = (await read("app/shell.mjs")).toString();
  const readerCss = (await read("app/passport/reader.css")).toString();
  const themeCss = (await read("app/theme.css")).toString();
  const markup = brandIcon("account-auth-logo", 60);
  assert.match(brand, /01_Standard_Logo\/culipassia_icon_transparent\.svg/);
  assert.match(markup, /class="account-auth-logo"/);
  assert.match(markup, /01_Standard_Logo\/culipassia_icon_transparent\.svg/);
  assert.match(markup, /width="60" height="60" alt="" aria-hidden="true"/);
  assert.doesNotMatch(markup, /FP/);
  assert.match(controller, /brandIcon\("account-auth-logo", 60\)/);
  assert.match(controller, /brandIcon\("account-mark-logo", 44\)/);
  assert.doesNotMatch(controller, />FP</);
  assert.doesNotMatch(controller, /\|\|\s*"FP"/);
  assert.doesNotMatch(controller, /"FP"\.slice/);
  assert.doesNotMatch(shell, /\|\|\s*"FP"/);
  assert.doesNotMatch(shell, /\?\s*'FP'\s*:/);
  assert.doesNotMatch(shell, />FP</);
  assert.match(readerCss, /\.account-auth-logo\s*\{[^}]*width:\s*60px;[^}]*height:\s*60px;[^}]*object-fit:\s*contain/);
  assert.match(readerCss, /\.account-mark-logo\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;[^}]*object-fit:\s*contain/);
  assert.match(readerCss, /\.account-auth-mark\s*\{[^}]*overflow:\s*hidden/);
  assert.match(themeCss, /html\[data-theme="light"\]\s+\.account-auth-mark\s*\{/);
  assert.match(themeCss, /html\[data-theme="light"\]\s+\.account-mark\s*\{/);
});
