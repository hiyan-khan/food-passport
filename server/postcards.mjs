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

export const POSTCARD_JOB_TTL_MS = 24 * 60 * 60 * 1000;
export const POSTCARD_DEFAULT_DAILY_LIMIT = 5;
const JPEG_PNG_WEBP = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/i;

export class PostcardError extends Error {
  constructor(code, status = 400, detail = "") {
    super(code);
    this.name = "PostcardError";
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}
export class PostcardProviderError extends PostcardError {
  constructor(code, status = 503, detail = "", { retryable = false, category = "" } = {}) {
    super(code, status, detail);
    this.name = "PostcardProviderError";
    this.retryable = retryable;
    this.category = category;
  }
}

const defaultStore = { jobs: new Map(), quota: new Map() };
export function createPostcardStore() {
  return { jobs: new Map(), quota: new Map() };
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

function validHttpsReference(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (["localhost", "127.0.0.1", "::1", "0.0.0.0"].includes(host) || host.endsWith(".local") ||
        /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host) ||
        /^172\.(?:1[6-9]|2\d|3[01])\./.test(host)) return false;
    return true;
  } catch { return false; }
}

export function parseReferenceImage(url, { maxBytes = 8 * 1024 * 1024 } = {}) {
  const value = String(url || "").trim();
  const data = value.match(JPEG_PNG_WEBP);
  if (data) {
    const base64 = data[2].replace(/\s+/g, "");
    const byteLength = Math.floor(base64.length * 3 / 4);
    if (!base64 || byteLength > maxBytes) throw new PostcardError("invalid_image_url", 400);
    return { mimeType: data[1].toLowerCase(), base64 };
  }
  if (!validHttpsReference(value)) throw new PostcardError("invalid_image_url", 400);
  return { remoteUrl: value };
}

export async function resolveReferenceImages(images, { fetchImpl = fetch, timeoutMs = 15000, maxBytes = 8 * 1024 * 1024 } = {}) {
  const resolved = [];
  for (const image of images) {
    const parsed = parseReferenceImage(image.url, { maxBytes });
    if (parsed.base64) { resolved.push({ ...parsed, role: image.role }); continue; }
    const signal = typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(timeoutMs) : undefined;
    let response;
    try {
      response = await fetchImpl(parsed.remoteUrl, { redirect: "manual", signal });
    } catch {
      throw new PostcardError("reference_image_fetch_failed", 400);
    }
    if (!response?.ok || response.type === "opaqueredirect") throw new PostcardError("reference_image_fetch_failed", 400);
    const type = String(response.headers?.get?.("content-type") || "").split(";")[0].toLowerCase();
    if (!["image/png", "image/jpeg", "image/webp"].includes(type)) throw new PostcardError("reference_image_type_unsupported", 400);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > maxBytes) throw new PostcardError("reference_image_too_large", 413);
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    resolved.push({ mimeType: type, base64: btoa(binary), role: image.role });
  }
  return resolved;
}

export function pickLargestInlineImage(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const images = parts.filter((part) => part?.inlineData?.data && part.inlineData.mimeType);
  if (!images.length) return null;
  return images.sort((left, right) => right.inlineData.data.length - left.inlineData.data.length)[0].inlineData;
}

export function sanitizeRetryPrompt(prompt) {
  // Keep the zero-text rule explicit while removing polite/redundant phrasing
  // on the single safety/empty-image retry.
  const cleaned = String(prompt || "")
    .replace(/\b(?:please|kindly|beautifully|gorgeously|nicely)\b/gi, " ")
    .replace(/\s+/g, " ").trim();
  return `${cleaned}\nSTRICT RETRY: Return exactly one image with zero text, zero letters, zero numbers, zero logos, zero stamps and zero frames.`;
}

async function geminiRequestOnce({ fetchImpl, env, prompt, images, model, size = "1K", timeoutMs = 30000 }) {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) throw new PostcardProviderError("provider_unavailable", 503, "", { category: "config" });
  const refParts = images.map((image) => ({ inlineData: { mimeType: image.mimeType, data: image.base64 } }));
  const userText = [
    prompt.combinedLayoutClause || "",
    prompt.stylePrompt || "",
    `Input images: ${images.length}. Use each uploaded person/dish once; never add unuploaded people, dishes, scenery, text, logos or frames.`,
    "Return only the 4:5 illustration image."
  ].filter(Boolean).join("\n\n");
  const parts = [{ text: userText }, ...refParts];
  const body = {
    systemInstruction: { parts: [{ text: prompt.systemPrompt }] },
    contents: [{ role: "user", parts }],
    generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "4:5", imageSize: size } }
  };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const signal = typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(timeoutMs) : undefined;
  let response;
  try {
    response = await fetchImpl(url, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  } catch (error) {
    throw new PostcardProviderError("provider_transport_error", 503, "", { retryable: true, category: error?.name === "TimeoutError" ? "timeout" : "transport" });
  }
  if (!response) throw new PostcardProviderError("provider_transport_error", 503, "", { retryable: true, category: "transport" });
  if (response.status === 429) throw new PostcardProviderError("provider_rate_limited", 429, "", { retryable: true, category: "rate_limit" });
  if (response.status >= 500) throw new PostcardProviderError("provider_unavailable", 503, "", { retryable: true, category: "upstream_5xx" });
  if (response.status === 400 || response.status === 403) throw new PostcardProviderError("provider_safety_blocked", 422, "", { retryable: false, category: "safety" });
  if (!response.ok) throw new PostcardProviderError("provider_error", 502, "", { retryable: false, category: `http_${response.status}` });
  let data;
  try { data = await response.json(); } catch { throw new PostcardProviderError("provider_invalid_json", 502, "", { category: "invalid_json" }); }
  const best = pickLargestInlineImage(data);
  if (!best) {
    const finish = data?.candidates?.[0]?.finishReason || data?.promptFeedback?.blockReason || "NO_IMAGE_RETURNED";
    throw new PostcardProviderError(finish === "SAFETY" || finish === "PROHIBITED_CONTENT" ? "provider_safety_blocked" : "provider_no_image", 422, String(finish), { category: "no_image" });
  }
  if (!/^image\/(?:png|jpeg|webp)$/i.test(best.mimeType)) throw new PostcardProviderError("provider_invalid_image_type", 502, "", { category: "invalid_image" });
  const base64 = String(best.data).replace(/\s+/g, "");
  return { mimeType: best.mimeType.toLowerCase(), base64, dataUrl: `data:${best.mimeType.toLowerCase()};base64,${base64}`, model };
}

export async function generateGeminiPostcardImage({
  env, fetchImpl = fetch, input, textRatio, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  model = env.GEMINI_IMAGE_MODEL || POSTCARD_PROVIDER_DEFAULT_MODEL,
  fallbackModel = env.GEMINI_IMAGE_FALLBACK_MODEL || POSTCARD_PROVIDER_FALLBACK_MODEL,
  timeoutMs = 30000, size = "1K"
} = {}) {
  if (env?.POSTCARDS_IMAGE_ENABLED !== "true") {
    throw new PostcardProviderError("provider_unavailable", 503, "", { category: "disabled" });
  }
  if (!env?.GEMINI_API_KEY) throw new PostcardProviderError("provider_unavailable", 503, "", { category: "config" });
  const images = await resolveReferenceImages(input.images, { fetchImpl });
  const prompt = buildPostcardImagePrompt({ styleId: input.style_id, mode: input.mode, textRatio });
  const layoutClause = prompt.systemPrompt.split("3. Layout Adaptation Mode (injected by backend)").at(-1)?.trim() || "";
  const requestPrompt = { ...prompt, combinedLayoutClause: layoutClause };
  const tryWithRetry = async (targetModel, promptToUse) => {
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await geminiRequestOnce({ fetchImpl, env, prompt: promptToUse, images, model: targetModel, size, timeoutMs });
      } catch (error) {
        lastError = error;
        const retryable = error instanceof PostcardProviderError && error.retryable;
        const noImage = error instanceof PostcardProviderError && ["no_image", "safety"].includes(error.category);
        if (noImage && attempt === 0) {
          promptToUse = {
            ...promptToUse,
            stylePrompt: sanitizeRetryPrompt(promptToUse.stylePrompt),
            systemPrompt: `${promptToUse.systemPrompt}\nSTRICT RETRY: Return exactly one image with zero text, zero letters, zero numbers, zero logos, zero stamps and zero frames.`
          };
          continue;
        }
        if (!retryable || attempt >= 2) break;
        await sleep(attempt === 0 ? 1000 : 3000);
      }
    }
    throw lastError;
  };
  try {
    return await tryWithRetry(model, requestPrompt);
  } catch (firstError) {
    if (firstError instanceof PostcardProviderError && ["no_image", "safety"].includes(firstError.category) && fallbackModel && fallbackModel !== model) {
      try {
        return await tryWithRetry(fallbackModel, requestPrompt);
      } catch { /* report the primary failure below */ }
    }
    throw firstError;
  }
}

function quotaKey(userId, nowMs) {
  return `${userId}:${new Date(nowMs).toISOString().slice(0, 10)}`;
}
function quotaLimit(env, explicit) {
  if (Number.isInteger(explicit) && explicit > 0) return explicit;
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
  if (job.status === "FAILED") base.error = job.error || "generation_failed";
  if (job.degraded) base.degraded = true;
  if (job.fallbackReason) base.fallback_reason = job.fallbackReason;
  return base;
}

function providerErrorCode(error) {
  if (error instanceof PostcardError) return error.code;
  return "generation_failed";
}

function createJobRecord(input, nowMs, id) {
  return {
    id, input, mode: input.mode, status: "PENDING",
    createdAt: new Date(nowMs).toISOString(), updatedAt: new Date(nowMs).toISOString(),
    attempts: 0, result: null, svg: "", error: null, degraded: false, fallbackReason: null
  };
}

export function createPostcardHandler({
  env = {}, fetchImpl = fetch, authenticate, generateImage, brandSvg,
  store = defaultStore, now = () => Date.now(), randomUUID = () => crypto.randomUUID(),
  dailyLimit, sleep, timeoutMs = 30000
} = {}) {
  const generate = generateImage || (async (args) => generateGeminiPostcardImage({ env, fetchImpl, sleep, timeoutMs, ...args }));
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
          const image = await generate({ input, textRatio: layout.textRatio, layout });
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
    const limit = quotaLimit(env, dailyLimit);
    const quota = consumeQuota(store, user.id, limit, nowMs);
    const id = `pc_${String(randomUUID()).replace(/-/g, "").slice(-20)}`;
    const job = createJobRecord(input, nowMs, id);
    job.request = request;
    job.userId = user.id;
    job.regeneratedFrom = regeneratedFrom;
    job.quota = quota;
    store.jobs.set(id, job);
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
        const jobs = [...store.jobs.values()].filter((job) => job.userId === user.id)
          .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
          .map(publicJob);
        return json({ jobs, daily_limit: quotaLimit(env, dailyLimit),
          used_today: Number(store.quota.get(quotaKey(user.id, now())) || 0) });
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
