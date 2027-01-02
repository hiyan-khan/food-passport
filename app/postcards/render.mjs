// Isomorphic programmatic postcard renderer (SVG intermediate).
// Text is rendered as selectable Unicode text in the SVG; the Web client can
// rasterize the 1080-wide canvas to PNG with the browser's full font shaping
// engine. The worker never asks an image model to draw text, dates or logos.

import {
  POSTCARD_BRAND_SLOGANS, POSTCARD_MAX_IMAGES, POSTCARD_MODES, POSTCARD_FONT_STACKS, TARGET_CANVAS, normalizeStyleId,
  normalizeUserText, wrapPostcardText, textRatioForLines, styleById, derivePostcardMode
} from "./contract.mjs";
import { backgroundVariantFor, renderPaperBackground } from "./backgrounds.mjs";

export { backgroundVariantFor, renderPaperBackground };

const FONT_SIZE = 44;
const LINE_HEIGHT = 66;
const PADDING_X = 64;
const PAGE_BOTTOM_PADDING = 120;
const PHOTO_PADDING = 150;

function escXml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
function escAttr(value) {
  return escXml(value).replace(/\r?\n/g, " ");
}
export function encodeUtf8Base64(text) {
  const value = String(text ?? "");
  if (typeof Buffer !== "undefined") return Buffer.from(value, "utf8").toString("base64");
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
export function svgToDataUrl(svg) {
  return `data:image/svg+xml;base64,${encodeUtf8Base64(svg)}`;
}

function postcardBrandDataUrl(brandSvg) {
  if (!brandSvg) return "";
  const text = String(brandSvg);
  if (/^data:image\/svg\+xml(?:;charset=utf-8)?;base64,/i.test(text)) return text;
  return svgToDataUrl(text);
}
function safeImageUrl(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (/^data:image\/(?:png|jpeg|webp);base64,/i.test(trimmed) || /^https:\/\//i.test(trimmed)) return trimmed;
  return "";
}

export function planPostcardLayout({
  styleId = "warm_watercolor",
  mode = "TEXT_ONLY",
  userTextRaw = "",
  targetTextRatio = null,
  width = TARGET_CANVAS.width,
  height = TARGET_CANVAS.height
} = {}) {
  const style = styleById(normalizeStyleId(styleId));
  const text = normalizeUserText(userTextRaw);
  const hasText = text.trim().length > 0;
  const normalizedMode = mode === POSTCARD_MODES.EMPTY
    ? derivePostcardMode({ images: [], userTextRaw: text })
    : mode;
  if (![POSTCARD_MODES.TEXT_ONLY, POSTCARD_MODES.IMAGE_ONLY, POSTCARD_MODES.IMAGE_AND_TEXT].includes(normalizedMode)) {
    throw new Error("invalid_mode");
  }
  if (normalizedMode === POSTCARD_MODES.TEXT_ONLY && !hasText) throw new Error("empty_postcard");
  if (normalizedMode === POSTCARD_MODES.IMAGE_ONLY && hasText) throw new Error("mode_mismatch");
  if (normalizedMode === POSTCARD_MODES.IMAGE_AND_TEXT && !hasText) throw new Error("mode_mismatch");

  const maxWidth = width - PADDING_X * 2;
  const lines = hasText ? wrapPostcardText(text, { maxWidth, fontSize: FONT_SIZE }) : [];
  const estimatedRatio = hasText ? textRatioForLines(lines.length) : 0;
  const requestedRatio = normalizedMode === POSTCARD_MODES.IMAGE_AND_TEXT && targetTextRatio != null && Number.isFinite(Number(targetTextRatio))
    ? Math.max(22, Math.min(42, Math.round(Number(targetTextRatio))))
    : estimatedRatio;
  const textRatio = normalizedMode === POSTCARD_MODES.TEXT_ONLY ? null : requestedRatio;
  const illustRatio = textRatio == null ? null : 100 - textRatio;
  let finalHeight = height;
  let textTop = 0;
  if (normalizedMode === POSTCARD_MODES.TEXT_ONLY) {
    const blockHeight = lines.length * LINE_HEIGHT;
    const available = height - PHOTO_PADDING * 2;
    if (blockHeight > available) finalHeight = height + (blockHeight - available);
    textTop = Math.max(PHOTO_PADDING, Math.round((finalHeight - blockHeight) / 2));
  } else if (normalizedMode === POSTCARD_MODES.IMAGE_AND_TEXT) {
    const zoneHeight = Math.round(height * textRatio / 100);
    const zoneTop = height - zoneHeight;
    const innerPadTop = Math.max(34, Math.round(zoneHeight * 0.12));
    const innerPadBottom = Math.max(64, Math.round(zoneHeight * 0.11));
    const available = zoneHeight - innerPadTop - innerPadBottom;
    const needed = lines.length * LINE_HEIGHT;
    const extra = Math.max(0, needed - available);
    finalHeight = height + extra;
    textTop = zoneTop + innerPadTop;
  }
  return {
    style, styleId: style.id, mode: normalizedMode, width, height: finalHeight, baseHeight: height,
    text, hasText, lines, lineCount: lines.length, fontSize: FONT_SIZE, lineHeight: LINE_HEIGHT,
    paddingX: PADDING_X, textTop, textRatio, illustRatio, estimatedRatio
  };
}

function renderSimulationOverlay(style, width, height, variant) {
  // Local Demo / offline layout simulation only. This is deliberately
  // programmatic vector decoration around the user's own photo so the Demo
  // never implies a real AI illustration was generated.
  if (variant === 0) {
    return `<rect x="28" y="28" width="${width - 56}" height="${height - 56}" rx="22" fill="none" stroke="${style.paper}" stroke-width="12" opacity="0.86"/><rect x="44" y="44" width="${width - 88}" height="${height - 88}" rx="14" fill="none" stroke="${style.accent}" stroke-width="2.5" opacity="0.62"/>`;
  }
  if (variant === 1) {
    return `<rect x="0" y="0" width="${width}" height="104" fill="${style.paper}" opacity="0.9"/><rect x="0" y="${height - 118}" width="${width}" height="118" fill="${style.paper}" opacity="0.9"/><rect x="0" y="104" width="${width}" height="9" fill="${style.accent}" opacity="0.72"/><rect x="0" y="${height - 127}" width="${width}" height="9" fill="${style.accent}" opacity="0.72"/>`;
  }
  if (variant === 2) {
    return `<ellipse cx="176" cy="214" rx="286" ry="204" fill="${style.accent}" opacity="0.2"/><ellipse cx="934" cy="${height - 180}" rx="308" ry="226" fill="${style.deep}" opacity="0.16"/><rect x="34" y="34" width="${width - 68}" height="${height - 68}" rx="18" fill="none" stroke="${style.deep}" stroke-width="3" opacity="0.42"/><circle cx="${width - 112}" cy="118" r="42" fill="${style.accentSoft}" opacity="0.62"/>`;
  }
  return `<path d="M 0 0 H ${width} V 156 Q ${width * 0.72} 78 0 184 Z" fill="${style.paper}" opacity="0.84"/><path d="M ${width} ${height} H 0 V ${height - 142} Q ${width * 0.28} ${height - 70} ${width} ${height - 172} Z" fill="${style.paper}" opacity="0.84"/><path d="M 0 184 Q ${width * 0.72} 78 ${width} 156" fill="none" stroke="${style.accent}" stroke-width="4" opacity="0.62"/><circle cx="108" cy="${height - 104}" r="34" fill="${style.accentSoft}" opacity="0.55"/>`;
}

function renderIllustrationMarkup(imageList, plan) {
  const escImage = (url, x, y, width, height) =>
    `<image class="postcard-illustration" href="${escAttr(url)}" x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"/>`;
  if (imageList.length <= 1) {
    return `<image class="postcard-illustration" href="${escAttr(imageList[0] || "")}" x="0" y="0" width="${plan.width}" height="${plan.baseHeight}" preserveAspectRatio="xMidYMid slice"/>`;
  }
  const width = plan.width, height = plan.baseHeight, margin = 18, gap = 14;
  const cells = [];
  if (imageList.length === 2) {
    const cellWidth = Math.floor((width - margin * 2 - gap) / 2);
    const rightWidth = width - margin * 2 - gap - cellWidth;
    cells.push(escImage(imageList[0], margin, margin, cellWidth, height - margin * 2));
    cells.push(escImage(imageList[1], margin + cellWidth + gap, margin, rightWidth, height - margin * 2));
  } else if (imageList.length === 3) {
    const leftWidth = Math.floor((width - margin * 2 - gap) * 0.58);
    const rightWidth = width - margin * 2 - gap - leftWidth;
    const rightHeight = Math.floor((height - margin * 2 - gap) / 2);
    cells.push(escImage(imageList[0], margin, margin, leftWidth, height - margin * 2));
    cells.push(escImage(imageList[1], margin + leftWidth + gap, margin, rightWidth, rightHeight));
    cells.push(escImage(imageList[2], margin + leftWidth + gap, margin + rightHeight + gap, rightWidth, height - margin * 2 - rightHeight - gap));
  } else {
    const cellWidth = Math.floor((width - margin * 2 - gap) / 2);
    const cellHeight = Math.floor((height - margin * 2 - gap) / 2);
    const rightWidth = width - margin * 2 - gap - cellWidth;
    const bottomHeight = height - margin * 2 - gap - cellHeight;
    cells.push(escImage(imageList[0], margin, margin, cellWidth, cellHeight));
    cells.push(escImage(imageList[1], margin + cellWidth + gap, margin, rightWidth, cellHeight));
    cells.push(escImage(imageList[2], margin, margin + cellHeight + gap, cellWidth, bottomHeight));
    cells.push(escImage(imageList[3], margin + cellWidth + gap, margin + cellHeight + gap, rightWidth, bottomHeight));
  }
  return `<g class="postcard-illustrations" data-photo-count="${imageList.length}">${cells.join("")}</g>`;
}

export function renderPostcardSvg({
  styleId = "warm_watercolor",
  mode = "TEXT_ONLY",
  userTextRaw = "",
  baseImageUrl = "",
  baseImageUrls = null,
  brandSvg = "",
  brandPosition = "bottom_right",
  brandSlogan = null,
  locale = "zh-CN",
  simulationVariant = null,
  backgroundVariant = null,
  seedText = "",
  targetTextRatio = null,
  width = TARGET_CANVAS.width,
  height = TARGET_CANVAS.height,
  watermarkOpacity = 0.62
} = {}) {
  const plan = planPostcardLayout({ styleId, mode, userTextRaw, targetTextRatio, width, height });
  const { style } = plan;
  const variant = backgroundVariant == null
    ? backgroundVariantFor(style.id, seedText || plan.text || style.id)
    : ((Number(backgroundVariant) || 0) % 4 + 4) % 4;
  const sourceImages = Array.isArray(baseImageUrls) ? baseImageUrls : (baseImageUrl ? [baseImageUrl] : []);
  const baseImages = sourceImages.map(safeImageUrl).filter(Boolean).slice(0, POSTCARD_MAX_IMAGES);
  const isImageMode = plan.mode === POSTCARD_MODES.IMAGE_ONLY || plan.mode === POSTCARD_MODES.IMAGE_AND_TEXT;
  if (isImageMode && !baseImages.length) throw new Error("base_image_required");

  const parts = [];
  let defs = "";
  if (isImageMode) {
    parts.push(`<rect width="${plan.width}" height="${plan.height}" fill="${style.paper}"/>`);
    // Keep the AI illustration (or the local multi-photo simulation composite)
    // in its 4:5 frame; overflow extends the paper zone below without stretching,
    // cropping or shrinking the user's text.
    parts.push(renderIllustrationMarkup(baseImages, plan));
    if (plan.height > plan.baseHeight) {
      const ext = renderPaperBackground(style.id, variant, { width: plan.width, height: plan.height });
      defs = ext.defs;
      parts.push(`<g clip-path="url(#postcard-extension)"><defs><clipPath id="postcard-extension"><rect x="0" y="${plan.baseHeight - 2}" width="${plan.width}" height="${plan.height - plan.baseHeight + 2}"/></clipPath></defs>${ext.markup}</g>`);
    }
    if (plan.mode === POSTCARD_MODES.IMAGE_AND_TEXT) {
      const zoneHeight = Math.round(plan.baseHeight * plan.textRatio / 100);
      parts.push(`<rect x="0" y="${plan.baseHeight - zoneHeight}" width="${plan.width}" height="${zoneHeight}" fill="${style.paper}" opacity="0.16"/>`);
    }
    if (simulationVariant != null && Number.isFinite(Number(simulationVariant))) {
      const variant = ((Math.round(Number(simulationVariant)) % 4) + 4) % 4;
      parts.push(`<g class="postcard-local-simulation" data-simulation-variant="${variant}">${renderSimulationOverlay(style, plan.width, plan.baseHeight, variant)}</g>`);
    }
  } else {
    const background = renderPaperBackground(style.id, variant, { width: plan.width, height: plan.height });
    defs = background.defs;
    parts.push(background.markup);
  }

  if (plan.lines.length) {
    const fontStack = POSTCARD_FONT_STACKS[style.id];
    const baselineStart = plan.textTop + Math.round(plan.fontSize * 1.02);
    const textMarkup = plan.lines.map((line, index) => {
      const baseline = baselineStart + index * plan.lineHeight;
      return `<text x="${plan.paddingX}" y="${baseline}" font-size="${plan.fontSize}" font-family="${escAttr(fontStack)}" font-weight="500" fill="${style.ink}" fill-opacity="0.92" direction="auto" unicode-bidi="plaintext" xml:space="preserve" style="mix-blend-mode:multiply">${escXml(line || " ")}</text>`;
    }).join("");
    parts.push(`<g class="postcard-user-text" role="group" aria-label="user text">${textMarkup}</g>`);
  }

  const brandData = postcardBrandDataUrl(brandSvg);
  const brandWidth = Math.round(plan.width * 0.2);
  const margin = 48;
  let brandX = null, brandY = null;
  if (brandData) {
    brandX = brandPosition === "bottom_left" ? margin : plan.width - brandWidth - margin;
    brandY = plan.height - brandWidth - margin;
    parts.push(`<image class="postcard-brand-overlay" href="${escAttr(brandData)}" x="${brandX}" y="${brandY}" width="${brandWidth}" height="${brandWidth}" opacity="${watermarkOpacity}" preserveAspectRatio="xMidYMid meet"/>`);
  }
  const slogan = brandSlogan === false ? "" :
    (typeof brandSlogan === "string" && brandSlogan.trim() ? brandSlogan.trim() :
      (POSTCARD_BRAND_SLOGANS[locale] || POSTCARD_BRAND_SLOGANS["zh-CN"]));
  if (slogan) {
    const sloganFont = plan.width < 900 ? 20 : 22;
    const anchor = brandPosition === "bottom_left" ? "start" : "end";
    const logoLeft = brandX ?? (brandPosition === "bottom_left" ? margin : plan.width - brandWidth - margin);
    const sloganX = brandPosition === "bottom_left" ? logoLeft + brandWidth + 22 : logoLeft - 22;
    const sloganY = plan.height - margin;
    parts.push(`<text class="postcard-brand-slogan" x="${sloganX}" y="${sloganY}" text-anchor="${anchor}" font-size="${sloganFont}" font-family="${escAttr(POSTCARD_FONT_STACKS[style.id])}" font-weight="500" fill="${style.deep}" fill-opacity="0.72" letter-spacing="0.4" xml:space="preserve">${escXml(slogan)}</text>`);
  }

  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${plan.width}" height="${plan.height}" viewBox="0 0 ${plan.width} ${plan.height}" data-postcard-style="${escAttr(style.id)}" data-postcard-mode="${escAttr(plan.mode)}" data-text-ratio="${plan.textRatio == null ? "" : plan.textRatio}" data-postcard-locale="${escAttr(locale)}"><title>Culipassia Food Travel Postcard</title>${defs ? `<defs>${defs.replace(/^<defs>|<\/defs>$/g, "")}</defs>` : ""}${parts.join("")}</svg>`;
  return {
    svg, width: plan.width, height: plan.height, mode: plan.mode, styleId: style.id,
    lines: plan.lines, lineCount: plan.lineCount, textRatio: plan.textRatio, illustRatio: plan.illustRatio,
    fontSize: plan.fontSize, lineHeight: plan.lineHeight, textTop: plan.textTop,
    backgroundVariant: variant, brandOverlay: Boolean(brandData), brandPosition, brandSlogan: slogan,
    imageCount: isImageMode ? baseImages.length : 0
  };
}

export { POSTCARD_FONT_STACKS };
