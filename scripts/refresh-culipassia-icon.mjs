// Refresh UI/PWA brand icons; stamp artwork is untouched.
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const sizes = [
  ['assets/branding/food-passport-mark.png', 144],
  ['assets/icons/favicon-32.png', 32],
  ['assets/icons/favicon-48.png', 48],
  ['assets/icons/apple-touch-icon.png', 180],
  ['assets/icons/pwa-192.png', 192],
  ['assets/icons/pwa-512.png', 512]
];
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
const page = await browser.newPage();
try {
  for (const [path, size] of sizes) {
    const data = await page.evaluate(size => {
      const c = document.createElement('canvas'); c.width = c.height = size;
      const x = c.getContext('2d'); const s = size / 512; x.scale(s, s);
      x.fillStyle = '#07151b'; x.beginPath(); x.arc(256, 256, 242, 0, Math.PI * 2); x.fill();
      x.strokeStyle = '#c7a765'; x.lineWidth = 12; x.beginPath(); x.arc(256, 256, 226, 0, Math.PI * 2); x.stroke();
      x.lineWidth = 3; x.beginPath(); x.arc(256, 256, 207, 0, Math.PI * 2); x.stroke();
      x.fillStyle = '#e9d49a'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = 'bold 316px Georgia, serif'; x.fillText('C', 254, 254);
      x.strokeStyle = '#c7a765'; x.lineWidth = 5;
      for (const angle of [-Math.PI / 2, 0, Math.PI / 2, Math.PI]) {
        const ax = 256 + Math.cos(angle) * 182, ay = 256 + Math.sin(angle) * 182;
        const bx = 256 + Math.cos(angle) * 195, by = 256 + Math.sin(angle) * 195;
        x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke();
      }
      return c.toDataURL('image/png').split(',')[1];
    }, size);
    await writeFile(join(root, path), Buffer.from(data, 'base64'));
  }
} finally { await browser.close(); }
