// Isomorphic programmatic postcard renderer (SVG intermediate).
// AI creates only the illustration. User text, official Logo and official
// localized Slogan are always composed programmatically in this layer. The Web
// client rasterizes the 1080-wide canvas to PNG; the worker never asks an image
// model to draw text, dates, logos or signatures.

import {
  POSTCARD_BRAND_SLOGANS, POSTCARD_MAX_IMAGES, POSTCARD_MODES, POSTCARD_FONT_STACKS,
  POSTCARD_TEXT_STYLES, TARGET_CANVAS, normalizeStyleId, normalizeUserText,
  wrapPostcardText, textRatioForLines, styleById, derivePostcardMode
} from "./contract.mjs";
import { backgroundVariantFor, renderPaperBackground } from "./backgrounds.mjs";

export { backgroundVariantFor, renderPaperBackground };

const DEFAULT_TEXT_STYLE = POSTCARD_TEXT_STYLES.warm_watercolor;
const BRAND_WIDTH_RATIO = 0.1; // 108px at 1080 width = 50% of the former 216px mark
const BRAND_MARGIN = 36;
const BRAND_SLOGAN_GAP = 18;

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
  const maxWidth = width - paddingX * 2;
  const lines = hasText ? wrapPostcardText(text, { maxWidth, fontSize }) : [];
  const estimatedRatio = hasText ? textRatioForLines(lines.length) : 0;
  const requestedRatio = normalizedMode === POSTCARD_MODES.IMAGE_AND_TEXT && targetTextRatio != null && Number.isFinite(Number(targetTextRatio))
    ? Math.max(22, Math.min(42, Math.round(Number(targetTextRatio))))
    : estimatedRatio;
  const textRatio = normalizedMode === POSTCARD_MODES.TEXT_ONLY ? null : requestedRatio;
  const illustRatio = textRatio == null ? null : 100 - textRatio;
  const brandWidth = Math.round(width * BRAND_WIDTH_RATIO);
  const textSafeBottom = brandWidth + BRAND_MARGIN + 12;
  const baselineOffset = Math.round(fontSize * 1.02);
  const textBlockHeight = lines.length ? baselineOffset + Math.max(0, lines.length - 1) * lineHeight + Math.round(fontSize * 0.25) : 0;

  let finalHeight = height;
  let textTop = 0;
  let textZoneTop = null;
  if (normalizedMode === POSTCARD_MODES.TEXT_ONLY) {
    const topPad = Math.max(128, Math.round(height * 0.1));
    const bottomPad = textSafeBottom + 24;
    const available = height - topPad - bottomPad;
    const extra = Math.max(0, textBlockHeight - available);
    finalHeight = height + extra;
    const free = finalHeight - topPad - bottomPad - textBlockHeight;
    textTop = topPad + Math.max(0, Math.round(free / 2));
  } else if (normalizedMode === POSTCARD_MODES.IMAGE_AND_TEXT) {
    const zoneHeight = Math.round(height * textRatio / 100);
    const zoneTop = height - zoneHeight;
    const innerPadTop = Math.max(34, Math.round(zoneHeight * 0.11));
    textZoneTop = zoneTop;
    textTop = zoneTop + innerPadTop;
    finalHeight = Math.max(height, Math.round(textTop + textBlockHeight + textSafeBottom));
  }
  return {
    style, styleId: style.id, mode: normalizedMode, width, height: finalHeight, baseHeight: height,
    text, hasText, lines, lineCount: lines.length, fontSize, lineHeight,
    paddingX, align: textStyle.align, letterSpacing: textStyle.letterSpacing,
    fontWeight: textStyle.fontWeight, inkOpacity: textStyle.inkOpacity, ornament: textStyle.ornament,
    textBlockHeight, textTop, textZoneTop, textRatio, illustRatio, estimatedRatio,
    brandWidth, brandMargin: BRAND_MARGIN, textSafeBottom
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

function renderTextOrnaments(plan, style, fontStack) {
  if (!plan.lines.length) return "";
  const top = plan.textTop;
  const bottom = plan.textTop + plan.textBlockHeight;
  const px = plan.paddingX;
  const centerX = plan.width / 2;
  if (plan.ornament === "watercolor-rule") {
    const width = Math.min(230, plan.width * 0.22);
    const y = Math.max(24, top - 13);
    return `<g class="postcard-text-ornament" data-ornament="watercolor-rule" aria-hidden="true"><path d="M ${(centerX - width / 2).toFixed(1)} ${y} Q ${centerX.toFixed(1)} ${(y - 6).toFixed(1)} ${(centerX + width / 2).toFixed(1)} ${y}" fill="none" stroke="${style.accent}" stroke-width="2.2" stroke-linecap="round" opacity="0.62"/><circle cx="${centerX.toFixed(1)}" cy="${(y - 8).toFixed(1)}" r="2.4" fill="${style.accent}" opacity="0.72"/></g>`;
  }
  if (plan.ornament === "manga-bar") {
    const x = px - 28;
    const height = Math.max(36, Math.min(plan.textBlockHeight - 4, plan.lineHeight * 3.1));
    return `<g class="postcard-text-ornament" data-ornament="manga-bar" aria-hidden="true"><path d="M ${x + 4} ${top + 4} L ${x + 12} ${top + 2} L ${x + 7} ${top + height - 2} L ${x - 1} ${top + height - 4} Z" fill="${style.ink}" opacity="0.86"/><circle cx="${x + 7}" cy="${top + height + 12}" r="4" fill="${style.accent}" opacity="0.9"/></g>`;
  }
  if (plan.ornament === "engraving-rules") {
    const width = Math.min(260, plan.width * 0.26);
    const left = centerX - width / 2, right = centerX + width / 2;
    const topLine = Math.max(22, top - 18);
    const bottomLine = bottom + 12;
    return `<g class="postcard-text-ornament" data-ornament="engraving-rules" aria-hidden="true"><line x1="${left}" y1="${topLine}" x2="${right}" y2="${topLine}" stroke="${style.ink}" stroke-width="1.2" opacity="0.55"/><line x1="${left + 18}" y1="${topLine + 6}" x2="${right - 18}" y2="${topLine + 6}" stroke="${style.ink}" stroke-width="0.8" opacity="0.38"/><path d="M ${centerX} ${bottomLine - 5} L ${centerX + 6} ${bottomLine} L ${centerX} ${bottomLine + 5} L ${centerX - 6} ${bottomLine} Z" fill="none" stroke="${style.ink}" stroke-width="1.2" opacity="0.6"/><line x1="${left}" y1="${bottomLine}" x2="${centerX - 14}" y2="${bottomLine}" stroke="${style.ink}" stroke-width="1.2" opacity="0.55"/><line x1="${centerX + 14}" y1="${bottomLine}" x2="${right}" y2="${bottomLine}" stroke="${style.ink}" stroke-width="1.2" opacity="0.55"/></g>`;
  }
  const barHeight = Math.max(42, Math.min(plan.textBlockHeight - 2, 112));
  return `<g class="postcard-text-ornament" data-ornament="storybook-block" aria-hidden="true"><rect x="${px - 34}" y="${top + 4}" width="10" height="${barHeight}" rx="5" fill="${style.accent}" opacity="0.88"/><rect x="${px}" y="${bottom + 18}" width="${Math.min(190, plan.width - px * 2)}" height="5" rx="2.5" fill="${style.accentSoft}" opacity="0.85"/></g>`;
}

function resolveBrandSignature(plan, style, fontStack, { brandSvg, brandPosition, brandSlogan, locale, watermarkOpacity, brandBackdrop }) {
  const brandData = postcardBrandDataUrl(brandSvg);
  const position = brandPosition === "bottom_left" ? "bottom_left" : "bottom_right";
  const brandWidth = plan.brandWidth;
  const margin = plan.brandMargin;
  const logoX = position === "bottom_left" ? margin : plan.width - brandWidth - margin;
  const logoY = plan.height - brandWidth - margin;
  const slogan = brandSlogan === false ? "" :
    (typeof brandSlogan === "string" && brandSlogan.trim() ? brandSlogan.trim() :
      (POSTCARD_BRAND_SLOGANS[locale] || POSTCARD_BRAND_SLOGANS["zh-CN"]));
  const sloganFont = plan.width < 900 ? 16 : 18;
  const sloganX = position === "bottom_left" ? logoX + brandWidth + BRAND_SLOGAN_GAP : logoX - BRAND_SLOGAN_GAP;
  const sloganY = Math.round(logoY + brandWidth / 2 + sloganFont * 0.35);
  const anchor = position === "bottom_left" ? "start" : "end";
  let backdropMarkup = "";
  const backdrop = Boolean(brandBackdrop && brandData);
  if (backdrop) {
    const sloganWidth = slogan ? Array.from(slogan).reduce((sum, char) => {
      const code = char.codePointAt(0) || 0;
      return sum + ((code >= 0x2E80 && code <= 0xFFEF) ? sloganFont : sloganFont * 0.58);
    }, 0) : 0;
    const left = position === "bottom_left" ? logoX - 10 : logoX - (slogan ? sloganWidth + BRAND_SLOGAN_GAP : 0) - 10;
    const right = position === "bottom_left" ? logoX + brandWidth + (slogan ? sloganWidth + BRAND_SLOGAN_GAP : 0) + 10 : logoX + brandWidth + 10;
    backdropMarkup = `<rect class="postcard-brand-backdrop" x="${left.toFixed(1)}" y="${logoY - 8}" width="${(right - left).toFixed(1)}" height="${brandWidth + 16}" rx="15" fill="${style.paper}" opacity="0.74" stroke="${style.ink}" stroke-opacity="0.08" stroke-width="1"/>`;
  }
  const imageMarkup = brandData
    ? `<image class="postcard-brand-overlay" href="${escAttr(brandData)}" x="${logoX}" y="${logoY}" width="${brandWidth}" height="${brandWidth}" opacity="${watermarkOpacity}" preserveAspectRatio="xMidYMid meet"/>`
    : "";
  const sloganMarkup = slogan
    ? `<text class="postcard-brand-slogan" x="${Math.round(sloganX)}" y="${sloganY}" text-anchor="${anchor}" font-size="${sloganFont}" font-family="${escAttr(fontStack)}" font-weight="500" fill="${style.deep}" fill-opacity="0.68" letter-spacing="0.8" xml:space="preserve">${escXml(slogan)}</text>`
    : "";
  const markup = brandData || slogan
    ? `<g class="postcard-brand-signature" data-position="${position}" data-backdrop="${backdrop}">${backdropMarkup}${imageMarkup}${sloganMarkup}</g>`
    : "";
  return { markup, brandData, brandWidth, position, slogan, backdrop };
}

export function renderPostcardSvg({
  styleId = "warm_watercolor",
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
  watermarkOpacity = 0.62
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
  if (isImageMode) {
    parts.push(`<rect width="${plan.width}" height="${plan.height}" fill="${style.paper}"/>`);
    // Keep the illustration (or the local multi-photo simulation composite)
    // in its 4:5 frame; overflow extends the paper zone below without stretching,
    // cropping or shrinking the user's text.
    parts.push(renderIllustrationMarkup(baseImages, plan));
    if (plan.height > plan.baseHeight) {
      const ext = renderPaperBackground(style.id, variant, { width: plan.width, height: plan.height });
      defsContent += ext.defs.replace(/^<defs>|<\/defs>$/g, "");
      parts.push(`<g clip-path="url(#postcard-extension)"><defs><clipPath id="postcard-extension"><rect x="0" y="${plan.baseHeight - 2}" width="${plan.width}" height="${plan.height - plan.baseHeight + 2}"/></clipPath></defs>${ext.markup}</g>`);
    }
    if (simulationVariant != null && Number.isFinite(Number(simulationVariant)) && plan.mode === POSTCARD_MODES.IMAGE_ONLY) {
      const localVariant = ((Math.round(Number(simulationVariant)) % 4) + 4) % 4;
      parts.push(`<g class="postcard-local-simulation" data-simulation-variant="${localVariant}">${renderSimulationOverlay(style, plan.width, plan.baseHeight, localVariant)}</g>`);
    }
    if (plan.mode === POSTCARD_MODES.IMAGE_AND_TEXT) {
      const zoneHeight = Math.round(plan.baseHeight * plan.textRatio / 100);
      const washTop = Math.max(0, plan.baseHeight - zoneHeight - 28);
      defsContent += `<linearGradient id="postcard-text-wash" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${style.paper}" stop-opacity="0"/><stop offset="0.18" stop-color="${style.paper}" stop-opacity="0.86"/><stop offset="1" stop-color="${style.paper}" stop-opacity="0.96"/></linearGradient>`;
      parts.push(`<rect class="postcard-text-wash" x="0" y="${washTop}" width="${plan.width}" height="${plan.height - washTop}" fill="url(#postcard-text-wash)"/>`);
    }
    if (simulationVariant != null && Number.isFinite(Number(simulationVariant)) && plan.mode === POSTCARD_MODES.IMAGE_AND_TEXT) {
      const localVariant = ((Math.round(Number(simulationVariant)) % 4) + 4) % 4;
      parts.push(`<g class="postcard-local-simulation" data-simulation-variant="${localVariant}">${renderSimulationOverlay(style, plan.width, plan.baseHeight, localVariant)}</g>`);
    }
  } else {
    const background = renderPaperBackground(style.id, variant, { width: plan.width, height: plan.height });
    defsContent += background.defs.replace(/^<defs>|<\/defs>$/g, "");
    parts.push(background.markup);
  }

  if (plan.lines.length) {
    parts.push(renderTextOrnaments(plan, style, fontStack));
    const baselineStart = plan.textTop + Math.round(plan.fontSize * 1.02);
    const anchor = plan.align === "center" ? "middle" : "start";
    const textX = plan.align === "center" ? Math.round(plan.width / 2) : plan.paddingX;
    const textMarkup = plan.lines.map((line, index) => {
      const baseline = baselineStart + index * plan.lineHeight;
      return `<text x="${textX}" y="${baseline}" text-anchor="${anchor}" font-size="${plan.fontSize}" font-family="${escAttr(fontStack)}" font-weight="${plan.fontWeight}" letter-spacing="${plan.letterSpacing}" fill="${style.ink}" fill-opacity="${plan.inkOpacity}" direction="auto" unicode-bidi="plaintext" xml:space="preserve" style="mix-blend-mode:multiply">${escXml(line || " ")}</text>`;
    }).join("");
    parts.push(`<g class="postcard-user-text" role="group" aria-label="user text" data-align="${plan.align}" data-style="${escAttr(style.id)}">${textMarkup}</g>`);
  }

  const brand = resolveBrandSignature(plan, style, fontStack, {
    brandSvg, brandPosition, brandSlogan, locale, watermarkOpacity, brandBackdrop
  });
  if (brand.markup) parts.push(brand.markup);

  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${plan.width}" height="${plan.height}" viewBox="0 0 ${plan.width} ${plan.height}" data-postcard-style="${escAttr(style.id)}" data-postcard-mode="${escAttr(plan.mode)}" data-text-ratio="${plan.textRatio == null ? "" : plan.textRatio}" data-postcard-locale="${escAttr(locale)}" data-brand-position="${escAttr(brand.position)}" data-brand-backdrop="${brand.backdrop}"><title>Culipassia Food Travel Postcard</title>${defsContent ? `<defs>${defsContent}</defs>` : ""}${parts.join("")}</svg>`;
  return {
    svg, width: plan.width, height: plan.height, mode: plan.mode, styleId: style.id,
    lines: plan.lines, lineCount: plan.lineCount, textRatio: plan.textRatio, illustRatio: plan.illustRatio,
    fontSize: plan.fontSize, lineHeight: plan.lineHeight, paddingX: plan.paddingX, align: plan.align,
    textTop: plan.textTop, textBlockHeight: plan.textBlockHeight, ornament: plan.ornament,
    backgroundVariant: variant, brandOverlay: Boolean(brand.brandData), brandPosition: brand.position,
    brandSlogan: brand.slogan, brandWidth: brand.brandWidth, brandBackdrop: brand.backdrop,
    imageCount: isImageMode ? baseImages.length : 0
  };
}

export { POSTCARD_FONT_STACKS };
