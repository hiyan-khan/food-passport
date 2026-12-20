function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff" } });
}

// The route is called only after the worker's administrator Basic Auth check.
export async function accountDirectory(request, env, fetcher = fetch) {
  if (request.method !== "GET") return json({ error: "invalid_method" }, 405);
  const origin = env.SUPABASE_URL?.replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (env.ALPHA_ADMIN_DIRECTORY_ENABLED !== "true" || origin !== "https://ntlovpzuiurbhfnxgbql.supabase.co" || !key)
    return json({ error: "unavailable" }, 503);
  const url = new URL(request.url);
  const query = (url.searchParams.get("query") || "").trim().slice(0, 80);
  const offset = Number(url.searchParams.get("offset") || 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) return json({ error: "invalid_filter" }, 400);
  const databaseInvites = env.ACCOUNT_INVITE_DB_ENABLED === "true";
  const allowlist = databaseInvites ? [] : String(env.ACCOUNT_PILOT_EMAILS || "").split(",").map(email => email.trim().toLowerCase()).filter(Boolean);
  const headers = { apikey: key, Accept: "application/json", "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = "Bearer " + key;
  try {
    const response = await fetcher(origin + "/rest/v1/rpc/fp_alpha_account_directory", {
      method: "POST", redirect: "manual", headers,
      body: JSON.stringify({ p_query: query, p_offset: offset, p_database_invites: databaseInvites, p_static_allowlist: allowlist })
    });
    if (!response.ok) return json({ error: "upstream_failed" }, 502);
    const data = await response.json();
    const rows = data.rows.slice(0, 50).map(row => ({
      uid: row.uid, nickname: row.nickname, registeredAt: row.registeredAt, registration: row.registration, allowed: row.allowed === true
    }));
    return json({ rows, hasMore: data.rows.length > 50 });
  } catch {
    return json({ error: "upstream_failed" }, 502);
  }
}
