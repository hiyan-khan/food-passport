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
export const POSTCARD_TEXT_STYLES = Object.freeze({
  warm_watercolor: Object.freeze({ align: "center", paddingX: 96, fontSize: 44, lineHeight: 72, letterSpacing: 0.15, fontWeight: 500, inkOpacity: 0.9, ornament: "watercolor-rule" }),
  japanese_manga: Object.freeze({ align: "left", paddingX: 84, fontSize: 42, lineHeight: 64, letterSpacing: 0.35, fontWeight: 400, inkOpacity: 0.94, ornament: "manga-bar" }),
  vintage_engraving: Object.freeze({ align: "center", paddingX: 106, fontSize: 40, lineHeight: 64, letterSpacing: 1.1, fontWeight: 500, inkOpacity: 0.9, ornament: "engraving-rules" }),
  modern_storybook: Object.freeze({ align: "left", paddingX: 88, fontSize: 44, lineHeight: 70, letterSpacing: 0.1, fontWeight: 400, inkOpacity: 0.92, ornament: "storybook-block" })
});
export const POSTCARD_FONT_STACKS = Object.freeze({
  warm_watercolor: '"LXGW WenKai", "Klee One", "Noto Serif CJK SC", "Noto Serif CJK JP", "Noto Serif", "Noto Sans CJK SC", "Noto Sans CJK TC", "Noto Sans CJK JP", "Noto Sans CJK KR", "Noto Sans Thai", "Noto Naskh Arabic", "Noto Sans Devanagari", "Noto Color Emoji", serif',
  japanese_manga: '"M PLUS Rounded 1c", "Noto Sans CJK JP", "Noto Sans CJK SC", "Noto Sans CJK TC", "Noto Sans CJK KR", "Noto Sans Thai", "Noto Naskh Arabic", "Noto Sans Devanagari", "Noto Color Emoji", sans-serif',
  vintage_engraving: '"Cormorant Garamond", "Noto Serif CJK SC", "Noto Serif CJK JP", "Amiri", "Noto Serif", "Noto Sans CJK SC", "Noto Sans CJK TC", "Noto Sans CJK JP", "Noto Sans CJK KR", "Noto Sans Thai", "Noto Naskh Arabic", "Noto Sans Devanagari", "Noto Color Emoji", serif',
  modern_storybook: '"Plus Jakarta Sans", "Noto Sans CJK SC", "Noto Sans CJK JP", "Noto Sans", "Noto Sans Thai", "Noto Naskh Arabic", "Noto Sans Devanagari", "Noto Color Emoji", sans-serif'
});

export const POSTCARD_STYLES = Object.freeze([
  Object.freeze({
    id: "warm_watercolor",
    order: 1,
    name: { "zh-CN": "温暖水彩", "ja-JP": "温かな水彩", "en-US": "Warm Watercolor" },
    description: {
      "zh-CN": "柔和透明水彩与奶油棉纸，默认风格",
      "ja-JP": "やわらかな透明水彩とクリーム色のコットン紙（標準）",
      "en-US": "Soft transparent watercolor on cream cotton paper (default)"
    },
    prompt: "Style: Warm transparent hand-painted watercolor illustration on textured cream cold-press cotton paper (travel journal aesthetic). Freely reimagine all reference photos as ONE newly composed cohesive narrative scene—never a photo collage, panel grid, simple filter, or pasted realistic photo cutout. Delicate sepia-brown ink contours, luminous layered washes, soft wet-on-wet pigment blooms, gentle rosy warmth on stylized comic-illustrated characters with recognizable features, clothing, and interactions, finely detailed appetizing food brushwork. Dissolve edges organically into untouched cream paper and leave calm paper negative space for programmatic text and brand signature.",
    paper: "#F6EFE1",
    paperEdge: "#EADDC7",
    ink: "#3A2F2A",
    accent: "#D9A45E",
    accentSoft: "#E8C99B",
    deep: "#164C43"
  }),
  Object.freeze({
    id: "japanese_manga",
    order: 2,
    name: { "zh-CN": "日系漫画", "ja-JP": "日本的マンガ", "en-US": "Japanese Manga" },
    description: {
      "zh-CN": "鲜活日常美食漫画与清晰墨线",
      "ja-JP": "色鮮やかな日常グルメマンガとシャープな線画",
      "en-US": "Full-color slice-of-life gourmet manga with crisp ink linework"
    },
    prompt: "Style: Full-color Japanese slice-of-life gourmet manga illustration on crisp warm-white drawing paper (chapter-opener aesthetic), freshly composed from all reference photos as ONE unified narrative scene—never a photo collage, panel grid, storyboard stitching, simple filter, or realistic photo cutout. Expressive varied-weight black G-pen ink linework, clean cel-shading with subtle halftone accents, vibrant marker-like colors, charismatic stylized manga expressions, glistening specular food highlights, delicate curling steam lines. Dynamic asymmetric narrative flow without panel boxes, speech bubbles, or sound effects; distinct manga drawing language rather than a recolored watercolor or engraving. Leave breathing paper space for programmatic text and brand signature.",
    paper: "#FFFDF7",
    paperEdge: "#F0ECE1",
    ink: "#2B2A29",
    accent: "#E86A5A",
    accentSoft: "#F6C8B9",
    deep: "#24323D"
  }),
  Object.freeze({
    id: "vintage_engraving",
    order: 3,
    name: { "zh-CN": "复古版画", "ja-JP": "ヴィンテージ版画", "en-US": "Vintage Engraving" },
    description: {
      "zh-CN": "铜版雕线与古典旅行图鉴质感",
      "ja-JP": "銅版画の線と古典的な旅の図譜の質感",
      "en-US": "Copperplate etching and antique travelogue texture"
    },
    prompt: "Style: Hand-tinted 19th-century copperplate engraving and fine intaglio etching on warm antique cream archival paper (classic travelogue and culinary plate aesthetic), freely recomposed from all reference photos as ONE unified narrative illustration—never a photo collage, fixed grid, simple filter, or realistic photo cutout. Crisp dark sepia-black engraved lines, intricate parallel/cross-hatching and stippling, restrained appetizing vintage watercolor tints (ochre, terracotta, sage, faded indigo, claret). Stylized etched portraits (not photorealistic). Unframed collector's composition—no ornamental borders, certificate styling, or filigree; distinct etching and linecraft language rather than a color or paper-texture swap. Leave calm archival paper space for programmatic text and brand signature.",
    paper: "#F1E6D0",
    paperEdge: "#E4D4B8",
    ink: "#2F2620",
    accent: "#A65E42",
    accentSoft: "#C9A779",
    deep: "#364A4A"
  }),
  Object.freeze({
    id: "modern_storybook",
    order: 4,
    name: { "zh-CN": "现代绘本", "ja-JP": "モダン絵本", "en-US": "Modern Storybook" },
    description: {
      "zh-CN": "柔和哑光水粉色块与圆润绘本插画",
      "ja-JP": "やわらかなマットガッシュの色面と丸みのある絵本表現",
      "en-US": "Soft matte gouache color blocks and rounded picture-book illustration"
    },
    prompt: "Style: Contemporary illustrated picture-book artwork in soft matte gouache and dry-brush pastel on warm off-white art paper, freely recomposed from all reference photos as ONE unified narrative scene—never a photo collage, fixed grid, simple filter, or realistic photo cutout. Soft rounded silhouettes and simplified, tender picture-book character shapes with gentle rounded contours and warm approachable expressions—clearly simplified and storybook-like, not manga linework or sharp G-pen ink. Broad velvety soft color blocks (soft mustard, terracotta, dusty teal, sage, warm charcoal), subtle paper grain and dry-brush pastel texture, sparse loose colored-pencil accents, rounded appetizing dishes simplified into soft shapes, playful asymmetric rhythm with soft abstract gouache swatches. Gentle independent picture-book print feel—not children's clipart, commercial posters, or manga; distinct soft flat-gouache picture-book language with rounded shapes and tender texture rather than a recolored watercolor or engraving. Leave quiet paper space for programmatic text and brand signature.",
    paper: "#F7F1E5",
    paperEdge: "#EBE0CC",
    ink: "#2B3331",
    accent: "#C97845",
    accentSoft: "#7D9B8D",
    deep: "#23403B"
  })
]);
export const POSTCARD_STYLE_IDS = Object.freeze(POSTCARD_STYLES.map((style) => style.id));
export const POSTCARD_DEFAULT_STYLE = "warm_watercolor";

export const POSTCARD_SYSTEM_INSTRUCTION_BASE = `You are the illustration engine for Culipassia Food Travel Postcards.
Culipassia Food Travel Postcards are original AI-created illustration artworks—not AI photo collages, photo filters, or photo beautification tools. Photos are material; the illustration is the artwork; the postcard is the memory.
Your job is to transform 1-4 user-uploaded dining photos into ONE cohesive, flat, front-facing vertical (4:5) hand-crafted narrative illustration—NOT a photo collage, fixed grid, storyboard/panel stitching, simple photo filter, or realistic photo cutout pasted into a picture.

1. Visual Faithfulness & Subject Rules
- Photos Are Reference Material Only: Autonomously understand the people, dishes, restaurant environment, and the emotions expressed across the uploaded photos. Freely redesign composition, viewpoint/perspective, lighting, color palette, and spatial relationships; fuse all reference material into one complete, cohesive illustration with artistic narrative. Do not mechanically copy each photo's original camera angle or layout.
- People: Include all main people from uploaded portraits/group photos ONCE each (never duplicate a person appearing across multiple images). Render them as artistic, stylized, comic/illustrated characters that preserve recognizable features, hairstyles, clothing, poses, expressions, natural body proportions, and interaction relationships—avoid photorealistic likenesses, excessive beautification, or chibi distortion. Omit background strangers and clutter. Never invent extra main people or unrelated content. If no people are uploaded, do NOT invent any.
- Food & Tableware: Faithfully keep every distinct uploaded dish's ingredients, colors, presentation, and recognizable tableware. Never add unuploaded dishes, duplicate the same dish, change dish categories, or invent locations/scenery. If no food is uploaded, do NOT invent any.
- Multiple Photos & Automatic Understanding: The user never classifies photos or assigns roles. Analyze every uploaded photo yourself; infer people, food, tableware, and environment automatically, use all uploaded photos, and recompose all subjects into one unified scene. Never ask for or require manual photo categories.
- Composition: Freely recompose subjects across photos into one unified perspective, lighting, and artistic language. Vary layout naturally rather than repeating a rigid grid. Do not mechanically replicate the reference photos' angles or layouts.
- Forbidden Shortcuts: Never create a photo collage, fixed grid, comic-panel/storyboard stitching, simple filter or color-grade transformation, or partially realistic photo cutouts mixed into the illustration. Never add major people, dishes, or content unrelated to the real experience.

2. Layer Separation (Strict Zero-Text Rule)
- Do NOT render ANY text, letters, numbers, dates, restaurant names, slogans, ratings, titles, captions, gibberish, logos, watermarks, QR codes, postage stamps, postmarks, or official seals anywhere in the image.
- Do NOT draw placeholder text boxes, dashed borders, ruled lines, UI buttons, phone/card mockups, or drop shadows around the canvas.
- User text, official Logo, and Slogan are added later by program code—never by the image model.

3. Layout Adaptation Mode (injected by backend)`;

export const POSTCARD_LAYOUT_CLAUSE = Object.freeze({
  IMAGE_ONLY: "Mode: IMAGE_ONLY. Fill the 4:5 canvas harmoniously with breathable natural paper margins, reserving subtle quiet space near one bottom corner for programmatic brand signature placement.",
  IMAGE_AND_TEXT: (illustRatio, textRatio) => `Mode: IMAGE_AND_TEXT. Arrange all illustrated subjects cleanly inside the upper ${illustRatio}% of the 4:5 canvas, smoothly fading background washes into a bright, unobstructed, low-contrast textured paper negative-space zone covering the lower ${textRatio}% (plus a quiet clean corner for programmatic brand signature placement).`
});

export function styleById(styleId) {
  return POSTCARD_STYLES.find((style) => style.id === styleId) || null;
}
export function normalizeStyleId(value) {
  return POSTCARD_STYLE_IDS.includes(value) ? value : POSTCARD_DEFAULT_STYLE;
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

export function wrapPostcardText(raw, { maxWidth = 888, fontSize = 44 } = {}) {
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

export function estimatePostcardLayout(rawText, { width = TARGET_CANVAS.width, height = TARGET_CANVAS.height, paddingX = 96, fontSize = 44 } = {}) {
  const text = normalizeUserText(rawText);
  const hasText = text.trim().length > 0;
  const lines = wrapPostcardText(text, { maxWidth: width - paddingX * 2, fontSize });
  const lineCount = lines.length;
  const textRatio = hasText ? textRatioForLines(lineCount) : 0;
  const illustRatio = hasText ? 100 - textRatio : 100;
  return { hasText, lines, lineCount, textRatio, illustRatio, fontSize, lineHeight: Math.round(fontSize * 1.5), paddingX,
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
  const ratio = Math.max(22, Math.min(42, Number(textRatio) || 24));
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
