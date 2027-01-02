// Isomorphic programmatic postcard renderer (SVG intermediate).
// AI creates only the illustration in the single Culipassia "Illustrated
// Travel Journal" style. User text, official Logo, CULIPASSIA wordmark and
// official localized Slogan are always composed programmatically here. The
// Web client rasterizes the 1080-wide canvas to PNG; the worker never asks an
// image model to draw text, dates, logos or signatures.

import {
  POSTCARD_BRAND_SLOGANS, POSTCARD_BRAND_SIZES, POSTCARD_BRAND_FONT_STACKS,
  POSTCARD_MAX_IMAGES, POSTCARD_MODES, POSTCARD_FONT_STACKS, POSTCARD_STYLE_ID,
  POSTCARD_TEXT_STYLES, TARGET_CANVAS, normalizeStyleId, normalizeUserText,
  wrapPostcardText, textRatioForLines, styleById, derivePostcardMode
} from "./contract.mjs";
import { backgroundVariantFor, renderPaperBackground } from "./backgrounds.mjs";

export { backgroundVariantFor, renderPaperBackground };

const DEFAULT_TEXT_STYLE = POSTCARD_TEXT_STYLES[POSTCARD_STYLE_ID];
const BASE_TEXT_BAND = 360;
const TEXT_GAP = 28;
const TEXT_ONLY_TOP_PAD = 104;
const BRAND = POSTCARD_BRAND_SIZES;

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

function estimateLineWidth(text, fontSize, letterSpacing = 0) {
  const chars = Array.from(String(text || ""));
  let width = 0;
  for (const char of chars) {
    const code = char.codePointAt(0) || 0;
    if (code >= 0x2E80 && code <= 0xFFEF) width += fontSize;
    else if (code === 0x20) width += fontSize * 0.3;
    else width += fontSize * 0.6;
    width += letterSpacing;
  }
  return Math.max(0, width - letterSpacing);
}

export function planPostcardLayout({
  styleId = POSTCARD_STYLE_ID,
  mode = "TEXT_ONLY",
  userTextRaw = "",
  targetTextRatio = null,
  width = TARGET_CANVAS.width,
  height = TARGET_CANVAS.height
} = {}) {
  const style = styleById(normalizeStyleId(styleId)) || styleById(POSTCARD_STYLE_ID);
  const textStyle = POSTCARD_TEXT_STYLES[style.id] || DEFAULT_TEXT_STYLE;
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

  const fontSize = textStyle.fontSize, lineHeight = textStyle.lineHeight, paddingX = textStyle.paddingX;
  const maxWidth = textStyle.maxWidth || (width - paddingX * 2);
  const lines = hasText ? wrapPostcardText(text, { maxWidth, fontSize }) : [];
  const estimatedRatio = hasText ? textRatioForLines(lines.length) : 0;
  const requestedRatio = normalizedMode === POSTCARD_MODES.IMAGE_AND_TEXT && targetTextRatio != null && Number.isFinite(Number(targetTextRatio))
    ? Math.max(22, Math.min(45, Math.round(Number(targetTextRatio))))
    : estimatedRatio;
  const textRatio = normalizedMode === POSTCARD_MODES.TEXT_ONLY ? null : requestedRatio;
  const illustRatio = textRatio == null ? null : 100 - textRatio;
  const baselineOffset = Math.round(fontSize * 1.02);
  const textBlockHeight = lines.length ? baselineOffset + Math.max(0, lines.length - 1) * lineHeight + Math.round(fontSize * 0.25) : 0;
  const textSafeBottom = 226;

  let finalHeight = height;
  let textTop = 0;
  let illustrationTop = 0;
  let textBandHeight = 0;
  if (normalizedMode === POSTCARD_MODES.TEXT_ONLY) {
    const topPad = TEXT_ONLY_TOP_PAD;
    const bottomPad = textSafeBottom;
    finalHeight = Math.max(height, Math.ceil(topPad + textBlockHeight + bottomPad));
    textTop = topPad;
  } else if (normalizedMode === POSTCARD_MODES.IMAGE_AND_TEXT) {
    const topPad = textStyle.topPad || 82;
    const needed = topPad + textBlockHeight + TEXT_GAP;
    const extra = lines.length ? Math.max(0, Math.ceil(needed - BASE_TEXT_BAND)) : 0;
    finalHeight = height + extra;
    illustrationTop = extra;
    textTop = topPad;
    textBandHeight = BASE_TEXT_BAND;
  }
  return {
    style, styleId: style.id, mode: normalizedMode, width, height: finalHeight, baseHeight: height,
    illustrationTop, text, hasText, lines, lineCount: lines.length, fontSize, lineHeight,
    paddingX, maxWidth, align: textStyle.align, letterSpacing: textStyle.letterSpacing,
    fontWeight: textStyle.fontWeight, inkOpacity: textStyle.inkOpacity, ornament: textStyle.ornament,
    textBlockHeight, textTop, textBandHeight, textSafeBottom, textRatio, illustRatio, estimatedRatio,
    brandWidth: BRAND.logo, brandWordmarkSize: BRAND.wordmark, brandSloganSize: BRAND.slogan,
    brandMargin: BRAND.margin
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
    const image = `<image class="postcard-illustration" href="${escAttr(imageList[0] || "")}" x="0" y="${plan.illustrationTop}" width="${plan.width}" height="${plan.baseHeight}" preserveAspectRatio="xMidYMid slice"/>`;
    if (plan.illustrationTop > 0) {
      const blendStart = Math.max(0, plan.illustrationTop - 32);
      const blendHeight = plan.illustrationTop - blendStart + 64;
      return `${image}<rect class="postcard-top-blend" x="0" y="${blendStart}" width="${plan.width}" height="${blendHeight}" fill="url(#postcardTopBlend)"/>`;
    }
    return image;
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
  return `<g class="postcard-illustrations" data-photo-count="${imageList.length}" transform="translate(0 ${plan.illustrationTop})">${cells.join("")}</g>`;
}

function resolveBrandSignature(plan, style, { brandSvg, brandPosition, brandSlogan, locale, watermarkOpacity, brandBackdrop }) {
  const brandData = postcardBrandDataUrl(brandSvg);
  const position = brandPosition === "bottom_left" ? "bottom_left" : "bottom_right";
  const logoSize = BRAND.logo, wordmarkSize = BRAND.wordmark, sloganSize = BRAND.slogan;
  const margin = BRAND.margin;
  const slogan = brandSlogan === false ? "" :
    (typeof brandSlogan === "string" && brandSlogan.trim() ? brandSlogan.trim() :
      (POSTCARD_BRAND_SLOGANS[locale] || POSTCARD_BRAND_SLOGANS["zh-CN"]));
  const wordmark = "CULIPASSIA";
  const wordmarkWidth = estimateLineWidth(wordmark, wordmarkSize, 1.6);
  const sloganWidth = slogan ? estimateLineWidth(slogan, sloganSize, 0.7) : 0;
  const columnWidth = Math.max(logoSize, wordmarkWidth, sloganWidth);
  const leftX = position === "bottom_left" ? margin : plan.width - margin - columnWidth;
  const centerX = leftX + columnWidth / 2;
  const sloganBaseline = plan.height - margin;
  const wordmarkBaseline = sloganBaseline - (slogan ? 24 : 0);
  const logoBottom = wordmarkBaseline - 20;
  const logoY = logoBottom - logoSize;
  const logoX = centerX - logoSize / 2;
  const backdrop = Boolean(brandBackdrop && (brandData || slogan));
  let backdropMarkup = "";
  if (backdrop) {
    backdropMarkup = `<rect class="postcard-brand-backdrop" x="${(leftX - 12).toFixed(1)}" y="${(logoY - 10).toFixed(1)}" width="${(columnWidth + 24).toFixed(1)}" height="${(plan.height - logoY - margin + 16).toFixed(1)}" rx="14" fill="${style.paper}" opacity="0.76" stroke="${style.ink}" stroke-opacity="0.08" stroke-width="1"/>`;
  }
  const imageMarkup = brandData
    ? `<image class="postcard-brand-overlay postcard-brand-logo" href="${escAttr(brandData)}" x="${logoX.toFixed(1)}" y="${logoY.toFixed(1)}" width="${logoSize}" height="${logoSize}" opacity="${watermarkOpacity}" preserveAspectRatio="xMidYMid meet"/>`
    : "";
  const wordmarkMarkup = `<text class="postcard-brand-wordmark" x="${centerX.toFixed(1)}" y="${wordmarkBaseline.toFixed(1)}" text-anchor="middle" font-size="${wordmarkSize}" font-family="${escAttr(POSTCARD_BRAND_FONT_STACKS.wordmark)}" font-weight="500" letter-spacing="1.6" fill="${style.deep}" fill-opacity="0.92" xml:space="preserve">${wordmark}</text>`;
  const sloganMarkup = slogan
    ? `<text class="postcard-brand-slogan" x="${centerX.toFixed(1)}" y="${sloganBaseline.toFixed(1)}" text-anchor="middle" font-size="${sloganSize}" font-family="${escAttr(POSTCARD_BRAND_FONT_STACKS.slogan)}" font-weight="400" fill="${style.ink}" fill-opacity="0.82" letter-spacing="0.7" xml:space="preserve">${escXml(slogan)}</text>`
    : "";
  const markup = brandData || slogan
    ? `<g class="postcard-brand-signature" data-position="${position}" data-backdrop="${backdrop}" data-logo-size="${logoSize}" data-wordmark-size="${wordmarkSize}" data-slogan-size="${sloganSize}">${backdropMarkup}${imageMarkup}${wordmarkMarkup}${sloganMarkup}</g>`
    : "";
  return {
    markup, brandData, brandWidth: logoSize, wordmark, wordmarkSize, slogan, sloganSize,
    brandWordmark: wordmark, position, backdrop, logoX, logoY, centerX, wordmarkBaseline, sloganBaseline
  };
}

export function renderPostcardSvg({
  styleId = POSTCARD_STYLE_ID,
  mode = "TEXT_ONLY",
  userTextRaw = "",
  baseImageUrl = "",
  baseImageUrls = null,
  brandSvg = "",
  brandPosition = "bottom_right",
  brandBackdrop = false,
  brandSlogan = null,
  locale = "zh-CN",
  simulationVariant = null,
  backgroundVariant = null,
  seedText = "",
  targetTextRatio = null,
  width = TARGET_CANVAS.width,
  height = TARGET_CANVAS.height,
  watermarkOpacity = 0.92
} = {}) {
  const plan = planPostcardLayout({ styleId, mode, userTextRaw, targetTextRatio, width, height });
  const { style } = plan;
  const fontStack = POSTCARD_FONT_STACKS[style.id];
  const variant = backgroundVariant == null
    ? backgroundVariantFor(style.id, seedText || plan.text || style.id)
    : ((Number(backgroundVariant) || 0) % 4 + 4) % 4;
  const sourceImages = Array.isArray(baseImageUrls) ? baseImageUrls : (baseImageUrl ? [baseImageUrl] : []);
  const baseImages = sourceImages.map(safeImageUrl).filter(Boolean).slice(0, POSTCARD_MAX_IMAGES);
  const isImageMode = plan.mode === POSTCARD_MODES.IMAGE_ONLY || plan.mode === POSTCARD_MODES.IMAGE_AND_TEXT;
  if (isImageMode && !baseImages.length) throw new Error("base_image_required");

  const parts = [];
  let defsContent = "";
  const pageBackground = renderPaperBackground(style.id, variant, { width: plan.width, height: plan.height });
  defsContent += pageBackground.defs.replace(/^<defs>|<\/defs>$/g, "");
  if (isImageMode && plan.illustrationTop > 0) {
    const start = Math.max(0, plan.illustrationTop - 32);
    const height = plan.illustrationTop - start + 64;
    const solidAt = ((plan.illustrationTop - start) / height).toFixed(4);
    defsContent += `<linearGradient id="postcardTopBlend" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${style.paper}" stop-opacity="0"/><stop offset="${solidAt}" stop-color="${style.paper}" stop-opacity="1"/><stop offset="1" stop-color="${style.paper}" stop-opacity="0"/></linearGradient>`;
  }
  parts.push(`<rect width="${plan.width}" height="${plan.height}" fill="${style.paper}"/>`);
  parts.push(pageBackground.markup);
  if (isImageMode) {
    parts.push(renderIllustrationMarkup(baseImages, plan));
    if (simulationVariant != null && Number.isFinite(Number(simulationVariant)) && plan.mode === POSTCARD_MODES.IMAGE_ONLY) {
      const localVariant = ((Math.round(Number(simulationVariant)) % 4) + 4) % 4;
      parts.push(`<g class="postcard-local-simulation" data-simulation-variant="${localVariant}" transform="translate(0 ${plan.illustrationTop})">${renderSimulationOverlay(style, plan.width, plan.baseHeight, localVariant)}</g>`);
    }
    if (simulationVariant != null && Number.isFinite(Number(simulationVariant)) && plan.mode === POSTCARD_MODES.IMAGE_AND_TEXT) {
      const localVariant = ((Math.round(Number(simulationVariant)) % 4) + 4) % 4;
      parts.push(`<g class="postcard-local-simulation" data-simulation-variant="${localVariant}" transform="translate(0 ${plan.illustrationTop})">${renderSimulationOverlay(style, plan.width, plan.baseHeight, localVariant)}</g>`);
    }
  }

  if (plan.lines.length) {
    const baselineStart = plan.textTop + Math.round(plan.fontSize * 1.02);
    const textX = Math.round(plan.paddingX);
    const textMarkup = plan.lines.map((line, index) => {
      const baseline = baselineStart + index * plan.lineHeight;
      return `<text x="${textX}" y="${baseline}" text-anchor="start" font-size="${plan.fontSize}" font-family="${escAttr(fontStack)}" font-weight="${plan.fontWeight}" letter-spacing="${plan.letterSpacing}" fill="${style.ink}" fill-opacity="${plan.inkOpacity}" direction="auto" unicode-bidi="plaintext" xml:space="preserve" style="mix-blend-mode:multiply">${escXml(line || " ")}</text>`;
    }).join("");
    parts.push(`<g class="postcard-user-text" role="group" aria-label="user text" data-align="${plan.align}" data-style="${escAttr(style.id)}" data-max-width="${plan.maxWidth}">${textMarkup}</g>`);
  }

  const brand = resolveBrandSignature(plan, style, {
    brandSvg, brandPosition, brandSlogan, locale, watermarkOpacity, brandBackdrop
  });
  if (brand.markup) parts.push(brand.markup);

  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${plan.width}" height="${plan.height}" viewBox="0 0 ${plan.width} ${plan.height}" data-postcard-style="${escAttr(style.id)}" data-postcard-mode="${escAttr(plan.mode)}" data-text-ratio="${plan.textRatio == null ? "" : plan.textRatio}" data-postcard-locale="${escAttr(locale)}" data-brand-position="${escAttr(brand.position)}" data-brand-backdrop="${brand.backdrop}" data-illustration-top="${plan.illustrationTop}"><title>Culipassia Illustrated Travel Journal Postcard</title><defs>${defsContent}</defs>${parts.join("")}</svg>`;
  return {
    svg, width: plan.width, height: plan.height, mode: plan.mode, styleId: style.id,
    lines: plan.lines, lineCount: plan.lineCount, textRatio: plan.textRatio, illustRatio: plan.illustRatio,
    fontSize: plan.fontSize, lineHeight: plan.lineHeight, paddingX: plan.paddingX, maxWidth: plan.maxWidth, align: plan.align,
    textTop: plan.textTop, textBlockHeight: plan.textBlockHeight, illustrationTop: plan.illustrationTop,
    ornament: plan.ornament, backgroundVariant: variant, brandOverlay: Boolean(brand.brandData),
    brandPosition: brand.position, brandSlogan: brand.slogan, brandWidth: brand.brandWidth,
    brandWordmark: brand.wordmark, brandWordmarkSize: brand.wordmarkSize, brandSloganSize: brand.sloganSize,
    brandBackdrop: brand.backdrop, imageCount: isImageMode ? baseImages.length : 0
  };
}

export { POSTCARD_FONT_STACKS };
