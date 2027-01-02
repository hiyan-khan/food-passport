// Culipassia Food Travel Postcards V1.0 – Pages Worker BFF.
// Endpoints (same-origin, authenticated account session unless configured):
//   POST /api/v1/postcards/generate
//   GET  /api/v1/postcards/:job_id
//   GET  /api/v1/postcards/:job_id/image
//   POST /api/v1/postcards/:job_id/regenerate
//   GET  /api/v1/postcards
// Jobs are kept in worker memory for this V1 preview implementation. No
// database migration or paid image API is enabled without explicit env config.

import { handleAccount } from "./account.mjs";
import {
  BRAND_OVERLAY_ASSET, POSTCARD_MAX_IMAGES, POSTCARD_PROVIDER_DEFAULT_MODEL,
  POSTCARD_PROVIDER_FALLBACK_MODEL, POSTCARD_MODES, DEFAULT_BRAND_OVERLAY,
  buildPostcardImagePrompt, validateGenerateRequest, styleById, normalizeStyleId,
  estimatePostcardLayout, hasUserText
} from "../app/postcards/contract.mjs";
import { renderPostcardSvg, backgroundVariantFor } from "../app/postcards/render.mjs";
import {
  PostcardError, PostcardProviderError, parseReferenceImage, resolveReferenceImages,
  pickLargestInlineImage, sanitizeRetryPrompt
} from "./postcards/core.mjs";
import {
  POSTCARD_PROVIDER_CATALOG, POSTCARD_PROVIDER_IDS, resolvePostcardConfig, publicPostcardConfig,
  budgetAvailableJpy, canAffordPostcardImage, consumePostcardBudget
} from "./postcards/config.mjs";
import {
  generateGeminiPostcardImage, generateQwenPostcardImage, generateWanPostcardImage,
  generatePostcardImage, getPostcardProvider, POSTCARD_PROVIDER_ADAPTERS
} from "./postcards/providers/index.mjs";

export {
  PostcardError, PostcardProviderError, parseReferenceImage, resolveReferenceImages,
  pickLargestInlineImage, sanitizeRetryPrompt, generateGeminiPostcardImage,
  generateQwenPostcardImage, generateWanPostcardImage, generatePostcardImage,
  getPostcardProvider, POSTCARD_PROVIDER_ADAPTERS, resolvePostcardConfig,
  publicPostcardConfig, POSTCARD_PROVIDER_CATALOG, POSTCARD_PROVIDER_IDS
};

export const POSTCARD_JOB_TTL_MS = 24 * 60 * 60 * 1000;
export const POSTCARD_DEFAULT_DAILY_LIMIT = 5;

const defaultStore = { jobs: new Map(), quota: new Map(), budget: { spentJpy: 0, entries: [] } };
export function createPostcardStore() {
  return { jobs: new Map(), quota: new Map(), budget: { spentJpy: 0, entries: [] } };
}

function noStoreHeaders(extra = {}) {
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    Vary: "Cookie, Authorization",
    ...extra
  };
}
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: noStoreHeaders(headers) });
}
function errorResponse(error, status = 400) {
  return json({ error: typeof error === "string" ? error : error.code }, status);
}

function quotaKey(userId, nowMs) {
  return `${userId}:${new Date(nowMs).toISOString().slice(0, 10)}`;
}
function quotaLimit(env, explicit, config = null) {
  if (Number.isInteger(explicit) && explicit > 0) return explicit;
  if (Number.isInteger(config?.dailyLimit) && config.dailyLimit > 0) return config.dailyLimit;
  const parsed = Number(env?.POSTCARDS_DAILY_LIMIT);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : POSTCARD_DEFAULT_DAILY_LIMIT;
}
function consumeQuota(store, userId, limit, nowMs) {
  const key = quotaKey(userId, nowMs);
  const current = Number(store.quota.get(key) || 0);
  if (current >= limit) throw new PostcardError("daily_limit_reached", 429);
  store.quota.set(key, current + 1);
  return { used: current + 1, remaining: Math.max(0, limit - current - 1) };
}
function cleanup(store, nowMs) {
  for (const [id, job] of store.jobs) {
    if (nowMs - Date.parse(job.createdAt) > POSTCARD_JOB_TTL_MS) store.jobs.delete(id);
  }
  const today = new Date(nowMs).toISOString().slice(0, 10);
  for (const key of store.quota.keys()) if (!key.endsWith(`:${today}`)) store.quota.delete(key);
}

async function defaultAuthenticate(request, env, fetcher = fetch) {
  const sessionUrl = new URL("/api/account/session", request.url);
  const sessionRequest = new Request(sessionUrl, { method: "GET", headers: request.headers });
  const response = await handleAccount(sessionRequest, env, "session", fetcher);
  if (!response.ok) return null;
  const data = await response.json().catch(() => null);
  if (!data?.authenticated || !data.id) return null;
  if (data.registration && data.registration !== "complete") return null;
  if (data.passwordRequired) return null;
  return { id: data.id, email: data.email || "", uid: data.uid || null };
}

const brandCache = new WeakMap();
async function loadBrandSvg(request, env, options) {
  if (typeof options.brandSvg === "string") return options.brandSvg;
  if (env && typeof env === "object" && brandCache.has(env)) return brandCache.get(env);
  const url = new URL(`/${BRAND_OVERLAY_ASSET}`, request.url);
  let response = null;
  try { response = await env?.ASSETS?.fetch?.(new Request(url)); } catch { /* fallback below */ }
  if (!response?.ok) throw new PostcardError("brand_asset_unavailable", 503);
  const svg = await response.text();
  if (env && typeof env === "object") brandCache.set(env, svg);
  return svg;
}

function publicJob(job) {
  const base = {
    job_id: job.id, status: job.status, checkin_id: job.input.checkin_id,
    style_id: job.input.style_id, mode: job.mode,
    created_at: job.createdAt, updated_at: job.updatedAt, attempts: job.attempts,
    result: job.result || null
  };
  if (job.provider) base.provider = job.provider;
  if (job.model) base.model = job.model;
  if (job.resolution) base.resolution = job.resolution;
  if (Number.isFinite(job.costEstimateJpy)) base.cost_estimate_jpy = job.costEstimateJpy;
  if (job.status === "FAILED") base.error = job.error || "generation_failed";
  if (job.degraded) base.degraded = true;
  if (job.fallbackReason) base.fallback_reason = job.fallbackReason;
  return base;
}

function providerErrorCode(error) {
  if (error instanceof PostcardError) return error.code;
  return "generation_failed";
}

function createJobRecord(input, nowMs, id, runtimeConfig = null) {
  return {
    id, input, mode: input.mode, status: "PENDING",
    provider: runtimeConfig?.providerId || null,
    model: runtimeConfig?.model || null,
    resolution: runtimeConfig?.resolution || null,
    costEstimateJpy: Number.isFinite(runtimeConfig?.estimateJpy) ? runtimeConfig.estimateJpy : null,
    runtimeConfig,
    createdAt: new Date(nowMs).toISOString(), updatedAt: new Date(nowMs).toISOString(),
    attempts: 0, result: null, svg: "", error: null, degraded: false, fallbackReason: null
  };
}

export function createPostcardHandler({
  env = {}, fetchImpl = fetch, authenticate, generateImage, brandSvg,
  store = defaultStore, now = () => Date.now(), randomUUID = () => crypto.randomUUID(),
  dailyLimit, sleep, timeoutMs = null, config: configOverrides = null
} = {}) {
  const hasInjectedGenerator = typeof generateImage === "function";
  const resolveRequestConfig = async () => {
    const override = typeof configOverrides === "function" ? await configOverrides() : configOverrides;
    return resolvePostcardConfig(env, override);
  };
  const generate = generateImage || (async (args) => {
    const runtime = args.config || await resolveRequestConfig();
    return generatePostcardImage({
      env, fetchImpl, sleep, input: args.input, textRatio: args.textRatio,
      config: runtime, timeoutMs: timeoutMs ?? runtime.timeoutMs
    });
  });
  async function readJson(request, maxBytes = 16 * 1024 * 1024) {
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > maxBytes) throw new PostcardError("payload_too_large", 413);
    const text = await request.text();
    if (text.length > maxBytes) throw new PostcardError("payload_too_large", 413);
    try {
      const value = JSON.parse(text || "{}");
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not object");
      return value;
    } catch { throw new PostcardError("invalid_json", 400); }
  }
  async function processJob(job) {
    job.status = "PROCESSING";
    job.updatedAt = new Date(now()).toISOString();
    job.attempts += 1;
    try {
      const input = job.input;
      const layout = estimatePostcardLayout(input.user_text_raw);
      let mode = input.mode;
      let baseImageUrl = "";
      let degraded = false, fallbackReason = null;
      if (mode === POSTCARD_MODES.IMAGE_ONLY || mode === POSTCARD_MODES.IMAGE_AND_TEXT) {
        try {
          const image = await generate({ input, textRatio: layout.textRatio, layout, config: job.runtimeConfig });
          if (!image?.dataUrl) throw new PostcardProviderError("provider_no_image", 422, "", { category: "no_image" });
          baseImageUrl = image.dataUrl;
          job.providerModel = image.model || null;
        } catch (error) {
          const code = providerErrorCode(error);
          if (mode === POSTCARD_MODES.IMAGE_AND_TEXT && hasUserText(input.user_text_raw) &&
              ["provider_no_image", "provider_safety_blocked"].includes(code)) {
            mode = POSTCARD_MODES.TEXT_ONLY;
            degraded = true;
            fallbackReason = code;
          } else {
            throw error;
          }
        }
      }
      const brand = await loadBrandSvg(job.request, env, { brandSvg });
      const rendered = renderPostcardSvg({
        styleId: input.style_id, mode, userTextRaw: input.user_text_raw,
        baseImageUrl, brandSvg: brand,
        brandPosition: input.brand_overlay?.position || DEFAULT_BRAND_OVERLAY.position,
        locale: input.locale || "zh-CN",
        backgroundVariant: backgroundVariantFor(input.style_id, job.id),
        seedText: job.id
      });
      job.mode = mode;
      job.degraded = degraded;
      job.fallbackReason = fallbackReason;
      job.svg = rendered.svg;
      job.result = {
        job_id: job.id, status: "SUCCEEDED", mode, style_id: input.style_id,
        image_url: `/api/v1/postcards/${job.id}/image`,
        image_format: "svg", download_format: "png",
        width: rendered.width, height: rendered.height,
        text_ratio: rendered.textRatio, illust_ratio: rendered.illustRatio,
        line_count: rendered.lineCount, brand_overlay: rendered.brandOverlay,
        degraded, ...(fallbackReason ? { fallback_reason: fallbackReason } : {}),
        ...(job.provider ? { provider: job.provider } : {}),
        ...(job.resolution ? { resolution: job.resolution } : {}),
        ...(job.providerModel ? { provider_model: job.providerModel } : {})
      };
      job.status = "SUCCEEDED";
      job.error = null;
    } catch (error) {
      job.status = "FAILED";
      job.error = providerErrorCode(error);
      job.result = { job_id: job.id, status: "FAILED", error: job.error };
    }
    job.updatedAt = new Date(now()).toISOString();
    return job;
  }
  async function createAndMaybeStart(request, ctx, input, user, { regeneratedFrom = null } = {}) {
    const nowMs = now();
    cleanup(store, nowMs);
    const runtimeConfig = await resolveRequestConfig();
    const needsImage = input.mode === POSTCARD_MODES.IMAGE_ONLY || input.mode === POSTCARD_MODES.IMAGE_AND_TEXT;
    // Budgets only gate paid image providers; TEXT_ONLY remains free. When the
    // provider is not configured at all, the provider path still returns the
    // existing provider_unavailable failure (422 job failure).
    if (needsImage && !hasInjectedGenerator && runtimeConfig.ready && !canAffordPostcardImage(store, runtimeConfig)) {
      throw new PostcardError("budget_exhausted", 402);
    }
    const limit = quotaLimit(env, dailyLimit, runtimeConfig);
    const quota = consumeQuota(store, user.id, limit, nowMs);
    const id = `pc_${String(randomUUID()).replace(/-/g, "").slice(-20)}`;
    const job = createJobRecord(input, nowMs, id, runtimeConfig);
    job.request = request;
    job.userId = user.id;
    job.regeneratedFrom = regeneratedFrom;
    job.quota = quota;
    store.jobs.set(id, job);
    if (needsImage && !hasInjectedGenerator && runtimeConfig.ready && runtimeConfig.pricingKnown) {
      consumePostcardBudget(store, runtimeConfig, { jobId: id, nowMs });
    }
    if (ctx && typeof ctx.waitUntil === "function") {
      const pendingBody = publicJob(job);
      ctx.waitUntil(processJob(job));
      return { job, status: 202, body: pendingBody };
    }
    await processJob(job);
    return { job, status: job.status === "SUCCEEDED" ? 200 : 422, body: publicJob(job) };
  }

  return async function handle(request, ctx = null) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (!path.startsWith("/api/v1/postcards")) return json({ error: "not_found" }, 404);
    if (env?.POSTCARDS_ENABLED === "false") return json({ error: "postcards_unavailable" }, 503);
    const matchImage = path.match(/^\/api\/v1\/postcards\/([a-z0-9_]+)\/image$/i);
    const matchRegenerate = path.match(/^\/api\/v1\/postcards\/([a-z0-9_]+)\/regenerate$/i);
    const matchJob = path.match(/^\/api\/v1\/postcards\/([a-z0-9_]+)$/i);
    if (path === "/api/v1/postcards/generate") {
      if (request.method !== "POST") return json({ error: "invalid_action" }, 405);
    } else if ((matchImage || matchJob) && request.method === "GET") {
      // read endpoints allowed
    } else if (matchRegenerate && request.method === "POST") {
      // regenerate allowed
    } else if (path === "/api/v1/postcards" && request.method === "GET") {
      // list allowed
    } else if (matchImage || matchRegenerate || matchJob || path === "/api/v1/postcards") {
      return json({ error: "invalid_action" }, 405);
    } else {
      return json({ error: "not_found" }, 404);
    }
    if (request.method !== "GET") {
      const origin = request.headers.get("Origin");
      if (origin !== url.origin) return json({ error: "invalid_origin" }, 403);
      if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) {
        return json({ error: "invalid_content_type" }, 415);
      }
    }
    let user = null;
    try {
      user = authenticate ? await authenticate(request, env) : await defaultAuthenticate(request, env, fetchImpl);
    } catch { user = null; }
    if (!user?.id) return json({ error: "authentication_required" }, 401);
    try {
      if (path === "/api/v1/postcards") {
        cleanup(store, now());
        const runtimeConfig = await resolveRequestConfig();
        const jobs = [...store.jobs.values()].filter((job) => job.userId === user.id)
          .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
          .map(publicJob);
        return json({ jobs, daily_limit: quotaLimit(env, dailyLimit, runtimeConfig),
          used_today: Number(store.quota.get(quotaKey(user.id, now())) || 0),
          config: publicPostcardConfig(runtimeConfig),
          total_budget_jpy: runtimeConfig.totalBudgetJpy,
          budget_spent_jpy: Number(store.budget?.spentJpy || 0),
          budget_remaining_jpy: budgetAvailableJpy(store, runtimeConfig),
          estimated_cost_jpy: runtimeConfig.estimateJpy });
      }
      if (path === "/api/v1/postcards/generate") {
        const body = await readJson(request);
        const validation = validateGenerateRequest(body);
        if (!validation.valid) return json({ error: validation.error }, 400);
        const { job, status, body: responseBody } = await createAndMaybeStart(request, ctx, validation.value, user);
        const response = json(responseBody, status);
        response.headers.set("X-Postcards-Quota-Remaining", String(job.quota.remaining));
        return response;
      }
      if (matchJob) {
        cleanup(store, now());
        const job = store.jobs.get(matchJob[1].toLowerCase());
        if (!job || job.userId !== user.id) return json({ error: "not_found" }, 404);
        return json(publicJob(job), 200);
      }
      if (matchImage) {
        cleanup(store, now());
        const job = store.jobs.get(matchImage[1].toLowerCase());
        if (!job || job.userId !== user.id) return json({ error: "not_found" }, 404);
        if (job.status !== "SUCCEEDED" || !job.svg) return json({ error: "image_not_ready" }, 409);
        return new Response(job.svg, { status: 200, headers: noStoreHeaders({
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Content-Disposition": `inline; filename="culipassia-postcard-${job.id}.svg"`,
          "Cross-Origin-Resource-Policy": "same-origin"
        }) });
      }
      if (matchRegenerate) {
        cleanup(store, now());
        const original = store.jobs.get(matchRegenerate[1].toLowerCase());
        if (!original || original.userId !== user.id) return json({ error: "not_found" }, 404);
        if (original.status !== "SUCCEEDED") return json({ error: "job_not_ready" }, 409);
        const overrides = await readJson(request);
        const merged = {
          ...original.input,
          ...(overrides && typeof overrides === "object" && !Array.isArray(overrides) ? overrides : {}),
          checkin_id: original.input.checkin_id
        };
        const validation = validateGenerateRequest(merged);
        if (!validation.valid) return json({ error: validation.error }, 400);
        const { job, status, body: responseBody } = await createAndMaybeStart(request, ctx, validation.value, user, { regeneratedFrom: original.id });
        const response = json({ ...responseBody, regenerated_from: original.id }, status);
        response.headers.set("X-Postcards-Quota-Remaining", String(job.quota.remaining));
        return response;
      }
      return json({ error: "not_found" }, 404);
    } catch (error) {
      if (error instanceof PostcardError) return errorResponse(error, error.status);
      return json({ error: "postcard_request_failed" }, 500);
    }
  };
}

export async function handlePostcards(request, env, ctx = null, options = {}) {
  return createPostcardHandler({ env, ...options })(request, ctx);
}

export function sanitizePostcardPublicJob(job) {
  return publicJob(job);
}
