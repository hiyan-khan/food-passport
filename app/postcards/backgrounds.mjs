// Deterministic paper-texture / hand-drawn decoration pool for TEXT_ONLY
// postcards in the single Culipassia "Illustrated Travel Journal" style.
// Four independently composed variants; the same descriptors drive both the
// committed SVG asset pool and the isomorphic SVG renderer. No AI image is
// fabricated for TEXT_ONLY.

import { POSTCARD_STYLE_ID, TARGET_CANVAS, styleById } from "./contract.mjs";

export const BACKGROUND_VARIANTS_PER_STYLE = 4;

function prng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
function seedFor(variant) {
  return (2654435761 + (variant + 1) * 40503) >>> 0;
}
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

export function backgroundVariantFor(styleId, seedText = "") {
  const text = `${POSTCARD_STYLE_ID}|${String(seedText ?? "")}`;
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % BACKGROUND_VARIANTS_PER_STYLE;
}

export function renderPaperBackground(styleId, variant = 0, { width = TARGET_CANVAS.width, height = TARGET_CANVAS.height } = {}) {
  const style = styleById(styleId) || styleById(POSTCARD_STYLE_ID);
  const v = ((Number(variant) || 0) % BACKGROUND_VARIANTS_PER_STYLE + BACKGROUND_VARIANTS_PER_STYLE) % BACKGROUND_VARIANTS_PER_STYLE;
  const random = prng(seedFor(v));
  const parts = [];
  parts.push(`<rect width="${width}" height="${height}" fill="${style.paper}"/>`);
  parts.push(`<rect width="${width}" height="${height}" fill="url(#paper-wash)" opacity="0.88"/>`);
  // Subtle paper fibres / speckles.
  const dots = [];
  for (let index = 0; index < 120; index++) {
    const x = Math.round(random() * width);
    const y = Math.round(random() * height);
    const r = (random() * 1.9 + 0.5).toFixed(1);
    dots.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${index % 3 ? style.ink : style.accent}" opacity="${(random() * 0.04 + 0.02).toFixed(2)}"/>`);
  }
  parts.push(`<g>${dots.join("")}</g>`);
  // Soft watercolor blooms around the journal page, leaving the upper-left
  // text area mostly calm.
  const blooms = [
    [[900 - v * 26, 960 + v * 18], [520 + v * 24, 250 + v * 14], 0.1],
    [[640 + v * 32, 1110 + v * 12], [170 + v * 12, 120 + v * 8], 0.08],
    [[120 + v * 18, 1100 - v * 24], [230 + v * 14, 115 + v * 6], 0.07],
    [[820 - v * 20, 180 + v * 22], [210 + v * 10, 130 + v * 8], 0.055]
  ];
  parts.push(`<g filter="url(#soft-blur)">${blooms.map(([center, radii, opacity], index) =>
    `<ellipse cx="${center[0]}" cy="${center[1]}" rx="${radii[0]}" ry="${radii[1]}" fill="${index % 2 ? style.accentSoft : style.accent}" opacity="${(opacity + (v % 2 ? 0.012 : 0)).toFixed(3)}"/>`).join("")}</g>`);
  // Sparse hand-drawn sparkles, leaves, dotted arcs and little hearts near margins.
  const dx = v * 16;
  parts.push(`<g class="journal-paper-doodles" fill="none" stroke="${style.accent}" stroke-linecap="round" stroke-linejoin="round" opacity="0.34">`);
  parts.push(`<path d="M ${880 - dx} ${1030 + v * 12} q 20 -18 34 -4 q -22 16 -34 4 Z" stroke-width="2"/>`);
  parts.push(`<path d="M ${930 - dx} ${1070 + v * 10} q 18 -10 26 2 q -18 12 -26 -2 Z" stroke-width="2"/>`);
  parts.push(`<path d="M ${100 + dx} ${1200 - v * 16} q 22 -12 36 2" stroke-width="2" stroke-dasharray="2 9"/>`);
  parts.push(`<path d="M ${930 - dx} ${430 + v * 26} l 5 10 l 10 5 l -10 5 l -5 10 l -5 -10 l -10 -5 l 10 -5 Z" stroke-width="1.6" transform="rotate(${8 + v * 4} 935 445)"/>`);
  parts.push(`<path d="M ${240 + dx} ${1250 - v * 12} l 4 8 l 8 4 l -8 4 l -4 8 l -4 -8 l -8 -4 l 8 -4 Z" stroke-width="1.4"/>`);
  parts.push(`<path d="M ${850 - dx} ${1190 - v * 8} c -8 -12 -22 -2 -4 12 c 16 -14 4 -24 -4 -12 Z" fill="${style.accent}" opacity="0.55" stroke="none"/>`);
  if (v % 2 === 0) {
    parts.push(`<path d="M ${72 + dx} ${330 + v * 22} C ${220 + dx} ${290 + v * 20}, ${360 + dx} ${380 + v * 18}, ${520 + dx} ${320 + v * 14}" stroke="${style.ink}" stroke-width="1.8" opacity="0.3" stroke-dasharray="3 10"/>`);
  } else {
    parts.push(`<path d="M ${700 - dx} ${560 + v * 18} q 24 -8 40 6" stroke="${style.ink}" stroke-width="1.8" opacity="0.3" stroke-dasharray="3 10"/>`);
    parts.push(`<path d="M ${740 - dx} ${590 + v * 18} q 20 -10 34 4" stroke="${style.ink}" stroke-width="1.8" opacity="0.24" stroke-dasharray="3 10"/>`);
  }
  parts.push(`</g>`);
  return {
    styleId: style.id, variant: v, width, height, ink: style.ink, paper: style.paper,
    defs: `<defs><linearGradient id="paper-wash" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${style.paper}"/><stop offset="0.55" stop-color="${style.paperEdge}" stop-opacity="0.45"/><stop offset="1" stop-color="${style.paper}"/></linearGradient><filter id="soft-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="38"/></filter></defs>`,
    markup: parts.join("")
  };
}

export function renderBackgroundSvg(styleId, variant = 0, { width = TARGET_CANVAS.width, height = TARGET_CANVAS.height } = {}) {
  const background = renderPaperBackground(styleId, variant, { width, height });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><title>Culipassia ${esc(background.styleId)} paper background ${background.variant + 1}</title>${background.defs}${background.markup}</svg>\n`;
}

export function backgroundPool() {
  return Array.from({ length: BACKGROUND_VARIANTS_PER_STYLE }, (_, variant) => ({
    styleId: POSTCARD_STYLE_ID, variant,
    path: `assets/postcards/backgrounds/${POSTCARD_STYLE_ID}-${variant + 1}.svg`
  }));
}
