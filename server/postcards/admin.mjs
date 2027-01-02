// Phase 3 postcard administration service.
// Reads/writes non-secret runtime config through narrowly scoped Supabase RPCs
// (service_role only) and exposes sanitized overview statistics. API keys and
// base URLs remain Worker Secrets and are never returned here.

import {
  POSTCARD_PROVIDER_CATALOG, POSTCARD_PHASE3_DEFAULT_MAX_CONCURRENT,
  POSTCARD_PHASE2_DEFAULT_FX_USD_JPY, POSTCARD_PHASE3_DEFAULT_PROVIDERS,
  inspectPostcardProviders, publicPostcardConfig, resolvePostcardConfig
} from "./config.mjs";
import { cloudStorageEnabled } from "./persistence.mjs";

const RANGES = new Set(["today", "yesterday", "week", "month", "all"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function serviceSupabase(env) {
  const url = String(env?.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = env?.SUPABASE_SERVICE_ROLE_KEY;
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || typeof key !== "string" || !key) return null;
  const headers = { apikey: key, "Content-Type": "application/json", Accept: "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  return { url, headers };
}

async function rpc(env, name, body, fetchImpl) {
  const supabase = serviceSupabase(env);
  if (!supabase) throw Object.assign(new Error("postcard_admin_unavailable"), { status: 503 });
  let response;
  try {
    response = await fetchImpl(`${supabase.url}/rest/v1/rpc/${name}`, {
      method: "POST", redirect: "manual", headers: supabase.headers, body: JSON.stringify(body || {})
    });
  } catch {
    throw Object.assign(new Error("postcard_admin_unavailable"), { status: 503 });
  }
  if (!response || response.type === "opaqueredirect" || !response.ok) {
    throw Object.assign(new Error("postcard_admin_unavailable"), { status: response?.status === 403 ? 403 : 503 });
  }
  try { return await response.json(); } catch {
    throw Object.assign(new Error("postcard_admin_unavailable"), { status: 503 });
  }
}

function envDefaults(env = {}) {
  const provider = String(env.POSTCARDS_PROVIDER || "gemini").trim().toLowerCase();
  const definition = POSTCARD_PROVIDER_CATALOG[provider] || POSTCARD_PROVIDER_CATALOG.gemini;
  const model = String(env.POSTCARDS_MODEL || env[definition.modelEnv] || definition.defaultModel).trim();
  const modelInfo = definition.models[model] || definition.models[definition.defaultModel];
  return {
    ai_enabled: env.POSTCARDS_AI_ENABLED !== "false",
    provider: definition.id,
    model: modelInfo.id,
    resolution: String(env.POSTCARDS_RESOLUTION || modelInfo.defaultResolution || "1K").trim().toUpperCase(),
    daily_limit: Number.isInteger(Number(env.POSTCARDS_DAILY_LIMIT)) && Number(env.POSTCARDS_DAILY_LIMIT) > 0 ? Number(env.POSTCARDS_DAILY_LIMIT) : 5,
    max_concurrent: Number.isInteger(Number(env.POSTCARDS_MAX_CONCURRENT)) && Number(env.POSTCARDS_MAX_CONCURRENT) > 0 ? Number(env.POSTCARDS_MAX_CONCURRENT) : POSTCARD_PHASE3_DEFAULT_MAX_CONCURRENT,
    total_budget_jpy: Number.isFinite(Number(env.POSTCARDS_TOTAL_BUDGET_JPY)) && Number(env.POSTCARDS_TOTAL_BUDGET_JPY) >= 0 ? Number(env.POSTCARDS_TOTAL_BUDGET_JPY) : 0,
    fx_usd_jpy: Number.isFinite(Number(env.POSTCARDS_FX_USD_JPY)) && Number(env.POSTCARDS_FX_USD_JPY) > 0 ? Number(env.POSTCARDS_FX_USD_JPY) : POSTCARD_PHASE2_DEFAULT_FX_USD_JPY
  };
}

export function enabledAdminProviders(env = {}) {
  if (env.POSTCARDS_ENABLE_CANDIDATE_PROVIDERS === "true") return Object.keys(POSTCARD_PROVIDER_CATALOG);
  return [...POSTCARD_PHASE3_DEFAULT_PROVIDERS];
}

export function normalizeAdminConfig(input, { env = {}, current = {} } = {}) {
  const base = { ...envDefaults(env), ...(current && typeof current === "object" ? current : {}) };
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : null;
  if (!source) return { valid: false, errors: ["invalid_config"] };
  const errors = [];
  const allowedProviders = enabledAdminProviders(env);
  const value = { ...base };

  if (Object.hasOwn(source, "ai_enabled")) {
    if (typeof source.ai_enabled !== "boolean") errors.push("invalid_ai_enabled");
    else value.ai_enabled = source.ai_enabled;
  }
  if (Object.hasOwn(source, "provider")) {
    const provider = String(source.provider || "").trim().toLowerCase();
    if (!POSTCARD_PROVIDER_CATALOG[provider]) errors.push("invalid_provider");
    else if (!allowedProviders.includes(provider)) errors.push("provider_not_enabled");
    else value.provider = provider;
  }
  const definition = POSTCARD_PROVIDER_CATALOG[value.provider] || null;
  if (Object.hasOwn(source, "model") || source.provider != null) {
    const requested = String(source.model != null ? source.model : (source.provider != null ? definition?.defaultModel || "" : value.model)).trim();
    if (!definition || !definition.models[requested]) errors.push("invalid_model");
    else value.model = requested;
  }
  const modelInfo = definition?.models?.[value.model] || null;
  if (Object.hasOwn(source, "resolution") || source.model != null || source.provider != null) {
    const requested = String(source.resolution != null ? source.resolution : modelInfo?.defaultResolution || "1K").trim().toUpperCase();
    if (!modelInfo || !modelInfo.resolutions.includes(requested)) errors.push("unsupported_resolution");
    else value.resolution = requested;
  }
  if (Object.hasOwn(source, "daily_limit")) {
    const n = Number(source.daily_limit);
    if (!Number.isInteger(n) || n < 1 || n > 1000) errors.push("invalid_daily_limit");
    else value.daily_limit = n;
  }
  if (Object.hasOwn(source, "max_concurrent")) {
    const n = Number(source.max_concurrent);
    if (!Number.isInteger(n) || n < 1 || n > 10) errors.push("invalid_max_concurrent");
    else value.max_concurrent = n;
  }
  if (Object.hasOwn(source, "total_budget_jpy")) {
    const n = Number(source.total_budget_jpy);
    if (!Number.isFinite(n) || n < 0 || n > 10_000_000) errors.push("invalid_total_budget_jpy");
    else value.total_budget_jpy = Math.round(n * 100) / 100;
  }
  if (Object.hasOwn(source, "fx_usd_jpy")) {
    const n = Number(source.fx_usd_jpy);
    if (!Number.isFinite(n) || n <= 0 || n > 10_000) errors.push("invalid_fx_usd_jpy");
    else value.fx_usd_jpy = n;
  }
  if (errors.length) return { valid: false, errors: [...new Set(errors)] };
  return { valid: true, value, allowedProviders };
}

function mapConfig(input) {
  return {
    ai_enabled: input.ai_enabled !== false,
    provider: input.provider || "gemini",
    model: input.model || "gemini-nano-banana-2.1",
    resolution: String(input.resolution || "1K").toUpperCase(),
    daily_limit: Number.isInteger(input.daily_limit) ? input.daily_limit : 5,
    max_concurrent: Number.isInteger(input.max_concurrent) ? input.max_concurrent : POSTCARD_PHASE3_DEFAULT_MAX_CONCURRENT,
    total_budget_jpy: Number.isFinite(Number(input.total_budget_jpy)) ? Number(input.total_budget_jpy) : 0,
    fx_usd_jpy: Number.isFinite(Number(input.fx_usd_jpy)) ? Number(input.fx_usd_jpy) : POSTCARD_PHASE2_DEFAULT_FX_USD_JPY
  };
}

export function createPostcardAdminService({ env = {}, fetchImpl = fetch, now = () => Date.now() } = {}) {
  const persistenceConfigured = cloudStorageEnabled(env) && Boolean(serviceSupabase(env));

  async function readStoredConfig() {
    if (!cloudStorageEnabled(env)) return { config: {}, updated_at: null, updated_by: null, persisted: false };
    const data = await rpc(env, "fp_postcard_admin_get_config", {}, fetchImpl);
    return { config: data?.config || {}, updated_at: data?.updated_at || null, updated_by: data?.updated_by || null, persisted: true };
  }

  function effective(overrides) {
    const control = {
      aiEnabled: overrides.ai_enabled !== false,
      provider: overrides.provider,
      model: overrides.model,
      resolution: overrides.resolution,
      dailyLimit: overrides.daily_limit,
      maxConcurrent: overrides.max_concurrent,
      totalBudgetJpy: overrides.total_budget_jpy,
      fxUsdJpy: overrides.fx_usd_jpy
    };
    const resolved = resolvePostcardConfig(env, control);
    return {
      public: publicPostcardConfig(resolved),
      ready: resolved.ready,
      errors: [...resolved.errors],
      credentials_configured: resolved.credentialsConfigured,
      ai_enabled: resolved.aiEnabled,
      image_enabled: resolved.imageEnabled,
      pricing_known: resolved.pricingKnown,
      estimate_jpy: resolved.estimateJpy,
      estimate_usd: resolved.estimateUsd
    };
  }

  async function getOverview({ range = "month" } = {}) {
    const safeRange = RANGES.has(range) ? range : "month";
    let stored = { config: {}, updated_at: null, updated_by: null, persisted: persistenceConfigured };
    let storeError = null;
    if (persistenceConfigured) {
      try { stored = await readStoredConfig(); } catch (error) { storeError = error.message || "postcard_admin_unavailable"; }
    }
    const defaults = envDefaults(env);
    const current = mapConfig({ ...defaults, ...(stored.config || {}) });
    const catalog = inspectPostcardProviders(env).map((item) => ({
      ...item,
      admin_enabled: enabledAdminProviders(env).includes(item.provider)
    }));
    let stats = { available: false, error: persistenceConfigured ? (storeError || "postcard_store_unavailable") : "cloud_storage_disabled" };
    if (persistenceConfigured && !storeError) {
      try {
        const data = await rpc(env, "fp_postcard_admin_stats", {
          p_range: safeRange, p_default_daily_limit: current.daily_limit,
          p_default_max_concurrent: current.max_concurrent
        }, fetchImpl);
        stats = { available: true, range: safeRange, ...(data || {}) };
      } catch (error) {
        stats = { available: false, error: error.message || "postcard_store_unavailable" };
      }
    }
    return {
      available: persistenceConfigured && !storeError,
      persistence_configured: persistenceConfigured,
      persistence_error: storeError,
      updated_at: stored.updated_at,
      updated_by: stored.updated_by,
      checked_at: new Date(now()).toISOString(),
      defaults,
      config: current,
      effective: effective(current),
      providers: catalog,
      enabled_providers: enabledAdminProviders(env),
      candidate_providers_enabled: env.POSTCARDS_ENABLE_CANDIDATE_PROVIDERS === "true",
      protected_test_mode: env.POSTCARDS_PROTECTED_TEST_ENABLED === "true",
      photo_consent_required: env.POSTCARDS_REQUIRE_PHOTO_CONSENT === "true",
      stats
    };
  }

  async function updateConfig(input, actor = "administrator") {
    if (!cloudStorageEnabled(env) || !persistenceConfigured) {
      throw Object.assign(new Error("postcard_store_unavailable"), { status: 503 });
    }
    let stored;
    try { stored = await readStoredConfig(); } catch { stored = { config: {} }; }
    const normalized = normalizeAdminConfig(input, { env, current: stored.config || {} });
    if (!normalized.valid) return { ok: false, errors: normalized.errors, status: 422 };
    const data = await rpc(env, "fp_postcard_admin_set_config", {
      p_config: normalized.value, p_actor: String(actor || "administrator").slice(0, 120)
    }, fetchImpl);
    const config = mapConfig({ ...envDefaults(env), ...(data?.config || normalized.value) });
    return { ok: true, config, updated_at: data?.updated_at || new Date(now()).toISOString(), updated_by: data?.updated_by || actor,
      effective: effective(config) };
  }

  async function setUserLimit(input, actor = "administrator") {
    if (!cloudStorageEnabled(env) || !persistenceConfigured) {
      throw Object.assign(new Error("postcard_store_unavailable"), { status: 503 });
    }
    const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
    if (typeof source.user_id !== "string" || !UUID.test(source.user_id)) {
      return { ok: false, errors: ["invalid_user_id"], status: 400 };
    }
    let dailyLimit = null, maxConcurrent = null;
    if (source.daily_limit !== null && source.daily_limit !== undefined && source.daily_limit !== "") {
      const n = Number(source.daily_limit);
      if (!Number.isInteger(n) || n < 1 || n > 1000) return { ok: false, errors: ["invalid_daily_limit"], status: 400 };
      dailyLimit = n;
    }
    if (source.max_concurrent !== null && source.max_concurrent !== undefined && source.max_concurrent !== "") {
      const n = Number(source.max_concurrent);
      if (!Number.isInteger(n) || n < 1 || n > 10) return { ok: false, errors: ["invalid_max_concurrent"], status: 400 };
      maxConcurrent = n;
    }
    const data = await rpc(env, "fp_postcard_admin_set_user_limit", {
      p_user_id: source.user_id, p_daily_limit: dailyLimit, p_max_concurrent: maxConcurrent,
      p_actor: String(actor || "administrator").slice(0, 120)
    }, fetchImpl);
    return { ok: true, limit: data?.limit || { user_id: source.user_id, daily_limit: dailyLimit, max_concurrent: maxConcurrent } };
  }

  return { available: persistenceConfigured, getOverview, updateConfig, setUserLimit, normalizeAdminConfig, envDefaults };
}

export function emptyPostcardAdminOverview(env = {}, now = () => Date.now()) {
  const defaults = envDefaults(env);
  const current = mapConfig(defaults);
  return {
    available: false, persistence_configured: false, persistence_error: "cloud_storage_disabled",
    updated_at: null, updated_by: null, checked_at: new Date(now()).toISOString(),
    defaults, config: current, effective: { public: publicPostcardConfig(resolvePostcardConfig(env, {
      aiEnabled: current.ai_enabled, provider: current.provider, model: current.model, resolution: current.resolution,
      dailyLimit: current.daily_limit, maxConcurrent: current.max_concurrent,
      totalBudgetJpy: current.total_budget_jpy, fxUsdJpy: current.fx_usd_jpy
    })), ready: false, errors: ["cloud_storage_disabled"], credentials_configured: false },
    providers: inspectPostcardProviders(env).map((item) => ({ ...item, admin_enabled: enabledAdminProviders(env).includes(item.provider) })),
    enabled_providers: enabledAdminProviders(env), candidate_providers_enabled: env.POSTCARDS_ENABLE_CANDIDATE_PROVIDERS === "true",
    protected_test_mode: env.POSTCARDS_PROTECTED_TEST_ENABLED === "true",
    photo_consent_required: env.POSTCARDS_REQUIRE_PHOTO_CONSENT === "true",
    stats: { available: false, error: "cloud_storage_disabled" }
  };
}
