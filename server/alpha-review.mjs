const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RESTAURANT_ID = /^[A-Za-z0-9_-]{1,120}$/;
const TYPES = new Set(["correction", "merchant", "feedback"]);
const STATUSES = new Set(["pending", "accepted", "rejected"]);

export function validateReview(input) {
  const { requestId, kind } = input || {};
  const restaurantId = typeof input?.restaurantId === "string" ? input.restaurantId.trim() : null;
  const message = typeof input?.message === "string" ? input.message.trim() : "";
  if (typeof requestId !== "string" || !UUID.test(requestId) || !TYPES.has(kind) || message.length < 8 || message.length > 2000 ||
      (restaurantId ? !RESTAURANT_ID.test(restaurantId) : kind !== "feedback")) return null;
  return { requestId, kind, restaurantId: restaurantId || null, message };
}

function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff" } });
}

async function readDecision(request) {
  const maxBytes = 4096;
  if (!request.body || Number(request.headers.get("Content-Length")) > maxBytes) return null;
  const reader = request.body.getReader();
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let text = "", size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function adminReview(request, env, fetcher = fetch) {
  const url = new URL(request.url);
  const configured = env.ALPHA_REVIEW_DB_ENABLED === "true" && env.SUPABASE_URL?.replace(/\/$/, "") ===
    "https://ntlovpzuiurbhfnxgbql.supabase.co" && env.SUPABASE_SERVICE_ROLE_KEY;
  if (!configured) return json({ error: "unavailable" }, 503);
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = { apikey: key, Accept: "application/json", "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = "Bearer " + key;
  const endpoint = env.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/";
  try {
    let response;
    if (request.method === "GET") {
      const status = url.searchParams.get("status") || "pending";
      const offset = Number(url.searchParams.get("offset") || 0);
      if (!STATUSES.has(status) || !Number.isSafeInteger(offset) || offset < 0 || offset > 100000)
        return json({ error: "invalid_filter" }, 400);
      const query = new URLSearchParams({ select: "request_id,account_id,kind,restaurant_id,message,status,created_at,reviewed_at,review_note",
        status: "eq." + status, order: "created_at.desc,request_id.desc", limit: "51", offset: String(offset) });
      response = await fetcher(endpoint + "fp_alpha_review_requests?" + query, { headers, redirect: "manual" });
      if (!response.ok) return json({ error: "upstream_failed" }, 502);
      const rows = await response.json();
      return json({ rows: rows.slice(0, 50), hasMore: rows.length > 50 });
    }
    if (request.method !== "POST") return json({ error: "invalid_method" }, 405);
    if (request.headers.get("Origin") !== url.origin) return json({ error: "invalid_origin" }, 403);
    const input = await readDecision(request);
    const note = typeof input?.note === "string" ? input.note.trim() : "";
    if (typeof input?.requestId !== "string" || !UUID.test(input.requestId) || !["accepted", "rejected"].includes(input?.status) || !note || note.length > 1000)
      return json({ error: "invalid_request" }, 400);
    response = await fetcher(endpoint + "rpc/fp_alpha_decide_review", {
      method: "POST", redirect: "manual", headers,
      body: JSON.stringify({ p_request_id: input.requestId, p_status: input.status, p_note: note })
    });
    if (!response.ok) return json({ error: "upstream_failed" }, 502);
    const result = await response.json();
    return json(result, result?.error ? 409 : 200);
  } catch {
    return json({ error: "upstream_failed" }, 502);
  }
}
