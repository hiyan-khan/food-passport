// Culipassia Food Travel Postcards V1.0/Phase 3 – Pages Worker BFF.
// Endpoints (same-origin, authenticated account session):
//   POST   /api/v1/postcards/generate
//   GET    /api/v1/postcards?checkin_id=&limit=
//   GET    /api/v1/postcards/favorites
//   GET    /api/v1/postcards/:job_id
//   GET    /api/v1/postcards/:job_id/image
//   POST   /api/v1/postcards/:job_id/regenerate
//   POST   /api/v1/postcards/:job_id/favorite
//   DELETE /api/v1/postcards/:job_id
//
// In-memory jobs remain the default for local/Demo/unit tests. Production and
// protected test environments opt into durable Supabase persistence +
// private object storage with POSTCARDS_CLOUD_STORAGE_ENABLED=true after the
// Phase 3 migration has been approved and applied.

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
  POSTCARD_PROVIDER_CATALOG, POSTCARD_PROVIDER_IDS, POSTCARD_PHASE3_STALE_JOB_MS,
  resolvePostcardConfig, publicPostcardConfig
} from "./postcards/config.mjs";
import {
  generateGeminiPostcardImage, generateQwenPostcardImage, generateWanPostcardImage,
  generatePostcardImage, getPostcardProvider, POSTCARD_PROVIDER_ADAPTERS
} from "./postcards/providers/index.mjs";
import {
  createMemoryPostcardRepository, createMemoryObjectStore, createPostcardServices,
  cloudStorageEnabled, sanitizePostcardJobInput
} from "./postcards/persistence.mjs";

export {
  PostcardError, PostcardProviderError, parseReferenceImage, resolveReferenceImages,
  pickLargestInlineImage, sanitizeRetryPrompt, generateGeminiPostcardImage,
  generateQwenPostcardImage, generateWanPostcardImage, generatePostcardImage,
  getPostcardProvider, POSTCARD_PROVIDER_ADAPTERS, resolvePostcardConfig,
  publicPostcardConfig, POSTCARD_PROVIDER_CATALOG, POSTCARD_PROVIDER_IDS
};
export { createMemoryPostcardRepository, createMemoryObjectStore, sanitizePostcardJobInput };

export const POSTCARD_JOB_TTL_MS = 24 * 60 * 60 * 1000;
export const POSTCARD_DEFAULT_DAILY_LIMIT = 5;
export const POSTCARD_DEFAULT_MAX_CONCURRENT = 1;

const defaultStore = { jobs: new Map(), quota: new Map(), budget: { spentJpy: 0, entries: [] }, favorites: new Map() };
export function createPostcardStore() {
  return { jobs: new Map(), quota: new Map(), budget: { spentJpy: 0, entries: [] }, favorites: new Map() };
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
function maxConcurrentLimit(env, explicit, config = null) {
  if (Number.isInteger(explicit) && explicit > 0) return explicit;
  if (Number.isInteger(config?.maxConcurrent) && config.maxConcurrent > 0) return config.maxConcurrent;
  const parsed = Number(env?.POSTCARDS_MAX_CONCURRENT);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : POSTCARD_DEFAULT_MAX_CONCURRENT;
}
function cleanup(store, nowMs) {
  for (const [id, job] of store.jobs) {
    if (nowMs - Date.parse(job.createdAt) > POSTCARD_JOB_TTL_MS && !["PENDING", "PROCESSING"].includes(job.status)) store.jobs.delete(id);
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

function listOf(value) {
  return String(value || "").split(",").map((item) => item.trim().toLowerCase()).filter(Boolean);
}
function isBlockedHost(request, env) {
  let hostname = "";
  try { hostname = new URL(request.url).hostname.toLowerCase(); } catch { return true; }
  const blocked = ["food-passport-demo-preview.pages.dev", ...listOf(env?.POSTCARDS_BLOCKED_HOSTS)];
  return blocked.some((entry) => hostname === entry || hostname.endsWith(`.${entry}`));
}
function assertProtectedImageAccess(request, env, user) {
  if (env?.POSTCARDS_PROTECTED_TEST_ENABLED !== "true") return;
  const url = new URL(request.url);
  const allowedHosts = listOf(env.POSTCARDS_ALLOWED_HOSTS);
  if (!allowedHosts.length || !allowedHosts.includes(url.host.toLowerCase())) {
    throw new PostcardError("image_generation_restricted", 403);
  }
  const allowedEmails = listOf(env.POSTCARDS_TEST_ALLOWED_EMAILS);
  const allowedUids = String(env.POSTCARDS_TEST_ALLOWED_UIDS || "").split(",").map((item) => item.trim()).filter(Boolean);
  if (!allowedEmails.length && !allowedUids.length) {
    // Fail closed: a protected test environment must explicitly name its testers.
    throw new PostcardError("image_generation_restricted", 503);
  }
  const emailOk = Boolean(user?.email && allowedEmails.includes(String(user.email).toLowerCase()));
  const uidOk = Boolean(user?.uid != null && allowedUids.includes(String(user.uid)));
  if (!emailOk && !uidOk) throw new PostcardError("image_generation_restricted", 403);
}
function requiresPhotoConsent(env) {
  return env?.POSTCARDS_REQUIRE_PHOTO_CONSENT === "true";
}
function assertPhotoConsent(env, input) {
  if (!requiresPhotoConsent(env)) return;
  if (Array.isArray(input.images) && input.images.length > 0 && input.photo_processing_consent !== true) {
    throw new PostcardError("photo_consent_required", 400);
  }
}

function publicJob(job) {
  const base = {
    job_id: job.id, status: job.status, checkin_id: job.input?.checkin_id,
    style_id: job.input?.style_id, mode: job.mode,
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
  if (job.providerModel) base.provider_model = job.providerModel;
  if (job.durationMs != null) base.duration_ms = job.durationMs;
  if (job.startedAt) base.started_at = job.startedAt;
  if (job.completedAt) base.completed_at = job.completedAt;
  return base;
}

function providerErrorCode(error) {
  if (error instanceof PostcardError) return error.code;
  return "generation_failed";
}

function createJobRecord(input, nowMs, id, runtimeConfig = null, options = {}) {
  const billable = input.mode === POSTCARD_MODES.IMAGE_ONLY || input.mode === POSTCARD_MODES.IMAGE_AND_TEXT;
  return {
    id, input, userId: options.userId || null, mode: input.mode, status: "PENDING",
    provider: runtimeConfig?.providerId || null,
    model: runtimeConfig?.model || null,
    resolution: runtimeConfig?.resolution || null,
    costEstimateJpy: billable && Number.isFinite(runtimeConfig?.estimateJpy) ? runtimeConfig.estimateJpy : 0,
    costEstimateUsd: billable && Number.isFinite(runtimeConfig?.estimateUsd) ? runtimeConfig.estimateUsd : 0,
    runtimeConfig,
    clientRequestId: input.client_request_id || null,
    consentVersion: input.consent_version || null,
    createdAt: new Date(nowMs).toISOString(), updatedAt: new Date(nowMs).toISOString(),
    attempts: 0, result: null, svg: "", svgObjectKey: null, rawObjectKey: null,
    error: null, degraded: false, fallbackReason: null, usage: null,
    startedAt: null, completedAt: null, durationMs: null, deletedAt: null
  };
}

export function createPostcardHandler({
  env = {}, fetchImpl = fetch, authenticate, generateImage, brandSvg,
  store = defaultStore, repository = null, objectStore = null,
  now = () => Date.now(), randomUUID = () => crypto.randomUUID(),
  dailyLimit, maxConcurrentJobs, sleep, timeoutMs = null, config: configOverrides = null,
  configOverrides: configOverridesAlias = null, staleJobMs = null
} = {}) {
  const configuredOverride = configOverridesAlias ?? configOverrides;
  const hasInjectedGenerator = typeof generateImage === "function";
  const repo = repository || createMemoryPostcardRepository(store, { now, staleMs: staleJobMs || POSTCARD_PHASE3_STALE_JOB_MS });
  const objects = objectStore || (repo.supportsCloud ? null : createMemoryObjectStore());
  const staleMs = Number(staleJobMs ?? env.POSTCARDS_JOB_STALE_MS) > 0
    ? Number(staleJobMs ?? env.POSTCARDS_JOB_STALE_MS) : POSTCARD_PHASE3_STALE_JOB_MS;
  if (repo.supportsCloud && !objects) throw new PostcardError("postcard_storage_unavailable", 503);
  const resolveRequestConfig = async () => {
    const override = typeof configuredOverride === "function" ? await configuredOverride() : configuredOverride;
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
  async function reapIfStale(job) {
    if (!job || !["PENDING", "PROCESSING"].includes(job.status)) return job;
    if (now() - Date.parse(job.updatedAt) <= staleMs) return job;
    const completedAt = new Date(now()).toISOString();
    const result = { job_id: job.id, status: "FAILED", error: "provider_timeout" };
    const updated = await repo.updateJob(job.userId, job.id, {
      status: "FAILED", error: "provider_timeout", result, completedAt, degraded: false
    });
    return updated || { ...job, status: "FAILED", error: "provider_timeout", result, completedAt };
  }
  async function processJob(job, request) {
    const startedAtMs = now();
    const startedAt = new Date(startedAtMs).toISOString();
    job.status = "PROCESSING";
    job.startedAt = job.startedAt || startedAt;
    if (!job.updatedAt || !["PROCESSING"].includes(job.status)) job.updatedAt = startedAt;
    job.attempts = Number(job.attempts || 0) + 1;
    await repo.updateJob(job.userId, job.id, { status: "PROCESSING", startedAt: job.startedAt, attempts: job.attempts });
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
          job.usage = image.usage || null;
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
      const brand = await loadBrandSvg(request, env, { brandSvg });
      const rendered = renderPostcardSvg({
        styleId: input.style_id, mode, userTextRaw: input.user_text_raw,
        baseImageUrl, brandSvg: brand,
        brandPosition: input.brand_overlay?.position || DEFAULT_BRAND_OVERLAY.position,
        locale: input.locale || "zh-CN",
        backgroundVariant: backgroundVariantFor(input.style_id, job.id),
        seedText: job.id
      });
      let svgObjectKey = null;
      if (objects) {
        svgObjectKey = `users/${job.userId}/postcards/${job.id}.svg`;
        await objects.put(svgObjectKey, rendered.svg, "image/svg+xml; charset=utf-8");
      }
      job.mode = mode;
      job.degraded = degraded;
      job.fallbackReason = fallbackReason;
      job.svg = rendered.svg;
      job.svgObjectKey = svgObjectKey;
      const result = {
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
      const completedAt = new Date(now()).toISOString();
      const durationMs = Math.max(0, now() - startedAtMs);
      job.result = result;
      job.status = "SUCCEEDED";
      job.error = null;
      job.completedAt = completedAt;
      job.durationMs = durationMs;
      job.updatedAt = completedAt;
      await repo.updateJob(job.userId, job.id, {
        status: "SUCCEEDED", providerModel: job.providerModel || null, result, usage: job.usage || null,
        error: null, degraded, fallbackReason, svgObjectKey, completedAt, durationMs, attempts: job.attempts
      });
    } catch (error) {
      const code = providerErrorCode(error);
      const completedAt = new Date(now()).toISOString();
      const durationMs = Math.max(0, now() - startedAtMs);
      job.status = "FAILED";
      job.error = code;
      job.result = { job_id: job.id, status: "FAILED", error: code };
      job.completedAt = completedAt;
      job.durationMs = durationMs;
      job.updatedAt = completedAt;
      try {
        await repo.updateJob(job.userId, job.id, {
          status: "FAILED", error: code, result: job.result, completedAt, durationMs, attempts: job.attempts
        });
      } catch { /* keep the original generation error */ }
    }
    return job;
  }
  async function createAndMaybeStart(request, ctx, input, user, { regeneratedFrom = null, runtimeConfig = null } = {}) {
    const nowMs = now();
    const activeConfig = runtimeConfig || await resolveRequestConfig();
    const needsImage = input.mode === POSTCARD_MODES.IMAGE_ONLY || input.mode === POSTCARD_MODES.IMAGE_AND_TEXT;
    if (needsImage) assertProtectedImageAccess(request, env, user);
    assertPhotoConsent(env, input);
    const id = `pc_${String(randomUUID()).replace(/-/g, "").slice(-20)}`;
    const job = createJobRecord(input, nowMs, id, activeConfig, { userId: user.id });
    job.regeneratedFrom = regeneratedFrom;
    const limit = quotaLimit(env, dailyLimit, activeConfig);
    const maxConcurrent = maxConcurrentLimit(env, maxConcurrentJobs, activeConfig);
    const reserveBudget = needsImage && !hasInjectedGenerator && activeConfig.ready && activeConfig.pricingKnown;
    const reservation = await repo.reserveJob({
      userId: user.id, job, limits: { dailyLimit: limit, maxConcurrent },
      config: activeConfig, reserveBudget, nowMs
    });
    if (!reservation.ok) throw new PostcardError(reservation.error || "job_reserve_failed", reservation.status || 429);
    const savedJob = reservation.job;
    // Attach transient request material only for the execution closure; the
    // persistent repository stores a sanitized input without photo bytes.
    savedJob.userId = user.id;
    savedJob.runtimeConfig = activeConfig;
    savedJob.regeneratedFrom = regeneratedFrom;
    savedJob.quota = reservation.quota;
    if (reservation.existing) {
      const status = savedJob.status === "SUCCEEDED" ? 200 : savedJob.status === "FAILED" ? 422 : 202;
      return { job: savedJob, status, body: publicJob(savedJob) };
    }
    savedJob.input = job.input;
    if (ctx && typeof ctx.waitUntil === "function") {
      const pendingBody = publicJob(savedJob);
      ctx.waitUntil(processJob(savedJob, request));
      return { job: savedJob, status: 202, body: pendingBody };
    }
    await processJob(savedJob, request);
    return { job: savedJob, status: savedJob.status === "SUCCEEDED" ? 200 : 422, body: publicJob(savedJob) };
  }
  async function favoriteView(userId, favorite) {
    return {
      visit_id: favorite.visitId, job_id: favorite.jobId,
      restaurant_id: favorite.restaurantId || null, style_id: favorite.styleId,
      mode: favorite.mode, generation: favorite.generation,
      created_at: favorite.createdAt, updated_at: favorite.updatedAt,
      image_url: `/api/v1/postcards/${encodeURIComponent(favorite.jobId)}/image`,
      metadata: favorite.metadata || {}
    };
  }

  return async function handle(request, ctx = null) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (!path.startsWith("/api/v1/postcards")) return json({ error: "not_found" }, 404);
    if (env?.POSTCARDS_ENABLED === "false") return json({ error: "postcards_unavailable" }, 503);
    if (isBlockedHost(request, env)) return json({ error: "postcards_api_disabled" }, 403);
    const matchFavorites = path === "/api/v1/postcards/favorites";
    const matchFavorite = path.match(/^\/api\/v1\/postcards\/([a-z0-9_]+)\/favorite$/i);
    const matchImage = path.match(/^\/api\/v1\/postcards\/([a-z0-9_]+)\/image$/i);
    const matchRegenerate = path.match(/^\/api\/v1\/postcards\/([a-z0-9_]+)\/regenerate$/i);
    const matchJob = path.match(/^\/api\/v1\/postcards\/([a-z0-9_]+)$/i);
    const method = request.method;
    if (path === "/api/v1/postcards/generate") {
      if (method !== "POST") return json({ error: "invalid_action" }, 405);
    } else if (matchFavorites && method === "GET") {
      // list cloud favorites
    } else if ((matchFavorite || matchRegenerate) && method === "POST") {
      // favorite / regenerate
    } else if (matchFavorite && method === "DELETE") {
      // remove favorite without deleting the postcard
    } else if ((matchImage || matchJob) && method === "GET") {
      // read endpoints
    } else if (matchJob && method === "DELETE") {
      // delete postcard, favorite and private object
    } else if (path === "/api/v1/postcards" && method === "GET") {
      // list jobs
    } else if (matchFavorite || matchImage || matchRegenerate || matchJob || path === "/api/v1/postcards" || matchFavorites) {
      return json({ error: "invalid_action" }, 405);
    } else {
      return json({ error: "not_found" }, 404);
    }
    if (method !== "GET") {
      const origin = request.headers.get("Origin");
      if (origin !== url.origin) return json({ error: "invalid_origin" }, 403);
      if (method !== "DELETE" && !request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) {
        return json({ error: "invalid_content_type" }, 415);
      }
    }
    let user = null;
    try {
      user = authenticate ? await authenticate(request, env) : await defaultAuthenticate(request, env, fetchImpl);
    } catch { user = null; }
    if (!user?.id) return json({ error: "authentication_required" }, 401);
    if (repo.supportsCloud && !objects) return json({ error: "postcard_storage_unavailable" }, 503);
    try {
      if (path === "/api/v1/postcards" && method === "GET") {
        const runtimeConfig = await resolveRequestConfig();
        const checkinId = url.searchParams.get("checkin_id") || null;
        const limit = Math.max(1, Math.min(200, Number(url.searchParams.get("limit")) || 50));
        let jobs = await repo.listJobs(user.id, { checkinId, limit, nowMs: now() });
        jobs = await Promise.all(jobs.map((job) => reapIfStale(job)));
        jobs.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
        const usage = typeof repo.usage === "function"
          ? await repo.usage(user.id, { nowMs: now() })
          : { usedToday: Number(store.quota.get(quotaKey(user.id, now())) || 0), activeJobs: jobs.filter((job) => ["PENDING", "PROCESSING"].includes(job.status)).length, budgetSpentJpy: Number(store.budget?.spentJpy || 0) };
        const favorites = await repo.listFavorites(user.id, { nowMs: now() });
        const spentJpy = Number(usage.budgetSpentJpy ?? usage.budget_spent_jpy ?? store.budget?.spentJpy ?? 0);
        const totalBudgetJpy = runtimeConfig.totalBudgetJpy;
        const currentConfig = {
          ...publicPostcardConfig(runtimeConfig),
          cloud_sync: repo.supportsCloud
        };
        return json({
          jobs: jobs.map(publicJob),
          favorites: await Promise.all(favorites.map((favorite) => favoriteView(user.id, favorite))),
          daily_limit: quotaLimit(env, dailyLimit, runtimeConfig),
          used_today: Number(usage.usedToday ?? usage.used_today ?? 0),
          active_jobs: Number(usage.activeJobs ?? usage.active_jobs ?? 0),
          max_concurrent_jobs: maxConcurrentLimit(env, maxConcurrentJobs, runtimeConfig),
          config: currentConfig,
          total_budget_jpy: totalBudgetJpy,
          budget_spent_jpy: spentJpy,
          budget_remaining_jpy: Math.max(0, Math.round((Number(totalBudgetJpy) - spentJpy + Number.EPSILON) * 100) / 100),
          estimated_cost_jpy: runtimeConfig.estimateJpy,
          cloud_sync: repo.supportsCloud
        });
      }
      if (path === "/api/v1/postcards/generate" && method === "POST") {
        const body = await readJson(request);
        const validation = validateGenerateRequest(body);
        if (!validation.valid) return json({ error: validation.error }, 400);
        const runtimeConfig = await resolveRequestConfig();
        let started;
        try {
          started = await createAndMaybeStart(request, ctx, validation.value, user, { runtimeConfig });
        } catch (error) {
          if (error instanceof PostcardError) return errorResponse(error, error.status);
          throw error;
        }
        const { job, status, body: responseBody } = started;
        const response = json(responseBody, status);
        response.headers.set("X-Postcards-Quota-Remaining", String(job.quota?.remaining ?? 0));
        return response;
      }
      if (matchFavorites && method === "GET") {
        const favorites = await repo.listFavorites(user.id, { nowMs: now() });
        return json({ favorites: await Promise.all(favorites.map((favorite) => favoriteView(user.id, favorite))), cloud_sync: repo.supportsCloud });
      }
      if (matchJob && method === "GET") {
        let job = await repo.getJob(user.id, matchJob[1].toLowerCase(), now());
        if (!job) return json({ error: "not_found" }, 404);
        job = await reapIfStale(job);
        return json(publicJob(job), 200);
      }
      if (matchImage && method === "GET") {
        const job = await repo.getJob(user.id, matchImage[1].toLowerCase(), now());
        if (!job) return json({ error: "not_found" }, 404);
        if (job.status !== "SUCCEEDED") return json({ error: "image_not_ready" }, 409);
        let body = "", contentType = "image/svg+xml; charset=utf-8";
        if (job.svg) body = job.svg;
        else if (job.svgObjectKey && objects) {
          const object = await objects.get(job.svgObjectKey);
          if (!object) return json({ error: "image_not_found" }, 404);
          body = object.body;
          contentType = /svg/.test(object.contentType) ? "image/svg+xml; charset=utf-8" : (object.contentType || contentType);
        } else if (job.svg) body = job.svg;
        if (!body) return json({ error: "image_not_found" }, 404);
        return new Response(body, {
          status: 200,
          headers: noStoreHeaders({
            "Content-Type": contentType,
            "Content-Disposition": `inline; filename="culipassia-postcard-${job.id}.svg"`,
            "Cross-Origin-Resource-Policy": "same-origin"
          })
        });
      }
      if (matchFavorite && method === "POST") {
        const jobId = matchFavorite[1].toLowerCase();
        const body = await readJson(request);
        const visitId = typeof body.visit_id === "string" ? body.visit_id.trim() : "";
        if (!visitId || visitId.length > 140 || !/^[A-Za-z0-9._:-]+$/.test(visitId)) return json({ error: "invalid_visit_id" }, 400);
        const job = await repo.getJob(user.id, jobId, now());
        if (!job) return json({ error: "not_found" }, 404);
        if (job.status !== "SUCCEEDED") return json({ error: "job_not_ready" }, 409);
        const metadata = body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata) ? body.metadata : {};
        if (JSON.stringify(metadata).length > 2048) return json({ error: "invalid_favorite_metadata" }, 400);
        const favorite = await repo.upsertFavorite(user.id, {
          visitId, jobId, restaurantId: typeof body.restaurant_id === "string" ? body.restaurant_id.slice(0, 140) : null,
          styleId: styleById(body.style_id)?.id || job.input?.style_id || "illustrated_travel_journal",
          mode: [POSTCARD_MODES.TEXT_ONLY, POSTCARD_MODES.IMAGE_ONLY, POSTCARD_MODES.IMAGE_AND_TEXT].includes(body.mode) ? body.mode : job.mode,
          generation: Number.isInteger(body.generation) && body.generation >= 0 ? body.generation : 0,
          metadata
        }, now());
        return json({ favorite: await favoriteView(user.id, favorite), cloud_sync: repo.supportsCloud });
      }
      if (matchFavorite && method === "DELETE") {
        const jobId = matchFavorite[1].toLowerCase();
        const favorites = await repo.listFavorites(user.id, { nowMs: now() });
        const match = favorites.find((item) => item.jobId === jobId);
        if (!match) return json({ error: "not_found" }, 404);
        await repo.removeFavorite(user.id, match.visitId);
        return json({ removed: true, visit_id: match.visitId, job_id: jobId });
      }
      if (matchJob && method === "DELETE") {
        const jobId = matchJob[1].toLowerCase();
        const deleted = await repo.deleteJob(user.id, jobId, now());
        if (!deleted) return json({ error: "not_found" }, 404);
        let storageDeleted = false;
        if (objects && deleted.objectKeys.length) {
          await objects.delete(deleted.objectKeys);
          storageDeleted = true;
        }
        return json({ deleted: true, job_id: jobId, storage_deleted: storageDeleted, favorite_deleted: deleted.favoriteDeleted });
      }
      if (matchRegenerate && method === "POST") {
        const original = await repo.getJob(user.id, matchRegenerate[1].toLowerCase(), now());
        if (!original) return json({ error: "not_found" }, 404);
        if (original.status !== "SUCCEEDED") return json({ error: "job_not_ready" }, 409);
        const overrides = await readJson(request);
        const originalReferenceCount = Number(original.input?.reference_image_count || (Array.isArray(original.input?.images) ? original.input.images.length : 0));
        const merged = {
          ...original.input,
          ...(overrides && typeof overrides === "object" && !Array.isArray(overrides) ? overrides : {}),
          checkin_id: original.input.checkin_id
        };
        if (originalReferenceCount > 0 && (!Array.isArray(merged.images) || !merged.images.length)) {
          return json({ error: "reference_images_required", detail: "Regenerating an image postcard requires the original photos from the client because raw photos are not stored in the cloud." }, 400);
        }
        const validation = validateGenerateRequest(merged);
        if (!validation.valid) return json({ error: validation.error }, 400);
        const runtimeConfig = await resolveRequestConfig();
        let started;
        try {
          started = await createAndMaybeStart(request, ctx, validation.value, user, { regeneratedFrom: original.id, runtimeConfig });
        } catch (error) {
          if (error instanceof PostcardError) return errorResponse(error, error.status);
          throw error;
        }
        const { job, status, body: responseBody } = started;
        const response = json({ ...responseBody, regenerated_from: original.id }, status);
        response.headers.set("X-Postcards-Quota-Remaining", String(job.quota?.remaining ?? 0));
        return response;
      }
      return json({ error: "not_found" }, 404);
    } catch (error) {
      if (error instanceof PostcardError) return errorResponse(error, error.status);
      return json({ error: "postcard_request_failed" }, 500);
    }
  };
}

const cloudServicesCache = new WeakMap();
export async function handlePostcards(request, env, ctx = null, options = {}) {
  let auto = {};
  if (cloudStorageEnabled(env) && !options.repository) {
    try {
      const cacheable = !options.fetchImpl && env && typeof env === "object";
      let services = cacheable ? cloudServicesCache.get(env) : null;
      if (!services) {
        services = createPostcardServices(env, { fetchImpl: options.fetchImpl || fetch });
        if (cacheable) cloudServicesCache.set(env, services);
      }
      auto = { repository: services.repository, objectStore: services.objectStore, config: services.configOverrides };
    } catch {
      return new Response(JSON.stringify({ error: "postcard_storage_unavailable" }), {
        status: 503,
        headers: noStoreHeaders()
      });
    }
  }
  try {
    return await createPostcardHandler({ env, ...auto, ...options })(request, ctx);
  } catch (error) {
    if (error instanceof PostcardError) return errorResponse(error, error.status);
    return json({ error: "postcard_request_failed" }, 500);
  }
}

export function sanitizePostcardPublicJob(job) {
  return publicJob(job);
}
