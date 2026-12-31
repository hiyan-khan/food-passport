// Isomorphic programmatic postcard renderer (SVG intermediate).
// Text is rendered as selectable Unicode text in the SVG; the Web client can
// rasterize the 1080-wide canvas to PNG with the browser's full font shaping
// engine. The worker never asks an image model to draw text, dates or logos.

import {
  POSTCARD_MODES, POSTCARD_FONT_STACKS, TARGET_CANVAS, normalizeStyleId,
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

export function renderPostcardSvg({
  styleId = "warm_watercolor",
  mode = "TEXT_ONLY",
  userTextRaw = "",
  baseImageUrl = "",
  brandSvg = "",
  brandPosition = "bottom_right",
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
  const baseImage = safeImageUrl(baseImageUrl);
  const isImageMode = plan.mode === POSTCARD_MODES.IMAGE_ONLY || plan.mode === POSTCARD_MODES.IMAGE_AND_TEXT;
  if (isImageMode && !baseImage) throw new Error("base_image_required");

  const parts = [];
  let defs = "";
  if (isImageMode) {
    parts.push(`<rect width="${plan.width}" height="${plan.height}" fill="${style.paper}"/>`);
    // Keep the AI illustration in its 4:5 frame; overflow extends the paper
    // zone below without stretching, cropping or shrinking the user's text.
    parts.push(`<image class="postcard-illustration" href="${escAttr(baseImage)}" x="0" y="0" width="${plan.width}" height="${plan.baseHeight}" preserveAspectRatio="xMidYMid slice"/>`);
    if (plan.height > plan.baseHeight) {
      const ext = renderPaperBackground(style.id, variant, { width: plan.width, height: plan.height });
      defs = ext.defs;
      parts.push(`<g clip-path="url(#postcard-extension)"><defs><clipPath id="postcard-extension"><rect x="0" y="${plan.baseHeight - 2}" width="${plan.width}" height="${plan.height - plan.baseHeight + 2}"/></clipPath></defs>${ext.markup}</g>`);
    }
    if (plan.mode === POSTCARD_MODES.IMAGE_AND_TEXT) {
      const zoneHeight = Math.round(plan.baseHeight * plan.textRatio / 100);
      parts.push(`<rect x="0" y="${plan.baseHeight - zoneHeight}" width="${plan.width}" height="${zoneHeight}" fill="${style.paper}" opacity="0.16"/>`);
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
  if (brandData) {
    const brandWidth = Math.round(plan.width * 0.2);
    const margin = 48;
    const x = brandPosition === "bottom_left" ? margin : plan.width - brandWidth - margin;
    const y = plan.height - brandWidth - margin;
    parts.push(`<image class="postcard-brand-overlay" href="${escAttr(brandData)}" x="${x}" y="${y}" width="${brandWidth}" height="${brandWidth}" opacity="${watermarkOpacity}" preserveAspectRatio="xMidYMid meet"/>`);
  }

  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${plan.width}" height="${plan.height}" viewBox="0 0 ${plan.width} ${plan.height}" data-postcard-style="${escAttr(style.id)}" data-postcard-mode="${escAttr(plan.mode)}" data-text-ratio="${plan.textRatio == null ? "" : plan.textRatio}"><title>Culipassia Food Travel Postcard</title>${defs ? `<defs>${defs.replace(/^<defs>|<\/defs>$/g, "")}</defs>` : ""}${parts.join("")}</svg>`;
  return {
    svg, width: plan.width, height: plan.height, mode: plan.mode, styleId: style.id,
    lines: plan.lines, lineCount: plan.lineCount, textRatio: plan.textRatio, illustRatio: plan.illustRatio,
    fontSize: plan.fontSize, lineHeight: plan.lineHeight, textTop: plan.textTop,
    backgroundVariant: variant, brandOverlay: Boolean(brandData), brandPosition
  };
}

export { POSTCARD_FONT_STACKS };
