// Finalize the seven human-approved title-region concepts without changing IDs or rewards.
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const approved = process.env.CULIPASSIA_APPROVED_EPIC_SOURCE || 'C:/Users/Administrator/Documents/ChatGPT/美食护照/Food-Passport-Epic-Title-Concepts-v1/Transparent-Concepts';
const root = fileURLToPath(new URL('../assets/passports/commemorative/', import.meta.url));
const manifestPath = join(root, 'epic-legendary-manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
const page = await browser.newPage();
try {
  for (const entry of manifest.items) {
    const id = entry.id;
    const sourceBytes = await readFile(join(approved, `${id}-concept.png`));
    const result = await page.evaluate(async (source) => {
      const img = new Image(); img.src = `data:image/png;base64,${source.data}`; await img.decode();
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1024;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const size = 940;
      ctx.drawImage(img, 42, 42, size, size);
      const pixels = ctx.getImageData(0, 0, 1024, 1024);
      for (let i = 0; i < pixels.data.length; i += 4) {
        const luminance = .2126 * pixels.data[i] + .7152 * pixels.data[i + 1] + .0722 * pixels.data[i + 2];
        const ink = 1 - luminance / 255;
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 0;
        pixels.data[i + 3] = Math.round(pixels.data[i + 3] * ink);
      }
      ctx.putImageData(pixels, 0, 0);
      const png = canvas.toDataURL('image/png').split(',')[1];
      const webp = canvas.toDataURL('image/webp', .9).split(',')[1];
      let goldPng = null, goldWebp = null;
      if (source.id === 'world') {
        const gold = ctx.getImageData(0, 0, 1024, 1024);
        for (let i = 0; i < gold.data.length; i += 4) { gold.data[i] = 151; gold.data[i + 1] = 112; gold.data[i + 2] = 47; }
        ctx.putImageData(gold, 0, 0);
        goldPng = canvas.toDataURL('image/png').split(',')[1];
        goldWebp = canvas.toDataURL('image/webp', .9).split(',')[1];
      }
      return { png, webp, goldPng, goldWebp };
    }, { id, data: sourceBytes.toString('base64') });
    const folder = join(root, id === 'world' ? 'world' : 'continents');
    const png = Buffer.from(result.png, 'base64'), webp = Buffer.from(result.webp, 'base64');
    await writeFile(join(folder, `${id}.png`), png);
    await writeFile(join(folder, `${id}.webp`), webp);
    Object.assign(entry, { source: `approved-title-concepts/${id}-concept.png`, sourceSha256: sha(sourceBytes), canvas: [1024, 1024], sha256: sha(png), webpSha256: sha(webp), bytes: { png: png.length, webp: webp.length }, artworkStatus: 'final-signoff', productionEnabled: false, artworkText: 'english-only' });
    if (id === 'world') {
      const goldPng = Buffer.from(result.goldPng, 'base64'), goldWebp = Buffer.from(result.goldWebp, 'base64');
      await writeFile(join(folder, 'world-antique-gold.png'), goldPng);
      await writeFile(join(folder, 'world-antique-gold.webp'), goldWebp);
      entry.goldVariant = { png: 'world/world-antique-gold.png', webp: 'world/world-antique-gold.webp', sha256: sha(goldPng), webpSha256: sha(goldWebp) };
    }
    console.log(id, png.length, webp.length);
  }
  manifest.version = 'Culipassia Stamps V1.0';
  manifest.status = 'final-signoff';
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
} finally { await browser.close(); }
