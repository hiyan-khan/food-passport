// Cloudflare Worker with a Cron Trigger. It calls the Pages invite queue drain
// endpoint using a token that can only drain the queue.
//
// Deploy separately from Pages (see wrangler.scheduler.toml). No Supabase or
// Resend keys are stored here.

export async function runScheduler(env, fetcher = fetch) {
  const base = String(env.FOOD_PASSPORT_ADMIN_URL || "").replace(/\/+$/, "");
  if (!/^https:\/\/[^/]+/.test(base) || typeof env.INVITE_SCHEDULER_TOKEN !== "string" ||
      env.INVITE_SCHEDULER_TOKEN.length < 32) {
    return { ok: false, reason: "config", sent: 0, queued: 0, failed: 0, cancelled: 0, batches: 0 };
  }
  const totals = { ok: true, sent: 0, queued: 0, failed: 0, cancelled: 0, batches: 0 };
  for (let batch = 0; batch < 3; batch++) {
    let response;
    try {
      response = await fetcher(`${base}/api/admin/invites/queue/drain`, {
        method: "POST",
        redirect: "manual",
        headers: {
          Authorization: `Bearer ${env.INVITE_SCHEDULER_TOKEN}`,
          "Content-Type": "application/json"
        },
        body: "{}"
      });
    } catch {
      return { ...totals, ok: false, reason: "transport" };
    }
    if (response.status >= 300 && response.status < 400) {
      return { ...totals, ok: false, reason: "redirect" };
    }
    if (!response.ok) return { ...totals, ok: false, reason: `http_${response.status}` };
    const data = await response.json().catch(() => ({}));
    totals.sent += Number(data.sent) || 0;
    totals.queued += Number(data.queued) || 0;
    totals.failed += Number(data.failed) || 0;
    totals.cancelled += Number(data.cancelled) || 0;
    totals.batches++;
    if (!data.sent || (Number(data.sent) < 10 && !data.queued)) break;
  }
  return totals;
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runScheduler(env));
  },
  async fetch() {
    return new Response("Food Passport invite scheduler", {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
    });
  }
};
