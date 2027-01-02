// Culipassia Food Travel Postcards V1.0 – shared contract.
// Keep this module dependency-free so the Web UI, Pages worker and Node tests
// share one validation, prompt and layout implementation.

export const POSTCARD_SCHEMA_VERSION = "1.0";
export const TARGET_CANVAS = Object.freeze({ width: 1080, height: 1350, format: "png" });
export const DEFAULT_BRAND_OVERLAY = Object.freeze({ asset_id: "culipassia_mark_v1", position: "bottom_right" });
export const BRAND_OVERLAY_ASSET = "assets/brand/v1.0/01_Standard_Logo/culipassia_icon_transparent.svg";
export const BRAND_OVERLAY_IDS = Object.freeze(["culipassia_mark_v1"]);
export const BRAND_OVERLAY_POSITIONS = Object.freeze(["bottom_right", "bottom_left"]);
export const POSTCARD_BRAND_SLOGANS = Object.freeze({
  "zh-CN": "从地球，找到下一餐",
  "ja-JP": "地球から、次の一食へ",
  "en-US": "Find your next meal around the globe"
});
export const POSTCARD_LOCALES = Object.freeze(["zh-CN", "ja-JP", "en-US"]);
export const POSTCARD_MODES = Object.freeze({
  TEXT_ONLY: "TEXT_ONLY",
  IMAGE_ONLY: "IMAGE_ONLY",
  IMAGE_AND_TEXT: "IMAGE_AND_TEXT",
  EMPTY: "EMPTY"
});
export const POSTCARD_IMAGE_ROLES = Object.freeze(["person_group", "food", "environment"]);
export const POSTCARD_MAX_IMAGES = 4;
export const POSTCARD_MAX_TEXT_LENGTH = 8000;
export const POSTCARD_PROVIDER_DEFAULT_MODEL = "gemini-nano-banana-2.1";
export const POSTCARD_PROVIDER_FALLBACK_MODEL = "gemini-3-pro-image";
export const POSTCARD_CONSENT_VERSION = "2027-01-03";
export const POSTCARD_STYLE_ID = "illustrated_travel_journal";
export const LEGACY_POSTCARD_STYLE_IDS = Object.freeze(["warm_watercolor", "japanese_manga", "vintage_engraving", "modern_storybook"]);
export const POSTCARD_BRAND_SIZES = Object.freeze({ logo: 72, wordmark: 18, slogan: 16, margin: 52 });
export const POSTCARD_TEXT_STYLES = Object.freeze({
  illustrated_travel_journal: Object.freeze({
    align: "left", paddingX: 78, maxWidth: 760, fontSize: 38, lineHeight: 66,
    letterSpacing: 0.3, fontWeight: 400, inkOpacity: 0.94, topPad: 82,
    ornament: "none"
  })
});
export const POSTCARD_FONT_STACKS = Object.freeze({
  illustrated_travel_journal: '"LXGW WenKai", "Klee One", "Ma Shan Zheng", "KaiTi", "Kaiti SC", "STKaiti", "Cormorant Garamond", "Noto Serif CJK SC", "Noto Serif CJK JP", "Noto Serif", "Amiri", "Noto Sans CJK SC", "Noto Sans CJK TC", "Noto Sans CJK JP", "Noto Sans CJK KR", "Noto Sans Thai", "Noto Naskh Arabic", "Noto Sans Devanagari", "Noto Color Emoji", serif'
});
export const POSTCARD_BRAND_FONT_STACKS = Object.freeze({
  wordmark: '"Cormorant Garamond", "Noto Serif", Georgia, serif',
  slogan: '"LXGW WenKai", "Klee One", "KaiTi", "Kaiti SC", "STKaiti", "Noto Serif CJK SC", "Noto Serif CJK JP", "Noto Serif", "Noto Sans CJK SC", "Noto Sans CJK JP", "Noto Naskh Arabic", "Noto Sans Devanagari", "Noto Sans Thai", "Noto Color Emoji", serif'
});

export const POSTCARD_STYLES = Object.freeze([
  Object.freeze({
    id: POSTCARD_STYLE_ID,
    order: 1,
    name: { "zh-CN": "手绘旅行手账", "ja-JP": "手描き旅ノート", "en-US": "Illustrated Travel Journal" },
    description: {
      "zh-CN": "Culipassia 专属手绘旅行手账风格：独立可爱人物与美食插画，错落留白，柔和咖啡色手写感排版",
      "ja-JP": "Culipassia 独自の手描き旅ノート：可愛い人物と料理の独立したイラストを余白のある手帳レイアウトで",
      "en-US": "Culipassia signature Illustrated Travel Journal style: independent cute character and food vignettes in an airy hand-drawn journal layout"
    },
    prompt: "Style: Culipassia signature Illustrated Travel Journal / 手绘旅行手账 / 手描き旅ノート. Hand-drawn travel-journal page on warm cream textured cotton paper: delicate sepia-brown ink and colored-pencil outlines, soft transparent watercolor and matte gouache washes, gentle rosy cheeks, cute charming stylized character illustrations with recognizable features, appetizing hand-painted food illustrations with realistic ingredients and tableware, subtle paper grain, light unpolished pencil marks, and a few small hand-drawn decorative doodles (tiny leaves, sparkles, steam curls, little hearts, dotted arcs). Re-draw the uploaded photos as separate, independent cute character illustration(s) and food illustration(s) arranged in a natural, staggered, airy journal layout across the page with generous untouched paper whitespace (about 30–40% of the canvas). Do NOT force all subjects into one continuous full dining-table scene, and never create a photo collage, mechanical grid, storyboard/panel layout, simple photo filter, or pasted realistic photo cutout. Do not invent major people, dishes, venues or experiences. Leave calm clean paper breathing space for programmatic text and signature. No text, letters, numbers, logo, brand name, slogan, watermark, stamp or seal.",
    paper: "#F7F1E3",
    paperEdge: "#EDE3CF",
    ink: "#3D2F28",
    accent: "#D8B48A",
    accentSoft: "#EAD8BC",
    deep: "#2F5149"
  })
]);
export const POSTCARD_STYLE_IDS = Object.freeze(POSTCARD_STYLES.map((style) => style.id));
export const POSTCARD_DEFAULT_STYLE = POSTCARD_STYLE_ID;

export const POSTCARD_SYSTEM_INSTRUCTION_BASE = `You are the illustration engine for Culipassia Food Travel Postcards, creating original "Illustrated Travel Journal" (手绘旅行手账 / 手描き旅ノート) illustrations.
Culipassia postcards are hand-drawn travel-journal art pages—not AI photo collages, photo filters, or photo beautification tools. Photos are reference material; the illustration is the artwork; the postcard is the memory.

1. Art Direction & Visual Rules — Illustrated Travel Journal
- Photos Are Reference Material Only: Autonomously understand the people, dishes, restaurant atmosphere, and emotions across the uploaded photos. Re-draw them as charming, independent illustrated vignettes: separate cute character illustration(s) and food illustration(s) like hand-painted sketches arranged in a traveler's journal page. Never force all subjects into one continuous full dining-table scene, and do not mechanically copy each photo's camera angle or layout.
- Hand-Drawn Journal Composition: Use a natural, staggered, airy layout with generous untouched warm-cream paper breathing room (about 30–40% of the canvas as clean whitespace). Let character vignette(s), individual dish illustrations, and a few tiny hand-drawn decorative doodles (little leaves, sparkles, steam curls, hearts, dotted arcs) float naturally with varied visual rhythm. Avoid rigid symmetry and mechanical grids.
- People: Include all main people from the uploaded photos ONCE each (never duplicate a person appearing across multiple images). Render them as artistic, cute, stylized hand-drawn characters with recognizable facial features, hairstyles, clothing, poses, expressions, natural body proportions, and interaction relationships—warm and appealing, not photorealistic, not over-beautified, not chibi-distorted. Omit background strangers and clutter. Never invent extra main people or unrelated content; if no people are uploaded, do NOT invent any.
- Food & Tableware: Include every distinct uploaded dish ONCE, keeping its recognizable ingredients, colors, presentation, and characteristic tableware as an appetizing hand-painted food illustration. Never add unuploaded dishes, duplicate the same dish, change dish categories, or invent venues/experiences. If no food is uploaded, do NOT invent any.
- Multiple Photos & Automatic Understanding: The user never classifies photos or assigns roles. Analyze every uploaded photo yourself; infer people, food, tableware and environment automatically, use all uploaded photos, and recompose them into a cohesive journal page. Never ask for or require manual photo categories.
- Distinctive Style: Soft watercolor/gouache washes, warm sepia-brown ink and colored-pencil linework, gentle paper texture, cute storybook warmth. Do not turn the artwork into realistic photography, a mechanical collage, a fixed comic-panel grid, or a forced single-table scene.
- Forbidden Shortcuts: Never create a photo collage, fixed grid, storyboard/panel stitching, simple filter or color-grade transformation, or partially realistic photo cutouts mixed into the illustration.

2. Layer Separation (Strict Zero-Text & Zero-Brand Rule)
- Do NOT render ANY text, letters, numbers, dates, restaurant names, slogans, ratings, titles, captions, gibberish, logos, brand names, watermarks, QR codes, postage stamps, postmarks, or official seals anywhere in the image.
- Do NOT draw or imitate the Culipassia logo, CULIPASSIA wordmark, or brand signature lockup—even though reference cards contain official branding, never copy it.
- Do NOT draw placeholder text boxes, dashed borders, ruled lines, UI buttons, phone/card mockups, or drop shadows around the canvas.
- User text, official Logo, CULIPASSIA wordmark, and official Slogan are added later by program code—never by the image model.

3. Layout Adaptation Mode (injected by backend)`;

export const POSTCARD_LAYOUT_CLAUSE = Object.freeze({
  IMAGE_ONLY: "Mode: IMAGE_ONLY. Create an airy, staggered Illustrated Travel Journal page on the full 4:5 canvas with about 30–40% clean cream-paper whitespace. Arrange the independent cute character and food vignettes naturally across the page, keeping clear of the lower-right corner. CRITICAL BRAND CORNER: keep the lower-right corner for the programmatic three-tier brand signature—the right-most 38% of the width and the bottom 20% of the height MUST stay 100% empty plain cream paper; nothing may enter or touch this corner (no plates, food, people, cups, steam, doodles or shadows). No text, logo or brand marks.",
  IMAGE_AND_TEXT: (illustRatio, textRatio) => {
    const zoneHeight = Math.max(36, Math.min(50, Math.round(Number(textRatio) || 24) + 4));
    return `Mode: IMAGE_AND_TEXT. CRITICAL EMPTY TEXT ZONE: the complete upper-left rectangle of the 4:5 canvas covering 0–78% of the width and the upper ${zoneHeight}% of the height MUST stay 100% empty, plain, clean cream paper for programmatic user text. Nothing may enter, cross or touch this rectangle: no people, dishes, plates, tableware, steam, doodles, sparkles, washes, shadows, text or logos. CRITICAL BRAND CORNER: keep the lower-right corner for the programmatic three-tier brand signature—the right-most 38% of the width and the bottom 20% of the height MUST stay 100% empty plain cream paper; nothing may enter or touch this corner (no plates, food, people, cups, steam, doodles or shadows). Arrange the separate cute character and food vignettes strictly outside the empty text rectangle and the empty brand corner—in the lower-left, center and middle-right areas—in a natural, staggered, airy hand-journal layout, keeping about 30–40% of the page as untouched paper whitespace. Never make a photo collage, grid, or forced full-table scene. No text, logo or brand marks.`;
  }
});

export function styleById(styleId) {
  if (styleId === POSTCARD_STYLE_ID || LEGACY_POSTCARD_STYLE_IDS.includes(styleId)) return POSTCARD_STYLES[0];
  return null;
}
export function normalizeStyleId(value) {
  return POSTCARD_STYLE_ID;
}
export function isLegacyStyleId(value) {
  return LEGACY_POSTCARD_STYLE_IDS.includes(value);
}

export function normalizeUserText(raw) {
  if (typeof raw !== "string") return "";
  return raw.normalize("NFC").replace(/\r\n?/g, "\n");
}
export function hasUserText(raw) {
  return normalizeUserText(raw).trim().length > 0;
}

// Conservative approximate advance widths (in em) used only for initial text
// zone planning and line wrapping. Actual glyph shaping happens in the SVG
// renderer / browser font engine; text is never truncated or rewritten.
function graphemeClusterWidth(cluster) {
  const code = cluster.codePointAt(0) || 0;
  if (code >= 0x1F000 || (code >= 0x2600 && code <= 0x27BF) || (code >= 0xFE00 && code <= 0xFE0F)) return 1.05;
  if ((code >= 0x1100 && code <= 0x115F) || (code >= 0x2E80 && code <= 0xA4CF) ||
      (code >= 0xAC00 && code <= 0xD7A3) || (code >= 0xF900 && code <= 0xFAFF) ||
      (code >= 0xFF00 && code <= 0xFF60) || (code >= 0x20000 && code <= 0x3FFFD)) return 1;
  if (code === 0x20 || code === 0x3000) return 0.32;
  if (cluster === "\t") return 1;
  if (code >= 0x0600 && code <= 0x1FFF) return 0.62;
  if (code >= 0x41 && code <= 0x5A) return 0.64;
  if (code >= 0x61 && code <= 0x7A) return 0.53;
  if (code >= 0x30 && code <= 0x39) return 0.56;
  if (",.;:!?'|`".includes(cluster)) return 0.34;
  if ("ilI.,:;!|".includes(cluster)) return 0.27;
  if ("mwMW@#%&".includes(cluster)) return 0.82;
  return 0.58;
}
function splitGraphemes(text) {
  if (typeof Intl !== "undefined" && Intl.Segmenter) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(segmenter.segment(text), (item) => item.segment);
  }
  return Array.from(text);
}
function widthOf(text, fontSize) {
  return splitGraphemes(text).reduce((sum, cluster) => sum + graphemeClusterWidth(cluster), 0) * fontSize;
}

// CJK closing punctuation must never start a wrapped line; allow a one-glyph
// hanging punctuation beyond the nominal measure (still inside the safe margin).
const NO_LINE_START = new Set(Array.from("。、，．！？：；）］｝」』】》〉…—～ー,.!?;:%)]}»”’"));
export function wrapPostcardText(raw, { maxWidth = 760, fontSize = 38 } = {}) {
  const text = normalizeUserText(raw);
  if (!text.trim()) return [];
  const lines = [];
  for (const paragraph of text.split("\n")) {
    if (!paragraph) { lines.push(""); continue; }
    const clusters = splitGraphemes(paragraph);
    let current = "", currentWidth = 0;
    const push = () => { lines.push(current); current = ""; currentWidth = 0; };
    for (const cluster of clusters) {
      const width = graphemeClusterWidth(cluster) * fontSize;
      if (current && currentWidth + width > maxWidth) {
        if (NO_LINE_START.has(cluster) && currentWidth <= maxWidth + fontSize * 0.1) {
          current += cluster;
          currentWidth += width;
          push();
          continue;
        }
        // Prefer breaking at the last whitespace when one is available, while
        // preserving the spaces themselves in the visible output.
        const breakAt = current.lastIndexOf(" ");
        if (breakAt > 0 && !/^\s+$/.test(cluster)) {
          const rest = current.slice(breakAt + 1);
          lines.push(current.slice(0, breakAt).replace(/\s+$/, ""));
          current = rest + cluster;
          currentWidth = widthOf(current, fontSize);
        } else {
          push();
          current = cluster;
          currentWidth = width;
        }
      } else {
        current += cluster;
        currentWidth += width;
      }
    }
    if (current || !clusters.length) lines.push(current);
  }
  while (lines.length > 1 && lines.at(-1) === "") lines.pop();
  return lines;
}

export function textRatioForLines(lineCount) {
  if (lineCount <= 2) return 24;
  if (lineCount <= 5) return 32;
  return 40;
}

export function estimatePostcardLayout(rawText, { width = TARGET_CANVAS.width, height = TARGET_CANVAS.height, paddingX = 78, fontSize = 38, lineHeight = 66, maxWidth = 760 } = {}) {
  const text = normalizeUserText(rawText);
  const hasText = text.trim().length > 0;
  const lines = wrapPostcardText(text, { maxWidth, fontSize });
  const lineCount = lines.length;
  const textRatio = hasText ? textRatioForLines(lineCount) : 0;
  const illustRatio = hasText ? 100 - textRatio : 100;
  const textHeight = lines.length ? Math.round(fontSize * 1.02) + Math.max(0, lines.length - 1) * lineHeight + Math.round(fontSize * 0.25) : 0;
  return { hasText, lines, lineCount, textRatio, illustRatio, fontSize, lineHeight, paddingX, maxWidth, textHeight,
    baseWidth: width, baseHeight: height };
}

export function derivePostcardMode({ images = [], userTextRaw = "" } = {}) {
  const hasImages = Array.isArray(images) && images.length > 0;
  const hasText = hasUserText(userTextRaw);
  if (!hasImages && !hasText) return POSTCARD_MODES.EMPTY;
  if (hasImages && !hasText) return POSTCARD_MODES.IMAGE_ONLY;
  if (!hasImages && hasText) return POSTCARD_MODES.TEXT_ONLY;
  return POSTCARD_MODES.IMAGE_AND_TEXT;
}

const DATA_URL = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/i;
const HTTPS_URL = /^https:\/\/[^\s"'<>]+$/i;
function validImageUrl(value) {
  if (typeof value !== "string" || value.length < 16 || value.length > 12_000_000) return false;
  if (DATA_URL.test(value)) return true;
  return value.length <= 2048 && HTTPS_URL.test(value);
}

export function validateGenerateRequest(input, { requireCheckin = true } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { valid: false, error: "invalid_request" };
  const checkinId = typeof input.checkin_id === "string" ? input.checkin_id.trim() : "";
  if (requireCheckin && (!checkinId || checkinId.length > 140 || !/^[A-Za-z0-9._:-]+$/.test(checkinId))) {
    return { valid: false, error: "invalid_checkin_id" };
  }
  const style = styleById(input.style_id);
  if (!style) return { valid: false, error: "invalid_style_id" };
  if (!Array.isArray(input.images || [])) return { valid: false, error: "invalid_images" };
  const rawImages = input.images || [];
  if (rawImages.length > POSTCARD_MAX_IMAGES) return { valid: false, error: "too_many_images" };
  const images = [];
  for (let index = 0; index < rawImages.length; index++) {
    const item = rawImages[index];
    if (!item || typeof item !== "object" || Array.isArray(item)) return { valid: false, error: "invalid_image" };
    const role = POSTCARD_IMAGE_ROLES.includes(item.role) ? item.role : "food";
    if (!validImageUrl(item.url)) return { valid: false, error: "invalid_image_url" };
    const order = Number.isInteger(item.order) ? item.order : index + 1;
    if (order < 1 || order > POSTCARD_MAX_IMAGES) return { valid: false, error: "invalid_image_order" };
    images.push({ role, url: item.url.trim(), order });
  }
  const rawText = input.user_text_raw == null ? "" : input.user_text_raw;
  if (typeof rawText !== "string") return { valid: false, error: "invalid_user_text" };
  const text = normalizeUserText(rawText);
  if (text.length > POSTCARD_MAX_TEXT_LENGTH) return { valid: false, error: "text_too_long" };
  const derivedMode = derivePostcardMode({ images, userTextRaw: text });
  if (input.mode != null && input.mode !== derivedMode) return { valid: false, error: "mode_mismatch" };
  if (derivedMode === POSTCARD_MODES.EMPTY) return { valid: false, error: "empty_postcard" };
  const target = input.target_canvas == null ? TARGET_CANVAS : input.target_canvas;
  if (!target || typeof target !== "object" || target.width !== TARGET_CANVAS.width ||
      target.height !== TARGET_CANVAS.height || !["png", "svg"].includes(target.format || "png")) {
    return { valid: false, error: "invalid_target_canvas" };
  }
  const overlay = input.brand_overlay == null ? DEFAULT_BRAND_OVERLAY : input.brand_overlay;
  if (!overlay || typeof overlay !== "object" || !BRAND_OVERLAY_IDS.includes(overlay.asset_id) ||
      !BRAND_OVERLAY_POSITIONS.includes(overlay.position || "bottom_right")) {
    return { valid: false, error: "invalid_brand_overlay" };
  }
  const locale = input.locale == null ? "zh-CN" : input.locale;
  if (!POSTCARD_LOCALES.includes(locale)) return { valid: false, error: "invalid_locale" };
  if (input.photo_processing_consent != null && typeof input.photo_processing_consent !== "boolean") {
    return { valid: false, error: "invalid_photo_consent" };
  }
  const clientRequestId = input.client_request_id == null ? null : input.client_request_id;
  if (clientRequestId != null && (typeof clientRequestId !== "string" || !/^[A-Za-z0-9._:-]{8,100}$/.test(clientRequestId))) {
    return { valid: false, error: "invalid_client_request_id" };
  }
  return {
    valid: true,
    value: {
      checkin_id: checkinId,
      style_id: style.id,
      mode: derivedMode,
      target_canvas: { width: TARGET_CANVAS.width, height: TARGET_CANVAS.height, format: target.format || "png" },
      images: images.sort((left, right) => left.order - right.order),
      user_text_raw: text,
      brand_overlay: { asset_id: overlay.asset_id, position: overlay.position || "bottom_right" },
      locale,
      photo_processing_consent: input.photo_processing_consent === true,
      consent_version: input.photo_processing_consent === true ? POSTCARD_CONSENT_VERSION : null,
      client_request_id: clientRequestId
    }
  };
}

export function buildPostcardImagePrompt({ styleId, mode, textRatio = 24 }) {
  const style = styleById(styleId);
  if (!style) throw new Error("invalid_style_id");
  if (mode !== POSTCARD_MODES.IMAGE_ONLY && mode !== POSTCARD_MODES.IMAGE_AND_TEXT) {
    throw new Error("image_mode_required");
  }
  const ratio = Math.max(22, Math.min(45, Number(textRatio) || 24));
  const layoutClause = mode === POSTCARD_MODES.IMAGE_ONLY
    ? POSTCARD_LAYOUT_CLAUSE.IMAGE_ONLY
    : POSTCARD_LAYOUT_CLAUSE.IMAGE_AND_TEXT(100 - ratio, ratio);
  const systemPrompt = `${POSTCARD_SYSTEM_INSTRUCTION_BASE}\n- ${layoutClause}`;
  return {
    mode, styleId, textRatio: mode === POSTCARD_MODES.IMAGE_AND_TEXT ? ratio : 0,
    systemPrompt, stylePrompt: style.prompt,
    combinedPrompt: `${systemPrompt}\n\n${style.prompt}`
  };
}

export function backgroundVariantIndex(seedText, styleId) {
  const seed = `${normalizeStyleId(styleId)}|${String(seedText || "")}`;
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % 4;
}
