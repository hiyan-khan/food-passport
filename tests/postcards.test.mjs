import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import {
  BRAND_OVERLAY_ASSET, DEFAULT_BRAND_OVERLAY, LEGACY_POSTCARD_STYLE_IDS, POSTCARD_BRAND_SIZES,
  POSTCARD_DEFAULT_STYLE, POSTCARD_FONT_STACKS, POSTCARD_MAX_IMAGES, POSTCARD_MODES,
  POSTCARD_STYLE_ID, POSTCARD_STYLE_IDS, POSTCARD_STYLES, POSTCARD_TEXT_STYLES, TARGET_CANVAS,
  backgroundVariantIndex, buildPostcardImagePrompt, derivePostcardMode, estimatePostcardLayout,
  isLegacyStyleId, normalizeStyleId, normalizeUserText, styleById, validateGenerateRequest, wrapPostcardText
} from "../app/postcards/contract.mjs";
import { backgroundPool, renderBackgroundSvg, renderPaperBackground } from "../app/postcards/backgrounds.mjs";
import { encodeUtf8Base64, planPostcardLayout, renderPostcardSvg, svgToDataUrl } from "../app/postcards/render.mjs";
import { accountSnapshot, reconcileAccount } from "../app/account/sync.mjs";
import { createUserState, upsertPostcardFavorite, validateUserState } from "../app/passport/model.mjs";
import { migrateUserState } from "../app/passport/store.mjs";

const root = new URL("../", import.meta.url);
const brandSvg = await readFile(new URL(BRAND_OVERLAY_ASSET, root), "utf8");

function pngDataUrl() {
  return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X0nL6QAAAABJRU5ErkJggg==";
}

test("V1.0 final art uses one Illustrated Travel Journal style with zero-text/zero-brand prompt rules", () => {
  assert.equal(POSTCARD_STYLES.length, 1);
  assert.equal(POSTCARD_STYLE_ID, "illustrated_travel_journal");
  assert.deepEqual(POSTCARD_STYLE_IDS, ["illustrated_travel_journal"]);
  assert.equal(POSTCARD_DEFAULT_STYLE, "illustrated_travel_journal");
  const style = POSTCARD_STYLES[0];
  assert.deepEqual(style.name, { "zh-CN": "手绘旅行手账", "ja-JP": "手描き旅ノート", "en-US": "Illustrated Travel Journal" });
  assert.equal(normalizeStyleId("unknown"), POSTCARD_STYLE_ID);
  for (const legacy of LEGACY_POSTCARD_STYLE_IDS) {
    assert.equal(isLegacyStyleId(legacy), true);
    assert.equal(normalizeStyleId(legacy), POSTCARD_STYLE_ID);
    assert.equal(styleById(legacy).id, POSTCARD_STYLE_ID);
  }
  assert.equal(styleById("bad"), null);
  assert.match(style.prompt, /^Style: Culipassia signature Illustrated Travel Journal/);
  assert.match(style.prompt, /手绘旅行手账/);
  assert.match(style.prompt, /手描き旅ノート/);
  assert.match(style.prompt, /separate, independent cute character illustration\(s\) and food illustration\(s\)/);
  assert.match(style.prompt, /staggered, airy journal layout/);
  assert.match(style.prompt, /30–40%/);
  assert.match(style.prompt, /hand-drawn decorative doodles/);
  assert.match(style.prompt, /Do NOT force all subjects into one continuous full dining-table scene/);
  assert.match(style.prompt, /never create a photo collage, mechanical grid, storyboard\/panel layout, simple photo filter, or pasted realistic photo cutout/);
  assert.match(style.prompt, /Do not invent major people, dishes, venues or experiences/);
  assert.match(style.prompt, /No text, letters, numbers, logo, brand name, slogan, watermark, stamp or seal/);

  const imageOnly = buildPostcardImagePrompt({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.IMAGE_ONLY });
  assert.match(imageOnly.systemPrompt, /Illustrated Travel Journal/);
  assert.match(imageOnly.systemPrompt, /Do NOT render ANY text, letters, numbers, dates/);
  assert.match(imageOnly.systemPrompt, /Do NOT draw or imitate the Culipassia logo, CULIPASSIA wordmark, or brand signature lockup/);
  assert.match(imageOnly.systemPrompt, /User text, official Logo, CULIPASSIA wordmark, and official Slogan are added later by program code/);
  assert.match(imageOnly.systemPrompt, /Photos Are Reference Material Only/);
  assert.match(imageOnly.systemPrompt, /Never force all subjects into one continuous full dining-table scene/);
  assert.match(imageOnly.systemPrompt, /about 30–40% of the canvas as clean whitespace/);
  assert.match(imageOnly.systemPrompt, /Never create a photo collage, fixed grid, storyboard\/panel stitching, simple filter or color-grade transformation, or partially realistic photo cutouts/);
  assert.match(imageOnly.systemPrompt, /Mode: IMAGE_ONLY/);
  assert.match(imageOnly.combinedPrompt, /Culipassia signature Illustrated Travel Journal/);

  const mixed = buildPostcardImagePrompt({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.IMAGE_AND_TEXT, textRatio: 32 });
  assert.match(mixed.systemPrompt, /upper-left rectangle of the 4:5 canvas covering 0–78% of the width and the upper 36% of the height MUST stay 100% empty/);
  assert.match(mixed.systemPrompt, /lower-right corner for the programmatic three-tier brand signature/);
  assert.match(mixed.systemPrompt, /right-most 38% of the width and the bottom 20% of the height MUST stay 100% empty plain cream paper/);
  assert.match(mixed.systemPrompt, /Mode: IMAGE_AND_TEXT/);
  assert.equal(mixed.textRatio, 32);
  assert.equal(estimatePostcardLayout("一行\n两行").fontSize, 38);
  assert.equal(POSTCARD_TEXT_STYLES[POSTCARD_STYLE_ID].fontWeight, 400);
  assert.equal(POSTCARD_TEXT_STYLES[POSTCARD_STYLE_ID].fontSize, 38);
  assert.equal(POSTCARD_TEXT_STYLES[POSTCARD_STYLE_ID].lineHeight, 66);
  assert.equal(POSTCARD_TEXT_STYLES[POSTCARD_STYLE_ID].maxWidth, 760);
  assert.equal(POSTCARD_TEXT_STYLES[POSTCARD_STYLE_ID].paddingX, 78);
  assert.match(POSTCARD_FONT_STACKS[POSTCARD_STYLE_ID], /LXGW WenKai/);
  assert.match(POSTCARD_FONT_STACKS[POSTCARD_STYLE_ID], /KaiTi/);
  assert.match(POSTCARD_FONT_STACKS[POSTCARD_STYLE_ID], /Noto Color Emoji/);
  assert.deepEqual(POSTCARD_BRAND_SIZES, { logo: 72, wordmark: 18, slogan: 16, margin: 52 });
  assert.throws(() => buildPostcardImagePrompt({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.TEXT_ONLY }), /image_mode_required/);
});

test("text normalization preserves original language, punctuation and Emoji while applying NFC", () => {
  assert.equal(normalizeUserText("Cafe\u0301 — 東京 🍜\r\nمرحبا"), "Café — 東京 🍜\nمرحبا");
  assert.equal(normalizeUserText(42), "");
  assert.equal(derivePostcardMode({ images: [], userTextRaw: "  \n " }), POSTCARD_MODES.EMPTY);
  assert.equal(derivePostcardMode({ images: [], userTextRaw: "hello" }), POSTCARD_MODES.TEXT_ONLY);
  assert.equal(derivePostcardMode({ images: [{ role: "food", url: pngDataUrl() }], userTextRaw: "" }), POSTCARD_MODES.IMAGE_ONLY);
  assert.equal(derivePostcardMode({ images: [{ role: "food", url: pngDataUrl() }], userTextRaw: "hello" }), POSTCARD_MODES.IMAGE_AND_TEXT);
});

test("generate request validation enforces the shared V1.0 JSON contract and normalizes legacy style ids", () => {
  const base = {
    checkin_id: "chk_123456", style_id: POSTCARD_STYLE_ID,
    user_text_raw: "  Warm dinner  ", images: [], brand_overlay: { asset_id: "culipassia_mark_v1", position: "bottom_right" }
  };
  const valid = validateGenerateRequest(base);
  assert.equal(valid.valid, true);
  assert.equal(valid.value.mode, POSTCARD_MODES.TEXT_ONLY);
  assert.equal(valid.value.user_text_raw, "  Warm dinner  ");
  assert.equal(valid.value.style_id, POSTCARD_STYLE_ID);
  assert.equal(valid.value.photo_processing_consent, false);
  assert.equal(valid.value.consent_version, null);
  assert.equal(valid.value.client_request_id, null);
  assert.equal(valid.value.target_canvas.width, TARGET_CANVAS.width);
  assert.equal(valid.value.target_canvas.height, TARGET_CANVAS.height);
  const legacy = validateGenerateRequest({ ...base, style_id: "vintage_engraving" });
  assert.equal(legacy.valid, true);
  assert.equal(legacy.value.style_id, POSTCARD_STYLE_ID);
  const withConsent = validateGenerateRequest({ ...base, images: [{ role: "food", url: pngDataUrl(), order: 1 }], user_text_raw: "", photo_processing_consent: true, client_request_id: "req-valid-001" });
  assert.equal(withConsent.valid, true);
  assert.equal(withConsent.value.photo_processing_consent, true);
  assert.ok(withConsent.value.consent_version);
  assert.equal(withConsent.value.client_request_id, "req-valid-001");
  assert.equal(validateGenerateRequest({ ...base, images: [], user_text_raw: "" }).error, "empty_postcard");
  assert.equal(validateGenerateRequest({ ...base, style_id: "bad" }).error, "invalid_style_id");
  assert.equal(validateGenerateRequest({ ...base, mode: POSTCARD_MODES.IMAGE_ONLY }).error, "mode_mismatch");
  assert.equal(validateGenerateRequest({ ...base, photo_processing_consent: "yes" }).error, "invalid_photo_consent");
  assert.equal(validateGenerateRequest({ ...base, client_request_id: "bad" }).error, "invalid_client_request_id");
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

test("dynamic text ratio follows short/medium/long line budgets and injects upper-left journal text zone", () => {
  assert.equal(estimatePostcardLayout("一行\n两行").textRatio, 24);
  assert.equal(estimatePostcardLayout("一\n二\n三\n四\n五").textRatio, 32);
  assert.equal(estimatePostcardLayout("1\n2\n3\n4\n5\n6\n7").textRatio, 40);
  assert.equal(estimatePostcardLayout("").textRatio, 0);
  const mixed = buildPostcardImagePrompt({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.IMAGE_AND_TEXT, textRatio: 40 });
  assert.match(mixed.systemPrompt, /upper 44% of the height MUST stay 100% empty/);
  assert.match(mixed.systemPrompt, /0–78% of the width/);
});

test("TEXT_ONLY renderer is programmatic, preserves full Unicode text and overlays official three-tier brand signature", async () => {
  const text = "今天的晚餐很温暖 🍜\nCafé — 東京\nمرحبا بالعالم\n" + Array.from({ length: 22 }, (_, i) => `Line ${i + 1}: keep every word intact.`).join("\n");
  const rendered = renderPostcardSvg({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.TEXT_ONLY, userTextRaw: text, brandSvg, backgroundVariant: 2, seedText: "fixture" });
  assert.equal(rendered.width, 1080);
  assert.ok(rendered.height > 1350, "long text extends paper height instead of shrinking or truncating");
  assert.equal(rendered.mode, "TEXT_ONLY");
  assert.equal(rendered.styleId, POSTCARD_STYLE_ID);
  assert.equal(rendered.lines.length, rendered.lineCount);
  assert.equal(rendered.fontSize, 38);
  assert.equal(rendered.align, "left");
  assert.ok(rendered.lines.join("\n").includes("今天的晚餐很温暖 🍜"));
  assert.ok(rendered.lines.join(" ").includes("Café — 東京") || rendered.lines.join("").includes("Café — 東京"));
  assert.ok(rendered.svg.includes("مرحبا") || rendered.lines.join(" ").includes("مرحبا"));
  assert.match(rendered.svg, /<text[^>]+direction="auto"[^>]+unicode-bidi="plaintext"/);
  assert.match(rendered.svg, /font-family="[^"]*Noto Color Emoji/);
  assert.match(rendered.svg, /font-family="[^"]*KaiTi/);
  assert.match(rendered.svg, /fill="#3D2F28"/);
  assert.match(rendered.svg, /mix-blend-mode:multiply/);
  assert.ok(!rendered.svg.includes("<script"));
  assert.equal(rendered.brandOverlay, true);
  const brandMatch = rendered.svg.match(/class="postcard-brand-overlay postcard-brand-logo" href="data:image\/svg\+xml;base64,([^"]+)" x="([\d.]+)" y="([\d.]+)" width="72" height="72" opacity="0\.92"/);
  assert.ok(brandMatch, "official brand asset is programmatically embedded at 72px");
  assert.equal(Buffer.from(brandMatch[1], "base64").toString("utf8"), brandSvg);
  assert.match(rendered.svg, /<g class="postcard-brand-signature" data-position="bottom_right" data-backdrop="false" data-logo-size="72" data-wordmark-size="18" data-slogan-size="16">/);
  assert.match(rendered.svg, /class="postcard-brand-wordmark"[^>]+font-size="18"[^>]*>CULIPASSIA<\/text>/);
  assert.match(rendered.svg, /class="postcard-brand-slogan"[^>]+font-size="16"[^>]*>从地球，找到下一餐<\/text>/);
  assert.ok(Number(brandMatch[2]) > 600, "brand signature sits in bottom-right corner");
  assert.ok(Number(brandMatch[3]) > rendered.height - 300);
  assert.ok(rendered.textTop + rendered.textBlockHeight + 180 <= rendered.height, "brand area clears long text");
  const dataUrl = svgToDataUrl(rendered.svg);
  assert.match(dataUrl, /^data:image\/svg\+xml;base64,/);
  assert.match(Buffer.from(dataUrl.split(",")[1], "base64").toString("utf8"), /^<\?xml/);
  assert.equal(encodeUtf8Base64("Culipassia 東京"), Buffer.from("Culipassia 東京", "utf8").toString("base64"));
});

test("programmatic typography preserves multilingual text, explicit line breaks, punctuation and grapheme clusters verbatim", () => {
  const lines = [
    "简体中文：晚餐很温暖。",
    "日本語：こんにちは、東京！",
    "繁體中文：晚餐很溫暖。",
    "한국어: 저녁이 따뜻해요.",
    "العربية: مرحبا بالعالم",
    "עברית: שלום עולם",
    "हिन्दी: नमस्ते दुनिया",
    "ไทย: สวัสดีครับ",
    "Emoji: 👨‍👩‍👧‍👦 🇯🇵 🍜 ☕",
    "Français: Café — déjà vu"
  ];
  const input = lines.join("\n");
  const rendered = renderPostcardSvg({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.TEXT_ONLY, userTextRaw: input, brandSvg, backgroundVariant: 0 });
  assert.equal(rendered.lineCount >= lines.length, true, "explicit line breaks are retained");
  assert.equal(rendered.lines.filter((line) => lines.includes(line)).length, lines.length, "each short multilingual line survives intact");
  assert.match(rendered.svg, /direction="auto"/);
  assert.match(rendered.svg, /unicode-bidi="plaintext"/);
  const joined = rendered.lines.join("");
  for (const cluster of ["👨‍👩‍👧‍👦", "🇯🇵", "🍜", "Café", "日本語", "العربية", "हिन्दी", "ไทย"]) {
    assert.ok(joined.includes(cluster), `preserves ${cluster}`);
  }
  const longMultilingual = "これは長い日本語の文章です。".repeat(12);
  const wrapped = renderPostcardSvg({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.TEXT_ONLY, userTextRaw: longMultilingual, brandSvg });
  assert.ok(wrapped.lines.length > 1, "long CJK text wraps by grapheme boundary");
  assert.equal(wrapped.lines.join(""), longMultilingual, "wrapping never drops or rewrites CJK characters");
  const punctuationLines = wrapPostcardText("谢谢这一晚的灯光、热汤，还有坐在对面的人。", { maxWidth: 760, fontSize: 38 });
  assert.equal(punctuationLines.length, 1, "closing CJK punctuation hangs on the same line instead of starting a new line");
  assert.equal(punctuationLines[0].endsWith("。"), true);
  assert.equal(punctuationLines.join(""), "谢谢这一晚的灯光、热汤，还有坐在对面的人。");
});

test("TEXT_ONLY never fabricates an AI illustration and uses the four journal paper variants", async () => {
  const rendered = renderPostcardSvg({ styleId: "vintage_engraving", mode: POSTCARD_MODES.TEXT_ONLY, userTextRaw: "A quiet supper", brandSvg, backgroundVariant: 3 });
  assert.ok(!rendered.svg.includes("postcard-illustration"));
  assert.match(rendered.svg, /data-postcard-mode="TEXT_ONLY"/);
  assert.match(rendered.svg, new RegExp(`data-postcard-style="${POSTCARD_STYLE_ID}"`));
  const pool = backgroundPool();
  assert.equal(pool.length, 4);
  assert.ok(pool.every((item) => item.styleId === POSTCARD_STYLE_ID));
  const manifest = JSON.parse(await readFile(new URL("assets/postcards/backgrounds/manifest.json", root), "utf8"));
  assert.equal(manifest.schemaVersion, "1.0");
  assert.equal(manifest.styles.length, 1);
  assert.equal(manifest.styles[0].id, POSTCARD_STYLE_ID);
  const files = await readdir(new URL("assets/postcards/backgrounds/", root));
  assert.equal(files.filter((name) => name.endsWith(".svg")).length, 4);
  assert.equal(files.some((name) => /warm_watercolor|japanese_manga|vintage_engraving|modern_storybook/.test(name)), false);
  for (const style of manifest.styles) {
    assert.equal(style.variants.length, 4);
    for (const variant of style.variants) {
      const svg = await readFile(new URL(variant.path, root), "utf8");
      assert.equal(Buffer.byteLength(svg), variant.bytes);
      assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1080" height="1350"/);
      assert.ok(!/<text|foreignObject|<script/i.test(svg), "text-only background pool contains no text or script");
    }
  }
  const definitions = Array.from({ length: 4 }, (_, v) => renderPaperBackground(POSTCARD_STYLE_ID, v).markup);
  assert.equal(new Set(definitions).size, 4);
  assert.match(renderBackgroundSvg(POSTCARD_STYLE_ID, 0), /width="1080" height="1350"/);
  assert.equal(backgroundVariantIndex("seed-a", POSTCARD_STYLE_ID), backgroundVariantIndex("seed-a", POSTCARD_STYLE_ID));
});

test("single style preference and legacy postcard records migrate safely", () => {
  assert.equal(createUserState().settings.postcardStyleId, POSTCARD_STYLE_ID);
  const migratedSettings = migrateUserState({ schemaVersion: 3, volumes: [], visits: [], awards: [], placements: [], favorites: [], settings: { reminders: true, postcardStyleId: "japanese_manga" } });
  assert.equal(migratedSettings.settings.postcardStyleId, POSTCARD_STYLE_ID);
  const legacyState = createUserState();
  legacyState.postcards = [{ id: "postcard-old", visitId: "visit-old", restaurantId: "rest-1", styleId: "warm_watercolor", mode: POSTCARD_MODES.TEXT_ONLY, generation: 0, createdAt: "2027-01-02T10:00:00Z" }];
  const migratedState = migrateUserState(legacyState, 3);
  assert.equal(migratedState.postcards[0].styleId, POSTCARD_STYLE_ID);
  assert.equal(validateUserState(legacyState).valid, true, "legacy style ids remain readable during migration");
  const state = createUserState();
  state.settings.postcardStyleId = "japanese_manga";
  const snapshot = accountSnapshot(state);
  assert.equal(snapshot.settings.postcardStyleId, POSTCARD_STYLE_ID);
  const local = createUserState();
  local.settings.postcardStyleId = "modern_storybook";
  const remote = createUserState();
  const reconciled = reconcileAccount(createUserState(), local, remote, {});
  assert.equal(reconciled.settings.postcardStyleId, POSTCARD_STYLE_ID);
  const favorited = upsertPostcardFavorite(createUserState(), { visitId: "visit-legacy", restaurantId: "rest-1", styleId: "vintage_engraving", mode: POSTCARD_MODES.TEXT_ONLY, generation: 0 }, { now: "2027-01-02T10:00:00Z", idFactory: () => "postcard-fixed" });
  assert.equal(favorited.postcards[0].styleId, POSTCARD_STYLE_ID);
});

test("programmatic composition builds an official vertical Logo / CULIPASSIA / Slogan signature and journal text layout", () => {
  const text = "今天和喜欢的人一起去吃了马来西亚料理，\n砂锅咖喱和海南鸡饭都很好吃。\n又是一段值得珍藏的美好回忆。";
  const rendered = renderPostcardSvg({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.TEXT_ONLY, userTextRaw: text, brandSvg, locale: "zh-CN", backgroundVariant: 0 });
  assert.equal(rendered.align, "left");
  assert.equal(rendered.brandWidth, 72);
  assert.equal(rendered.brandWordmark, "CULIPASSIA");
  assert.equal(rendered.brandWordmarkSize, 18);
  assert.equal(rendered.brandSloganSize, 16);
  assert.match(rendered.svg, /class="postcard-user-text" role="group" aria-label="user text" data-align="left" data-style="illustrated_travel_journal" data-max-width="760"/);
  assert.match(rendered.svg, /<text x="78" y="\d+" text-anchor="start" font-size="38"/);
  assert.ok(rendered.svg.includes("CULIPASSIA"));
  assert.ok(rendered.svg.includes("从地球，找到下一餐"));
  const logo = rendered.svg.match(/class="postcard-brand-overlay postcard-brand-logo"[^>]+x="([\d.]+)" y="([\d.]+)" width="72" height="72"/);
  const wordmark = rendered.svg.match(/class="postcard-brand-wordmark" x="([\d.]+)" y="([\d.]+)"/);
  const slogan = rendered.svg.match(/class="postcard-brand-slogan" x="([\d.]+)" y="([\d.]+)"[^>]+font-size="16"/);
  assert.ok(logo && wordmark && slogan);
  assert.ok(Number(logo[2]) < Number(wordmark[2]) && Number(wordmark[2]) < Number(slogan[2]), "three-tier brand signature is vertical");
  assert.ok(Math.abs((Number(logo[1]) + 36) - Number(wordmark[1])) < 0.2);
  assert.equal(wordmark[1], slogan[1], "wordmark and slogan share the same centered axis");
  assert.ok(Number(logo[1]) > 800);
  assert.ok(rendered.lines.length === 3, "reference three-line text fits 1080x1350 with the new typography");

  const leftBacked = renderPostcardSvg({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.TEXT_ONLY, userTextRaw: "Short note", brandSvg, brandPosition: "bottom_left", brandBackdrop: true, locale: "en-US" });
  assert.equal(leftBacked.brandPosition, "bottom_left");
  assert.equal(leftBacked.brandBackdrop, true);
  assert.match(leftBacked.svg, /class="postcard-brand-signature" data-position="bottom_left" data-backdrop="true"/);
  assert.match(leftBacked.svg, /class="postcard-brand-backdrop"/);
  assert.ok(leftBacked.svg.includes("Find your next meal around the globe"));
  assert.ok(!leftBacked.svg.includes("postcard-text-ornament"));

  const imageOnly = renderPostcardSvg({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.IMAGE_ONLY, userTextRaw: "", baseImageUrl: pngDataUrl(), brandSvg });
  assert.equal(imageOnly.height, 1350);
  assert.equal(imageOnly.mode, "IMAGE_ONLY");
  assert.equal(imageOnly.illustrationTop, 0);
  assert.ok(!imageOnly.svg.includes("postcard-user-text"));
  assert.ok(!imageOnly.svg.includes("postcard-text-ornament"));
  assert.match(imageOnly.svg, /class="postcard-brand-signature"/);
  assert.equal(imageOnly.brandWidth, 72);

  const longText = Array.from({ length: 24 }, (_, index) => `Long line ${index + 1}: keep every character intact.`).join("\n");
  const extended = renderPostcardSvg({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.IMAGE_AND_TEXT, userTextRaw: longText, baseImageUrl: pngDataUrl(), brandSvg, targetTextRatio: 32 });
  assert.ok(extended.height > 1350, "long text extends the journal canvas instead of truncating");
  assert.ok(extended.illustrationTop > 0, "illustration shifts down below the extended continuous text paper area");
  assert.match(extended.svg, /class="postcard-illustration"[^>]+y="\d+"[^>]+height="1350"/);
  assert.match(extended.svg, /class="postcard-top-blend"[^>]+fill="url\(#postcardTopBlend\)"/, "shifted illustration blends seamlessly into the extended paper band");
  assert.ok(extended.lines.some((line) => line.includes("Long line 24")), "long input is wrapped without dropping content");
  assert.equal(extended.lines.join(" ").replace(/\s+/g, " ").includes("Long line 24: keep every character intact."), true);
  assert.ok(extended.textTop + extended.textBlockHeight <= extended.illustrationTop + 360 - 20, "text stays inside the reserved continuous paper band");
});

test("IMAGE_ONLY and IMAGE_AND_TEXT compose illustration, text and brand layers separately while Demo multi-photo simulation remains grid-based", () => {
  const base = pngDataUrl();
  const imageOnly = renderPostcardSvg({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.IMAGE_ONLY, userTextRaw: "", baseImageUrl: base, brandSvg });
  assert.equal(imageOnly.height, 1350);
  assert.equal(imageOnly.mode, "IMAGE_ONLY");
  assert.match(imageOnly.svg, /class="postcard-illustration"/);
  assert.ok(!imageOnly.svg.includes("postcard-user-text"));
  assert.match(imageOnly.svg, /class="postcard-brand-overlay postcard-brand-logo"/);
  assert.match(imageOnly.svg, /class="postcard-brand-wordmark"[^>]*>CULIPASSIA<\/text>/);
  assert.match(imageOnly.svg, /class="postcard-brand-slogan"[^>]*>从地球，找到下一餐<\/text>/);
  for (const count of [2, 3, 4]) {
    const collage = renderPostcardSvg({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.IMAGE_ONLY, userTextRaw: "",
      baseImageUrls: Array.from({ length: count }, () => base), brandSvg });
    assert.equal(collage.imageCount, count);
    assert.equal((collage.svg.match(/class="postcard-illustration"/g) || []).length, count);
    assert.match(collage.svg, new RegExp(`data-photo-count="${count}"`));
  }
  const text = "短文本\n两行";
  const mixed = renderPostcardSvg({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.IMAGE_AND_TEXT, userTextRaw: text, baseImageUrl: base, brandSvg, targetTextRatio: 24 });
  assert.equal(mixed.mode, "IMAGE_AND_TEXT");
  assert.equal(mixed.height, 1350);
  assert.equal(mixed.illustrationTop, 0);
  assert.equal(mixed.textRatio, 24);
  assert.equal(mixed.illustRatio, 76);
  assert.match(mixed.svg, /data-text-ratio="24"/);
  assert.match(mixed.svg, /class="postcard-illustration"/);
  assert.match(mixed.svg, /class="postcard-user-text"/);
  assert.match(mixed.svg, /短文本/);
  assert.ok(mixed.textTop + mixed.textBlockHeight < 360, "short text fits the reserved upper-left zone");
  const longText = Array.from({ length: 14 }, (_, i) => `Long paragraph line ${i + 1}`).join("\n");
  const overflow = renderPostcardSvg({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.IMAGE_AND_TEXT, userTextRaw: longText, baseImageUrl: base, brandSvg, targetTextRatio: 32 });
  assert.ok(overflow.height > 1350, "overflow extends the continuous paper area");
  assert.ok(overflow.illustrationTop > 0);
  assert.match(overflow.svg, new RegExp(`Line 14|line 14`, "i"));
  const plan = planPostcardLayout({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.IMAGE_AND_TEXT, userTextRaw: "hello", targetTextRatio: 38 });
  assert.equal(plan.textRatio, 38);
  assert.equal(plan.illustRatio, 62);
  assert.throws(() => renderPostcardSvg({ styleId: POSTCARD_STYLE_ID, mode: POSTCARD_MODES.IMAGE_ONLY, userTextRaw: "", baseImageUrl: "" }), /base_image_required/);
});
