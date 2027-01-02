// Phase 2 provider catalog and runtime configuration for Food Travel Postcards.
// All costs are planning estimates in JPY derived from public list prices and
// a configurable FX rate; provider invoices remain authoritative. No secret is
// ever returned by the public configuration projection.

export const POSTCARD_PROVIDER_IDS = Object.freeze(["gemini", "qwen", "wan"]);
export const POSTCARD_PHASE2_DEFAULT_FX_USD_JPY = 150;
export const POSTCARD_PHASE2_GEMINI_BUDGET_JPY = 300;
export const POSTCARD_PHASE2_DEFAULT_DAILY_LIMIT = 5;
export const POSTCARD_PHASE2_DEFAULT_RESOLUTION = "1K";
export const POSTCARD_PHASE2_ALIYUN_REGION = "ap-northeast-1";
export const POSTCARD_PHASE3_DEFAULT_MAX_CONCURRENT = 1;
export const POSTCARD_PHASE3_MAX_CONCURRENT_LIMIT = 10;
export const POSTCARD_PHASE3_STALE_JOB_MS = 5 * 60 * 1000;
export const POSTCARD_PHASE3_STORAGE_BUCKET = "culipassia-postcards-private";
export const POSTCARD_PHASE3_DEFAULT_PROVIDERS = Object.freeze(["gemini"]);

export const POSTCARD_PROVIDER_CATALOG = Object.freeze({
  gemini: Object.freeze({
    id: "gemini",
    label: "Gemini",
    defaultModel: "gemini-nano-banana-2.1",
    modelEnv: "GEMINI_IMAGE_MODEL",
    apiKeyEnv: Object.freeze(["GEMINI_API_KEY"]),
    requiresBaseUrl: false,
    defaultTimeoutMs: 30000,
    notes: "Priority Phase 2 provider. Gemini Nano Banana 2.1 is paid tier only (no free tier); consumes Gemini API Prepay credits linked to the API key's project.",
    models: Object.freeze({
      "gemini-nano-banana-2.1": Object.freeze({
        id: "gemini-nano-banana-2.1",
        label: "Gemini Nano Banana 2.1",
        resolutions: Object.freeze(["1K", "2K", "4K"]),
        defaultResolution: "1K",
        priceUsdByResolution: Object.freeze({ "1K": 0.0336, "2K": 0.0504, "4K": 0.113 }),
        inputAllowanceUsd: 0.005,
        referenceImageLimit: 14,
        aspectRatio: "4:5",
        notes: "Official pricing table (2027-01): image output $30/1M tokens ($0.0336/1K, $0.0504/2K, $0.113/4K), input $1.50/1M text/image/video. Estimate adds $0.005 input allowance per request."
      })
    })
  }),
  qwen: Object.freeze({
    id: "qwen",
    label: "Qwen-Image",
    defaultModel: "qwen-image-2.1-turbo",
    modelEnv: "QWEN_IMAGE_MODEL",
    apiKeyEnv: Object.freeze(["QWEN_API_KEY", "DASHSCOPE_API_KEY"]),
    baseUrlEnv: "QWEN_BASE_URL",
    requiresBaseUrl: true,
    defaultTimeoutMs: 120000,
    notes: "OpenAI-compatible Model Studio endpoint. Alibaba Cloud region is Japan (Tokyo, ap-northeast-1). Qwen-Image 2.1 accepts 1-10 reference images. Model Studio new-user free quota is China (Beijing) only, so it does not apply to the Tokyo workspace; adapter retained for independent owner art testing, paid calls blocked unless explicitly budgeted.",
    models: Object.freeze({
      "qwen-image-2.1-turbo": Object.freeze({
        id: "qwen-image-2.1-turbo",
        label: "Qwen-Image 2.1 Turbo",
        resolutions: Object.freeze(["1K", "2K"]),
        defaultResolution: "1K",
        sizeByResolution: Object.freeze({ "1K": "896x1120", "2K": "1536x1920" }),
        priceUsdByResolution: Object.freeze({ "1K": 0.016, "2K": 0.016 }),
        inputAllowanceUsd: 0,
        referenceImageLimit: 10,
        notes: "Reference price: public lists around $0.014-$0.016/image by region; verify the Japan (Tokyo) workspace bill. 4:5 size mapping is provisional and configurable."
      })
    })
  }),
  wan: Object.freeze({
    id: "wan",
    label: "Wan",
    defaultModel: "wan2.7-image",
    modelEnv: "WAN_IMAGE_MODEL",
    apiKeyEnv: Object.freeze(["WAN_API_KEY", "DASHSCOPE_API_KEY"]),
    baseUrlEnv: "WAN_BASE_URL",
    requiresBaseUrl: true,
    defaultTimeoutMs: 120000,
    notes: "DashScope synchronous multimodal endpoint. Alibaba Cloud region is Japan (Tokyo, ap-northeast-1). wan2.7-image supports 1K/2K with reference photos (4K is not supported by the standard model). Tokyo workspaces do not have the China (Beijing) new-user free quota; adapter retained for independent owner art testing, paid calls blocked unless explicitly budgeted.",
    models: Object.freeze({
      "wan2.7-image": Object.freeze({
        id: "wan2.7-image",
        label: "Wan 2.7 Image",
        resolutions: Object.freeze(["1K", "2K"]),
        defaultResolution: "1K",
        sizeByResolution: Object.freeze({ "1K": "896*1120", "2K": "1536*1920" }),
        priceUsdByResolution: Object.freeze({ "1K": 0.03, "2K": 0.03 }),
        inputAllowanceUsd: 0,
        referenceImageLimit: 9,
        notes: "Reference price: public lists around $0.0275-$0.03/image by region; verify the Japan (Tokyo) workspace bill. 4:5 pixel-size mapping is provisional and configurable."
      })
    })
  })
});

function roundJpy(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}
function roundUsd(value) {
  return Math.round((Number(value) + Number.EPSILON) * 1_000_000) / 1_000_000;
}

function normalizeResolution(value) {
  return String(value ?? "").trim().toUpperCase();
}
function readNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}
function pickApiKey(env, definition) {
  for (const keyName of definition.apiKeyEnv) {
    const value = env?.[keyName];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

/**
 * Resolve the active provider configuration from environment variables plus
 * optional admin/runtime overrides. Overrides intentionally never contain
 * secrets: API keys and base URLs still come from environment/secret storage.
 */
export function resolvePostcardConfig(env = {}, overrides = null) {
  const control = overrides && typeof overrides === "object" && !Array.isArray(overrides) ? overrides : {};
  const errors = [];
  const providerId = String(control.provider ?? env.POSTCARDS_PROVIDER ?? "gemini").trim().toLowerCase();
  const definition = POSTCARD_PROVIDER_CATALOG[providerId] || null;
  if (!definition) errors.push("invalid_provider");

  const envModel = definition ? (String(env.POSTCARDS_MODEL || "").trim() || String(env[definition.modelEnv] || "").trim()) : "";
  const requestedModel = control.model != null ? String(control.model).trim() : (envModel || definition?.defaultModel || "");
  const model = requestedModel;
  const modelDefinition = definition?.models?.[model] || null;
  if (definition && !modelDefinition) errors.push("invalid_model");

  const envResolution = String(env.POSTCARDS_RESOLUTION || "").trim();
  const requestedResolution = control.resolution != null ? control.resolution : (envResolution || modelDefinition?.defaultResolution || POSTCARD_PHASE2_DEFAULT_RESOLUTION);
  const resolution = normalizeResolution(requestedResolution);
  if (modelDefinition && !modelDefinition.resolutions.includes(resolution)) errors.push("unsupported_resolution");

  const fxRaw = readNumber(control.fxUsdJpy ?? env.POSTCARDS_FX_USD_JPY ?? POSTCARD_PHASE2_DEFAULT_FX_USD_JPY);
  if (fxRaw == null || !Number.isFinite(fxRaw) || fxRaw <= 0 || fxRaw > 10000) errors.push("invalid_fx_rate");
  const fxUsdJpy = Number.isFinite(fxRaw) && fxRaw > 0 ? fxRaw : POSTCARD_PHASE2_DEFAULT_FX_USD_JPY;

  const budgetRaw = readNumber(control.totalBudgetJpy ?? env.POSTCARDS_TOTAL_BUDGET_JPY ?? 0);
  if (budgetRaw == null || !Number.isFinite(budgetRaw) || budgetRaw < 0 || budgetRaw > 10_000_000) errors.push("invalid_total_budget");
  const totalBudgetJpy = Number.isFinite(budgetRaw) && budgetRaw >= 0 ? budgetRaw : 0;

  const dailyRaw = readNumber(control.dailyLimit ?? env.POSTCARDS_DAILY_LIMIT ?? null);
  let dailyLimit = null;
  if (dailyRaw != null) {
    if (!Number.isInteger(dailyRaw) || dailyRaw < 1 || dailyRaw > 1000) errors.push("invalid_daily_limit");
    else dailyLimit = dailyRaw;
  }

  const concurrentRaw = readNumber(control.maxConcurrent ?? env.POSTCARDS_MAX_CONCURRENT ?? POSTCARD_PHASE3_DEFAULT_MAX_CONCURRENT);
  let maxConcurrent = POSTCARD_PHASE3_DEFAULT_MAX_CONCURRENT;
  if (!Number.isInteger(concurrentRaw) || concurrentRaw < 1 || concurrentRaw > POSTCARD_PHASE3_MAX_CONCURRENT_LIMIT) {
    errors.push("invalid_max_concurrent");
  } else {
    maxConcurrent = concurrentRaw;
  }

  const apiKey = definition ? pickApiKey(env, definition) : "";
  const baseUrl = definition?.baseUrlEnv
    ? String(control.baseUrl ?? env[definition.baseUrlEnv] ?? "").trim().replace(/\/+$/, "")
    : "";
  const aiEnabled = control.aiEnabled !== false && env.POSTCARDS_AI_ENABLED !== "false";
  const envImageEnabled = env.POSTCARDS_IMAGE_ENABLED === "true";
  const imageEnabled = envImageEnabled && aiEnabled;
  if (definition && !apiKey) errors.push("missing_api_key");
  if (definition && definition.requiresBaseUrl && !baseUrl) errors.push("missing_base_url");
  if (!envImageEnabled) errors.push("image_generation_disabled");
  if (envImageEnabled && !aiEnabled) errors.push("ai_service_disabled");

  const imagePrice = modelDefinition?.priceUsdByResolution?.[resolution] ?? null;
  const estimateUsd = imagePrice == null ? null : roundUsd(imagePrice + (modelDefinition?.inputAllowanceUsd || 0));
  const estimateJpy = estimateUsd == null ? null : roundJpy(estimateUsd * fxUsdJpy);
  const pricingKnown = estimateUsd != null && Number.isFinite(estimateJpy);

  const configuredFallback = control.fallbackModel !== undefined
    ? control.fallbackModel
    : (Object.hasOwn(env, "GEMINI_IMAGE_FALLBACK_MODEL") ? env.GEMINI_IMAGE_FALLBACK_MODEL : null);
  const fallbackModel = providerId === "gemini" && typeof configuredFallback === "string" && configuredFallback.trim()
    ? configuredFallback.trim() : null;

  const uniqueErrors = [...new Set(errors)];
  return {
    providerId,
    provider: definition ? { id: definition.id, label: definition.label, notes: definition.notes } : null,
    model,
    modelInfo: modelDefinition,
    resolution,
    size: modelDefinition?.sizeByResolution?.[resolution] ?? null,
    aspectRatio: modelDefinition?.aspectRatio ?? "4:5",
    referenceImageLimit: modelDefinition?.referenceImageLimit ?? null,
    mode: "4:5",
    dailyLimit,
    maxConcurrent,
    totalBudgetJpy,
    fxUsdJpy,
    estimateUsd,
    estimateJpy,
    pricingKnown,
    aiEnabled,
    imageEnabled,
    credentialsConfigured: Boolean(apiKey),
    configurationValid: Boolean(definition && modelDefinition && modelDefinition.resolutions.includes(resolution) &&
      !uniqueErrors.some((code) => ["invalid_provider", "invalid_model", "unsupported_resolution", "invalid_fx_rate", "invalid_total_budget", "invalid_daily_limit", "invalid_max_concurrent", "missing_base_url"].includes(code))),
    ready: uniqueErrors.length === 0,
    errors: uniqueErrors,
    fallbackModel,
    timeoutMs: Number.isFinite(Number(control.timeoutMs)) && Number(control.timeoutMs) > 0 ? Number(control.timeoutMs) : (definition?.defaultTimeoutMs || 30000),
    baseUrl: baseUrl || null,
    apiKey
  };
}

export function publicPostcardConfig(config) {
  if (!config) return null;
  return {
    provider: config.providerId,
    model: config.model,
    resolution: config.resolution,
    size: config.size,
    aspect_ratio: config.aspectRatio,
    daily_limit: config.dailyLimit,
    max_concurrent_jobs: config.maxConcurrent,
    total_budget_jpy: config.totalBudgetJpy,
    fx_usd_jpy: config.fxUsdJpy,
    estimated_cost_jpy: config.estimateJpy,
    estimated_cost_usd: config.estimateUsd,
    pricing_known: config.pricingKnown,
    ai_enabled: config.aiEnabled,
    image_enabled: config.imageEnabled,
    configured: config.ready
  };
}

export function budgetAvailableJpy(store, config) {
  const spent = Number(store?.budget?.spentJpy || 0);
  return Math.max(0, roundJpy(Number(config?.totalBudgetJpy || 0) - spent));
}

export function canAffordPostcardImage(store, config) {
  if (!config?.pricingKnown || !Number.isFinite(config.estimateJpy)) return false;
  if (!(Number(config.totalBudgetJpy) > 0)) return false;
  return config.estimateJpy <= budgetAvailableJpy(store, config) + 1e-9;
}

export function consumePostcardBudget(store, config, { jobId = null, nowMs = Date.now() } = {}) {
  if (!store.budget || typeof store.budget !== "object") store.budget = { spentJpy: 0, entries: [] };
  if (!Array.isArray(store.budget.entries)) store.budget.entries = [];
  const estimatedJpy = Number(config?.estimateJpy || 0);
  const entry = {
    jobId,
    provider: config?.providerId || null,
    model: config?.model || null,
    resolution: config?.resolution || null,
    estimated_jpy: estimatedJpy,
    estimated_usd: Number(config?.estimateUsd || 0),
    at: new Date(nowMs).toISOString()
  };
  store.budget.spentJpy = roundJpy(Number(store.budget.spentJpy || 0) + estimatedJpy);
  store.budget.entries.push(entry);
  return entry;
}

export function inspectPostcardProviders(env = {}) {
  return POSTCARD_PROVIDER_IDS.map((providerId) => {
    const definition = POSTCARD_PROVIDER_CATALOG[providerId];
    const defaultConfig = resolvePostcardConfig(env, { provider: providerId, model: definition.defaultModel });
    return {
      provider: providerId,
      label: definition.label,
      defaultModel: definition.defaultModel,
      apiKeyEnv: [...definition.apiKeyEnv],
      baseUrlEnv: definition.baseUrlEnv || null,
      defaultTimeoutMs: definition.defaultTimeoutMs,
      notes: definition.notes,
      models: Object.entries(definition.models).map(([modelId, model]) => ({
        id: modelId,
        label: model.label,
        resolutions: [...model.resolutions],
        defaultResolution: model.defaultResolution,
        referenceImageLimit: model.referenceImageLimit,
        sizes: model.sizeByResolution || null,
        priceUsdByResolution: { ...model.priceUsdByResolution },
        inputAllowanceUsd: model.inputAllowanceUsd,
        notes: model.notes
      })),
      configured: {
        imageEnabled: defaultConfig.imageEnabled,
        apiKey: defaultConfig.credentialsConfigured,
        baseUrl: definition.requiresBaseUrl ? Boolean(defaultConfig.baseUrl) : true,
        ready: defaultConfig.ready
      }
    };
  });
}
