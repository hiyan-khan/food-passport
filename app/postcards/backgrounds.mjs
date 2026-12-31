// Deterministic paper-texture / abstract decoration pool for TEXT_ONLY
// postcards. Each style has four independently composed variants (16 total).
// The same descriptors drive both the committed SVG asset pool and the
// isomorphic SVG renderer. No AI image is fabricated for TEXT_ONLY.

import { TARGET_CANVAS, normalizeStyleId, styleById } from "./contract.mjs";

export const BACKGROUND_VARIANTS_PER_STYLE = 4;

function prng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
function seedFor(styleId, variant) {
  const order = styleById(styleId)?.order || 1;
  return (order * 2654435761 + (variant + 1) * 40503) >>> 0;
}
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

export function backgroundVariantFor(styleId, seedText = "") {
  const text = `${normalizeStyleId(styleId)}|${String(seedText ?? "")}`;
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % BACKGROUND_VARIANTS_PER_STYLE;
}

export function renderPaperBackground(styleId, variant = 0, { width = TARGET_CANVAS.width, height = TARGET_CANVAS.height } = {}) {
  const style = styleById(normalizeStyleId(styleId));
  const v = ((Number(variant) || 0) % BACKGROUND_VARIANTS_PER_STYLE + BACKGROUND_VARIANTS_PER_STYLE) % BACKGROUND_VARIANTS_PER_STYLE;
  const random = prng(seedFor(style.id, v));
  const parts = [];
  parts.push(`<rect width="${width}" height="${height}" fill="${style.paper}"/>`);
  parts.push(`<rect width="${width}" height="${height}" fill="url(#paper-wash)" opacity="0.85"/>`);
  // Deterministic paper fibres / speckles.
  const dots = [];
  for (let index = 0; index < 140; index++) {
    const x = Math.round(random() * width);
    const y = Math.round(random() * height);
    const r = (random() * 2.1 + 0.5).toFixed(1);
    dots.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${index % 3 ? style.deep : style.accent}" opacity="${(random() * 0.055 + 0.025).toFixed(2)}"/>`);
  }
  parts.push(`<g>${dots.join("")}</g>`);
  if (style.id === "warm_watercolor") {
    const centers = [[170 + v * 35, 240 + v * 30], [860 - v * 28, 420 + v * 25], [280 + v * 22, 990 - v * 34], [820 - v * 30, 1120 - v * 18]];
    parts.push(`<g filter="url(#soft-blur)">${centers.map(([cx, cy], index) => {
      const rx = 210 + ((v + index) % 3) * 55, ry = 145 + ((v * 2 + index) % 3) * 38;
      const fill = index % 2 ? style.accentSoft : style.accent;
      return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" opacity="${(0.11 + (index % 2) * 0.035).toFixed(2)}"/>`;
    }).join("")}</g>`);
    parts.push(`<path d="M 60 ${760 + v * 32} C 280 ${680 + v * 20}, 520 ${840 - v * 22}, 1020 ${720 + v * 18}" fill="none" stroke="${style.deep}" stroke-width="3" opacity="0.09" stroke-linecap="round"/>`);
  } else if (style.id === "japanese_manga") {
    parts.push(`<defs><pattern id="manga-dots" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(${18 + v * 9})"><circle cx="4" cy="4" r="1.7" fill="${style.deep}" opacity="0.12"/></pattern></defs>`);
    parts.push(`<rect x="${v % 2 ? 0 : 620}" y="${v % 2 ? 780 : 0}" width="460" height="570" fill="url(#manga-dots)" opacity="0.6"/>`);
    parts.push(`<path d="M ${760 - v * 50} -40 L ${500 - v * 35} 1390 L ${650 - v * 35} 1390 L ${900 - v * 50} -40 Z" fill="${style.accent}" opacity="0.075"/>`);
    parts.push(`<path d="M 80 ${180 + v * 70} L 390 ${120 + v * 58} L 360 ${235 + v * 58} L 60 ${290 + v * 70} Z" fill="${style.accentSoft}" opacity="0.2"/>`);
    parts.push(`<g stroke="${style.deep}" stroke-width="3" opacity="0.11" stroke-linecap="round"><path d="M 90 1120 L 300 ${1030 - v * 20}"/><path d="M 60 1190 L 250 ${1110 - v * 20}"/><path d="M 930 250 L 1020 205"/><path d="M 900 320 L 1000 275"/></g>`);
  } else if (style.id === "vintage_engraving") {
    parts.push(`<defs><pattern id="engrave-lines" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(${28 + v * 10})"><line x1="0" y1="0" x2="0" y2="12" stroke="${style.deep}" stroke-width="1" opacity="0.09"/></pattern><pattern id="engrave-cross" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M0 0L16 16M16 0L0 16" stroke="${style.accent}" stroke-width="0.7" opacity="0.07"/></pattern></defs>`);
    parts.push(`<rect x="${v % 2 ? 0 : 580}" y="${v % 2 ? 720 : 0}" width="500" height="630" fill="url(#engrave-lines)"/>`);
    parts.push(`<rect x="${v % 2 ? 0 : 580}" y="${v % 2 ? 720 : 0}" width="500" height="630" fill="url(#engrave-cross)"/>`);
    parts.push(`<g fill="none" stroke="${style.deep}" stroke-width="2" opacity="0.13"><circle cx="${180 + v * 55}" cy="${240 + v * 45}" r="${105 + v * 12}"/><circle cx="${180 + v * 55}" cy="${240 + v * 45}" r="${58 + v * 7}"/><path d="M ${740 - v * 30} 1180 Q 890 ${1080 - v * 25} 1040 1160"/></g>`);
  } else {
    parts.push(`<path d="M 0 ${860 + v * 28} Q 270 ${790 - v * 25} 560 ${870 + v * 12} T 1080 ${810 + v * 24} L 1080 1350 L 0 1350 Z" fill="${style.accentSoft}" opacity="0.24"/>`);
    parts.push(`<path d="M 0 ${1040 + v * 18} Q 330 ${960 - v * 22} 650 ${1050 + v * 8} T 1080 ${980 + v * 16} L 1080 1350 L 0 1350 Z" fill="${style.accent}" opacity="0.13"/>`);
    parts.push(`<rect x="${70 + v * 45}" y="${130 + v * 28}" width="${190 + v * 24}" height="34" rx="17" fill="${style.deep}" opacity="0.1"/>`);
    parts.push(`<circle cx="${880 - v * 55}" cy="${270 + v * 38}" r="${100 - v * 8}" fill="${style.accent}" opacity="0.14"/>`);
    parts.push(`<rect x="${800 - v * 25}" y="${950 - v * 20}" width="190" height="120" rx="28" transform="rotate(${v % 2 ? -8 : 8} 895 1010)" fill="${style.deep}" opacity="0.08"/>`);
  }
  return {
    styleId: style.id, variant: v, width, height, ink: style.ink, paper: style.paper,
    defs: `<defs><linearGradient id="paper-wash" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${style.paper}"/><stop offset="0.55" stop-color="${style.paperEdge}" stop-opacity="0.5"/><stop offset="1" stop-color="${style.paper}"/></linearGradient><filter id="soft-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="34"/></filter></defs>`,
    markup: parts.join("")
  };
}

export function renderBackgroundSvg(styleId, variant = 0, { width = TARGET_CANVAS.width, height = TARGET_CANVAS.height } = {}) {
  const background = renderPaperBackground(styleId, variant, { width, height });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><title>Culipassia ${esc(background.styleId)} paper background ${background.variant + 1}</title>${background.defs}${background.markup}</svg>\n`;
}

export function backgroundPool() {
  return ["warm_watercolor", "japanese_manga", "vintage_engraving", "modern_storybook"].flatMap((styleId) =>
    Array.from({ length: BACKGROUND_VARIANTS_PER_STYLE }, (_, variant) => ({
      styleId, variant,
      path: `assets/postcards/backgrounds/${styleId}-${variant + 1}.svg`
    })));
}
