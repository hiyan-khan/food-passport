import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import {
  BRAND_OVERLAY_ASSET, POSTCARD_DEFAULT_STYLE, POSTCARD_MAX_IMAGES, POSTCARD_MODES, POSTCARD_STYLE_IDS,
  POSTCARD_STYLES, TARGET_CANVAS, backgroundVariantIndex, buildPostcardImagePrompt,
  derivePostcardMode, estimatePostcardLayout, normalizeStyleId, normalizeUserText,
  validateGenerateRequest
} from "../app/postcards/contract.mjs";
import {
  backgroundPool, renderBackgroundSvg, renderPaperBackground
} from "../app/postcards/backgrounds.mjs";
import { encodeUtf8Base64, planPostcardLayout, renderPostcardSvg, svgToDataUrl } from "../app/postcards/render.mjs";
import { accountSnapshot, reconcileAccount } from "../app/account/sync.mjs";
import { createUserState } from "../app/passport/model.mjs";
import { migrateUserState } from "../app/passport/store.mjs";

const root = new URL("../", import.meta.url);
const brandSvg = await readFile(new URL(BRAND_OVERLAY_ASSET, root), "utf8");

function pngDataUrl(label = "fixture") {
  // 1x1 transparent PNG; the mock only needs a syntactically valid image URL.
  return `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X0nL6QAAAABJRU5ErkJggg==`;
}

test("V1.0 defines four independent styles and exact zero-text system prompt", () => {
  assert.equal(POSTCARD_STYLES.length, 4);
  assert.deepEqual(POSTCARD_STYLE_IDS, ["warm_watercolor", "japanese_manga", "vintage_engraving", "modern_storybook"]);
  assert.equal(POSTCARD_DEFAULT_STYLE, "warm_watercolor");
  assert.equal(normalizeStyleId("unknown"), "warm_watercolor");
  assert.equal(normalizeStyleId("vintage_engraving"), "vintage_engraving");
  const prompts = POSTCARD_STYLES.map((style) => style.prompt);
  assert.equal(new Set(prompts).size, 4);
  for (const prompt of prompts) assert.match(prompt, /^Style: /);
  const imageOnly = buildPostcardImagePrompt({ styleId: "warm_watercolor", mode: POSTCARD_MODES.IMAGE_ONLY });
  assert.match(imageOnly.systemPrompt, /Do NOT render ANY text, letters, numbers, dates/);
  assert.match(imageOnly.systemPrompt, /Do NOT render ANY text/);
  assert.match(imageOnly.systemPrompt, /Multiple Photos & Automatic Understanding/);
  assert.match(imageOnly.systemPrompt, /never classifies photos or assigns roles/);
  assert.match(imageOnly.systemPrompt, /Mode: IMAGE_ONLY/);
  assert.match(imageOnly.combinedPrompt, /Warm transparent hand-painted watercolor/);
  const mixed = buildPostcardImagePrompt({ styleId: "japanese_manga", mode: POSTCARD_MODES.IMAGE_AND_TEXT, textRatio: 32 });
  assert.match(mixed.systemPrompt, /upper 68% of the 4:5 canvas/);
  assert.match(mixed.systemPrompt, /lower 32%/);
  assert.equal(mixed.textRatio, 32);
  assert.match(mixed.combinedPrompt, /Full-color Japanese slice-of-life gourmet manga/);
  assert.throws(() => buildPostcardImagePrompt({ styleId: "warm_watercolor", mode: POSTCARD_MODES.TEXT_ONLY }), /image_mode_required/);
});

test("text normalization preserves original language, punctuation and Emoji while applying NFC", () => {
  assert.equal(normalizeUserText("Cafe\u0301 — 東京 🍜\r\nمرحبا"), "Café — 東京 🍜\nمرحبا");
  assert.equal(normalizeUserText(42), "");
  assert.equal(derivePostcardMode({ images: [], userTextRaw: "  \n " }), POSTCARD_MODES.EMPTY);
  assert.equal(derivePostcardMode({ images: [], userTextRaw: "hello" }), POSTCARD_MODES.TEXT_ONLY);
  assert.equal(derivePostcardMode({ images: [{ role: "food", url: pngDataUrl() }], userTextRaw: "" }), POSTCARD_MODES.IMAGE_ONLY);
  assert.equal(derivePostcardMode({ images: [{ role: "food", url: pngDataUrl() }], userTextRaw: "hello" }), POSTCARD_MODES.IMAGE_AND_TEXT);
});

test("generate request validation enforces the shared V1.0 JSON contract", () => {
  const base = {
    checkin_id: "chk_123456", style_id: "warm_watercolor",
    user_text_raw: "  Warm dinner  ", images: [], brand_overlay: { asset_id: "culipassia_mark_v1", position: "bottom_right" }
  };
  const valid = validateGenerateRequest(base);
  assert.equal(valid.valid, true);
  assert.equal(valid.value.mode, POSTCARD_MODES.TEXT_ONLY);
  assert.equal(valid.value.user_text_raw, "  Warm dinner  ");
  assert.equal(valid.value.target_canvas.width, TARGET_CANVAS.width);
  assert.equal(valid.value.target_canvas.height, TARGET_CANVAS.height);
  assert.equal(validateGenerateRequest({ ...base, images: [], user_text_raw: "" }).error, "empty_postcard");
  assert.equal(validateGenerateRequest({ ...base, style_id: "bad" }).error, "invalid_style_id");
  assert.equal(validateGenerateRequest({ ...base, mode: POSTCARD_MODES.IMAGE_ONLY }).error, "mode_mismatch");
  assert.equal(POSTCARD_MAX_IMAGES, 4);
  const fourImages = validateGenerateRequest({ ...base, images: Array.from({ length: 4 }, (_, i) => ({ role: "food", url: pngDataUrl(), order: i + 1 })) });
  assert.equal(fourImages.valid, true);
  assert.equal(fourImages.value.images.length, 4);
  assert.equal(validateGenerateRequest({ ...base, images: Array.from({ length: 5 }, (_, i) => ({ role: "food", url: pngDataUrl(), order: i + 1 })) }).error, "too_many_images");
  assert.equal(validateGenerateRequest({ ...base, user_text_raw: "x".repeat(8001) }).error, "text_too_long");
  assert.equal(validateGenerateRequest({ ...base, images: [{ role: "food", url: "http://example.com/a.jpg" }] }).error, "invalid_image_url");
  assert.equal(validateGenerateRequest({ ...base, target_canvas: { width: 900, height: 1350, format: "png" } }).error, "invalid_target_canvas");
  assert.equal(validateGenerateRequest({ ...base, brand_overlay: { asset_id: "bad", position: "bottom_right" } }).error, "invalid_brand_overlay");
  assert.equal(validateGenerateRequest({ ...base, checkin_id: "../bad" }).error, "invalid_checkin_id");
});

test("dynamic text ratio follows short/medium/long line budgets", () => {
  assert.equal(estimatePostcardLayout("一行\n两行").textRatio, 24);
  assert.equal(estimatePostcardLayout("一\n二\n三\n四\n五").textRatio, 32);
  assert.equal(estimatePostcardLayout("1\n2\n3\n4\n5\n6\n7").textRatio, 40);
  assert.equal(estimatePostcardLayout("").textRatio, 0);
  const mixed = buildPostcardImagePrompt({ styleId: "modern_storybook", mode: POSTCARD_MODES.IMAGE_AND_TEXT, textRatio: 40 });
  assert.match(mixed.systemPrompt, /upper 60%/);
  assert.match(mixed.systemPrompt, /lower 40%/);
});

test("TEXT_ONLY renderer is programmatic, preserves full Unicode text and overlays the official brand asset", async () => {
  const text = "今天的晚餐很温暖 🍜\nCafé — 東京\nمرحبا بالعالم\n" + Array.from({ length: 22 }, (_, i) => `Line ${i + 1}: keep every word intact.`).join("\n");
  const rendered = renderPostcardSvg({ styleId: "warm_watercolor", mode: POSTCARD_MODES.TEXT_ONLY, userTextRaw: text, brandSvg, backgroundVariant: 2, seedText: "fixture" });
  assert.equal(rendered.width, 1080);
  assert.ok(rendered.height > 1350, "long text extends paper height instead of shrinking or truncating");
  assert.equal(rendered.mode, "TEXT_ONLY");
  assert.equal(rendered.styleId, "warm_watercolor");
  assert.equal(rendered.lines.length, rendered.lineCount);
  assert.ok(rendered.fontSize >= 24 && rendered.fontSize === 44);
  assert.ok(rendered.lines.join("\n").includes("今天的晚餐很温暖 🍜"));
  assert.ok(rendered.lines.join(" ").includes("Café — 東京") || rendered.lines.join("").includes("Café — 東京"));
  assert.ok(rendered.svg.includes("مرحبا") || rendered.lines.join(" ").includes("مرحبا"));
  assert.match(rendered.svg, /<text[^>]+direction="auto"[^>]+unicode-bidi="plaintext"/);
  assert.match(rendered.svg, /font-family="[^"]*Noto Color Emoji/);
  assert.match(rendered.svg, /fill="#3A2F2A"/);
  assert.match(rendered.svg, /mix-blend-mode:multiply/);
  assert.ok(!rendered.svg.includes("<script"));
  assert.equal(rendered.brandOverlay, true);
  const brandMatch = rendered.svg.match(/class="postcard-brand-overlay" href="data:image\/svg\+xml;base64,([^"]+)" x="(\d+)" y="(\d+)" width="(\d+)" height="\4" opacity="0\.62"/);
  assert.ok(brandMatch, "brand overlay is programmatic official SVG");
  assert.equal(Buffer.from(brandMatch[1], "base64").toString("utf8"), brandSvg);
  assert.equal(Number(brandMatch[4]), 216);
  assert.ok(Number(brandMatch[2]) >= 800, "default bottom-right placement");
  assert.ok(Number(brandMatch[3]) > rendered.height - 300);
  const dataUrl = svgToDataUrl(rendered.svg);
  assert.match(dataUrl, /^data:image\/svg\+xml;base64,/);
  assert.match(Buffer.from(dataUrl.split(",")[1], "base64").toString("utf8"), /^<\?xml/);
  assert.equal(encodeUtf8Base64("Culipassia 東京"), Buffer.from("Culipassia 東京", "utf8").toString("base64"));
});

test("TEXT_ONLY never fabricates an AI illustration and supports all style background variants", async () => {
  const rendered = renderPostcardSvg({ styleId: "vintage_engraving", mode: POSTCARD_MODES.TEXT_ONLY, userTextRaw: "A quiet supper", brandSvg, backgroundVariant: 3 });
  assert.ok(!rendered.svg.includes("postcard-illustration"));
  assert.match(rendered.svg, /data-postcard-mode="TEXT_ONLY"/);
  assert.match(rendered.svg, /vintage_engraving/);
  const pool = backgroundPool();
  assert.equal(pool.length, 16);
  const manifest = JSON.parse(await readFile(new URL("assets/postcards/backgrounds/manifest.json", root), "utf8"));
  assert.equal(manifest.schemaVersion, "1.0");
  assert.equal(manifest.styles.length, 4);
  const files = await readdir(new URL("assets/postcards/backgrounds/", root));
  assert.equal(files.filter((name) => name.endsWith(".svg")).length, 16);
  for (const style of manifest.styles) {
    assert.equal(style.variants.length, 4);
    for (const variant of style.variants) {
      const svg = await readFile(new URL(variant.path, root), "utf8");
      assert.equal(Buffer.byteLength(svg), variant.bytes);
      assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1080" height="1350"/);
      assert.ok(!/<text|foreignObject|<script/i.test(svg), "text-only background pool contains no text or script");
    }
  }
  for (const styleId of POSTCARD_STYLE_IDS) {
    const definitions = Array.from({ length: 4 }, (_, v) => renderPaperBackground(styleId, v).markup);
    assert.equal(new Set(definitions).size, 4);
    assert.match(renderBackgroundSvg(styleId, 0), /width="1080" height="1350"/);
  }
  assert.equal(backgroundVariantIndex("seed-a", "warm_watercolor"), backgroundVariantIndex("seed-a", "warm_watercolor"));
});

test("postcard style preference migrates and reconciles through the existing account snapshot", () => {
  assert.equal(createUserState().settings.postcardStyleId, "warm_watercolor");
  assert.equal(migrateUserState({ schemaVersion: 3, volumes: [], visits: [], awards: [], placements: [], favorites: [], settings: { reminders: true } }).settings.postcardStyleId, "warm_watercolor");
  const state = createUserState();
  state.settings.postcardStyleId = "japanese_manga";
  const snapshot = accountSnapshot(state);
  assert.equal(snapshot.settings.postcardStyleId, "japanese_manga");
  const base = createUserState();
  const local = createUserState();
  local.settings.postcardStyleId = "modern_storybook";
  const remote = createUserState();
  remote.settings.postcardStyleId = "warm_watercolor";
  assert.equal(accountSnapshot(local).settings.postcardStyleId, "modern_storybook");
  const reconciled = reconcileAccount(base, local, remote, {});
  assert.equal(reconciled.settings.postcardStyleId, "modern_storybook");
  const remoteChanged = createUserState();
  remoteChanged.settings.postcardStyleId = "vintage_engraving";
  assert.equal(reconcileAccount(base, base, remoteChanged, {}).settings.postcardStyleId, "vintage_engraving");
});

test("IMAGE_ONLY and IMAGE_AND_TEXT overlay text and official Logo separately from the AI illustration", () => {
  const base = pngDataUrl();
  const imageOnly = renderPostcardSvg({ styleId: "modern_storybook", mode: POSTCARD_MODES.IMAGE_ONLY, userTextRaw: "", baseImageUrl: base, brandSvg });
  assert.equal(imageOnly.height, 1350);
  assert.equal(imageOnly.mode, "IMAGE_ONLY");
  assert.match(imageOnly.svg, /class="postcard-illustration"/);
  assert.ok(!imageOnly.svg.includes("postcard-user-text"));
  assert.match(imageOnly.svg, /class="postcard-brand-overlay"/);
  for (const count of [2, 3, 4]) {
    const collage = renderPostcardSvg({ styleId: "warm_watercolor", mode: POSTCARD_MODES.IMAGE_ONLY, userTextRaw: "",
      baseImageUrls: Array.from({ length: count }, () => base), brandSvg });
    assert.equal(collage.imageCount, count);
    assert.equal((collage.svg.match(/class="postcard-illustration"/g) || []).length, count);
    assert.match(collage.svg, new RegExp(`data-photo-count="${count}"`));
  }
  const text = "短文本\n两行";
  const mixed = renderPostcardSvg({ styleId: "japanese_manga", mode: POSTCARD_MODES.IMAGE_AND_TEXT, userTextRaw: text, baseImageUrl: base, brandSvg, targetTextRatio: 24 });
  assert.equal(mixed.mode, "IMAGE_AND_TEXT");
  assert.equal(mixed.textRatio, 24);
  assert.equal(mixed.illustRatio, 76);
  assert.match(mixed.svg, /data-text-ratio="24"/);
  assert.match(mixed.svg, /class="postcard-illustration"/);
  assert.match(mixed.svg, /class="postcard-user-text"/);
  assert.match(mixed.svg, /短文本/);
  const longText = Array.from({ length: 14 }, (_, i) => `Long paragraph line ${i + 1}`).join("\n");
  const overflow = renderPostcardSvg({ styleId: "warm_watercolor", mode: POSTCARD_MODES.IMAGE_AND_TEXT, userTextRaw: longText, baseImageUrl: base, brandSvg, targetTextRatio: 32 });
  assert.ok(overflow.height > 1350, "overflow extends the paper background");
  assert.match(overflow.svg, /clip-path="url\(#postcard-extension\)"/);
  assert.match(overflow.svg, new RegExp(`Line 14|line 14`, "i"));
  const plan = planPostcardLayout({ styleId: "modern_storybook", mode: POSTCARD_MODES.IMAGE_AND_TEXT, userTextRaw: "hello", targetTextRatio: 38 });
  assert.equal(plan.textRatio, 38);
  assert.equal(plan.illustRatio, 62);
  assert.throws(() => renderPostcardSvg({ styleId: "warm_watercolor", mode: POSTCARD_MODES.IMAGE_ONLY, userTextRaw: "", baseImageUrl: "" }), /base_image_required/);
});
