#!/usr/bin/env node
// Phase 2 postcard provider comparison tool.
// Default mode is a network-free dry run. Real generation requires all of:
// --execute --approve --provider <id|all> --photos <dir> plus an approved env file.
// No provider call is retried through another vendor, and no purchase/recharge
// is ever performed.

import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BRAND_OVERLAY_ASSET, DEFAULT_BRAND_OVERLAY, POSTCARD_MODES, POSTCARD_STYLES,
  TARGET_CANVAS, estimatePostcardLayout, validateGenerateRequest
} from "../app/postcards/contract.mjs";
import { backgroundVariantFor, renderPostcardSvg } from "../app/postcards/render.mjs";
import {
  POSTCARD_PHASE2_GEMINI_BUDGET_JPY, POSTCARD_PROVIDER_CATALOG, POSTCARD_PROVIDER_IDS,
  inspectPostcardProviders, publicPostcardConfig, resolvePostcardConfig
} from "../server/postcards/config.mjs";
import { generatePostcardImage } from "../server/postcards/providers/index.mjs";

const PHASE2_SAMPLE_TEXT = "今天的晚餐很温暖 🍜\nCafé — 東京\nA warm dinner worth remembering.";
const PHOTO_MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };

function parseArgs(argv) {
  const args = [...argv];
  const flag = (name) => args.includes(`--${name}`);
  const value = (name, fallback = null) => {
    const index = args.indexOf(`--${name}`);
    if (index < 0) return fallback;
    const next = args[index + 1];
    return next && !next.startsWith("--") ? next : fallback;
  };
  return { flag, value };
}
function loadEnvFile(path) {
  if (!path || !existsSync(path)) return false;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const textLine = line.trim();
    if (!textLine || textLine.startsWith("#")) continue;
    const index = textLine.indexOf("=");
    if (index < 1) continue;
    const key = textLine.slice(0, index).trim();
    const value = textLine.slice(index + 1).trim().replace(/^(['"])(.*)\1$/, "$2");
    if (!process.env[key]) process.env[key] = value;
  }
  return true;
}
function fail(message) {
  console.error(`\nERROR: ${message}\n`);
  process.exit(1);
}
function fmtJpy(value) {
  return value == null || !Number.isFinite(Number(value)) ? "n/a" : `¥${Number(value).toFixed(2)}`;
}
function errorsText(config) {
  return config.errors.length ? config.errors.join(", ") : "none";
}

function dryRunReport(env, envFileLoaded) {
  const lines = [];
  lines.push("Culipassia Food Travel Postcards – Phase 2 provider preflight (DRY RUN – no network calls)");
  lines.push(`Env file: ${envFileLoaded ? "loaded from local file (values hidden)" : "not found (using process environment only)"}`);
  const active = resolvePostcardConfig(env);
  lines.push("");
  lines.push("Active configuration:");
  lines.push(`  provider=${active.providerId} model=${active.model} resolution=${active.resolution} size=${active.size || `${active.resolution} 4:5`}`);
  lines.push(`  ready=${active.ready} image_enabled=${active.imageEnabled} key_configured=${active.credentialsConfigured} base_url_configured=${active.provider?.id === "gemini" ? "n/a" : Boolean(active.baseUrl)}`);
  lines.push(`  total_budget_jpy=${active.totalBudgetJpy} fx_usd_jpy=${active.fxUsdJpy} estimate_per_image_jpy=${fmtJpy(active.estimateJpy)} estimate_per_image_usd=${active.estimateUsd == null ? "n/a" : `$${active.estimateUsd.toFixed(4)}`}`);
  lines.push(`  configuration_issues=${errorsText(active)}`);
  lines.push("");
  lines.push("Provider catalog (unified interface; single configured provider per request):");
  for (const provider of inspectPostcardProviders(env)) {
    lines.push(`  [${provider.provider}] ${provider.label} – default model ${provider.defaultModel}`);
    lines.push(`    key env: ${provider.apiKeyEnv.join(" | ")}; base URL env: ${provider.baseUrlEnv || "n/a"}; key configured=${provider.configured.apiKey}; image enabled=${provider.configured.imageEnabled}`);
    for (const model of provider.models) {
      const sizes = model.sizes ? `; 4:5 sizes=${JSON.stringify(model.sizes)}` : "; aspectRatio=4:5";
      const prices = Object.entries(model.priceUsdByResolution).map(([resolution, usd]) => `${resolution}=$${usd}`).join(", ");
      lines.push(`    model=${model.id} (${model.label}); resolutions=${model.resolutions.join("/")}; refs<=${model.referenceImageLimit}; list prices ${prices}${sizes}`);
      lines.push(`      note: ${model.notes}`);
    }
    lines.push(`    note: ${provider.notes}`);
  }
  lines.push("");
  lines.push("Comparison matrix (same reference photos + same fixed text; 4 official styles):");
  lines.push(`  styles: ${POSTCARD_STYLES.map((style) => `${style.id} (${style.name["zh-CN"]})`).join(", ")}`);
  const fx = Number(active.fxUsdJpy) || 150;
  for (const providerId of POSTCARD_PROVIDER_IDS) {
    const definition = POSTCARD_PROVIDER_CATALOG[providerId];
    const model = definition.models[definition.defaultModel];
    const estimates = model.resolutions.map((resolution) => {
      const config = resolvePostcardConfig({ ...env, POSTCARDS_IMAGE_ENABLED: "true", POSTCARDS_TOTAL_BUDGET_JPY: "300", POSTCARDS_FX_USD_JPY: String(fx), POSTCARDS_PROVIDER: providerId, POSTCARDS_MODEL: definition.defaultModel, POSTCARDS_RESOLUTION: resolution });
      const perImage = config.estimateJpy ?? ((model.priceUsdByResolution[resolution] + model.inputAllowanceUsd) * fx);
      return `${resolution}=${fmtJpy(perImage)}/image (4 styles≈${fmtJpy(perImage * POSTCARD_STYLES.length)})`;
    }).join("; ");
    lines.push(`  ${providerId} ${definition.defaultModel}: ${estimates}`);
  }
  lines.push("");
  lines.push("Phase 2 guardrails:");
  lines.push(`  - Gemini first real-test budget cap: ${POSTCARD_PHASE2_GEMINI_BUDGET_JPY} JPY (script refuses higher unless explicitly overridden).`);
  lines.push("  - Alibaba Cloud region: Japan (Tokyo, ap-northeast-1). Model Studio new-user free quota is China (Beijing) only and does not apply to Tokyo; Qwen/Wan adapters are retained for independent owner art testing and are blocked unless explicitly budgeted with --allow-paid --max-budget-jpy.");
  lines.push("  - No automatic cross-provider retry and no automatic recharge/credit purchase.");
  lines.push("  - Reference photos: 1-4 local PNG/JPG/WebP; all providers receive identical photos, text and four styles.");
  lines.push("  - Estimates use public list prices and configurable POSTCARDS_FX_USD_JPY; provider invoices remain authoritative.");
  lines.push("");
  lines.push("Next steps (no real calls made by dry run):");
  if (!active.imageEnabled) lines.push("  - Set POSTCARDS_IMAGE_ENABLED=true only in an approved local env file before real tests.");
  for (const provider of inspectPostcardProviders(env)) {
    const missing = [];
    if (!provider.configured.apiKey) missing.push(`key (${provider.apiKeyEnv.join("/")})`);
    if (provider.configured.baseUrl === false) missing.push(`base URL (${provider.baseUrlEnv})`);
    if (missing.length) lines.push(`  - ${provider.provider}: ${provider.provider === "gemini" ? `configure ${missing.join(", ")} before the approved Gemini probe` : `optional/independent only: ${missing.join(", ")} (Tokyo has no free quota; not part of the approved Gemini probe)`}.`);
  }
  lines.push("  - Dry run: node scripts/postcards-provider-benchmark.mjs --dry-run");
  lines.push("  - Approved Gemini probe: node scripts/postcards-provider-benchmark.mjs --execute --approve --provider gemini --resolution 1K --styles warm_watercolor --max-budget-jpy 300 --photos <dir> --out <dir>");
  lines.push("  - Approved Gemini full comparison: same command without --styles (4 official styles, default cap 300 JPY).");
  lines.push("  - Gemini key intake: node scripts/postcards-key-intake.mjs (local one-time browser form; writes ~/.food-passport/postcards-phase2.env).");
  lines.push("  - Qwen/Wan (Tokyo, no free quota): adapters retained for independent owner testing; not part of the current approved Gemini probe.");
  return lines.join("\n");
}

async function loadReferencePhotos(directory) {
  if (!directory || !existsSync(directory)) fail("Reference photo directory is required: --photos <dir> (1-4 PNG/JPG/WebP files). No calls were made.");
  const names = (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && PHOTO_MIME[extname(entry.name).toLowerCase()])
    .map((entry) => entry.name).sort();
  if (!names.length) fail("No PNG/JPG/WebP reference photos found in --photos directory. No calls were made.");
  if (names.length > 4) fail("Provide at most 4 reference photos (same photos for every provider/style). No calls were made.");
  const photos = [];
  let totalBytes = 0;
  for (const name of names) {
    const bytes = await readFile(join(directory, name));
    totalBytes += bytes.length;
    if (bytes.length > 8 * 1024 * 1024 || totalBytes > 24 * 1024 * 1024) fail(`Reference photo ${name} exceeds the local size guard. No calls were made.`);
    photos.push(`data:${PHOTO_MIME[extname(name).toLowerCase()]};base64,${bytes.toString("base64")}`);
  }
  return photos;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
function formatUsage(entry) {
  const usage = entry.usage;
  if (!usage) return "用量：未记录（首张探针）";
  const parts = [];
  if (usage.promptTokenCount != null) parts.push(`输入 ${usage.promptTokenCount}`);
  if (usage.candidatesTokenCount != null) parts.push(`输出 ${usage.candidatesTokenCount}`);
  if (usage.thoughtsTokenCount != null) parts.push(`思考 ${usage.thoughtsTokenCount}`);
  if (usage.totalTokenCount != null) parts.push(`总计 ${usage.totalTokenCount}`);
  if (usage.input_tokens != null) parts.push(`输入 ${usage.input_tokens}`);
  if (usage.output_tokens != null) parts.push(`输出 ${usage.output_tokens}`);
  if (usage.total_tokens != null) parts.push(`总计 ${usage.total_tokens}`);
  if (usage.image_count != null) parts.push(`图片 ${usage.image_count}`);
  if (!parts.length) return `用量：${JSON.stringify(usage).slice(0, 160)}`;
  return `用量：${parts.join(" / ")}`;
}
function formatDuration(entry) {
  return entry.duration_ms != null ? `${(Number(entry.duration_ms) / 1000).toFixed(2)} 秒` : "未记录（首张探针）";
}
function galleryHtml(entries) {
  const groups = [];
  for (const entry of entries) {
    const key = `${entry.provider}|${entry.model}|${entry.resolution}`;
    let group = groups.find((item) => item.key === key);
    if (!group) { group = { key, provider: entry.provider, model: entry.model, resolution: entry.resolution, entries: new Map() }; groups.push(group); }
    group.entries.set(entry.style_id, entry);
  }
  const styleHeaders = POSTCARD_STYLES.map((style) => `<th>${escapeHtml(style.name["zh-CN"])}<br><small>${escapeHtml(style.id)}</small></th>`).join("");
  const sections = groups.map((group) => {
    const entriesList = [...group.entries.values()];
    const totalCalls = entriesList.reduce((sum, entry) => sum + (Number(entry.call_count) || 1), 0);
    const totalCost = entriesList.reduce((sum, entry) => sum + (Number(entry.estimated_cost_jpy) || 0), 0);
    const rawCells = POSTCARD_STYLES.map((style) => {
      const entry = group.entries.get(style.id);
      if (!entry) return "<td class=\"empty\">未生成</td>";
      return `<td><figure><img src="${escapeHtml(entry.raw_file)}" alt="原始插画 ${escapeHtml(style.id)}"><figcaption><strong>AI 原始插画</strong><br>${escapeHtml(entry.provider)} · ${escapeHtml(entry.model)} · ${escapeHtml(entry.resolution)}<br>耗时 ${escapeHtml(formatDuration(entry))} · 调用 ${Number(entry.call_count) || 1} 次 · 估算 ${fmtJpy(entry.estimated_cost_jpy)}<br>${escapeHtml(formatUsage(entry))}</figcaption></figure></td>`;
    }).join("");
    const postcardCells = POSTCARD_STYLES.map((style) => {
      const entry = group.entries.get(style.id);
      if (!entry) return "<td class=\"empty\">未生成</td>";
      const image = entry.preview_file || entry.postcard_file;
      return `<td><figure><img src="${escapeHtml(image)}" alt="完成明信片 ${escapeHtml(style.id)}"><figcaption><strong>完成明信片</strong><br>程序排版原文 + 官方 Logo/Slogan 品牌签名${entry.brand_placement ? ` · ${escapeHtml(entry.brand_placement.position)}` : ""}</figcaption></figure></td>`;
    }).join("");
    return `<section class="style-row"><h2>${escapeHtml(group.provider)} · ${escapeHtml(group.model)} · ${escapeHtml(group.resolution)} <small>调用 ${totalCalls} 次 · 估算累计 ${fmtJpy(totalCost)}</small></h2>
      <table><thead><tr><th>AI 原始插画</th>${styleHeaders}</tr></thead><tbody><tr><th>原始生成</th>${rawCells}</tr><tr><th>程序合成成品</th>${postcardCells}</tr></tbody></table></section>`;
  }).join("\n");
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>Culipassia Phase 2 Postcard Comparison</title><style>body{font-family:system-ui,sans-serif;margin:24px;background:#f7f2e8;color:#173a32;line-height:1.5}h1{font-size:24px;margin:0 0 8px}h2{font-size:16px;margin:26px 0 10px}h2 small{font-weight:400;color:#6b6558;font-size:12px}p{font-size:13px;color:#4f5f5a}table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{border:1px solid #d9cfba;padding:8px;vertical-align:top;text-align:center}th:first-child{width:110px;background:#efe6d3}thead th{background:#f0e8d6}figure{margin:0;display:grid;gap:6px}img{width:100%;height:auto;margin:0 auto;border-radius:4px;display:block;box-shadow:0 2px 8px rgba(32,40,30,.12)}figcaption{font-size:11px;color:#40504b}small{color:#6b6558;font-weight:400}.empty{color:#999;padding:40px 8px}.note{padding:12px 14px;border:1px solid #d9cfba;border-radius:10px;background:#fffaf0;font-size:12px;color:#5a4c2a}@media(max-width:900px){body{margin:12px}table{display:block;overflow-x:auto}th,td{min-width:210px}}</style></head><body>
  <h1>Culipassia｜美食旅行明信片 Phase 2｜四种风格并排对比</h1>
  <p>相同 4 张参考照片、相同用户原文、相同 1K 分辨率、相同 Gemini Nano Banana 2.1 模型。上排为 AI 原始插画；下排为程序排版原文与官方 Logo/Slogan 品牌签名后的完成明信片。费用为列表价估算，实际扣费以供应商账单为准。</p>
  ${sections}
  <p class="note">品牌签名由官方图形 Logo 与官方本地化 Slogan 组合，程序叠加，未由 AI 重绘；文字完全由程序排版，保留原文、语言、换行、标点与 Emoji。</p>
  </body></html>\n`;
}

async function runExecute(env, args) {
  if (!args.flag("approve")) fail("Real generation requires --execute --approve after owner approval. No calls were made.");
  const providerArg = String(args.value("provider", env.POSTCARDS_PROVIDER || "gemini")).trim().toLowerCase();
  const selected = providerArg === "all" ? [...POSTCARD_PROVIDER_IDS] : providerArg.split(",").map((item) => item.trim().toLowerCase()).filter(Boolean);
  if (!selected.length || selected.some((id) => !POSTCARD_PROVIDER_IDS.includes(id))) fail("Unknown provider. Use gemini, qwen, wan or all. No calls were made.");
  const photos = await loadReferencePhotos(resolve(args.value("photos")));
  const resolution = String(args.value("resolution", env.POSTCARDS_RESOLUTION || "1K")).trim().toUpperCase();
  const requestedStyles = args.value("styles", null);
  const selectedStyleIds = requestedStyles ? requestedStyles.split(",").map((item) => item.trim()).filter(Boolean) : POSTCARD_STYLES.map((style) => style.id);
  if (!selectedStyleIds.length || selectedStyleIds.some((id) => !POSTCARD_STYLES.some((style) => style.id === id))) {
    fail("Unknown --styles value. Use comma-separated style ids: warm_watercolor,japanese_manga,vintage_engraving,modern_storybook. No calls were made.");
  }
  const selectedStyles = POSTCARD_STYLES.filter((style) => selectedStyleIds.includes(style.id));
  const sampleText = args.value("text", PHASE2_SAMPLE_TEXT);
  const layout = estimatePostcardLayout(sampleText);
  const outDir = resolve(args.value("out", "postcards-phase2-output"));
  await mkdir(outDir, { recursive: true });
  const manifestPath = join(outDir, "comparison.json");
  let manifest = { generated_at: null, entries: [] };
  if (existsSync(manifestPath)) {
    try { manifest = JSON.parse(await readFile(manifestPath, "utf8")); } catch { /* start fresh */ }
  }
  if (!Array.isArray(manifest.entries)) manifest.entries = [];
  const brandSvg = await readFile(new URL(`../${BRAND_OVERLAY_ASSET}`, import.meta.url), "utf8");

  for (const providerId of selected) {
    const definition = POSTCARD_PROVIDER_CATALOG[providerId];
    const requestedModel = args.value("model", null);
    if (requestedModel && selected.length > 1) fail("--model may only be used with a single --provider. No calls were made.");
    const config = resolvePostcardConfig(env, { provider: providerId, model: requestedModel || definition.defaultModel, resolution });
    if (!config.ready) {
      fail(`Provider ${providerId} is not ready (${errorsText(config)}). Configure the approved local env file first. No calls were made.`);
    }
    let budgetCapJpy = 0;
    const billingMode = "paid_budget_cap";
    if (providerId === "gemini") {
      const requested = args.value("max-budget-jpy") == null ? POSTCARD_PHASE2_GEMINI_BUDGET_JPY : Number(args.value("max-budget-jpy"));
      if (!Number.isFinite(requested) || requested <= 0) fail("Gemini --max-budget-jpy must be a positive number. No calls were made.");
      if (requested > POSTCARD_PHASE2_GEMINI_BUDGET_JPY && !args.flag("allow-higher-budget")) {
        fail(`First-round Gemini budget is capped at ${POSTCARD_PHASE2_GEMINI_BUDGET_JPY} JPY. Pass --allow-higher-budget only after separate approval. No calls were made.`);
      }
      budgetCapJpy = requested;
    } else {
      const requested = args.value("max-budget-jpy") == null ? 0 : Number(args.value("max-budget-jpy"));
      if (!Number.isFinite(requested) || requested <= 0) fail(`${providerId} is retained for independent owner art testing in Tokyo (no free quota assumption). An explicit positive --max-budget-jpy is required. No calls were made.`);
      if (!args.flag("allow-paid")) fail(`${providerId} paid comparison requires --allow-paid after separate owner approval. No calls were made.`);
      budgetCapJpy = requested;
    }
    const selectedKeys = new Set(selectedStyles.map((style) => `${providerId}|${config.model}|${config.resolution}|${style.id}`));
    const priorCommittedJpy = providerId === "gemini"
      ? Math.round(manifest.entries
        .filter((entry) => entry.provider === "gemini" && entry.billing_mode === "paid_budget_cap" && !selectedKeys.has(`${entry.provider}|${entry.model}|${entry.resolution}|${entry.style_id}`))
        .reduce((sum, entry) => sum + (Number(entry.estimated_cost_jpy) || 0), 0) * 100) / 100
      : 0;
    console.log(`[${providerId}] ${config.model} @ ${config.resolution} (${config.size || "4:5"}, ${billingMode}, cap=${fmtJpy(budgetCapJpy)}, estimate=${fmtJpy(config.estimateJpy)}/call${providerId === "gemini" ? `, prior committed=${fmtJpy(priorCommittedJpy)}` : ""})`);
    let spentJpy = 0;
    let estimatedListCostJpy = 0;
    for (const style of selectedStyles) {
      const committedBefore = providerId === "gemini" ? priorCommittedJpy + spentJpy : spentJpy;
      if (billingMode === "paid_budget_cap" && committedBefore + config.estimateJpy > budgetCapJpy + 1e-9) {
        fail(`Budget cap ${fmtJpy(budgetCapJpy)} would be exceeded before ${providerId}/${style.id} (committed ${fmtJpy(committedBefore)}, next ${fmtJpy(config.estimateJpy)}). Stopped without calling.`);
      }
      const validation = validateGenerateRequest({
        checkin_id: `phase2-${providerId}-${style.id}`,
        style_id: style.id,
        mode: POSTCARD_MODES.IMAGE_AND_TEXT,
        target_canvas: { ...TARGET_CANVAS },
        images: photos.map((url, index) => ({ role: "food", url, order: index + 1 })),
        user_text_raw: sampleText,
        brand_overlay: { ...DEFAULT_BRAND_OVERLAY },
        locale: "zh-CN"
      });
      if (!validation.valid) fail(`Comparison input failed validation (${validation.error}). No calls were made.`);
      console.log(`  generating ${style.id} (${style.name["zh-CN"]})...`);
      const startedAtMs = Date.now();
      let result;
      try {
        result = await generatePostcardImage({ env, config, input: validation.value, textRatio: layout.textRatio });
      } catch (error) {
        fail(`Provider ${providerId} failed for ${style.id}: ${error.code || error.name || "error"}${error.category ? ` (${error.category})` : ""}. No automatic cross-provider retry/fallback was attempted. Calls charged in this run: ~${fmtJpy(estimatedListCostJpy)} list estimate.`);
      }
      const durationMs = Date.now() - startedAtMs;
      const ext = result.mimeType === "image/jpeg" ? "jpg" : result.mimeType === "image/webp" ? "webp" : "png";
      const rawFile = `raw-${providerId}-${resolution.toLowerCase()}-${style.id}.${ext}`;
      const postcardFile = `postcard-${providerId}-${resolution.toLowerCase()}-${style.id}.svg`;
      await writeFile(join(outDir, rawFile), Buffer.from(result.base64, "base64"));
      const rendered = renderPostcardSvg({
        styleId: style.id, mode: POSTCARD_MODES.IMAGE_AND_TEXT, userTextRaw: sampleText,
        baseImageUrl: result.dataUrl, brandSvg,
        brandPosition: DEFAULT_BRAND_OVERLAY.position, locale: "zh-CN",
        backgroundVariant: backgroundVariantFor(style.id, `${providerId}|${style.id}`), seedText: `${providerId}|${style.id}`
      });
      await writeFile(join(outDir, postcardFile), rendered.svg, "utf8");
      spentJpy = Math.round((spentJpy + config.estimateJpy) * 100) / 100;
      estimatedListCostJpy = Math.round((estimatedListCostJpy + config.estimateJpy) * 100) / 100;
      const entry = {
        provider: providerId, model: config.model, response_model: result.model || config.model, resolution: config.resolution,
        style_id: style.id, style_name: style.name["zh-CN"],
        raw_file: rawFile, postcard_file: postcardFile, preview_file: postcardFile.replace(/\.svg$/i, "-preview.png"),
        estimated_cost_jpy: config.estimateJpy, estimated_cost_usd: config.estimateUsd,
        billing_mode: billingMode, budget_cap_jpy: budgetCapJpy,
        call_count: 1, duration_ms: durationMs,
        started_at: new Date(startedAtMs).toISOString(), completed_at: new Date().toISOString(),
        usage: result.usage || null, usage_source: result.usage ? `${providerId}_response` : "not_returned",
        request_meta: { mode: validation.value.mode, reference_photo_count: photos.length, style_id: style.id, resolution: config.resolution, model: config.model, text: sampleText },
        generated_at: new Date().toISOString()
      };
      manifest.entries = manifest.entries.filter((item) => !(item.provider === entry.provider && item.model === entry.model && item.resolution === entry.resolution && item.style_id === entry.style_id));
      manifest.entries.push(entry);
      manifest.generated_at = new Date().toISOString();
      manifest.providers = { ...(manifest.providers || {}), [providerId]: { model: config.model, resolution: config.resolution, billing_mode: billingMode, budget_cap_jpy: budgetCapJpy, config: publicPostcardConfig(config) } };
      await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
      await writeFile(join(outDir, "comparison.html"), galleryHtml(manifest.entries), "utf8");
    }
    console.log(`[${providerId}] completed ${selectedStyles.length} style(s); list-price estimate ~${fmtJpy(estimatedListCostJpy)}. Check provider console for actual balance change; no recharge performed.`);
  }
  console.log(`Done. Comparison files: ${outDir}`);
}

async function analyzeImagePlacement(browser, dataUrl) {
  const page = await browser.newPage();
  try {
    await page.setContent("<canvas id='c'></canvas>");
    return await page.evaluate(async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = document.getElementById("c");
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0);
      const width = image.naturalWidth, height = image.naturalHeight;
      const boxWidth = Math.max(40, Math.round(width * 0.34));
      const boxHeight = Math.max(24, Math.round(height * 0.12));
      const stats = (x0) => {
        const data = context.getImageData(x0, height - boxHeight, boxWidth, boxHeight).data;
        let sum = 0, sumSquares = 0, count = 0;
        for (let index = 0; index < data.length; index += 16) {
          const luminance = 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2];
          sum += luminance; sumSquares += luminance * luminance; count += 1;
        }
        const mean = sum / Math.max(1, count);
        const variance = Math.max(0, sumSquares / Math.max(1, count) - mean * mean);
        return { mean, variance };
      };
      const left = stats(0), right = stats(Math.max(0, width - boxWidth));
      const score = (item) => item.mean - Math.sqrt(item.variance) * 0.9;
      const position = score(right) >= score(left) ? "bottom_right" : "bottom_left";
      const chosen = position === "bottom_right" ? right : left;
      return { position, luminance: Math.round(chosen.mean), variance: Math.round(chosen.variance), backdrop: chosen.mean < 178 || Math.sqrt(chosen.variance) > 24 };
    }, dataUrl);
  } finally { await page.close(); }
}

async function runRecompose(args) {
  const outDir = resolve(args.value("out", "postcards-phase2-output"));
  const manifestPath = join(outDir, "comparison.json");
  if (!existsSync(manifestPath)) fail("comparison.json not found in --out directory. No calls were made.");
  let manifest;
  try { manifest = JSON.parse(await readFile(manifestPath, "utf8")); } catch { fail("comparison.json is invalid. No calls were made."); }
  if (!Array.isArray(manifest.entries) || !manifest.entries.length) fail("comparison.json has no entries to recompose.");
  const brandSvg = await readFile(new URL(`../${BRAND_OVERLAY_ASSET}`, import.meta.url), "utf8");
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: true });
  try {
    for (const entry of manifest.entries) {
      const rawPath = join(outDir, entry.raw_file);
      if (!existsSync(rawPath)) fail(`Missing raw image for ${entry.style_id}: ${entry.raw_file}`);
      const lower = entry.raw_file.toLowerCase();
      const mime = lower.endsWith(".png") ? "image/png" : lower.endsWith(".webp") ? "image/webp" : "image/jpeg";
      const rawBytes = await readFile(rawPath);
      const dataUrl = `data:${mime};base64,${rawBytes.toString("base64")}`;
      const placement = await analyzeImagePlacement(browser, dataUrl);
      const text = entry.request_meta?.text || entry.text || PHASE2_SAMPLE_TEXT;
      const layout = estimatePostcardLayout(text);
      const rendered = renderPostcardSvg({
        styleId: entry.style_id,
        mode: entry.request_meta?.mode || POSTCARD_MODES.IMAGE_AND_TEXT,
        userTextRaw: text,
        baseImageUrl: dataUrl,
        brandSvg,
        brandPosition: placement.position,
        brandBackdrop: placement.backdrop,
        locale: "zh-CN",
        backgroundVariant: backgroundVariantFor(entry.style_id, `${entry.provider}|${entry.style_id}`),
        seedText: `${entry.provider}|${entry.style_id}`,
        targetTextRatio: layout.textRatio
      });
      const postcardFile = entry.postcard_file || `postcard-${entry.provider}-${entry.resolution.toLowerCase()}-${entry.style_id}.svg`;
      const previewFile = (entry.preview_file || postcardFile.replace(/\.svg$/i, "-preview.png")).replace(/\\/g, "/");
      await writeFile(join(outDir, postcardFile), rendered.svg, "utf8");
      const previewPage = await browser.newPage({ viewport: { width: rendered.width, height: rendered.height }, deviceScaleFactor: 1 });
      const svgUrl = "data:image/svg+xml;base64," + Buffer.from(rendered.svg, "utf8").toString("base64");
      await previewPage.setContent(`<body style="margin:0;background:#fff"><img id="p" src="${svgUrl}" style="display:block;width:${rendered.width}px;height:${rendered.height}px"></body>`);
      await previewPage.evaluate(() => document.getElementById("p").decode());
      await previewPage.screenshot({ path: join(outDir, previewFile), timeout: 60000 });
      await previewPage.close();
      entry.postcard_file = postcardFile;
      entry.preview_file = previewFile;
      entry.brand_placement = placement;
      entry.composition = { width: rendered.width, height: rendered.height, text_ratio: rendered.textRatio, line_count: rendered.lineCount, brand_position: rendered.brandPosition, brand_backdrop: placement.backdrop };
      entry.composed_at = new Date().toISOString();
      console.log(`[recompose] ${entry.provider}/${entry.style_id}: ${rendered.width}x${rendered.height}, signature=${placement.position}${placement.backdrop ? " + paper backing" : ""}`);
    }
    manifest.recomposed_at = new Date().toISOString();
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
    await writeFile(join(outDir, "comparison.html"), galleryHtml(manifest.entries), "utf8");
    console.log(`Recomposed ${manifest.entries.length} postcard(s) using programmatic layout/branding only (no API calls): ${outDir}`);
  } finally { await browser.close(); }
}

const args = parseArgs(process.argv.slice(2));
const envFile = resolve(args.value("provider-env-file", join(homedir(), ".food-passport", "postcards-phase2.env")));
const loaded = loadEnvFile(envFile);
if (args.flag("execute")) await runExecute({ ...process.env }, args);
else if (args.flag("recompose")) await runRecompose(args);
else console.log(dryRunReport({ ...process.env }, loaded));
