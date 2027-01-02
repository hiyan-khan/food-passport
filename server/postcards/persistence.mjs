// Phase 3 postcard persistence and private object-storage adapters.
//
// The default in-memory repository keeps the local/Demo/test flow unchanged.
// Production and protected test environments opt into the Supabase-backed
// repository with POSTCARDS_CLOUD_STORAGE_ENABLED=true after the Phase 3
// migration has been reviewed and applied. No uploaded reference photo bytes
// are persisted here: photos stay in request memory and are sent to the image
// provider transiently; only job metadata and the finished SVG are stored.

import { PostcardError } from "./core.mjs";
import {
  POSTCARD_PHASE3_STALE_JOB_MS, POSTCARD_PHASE3_STORAGE_BUCKET,
  canAffordPostcardImage, consumePostcardBudget
} from "./config.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;

function utcDay(nowMs) {
  return new Date(nowMs).toISOString().slice(0, 10);
}
function quotaKey(userId, nowMs) {
  return `${userId}:${utcDay(nowMs)}`;
}
function sanitizeInput(input) {
  return {
    checkin_id: input.checkin_id,
    style_id: input.style_id,
    mode: input.mode,
    target_canvas: input.target_canvas,
    brand_overlay: input.brand_overlay,
    locale: input.locale,
    user_text_raw: input.user_text_raw || "",
    reference_image_count: Array.isArray(input.images) ? input.images.length : 0,
    photo_processing_consent: input.photo_processing_consent === true,
    consent_version: input.consent_version || null
  };
}

// ---------------------------------------------------------------------------
// In-memory repository (default / unit tests / local dev)
// ---------------------------------------------------------------------------

export function createMemoryObjectStore() {
  const objects = new Map();
  return {
    kind: "memory",
    async put(key, value, contentType = "application/octet-stream") {
      const body = typeof value === "string" ? value : value instanceof Uint8Array ? value : new Uint8Array(value);
      objects.set(key, { body, contentType, size: typeof body === "string" ? new TextEncoder().encode(body).length : body.length, at: Date.now() });
      return { key, size: objects.get(key).size, contentType };
    },
    async get(key) {
      const item = objects.get(key);
      return item ? { body: item.body, contentType: item.contentType, size: item.size } : null;
    },
    async delete(keys = []) {
      let deleted = 0;
      for (const key of Array.isArray(keys) ? keys : [keys]) if (key && objects.delete(key)) deleted += 1;
      return { deleted };
    },
    has(key) { return objects.has(key); },
    keys() { return [...objects.keys()]; }
  };
}

export function createMemoryPostcardRepository(store, { now = () => Date.now(), staleMs = POSTCARD_PHASE3_STALE_JOB_MS } = {}) {
  if (!store.jobs) store.jobs = new Map();
  if (!store.quota) store.quota = new Map();
  if (!store.budget) store.budget = { spentJpy: 0, entries: [] };
  if (!store.favorites) store.favorites = new Map();
  const cleanup = (nowMs) => {
    for (const [id, job] of store.jobs) {
      if (nowMs - Date.parse(job.createdAt) > DAY_MS && job.status !== "PENDING" && job.status !== "PROCESSING") store.jobs.delete(id);
    }
    const today = utcDay(nowMs);
    for (const key of store.quota.keys()) if (!key.endsWith(`:${today}`)) store.quota.delete(key);
  };
  const reapUser = async (userId, nowMs) => {
    for (const job of store.jobs.values()) {
      if (job.userId !== userId || !["PENDING", "PROCESSING"].includes(job.status)) continue;
      if (nowMs - Date.parse(job.updatedAt) > staleMs) {
        job.status = "FAILED";
        job.error = "provider_timeout";
        job.result = { job_id: job.id, status: "FAILED", error: "provider_timeout" };
        job.completedAt = new Date(nowMs).toISOString();
        job.updatedAt = job.completedAt;
      }
    }
  };
  return {
    kind: "memory",
    supportsCloud: false,
    store,
    async reserveJob({ userId, job, limits = {}, config = null, reserveBudget = false, nowMs = now() }) {
      cleanup(nowMs);
      await reapUser(userId, nowMs);
      if (job.clientRequestId) {
        const existing = [...store.jobs.values()].find((item) =>
          item.userId === userId && item.clientRequestId === job.clientRequestId && !item.deletedAt);
        if (existing) {
          const key = quotaKey(userId, nowMs);
          const used = Number(store.quota.get(key) || 0);
          return { ok: true, existing: true, job: existing, quota: { used, remaining: Math.max(0, (limits.dailyLimit || 1) - used) } };
        }
      }
      const maxConcurrent = Number.isInteger(limits.maxConcurrent) && limits.maxConcurrent > 0 ? limits.maxConcurrent : 1;
      const active = [...store.jobs.values()].filter((item) => item.userId === userId && !item.deletedAt && ["PENDING", "PROCESSING"].includes(item.status));
      if (active.length >= maxConcurrent) return { ok: false, error: "concurrency_limit_reached", status: 429 };
      const key = quotaKey(userId, nowMs);
      const used = Number(store.quota.get(key) || 0);
      const dailyLimit = Number.isInteger(limits.dailyLimit) && limits.dailyLimit > 0 ? limits.dailyLimit : 5;
      if (used >= dailyLimit) return { ok: false, error: "daily_limit_reached", status: 429 };
      if (reserveBudget && !canAffordPostcardImage(store, config)) return { ok: false, error: "budget_exhausted", status: 402 };
      const saved = {
        ...job, userId, input: job.input, status: "PENDING",
        createdAt: job.createdAt || new Date(nowMs).toISOString(),
        updatedAt: new Date(nowMs).toISOString(), attempts: 0, result: null, svg: "", error: null,
        degraded: false, fallbackReason: null, deletedAt: null
      };
      store.jobs.set(saved.id, saved);
      store.quota.set(key, used + 1);
      if (reserveBudget) consumePostcardBudget(store, config, { jobId: saved.id, nowMs });
      return { ok: true, job: saved, quota: { used: used + 1, remaining: Math.max(0, dailyLimit - used - 1) } };
    },
    async updateJob(userId, jobId, patch = {}, nowMs = now()) {
      const job = store.jobs.get(jobId);
      if (!job || job.userId !== userId || job.deletedAt) return null;
      Object.assign(job, patch);
      if (!Object.hasOwn(patch, "updatedAt")) job.updatedAt = new Date(nowMs).toISOString();
      return job;
    },
    async getJob(userId, jobId, nowMs = now()) {
      cleanup(nowMs);
      await reapUser(userId, nowMs);
      const job = store.jobs.get(jobId);
      return job && job.userId === userId && !job.deletedAt ? job : null;
    },
    async listJobs(userId, { checkinId = null, limit = 50, nowMs = now() } = {}) {
      cleanup(nowMs);
      await reapUser(userId, nowMs);
      return [...store.jobs.values()]
        .filter((job) => job.userId === userId && !job.deletedAt && (!checkinId || job.input?.checkin_id === checkinId))
        .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
        .slice(0, Math.max(1, Math.min(200, Number(limit) || 50)));
    },
    async deleteJob(userId, jobId, nowMs = now()) {
      const job = store.jobs.get(jobId);
      if (!job || job.userId !== userId || job.deletedAt) return null;
      const objectKeys = [job.svgObjectKey, job.rawObjectKey].filter(Boolean);
      const favoriteDeleted = [...store.favorites.keys()].filter((key) => {
        const fav = store.favorites.get(key);
        if (fav?.userId === userId && fav.jobId === jobId) { store.favorites.delete(key); return true; }
        return false;
      }).length;
      // Privacy deletion: keep only non-content usage fields for conservative
      // budget accounting; remove inputs, rendered SVG and result metadata.
      job.deletedAt = new Date(nowMs).toISOString();
      job.input = { checkin_id: job.input?.checkin_id || null, style_id: job.input?.style_id || null, mode: job.mode || null };
      job.svg = "";
      job.svgObjectKey = null;
      job.rawObjectKey = null;
      job.result = null;
      job.usage = null;
      job.clientRequestId = null;
      job.error = job.error || null;
      job.updatedAt = job.deletedAt;
      return { deleted: true, job, objectKeys, favoriteDeleted: favoriteDeleted > 0 };
    },
    async listFavorites(userId, { nowMs = now() } = {}) {
      cleanup(nowMs);
      return [...store.favorites.values()]
        .filter((item) => item.userId === userId)
        .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
    },
    async upsertFavorite(userId, entry, nowMs = now()) {
      const job = store.jobs.get(entry.jobId);
      if (!job || job.userId !== userId || job.deletedAt || job.status !== "SUCCEEDED") {
        throw new PostcardError("job_not_found", 404);
      }
      const key = `${userId}:${entry.visitId}`;
      const existing = store.favorites.get(key);
      const record = {
        userId, visitId: entry.visitId, jobId: entry.jobId,
        restaurantId: entry.restaurantId || null, styleId: entry.styleId || job.input?.style_id || "illustrated_travel_journal",
        mode: entry.mode || job.mode, generation: Number.isInteger(entry.generation) ? entry.generation : 0,
        metadata: entry.metadata && typeof entry.metadata === "object" ? entry.metadata : {},
        createdAt: existing?.createdAt || new Date(nowMs).toISOString(),
        updatedAt: new Date(nowMs).toISOString()
      };
      store.favorites.set(key, record);
      return record;
    },
    async removeFavorite(userId, visitId) {
      const key = `${userId}:${visitId}`;
      const existing = store.favorites.get(key) || null;
      store.favorites.delete(key);
      return existing;
    },
    async usage(userId, { nowMs = now() } = {}) {
      const usedToday = Number(store.quota.get(quotaKey(userId, nowMs)) || 0);
      const activeJobs = [...store.jobs.values()].filter((job) => job.userId === userId && !job.deletedAt && ["PENDING", "PROCESSING"].includes(job.status)).length;
      return { usedToday, activeJobs, budgetSpentJpy: Number(store.budget?.spentJpy || 0) };
    },
    async stats({ nowMs = now(), range = "month" } = {}) {
      const startMs = rangeStartMs(range, nowMs);
      const jobs = [...store.jobs.values()].filter((job) => Date.parse(job.createdAt) >= startMs);
      return summarizeJobs(jobs.map((job) => ({
        user_id: job.userId, status: job.status, provider: job.provider, model: job.model, resolution: job.resolution,
        estimated_cost_jpy: Number(job.costEstimateJpy || 0), duration_ms: Number(job.durationMs || 0),
        error_code: job.error || null, created_at: job.createdAt, deleted_at: job.deletedAt || null
      })), { nowMs });
    }
  };
}

function rangeStartMs(range, nowMs) {
  if (range === "today") { const day = utcDay(nowMs); return Date.parse(`${day}T00:00:00Z`); }
  if (range === "yesterday") { const day = Date.parse(`${utcDay(nowMs - DAY_MS)}T00:00:00Z`); return day; }
  if (range === "week") return nowMs - 6 * DAY_MS;
  if (range === "month") return nowMs - 29 * DAY_MS;
  return 0;
}
function summarizeJobs(rows, { nowMs }) {
  const totals = { jobs: rows.length, succeeded: 0, failed: 0, active: 0, success_rate: 0, avg_duration_ms: 0, total_estimated_cost_jpy: 0, today_estimated_cost_jpy: 0 };
  const durations = [], failures = new Map(), byDay = new Map(), byProvider = new Map(), byUser = new Map();
  const today = utcDay(nowMs);
  for (const row of rows) {
    const status = row.status || "UNKNOWN";
    if (status === "SUCCEEDED") totals.succeeded += 1;
    else if (status === "FAILED" || status === "CANCELLED") totals.failed += 1;
    else totals.active += 1;
    if (status === "SUCCEEDED" && row.duration_ms > 0) durations.push(row.duration_ms);
    const cost = Number(row.estimated_cost_jpy || 0);
    totals.total_estimated_cost_jpy += cost;
    const day = String(row.created_at || "").slice(0, 10);
    if (day === today) totals.today_estimated_cost_jpy += cost;
    if (row.error_code) failures.set(row.error_code, (failures.get(row.error_code) || 0) + 1);
    if (day) {
      const item = byDay.get(day) || { day, jobs: 0, succeeded: 0, failed: 0, estimated_cost_jpy: 0 };
      item.jobs += 1; if (status === "SUCCEEDED") item.succeeded += 1;
      if (status === "FAILED" || status === "CANCELLED") item.failed += 1;
      item.estimated_cost_jpy += cost; byDay.set(day, item);
    }
    const providerKey = `${row.provider || "none"}|${row.model || "none"}|${row.resolution || "none"}`;
    const provider = byProvider.get(providerKey) || { provider: row.provider || null, model: row.model || null, resolution: row.resolution || null, jobs: 0, succeeded: 0, failed: 0, estimated_cost_jpy: 0, durations: [] };
    provider.jobs += 1; if (status === "SUCCEEDED") { provider.succeeded += 1; if (row.duration_ms > 0) provider.durations.push(row.duration_ms); }
    if (status === "FAILED" || status === "CANCELLED") provider.failed += 1;
    provider.estimated_cost_jpy += cost; byProvider.set(providerKey, provider);
    if (row.user_id) {
      const user = byUser.get(row.user_id) || { user_id: row.user_id, jobs: 0, succeeded: 0, failed: 0, today_used: 0, estimated_cost_jpy: 0 };
      user.jobs += 1; if (status === "SUCCEEDED") user.succeeded += 1;
      if (status === "FAILED" || status === "CANCELLED") user.failed += 1;
      if (day === today) user.today_used += 1; user.estimated_cost_jpy += cost; byUser.set(row.user_id, user);
    }
  }
  totals.success_rate = totals.jobs ? Math.round((totals.succeeded / totals.jobs) * 10000) / 10000 : 0;
  totals.avg_duration_ms = durations.length ? Math.round(durations.reduce((sum, n) => sum + n, 0) / durations.length) : 0;
  totals.total_estimated_cost_jpy = Math.round(totals.total_estimated_cost_jpy * 100) / 100;
  totals.today_estimated_cost_jpy = Math.round(totals.today_estimated_cost_jpy * 100) / 100;
  return {
    generated_at: new Date(nowMs).toISOString(),
    totals,
    failures: [...failures.entries()].map(([error_code, count]) => ({ error_code, count })).sort((a, b) => b.count - a.count),
    daily: [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)).map((item) => ({ ...item, estimated_cost_jpy: Math.round(item.estimated_cost_jpy * 100) / 100 })),
    providers: [...byProvider.values()].map((item) => ({ ...item, avg_duration_ms: item.durations.length ? Math.round(item.durations.reduce((sum, n) => sum + n, 0) / item.durations.length) : 0, durations: undefined, estimated_cost_jpy: Math.round(item.estimated_cost_jpy * 100) / 100 })),
    users: [...byUser.values()].sort((a, b) => b.jobs - a.jobs).slice(0, 200).map((item) => ({ ...item, estimated_cost_jpy: Math.round(item.estimated_cost_jpy * 100) / 100 }))
  };
}

// ---------------------------------------------------------------------------
// Supabase-backed repository (private Postgres tables + private Storage bucket)
// ---------------------------------------------------------------------------

function supabaseConfig(env) {
  const url = String(env?.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = env?.SUPABASE_SERVICE_ROLE_KEY;
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || typeof key !== "string" || !key) {
    throw new PostcardError("postcard_storage_unavailable", 503);
  }
  const headers = { apikey: key, "Content-Type": "application/json", Accept: "application/json" };
  // New sb_secret_* keys authenticate with apikey only; legacy JWT keys also
  // require a bearer token. Never include the key in URLs or logs.
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  return { url, key, headers };
}

function storageHeaders(env) {
  const { url, key } = supabaseConfig(env);
  const headers = { apikey: key };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  return { url, key, headers };
}

async function callRpc(env, name, body, fetchImpl) {
  const { url, headers } = supabaseConfig(env);
  let response;
  try {
    response = await fetchImpl(`${url}/rest/v1/rpc/${name}`, {
      method: "POST", redirect: "manual", headers, body: JSON.stringify(body || {})
    });
  } catch {
    throw new PostcardError("postcard_storage_unavailable", 503);
  }
  if (!response || response.type === "opaqueredirect" || !response.ok) {
    throw new PostcardError("postcard_storage_unavailable", 503);
  }
  try { return await response.json(); } catch { throw new PostcardError("postcard_storage_unavailable", 503); }
}

function mapJobRow(row) {
  if (!row) return null;
  const result = row.result_json && Object.keys(row.result_json).length ? row.result_json : null;
  return {
    id: row.job_id, userId: row.user_id,
    input: row.request_json || { checkin_id: row.checkin_id, style_id: row.style_id, mode: row.mode },
    mode: row.mode, status: row.status, provider: row.provider, model: row.model, resolution: row.resolution,
    providerModel: row.provider_model || null,
    costEstimateJpy: Number(row.cost_estimate_jpy ?? 0), costEstimateUsd: Number(row.cost_estimate_usd ?? 0),
    createdAt: row.created_at, updatedAt: row.updated_at, startedAt: row.started_at || null,
    completedAt: row.completed_at || null, durationMs: row.duration_ms == null ? null : Number(row.duration_ms),
    attempts: Number(row.attempts || 0), result, svg: "", svgObjectKey: row.svg_object_key || null,
    rawObjectKey: row.raw_object_key || null, usage: row.usage_json || null,
    error: row.error_code || null, degraded: Boolean(row.degraded), fallbackReason: row.fallback_reason || null,
    deletedAt: row.deleted_at || null, clientRequestId: row.client_request_id || null,
    consentVersion: row.consent_version || null
  };
}
function mapFavoriteRow(row) {
  if (!row) return null;
  return {
    userId: row.user_id, visitId: row.visit_id, jobId: row.job_id, restaurantId: row.restaurant_id || null,
    styleId: row.style_id, mode: row.mode, generation: Number(row.generation || 0),
    metadata: row.metadata || {}, createdAt: row.created_at, updatedAt: row.updated_at
  };
}

export function createSupabasePostcardRepository({ env = {}, fetchImpl = fetch, now = () => Date.now() } = {}) {
  // Validate configuration eagerly so missing credentials fail closed.
  supabaseConfig(env);
  return {
    kind: "supabase",
    supportsCloud: true,
    async reserveJob({ userId, job, limits = {}, config = null, reserveBudget = false, nowMs = now() }) {
      const input = sanitizeInput(job.input || {});
      const payload = {
        p_user_id: userId,
        p_job: {
          job_id: job.id, checkin_id: input.checkin_id, style_id: input.style_id, mode: input.mode,
          provider: job.provider || null, model: job.model || null, resolution: job.resolution || null,
          cost_estimate_jpy: Number(job.costEstimateJpy || 0), cost_estimate_usd: Number(job.costEstimateUsd || 0),
          request_json: input, client_request_id: job.clientRequestId || null,
          consent_version: input.consent_version || null
        },
        p_daily_limit: Number.isInteger(limits.dailyLimit) ? limits.dailyLimit : 5,
        p_max_concurrent: Number.isInteger(limits.maxConcurrent) ? limits.maxConcurrent : 1,
        p_total_budget_jpy: Number(config?.totalBudgetJpy || 0),
        p_reserve_cost: Boolean(reserveBudget)
      };
      const data = await callRpc(env, "fp_postcard_reserve_job", payload, fetchImpl);
      if (!data?.ok) return { ok: false, error: data?.error || "job_reserve_failed", status: data?.error === "budget_exhausted" ? 402 : 429 };
      return {
        ok: true, existing: Boolean(data.existing), job: mapJobRow(data.job),
        quota: { used: Number(data.quota_used || 0), remaining: Number(data.quota_remaining || 0) },
        budget: { spentJpy: Number(data.budget_spent || 0), remainingJpy: Number(data.budget_remaining || 0) }
      };
    },
    async updateJob(userId, jobId, patch = {}, nowMs = now()) {
      const p = { status: patch.status };
      if (patch.providerModel !== undefined) p.provider_model = patch.providerModel;
      if (patch.result !== undefined) p.result_json = patch.result;
      if (patch.usage !== undefined) p.usage_json = patch.usage;
      if (patch.error !== undefined || patch.status === "SUCCEEDED") p.error_code = patch.error || null;
      if (patch.degraded !== undefined) p.degraded = Boolean(patch.degraded);
      if (patch.fallbackReason !== undefined) p.fallback_reason = patch.fallbackReason;
      if (patch.svgObjectKey !== undefined) p.svg_object_key = patch.svgObjectKey;
      if (patch.rawObjectKey !== undefined) p.raw_object_key = patch.rawObjectKey;
      if (patch.durationMs !== undefined) p.duration_ms = patch.durationMs;
      if (patch.startedAt !== undefined) p.started_at = patch.startedAt;
      if (patch.completedAt !== undefined) p.completed_at = patch.completedAt;
      if (patch.attempts !== undefined) p.attempts = patch.attempts;
      const data = await callRpc(env, "fp_postcard_update_job", { p_user_id: userId, p_job_id: jobId, p_patch: p }, fetchImpl);
      return mapJobRow(data);
    },
    async getJob(userId, jobId) {
      const data = await callRpc(env, "fp_postcard_get_job", { p_user_id: userId, p_job_id: jobId }, fetchImpl);
      return mapJobRow(data);
    },
    async listJobs(userId, { checkinId = null, limit = 50 } = {}) {
      const data = await callRpc(env, "fp_postcard_list_jobs", { p_user_id: userId, p_checkin_id: checkinId, p_limit: limit }, fetchImpl);
      return Array.isArray(data) ? data.map(mapJobRow) : [];
    },
    async deleteJob(userId, jobId) {
      const data = await callRpc(env, "fp_postcard_delete_job", { p_user_id: userId, p_job_id: jobId }, fetchImpl);
      if (!data?.deleted) return null;
      return { deleted: true, job: mapJobRow(data.job), objectKeys: Array.isArray(data.object_keys) ? data.object_keys.filter(Boolean) : [], favoriteDeleted: Boolean(data.favorite_deleted) };
    },
    async listFavorites(userId) {
      const data = await callRpc(env, "fp_postcard_list_favorites", { p_user_id: userId }, fetchImpl);
      return Array.isArray(data) ? data.map(mapFavoriteRow) : [];
    },
    async upsertFavorite(userId, entry) {
      const data = await callRpc(env, "fp_postcard_set_favorite", {
        p_user_id: userId, p_visit_id: entry.visitId, p_job_id: entry.jobId,
        p_restaurant_id: entry.restaurantId || null, p_style_id: entry.styleId || "illustrated_travel_journal",
        p_mode: entry.mode || "TEXT_ONLY", p_generation: Number.isInteger(entry.generation) ? entry.generation : 0,
        p_metadata: entry.metadata && typeof entry.metadata === "object" ? entry.metadata : {}, p_favorite: true
      }, fetchImpl);
      if (!data?.favorite) throw new PostcardError(data?.error === "job_not_found" ? "job_not_found" : "favorite_failed", data?.error === "job_not_found" ? 404 : 503);
      return mapFavoriteRow(data.favorite);
    },
    async removeFavorite(userId, visitId) {
      const data = await callRpc(env, "fp_postcard_set_favorite", {
        p_user_id: userId, p_visit_id: visitId, p_job_id: null, p_restaurant_id: null,
        p_style_id: null, p_mode: null, p_generation: 0, p_metadata: {}, p_favorite: false
      }, fetchImpl);
      return data?.favorite ? mapFavoriteRow(data.favorite) : null;
    },
    async usage(userId) {
      const data = await callRpc(env, "fp_postcard_user_usage", { p_user_id: userId }, fetchImpl);
      return {
        usedToday: Number(data?.used_today || 0), activeJobs: Number(data?.active_jobs || 0),
        budgetSpentJpy: Number(data?.budget_spent_jpy || 0)
      };
    }
  };
}

export function createSupabaseObjectStore({ env = {}, fetchImpl = fetch } = {}) {
  const { url: supabaseUrl, headers } = storageHeaders(env);
  const bucket = String(env.POSTCARDS_STORAGE_BUCKET || POSTCARD_PHASE3_STORAGE_BUCKET);
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(bucket)) throw new PostcardError("postcard_storage_unavailable", 503);
  const objectUrl = (key) => `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`;
  return {
    kind: "supabase-storage",
    bucket,
    async put(key, value, contentType = "application/octet-stream") {
      let response;
      try {
        response = await fetchImpl(objectUrl(key), {
          method: "POST", redirect: "manual",
          headers: { ...headers, "Content-Type": contentType, "x-upsert": "false" },
          body: value
        });
      } catch { throw new PostcardError("postcard_storage_unavailable", 503); }
      if (!response || response.type === "opaqueredirect" || !response.ok) throw new PostcardError("postcard_storage_unavailable", 503);
      return { key, contentType, size: typeof value === "string" ? new TextEncoder().encode(value).length : (value?.length || 0) };
    },
    async get(key) {
      let response;
      try {
        response = await fetchImpl(objectUrl(key), { method: "GET", redirect: "manual", headers });
      } catch { throw new PostcardError("postcard_storage_unavailable", 503); }
      if (!response || response.type === "opaqueredirect") throw new PostcardError("postcard_storage_unavailable", 503);
      if (response.status === 404) return null;
      if (!response.ok) throw new PostcardError("postcard_storage_unavailable", 503);
      const body = new Uint8Array(await response.arrayBuffer());
      return { body, contentType: response.headers.get("content-type") || "application/octet-stream", size: body.length };
    },
    async delete(keys = []) {
      const prefixes = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
      if (!prefixes.length) return { deleted: 0 };
      let response;
      try {
        response = await fetchImpl(`${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}`, {
          method: "DELETE", redirect: "manual",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ prefixes })
        });
      } catch { throw new PostcardError("postcard_storage_unavailable", 503); }
      if (!response || response.type === "opaqueredirect" || !response.ok) throw new PostcardError("postcard_storage_unavailable", 503);
      return { deleted: prefixes.length };
    }
  };
}

// ---------------------------------------------------------------------------
// Runtime config provider (admin switch + provider/model/quota overrides)
// ---------------------------------------------------------------------------

function mapRuntimeConfig(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out = {};
  if (typeof value.ai_enabled === "boolean") out.aiEnabled = value.ai_enabled;
  if (typeof value.provider === "string") out.provider = value.provider;
  if (typeof value.model === "string") out.model = value.model;
  if (typeof value.resolution === "string") out.resolution = value.resolution;
  if (Number.isInteger(value.daily_limit)) out.dailyLimit = value.daily_limit;
  if (Number.isInteger(value.max_concurrent)) out.maxConcurrent = value.max_concurrent;
  if (Number.isFinite(Number(value.total_budget_jpy))) out.totalBudgetJpy = Number(value.total_budget_jpy);
  if (Number.isFinite(Number(value.fx_usd_jpy))) out.fxUsdJpy = Number(value.fx_usd_jpy);
  return out;
}

export function createRuntimeConfigProvider({ env = {}, fetchImpl = fetch, now = () => Date.now(), ttlMs = 15000 } = {}) {
  if (env.POSTCARDS_CLOUD_STORAGE_ENABLED !== "true") return async () => null;
  let cached = null, expiresAt = 0, pending = null;
  const load = async () => {
    try {
      const data = await callRpc(env, "fp_postcard_admin_get_config", {}, fetchImpl);
      return mapRuntimeConfig(data?.config || data || {});
    } catch {
      // Fail closed for paid generation if the runtime config cannot be read.
      return { aiEnabled: false };
    }
  };
  return async () => {
    const nowMs = now();
    if (cached && nowMs < expiresAt) return cached;
    if (!pending) {
      pending = load().then((value) => { cached = value; expiresAt = nowMs + ttlMs; return value; }).finally(() => { pending = null; });
    }
    return pending;
  };
}

export function cloudStorageEnabled(env = {}) {
  return env?.POSTCARDS_CLOUD_STORAGE_ENABLED === "true";
}

// Best-effort purge of a user's generated postcard objects during account
// deletion. Database rows cascade from auth.users; this removes the private
// Storage objects so account deletion does not leave artwork behind.
export async function purgeUserPostcardObjects(env = {}, userId, fetchImpl = fetch) {
  if (!cloudStorageEnabled(env) || typeof userId !== "string" || !/^[0-9a-f-]{36}$/i.test(userId)) return { purged: 0, skipped: true };
  let cfg;
  try { cfg = storageHeaders(env); } catch { return { purged: 0, skipped: true }; }
  const bucket = String(env.POSTCARDS_STORAGE_BUCKET || POSTCARD_PHASE3_STORAGE_BUCKET);
  const prefix = `users/${userId}/postcards`;
  let listResponse;
  try {
    listResponse = await fetchImpl(`${cfg.url}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
      method: "POST", redirect: "manual",
      headers: { ...cfg.headers, "Content-Type": "application/json" },
      body: JSON.stringify({ prefix, limit: 1000, offset: 0 })
    });
  } catch { return { purged: 0, error: "storage_unavailable" }; }
  if (!listResponse || !listResponse.ok) return { purged: 0, error: "storage_unavailable" };
  let items;
  try { items = await listResponse.json(); } catch { return { purged: 0, error: "storage_invalid_response" }; }
  const keys = (Array.isArray(items) ? items : []).map((item) => item?.name ? `${prefix}/${item.name}` : null).filter(Boolean);
  if (!keys.length) return { purged: 0 };
  try {
    const deleted = await fetchImpl(`${cfg.url}/storage/v1/object/${encodeURIComponent(bucket)}`, {
      method: "DELETE", redirect: "manual",
      headers: { ...cfg.headers, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: keys })
    });
    return deleted && deleted.ok ? { purged: keys.length } : { purged: 0, error: "storage_delete_failed" };
  } catch { return { purged: 0, error: "storage_unavailable" }; }
}

export function createPostcardServices(env = {}, { store, fetchImpl = fetch, now } = {}) {
  if (!cloudStorageEnabled(env)) {
    return { repository: null, objectStore: null, configOverrides: null, cloud: false };
  }
  return {
    repository: createSupabasePostcardRepository({ env, fetchImpl, now }),
    objectStore: createSupabaseObjectStore({ env, fetchImpl }),
    configOverrides: createRuntimeConfigProvider({ env, fetchImpl, now }),
    cloud: true
  };
}

export { sanitizeInput as sanitizePostcardJobInput };
