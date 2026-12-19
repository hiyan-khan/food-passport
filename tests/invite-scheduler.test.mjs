import assert from "node:assert/strict";
import test from "node:test";
import { runScheduler } from "../workers/invite-scheduler/index.mjs";

const env = {
  FOOD_PASSPORT_ADMIN_URL: "https://foodpassport.net",
  INVITE_SCHEDULER_TOKEN: "s".repeat(40)
};

test("scheduler drains in batches until the queue reports empty", async () => {
  const calls = [];
  const responses = [
    { sent: 10, queued: 2, failed: 0, cancelled: 0 },
    { sent: 2, queued: 0, failed: 0, cancelled: 1 }
  ];
  const result = await runScheduler(env, async (target, options) => {
    calls.push({ target, auth: options.headers.Authorization, method: options.method });
    return Response.json(responses.shift());
  });
  assert.equal(result.ok, true);
  assert.equal(result.batches, 2);
  assert.equal(result.sent, 12);
  assert.equal(result.queued, 2);
  assert.equal(result.cancelled, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].target, "https://foodpassport.net/api/admin/invites/queue/drain");
  assert.equal(calls[0].auth, `Bearer ${env.INVITE_SCHEDULER_TOKEN}`);
});

test("scheduler stops after one batch when nothing is pending", async () => {
  let calls = 0;
  const result = await runScheduler(env, async () => {
    calls++;
    return Response.json({ sent: 0, queued: 0, failed: 0, cancelled: 0 });
  });
  assert.equal(calls, 1);
  assert.equal(result.sent, 0);
});

test("scheduler fails closed without config or on provider errors", async () => {
  let calls = 0;
  const noConfig = await runScheduler({ FOOD_PASSPORT_ADMIN_URL: "https://foodpassport.net" },
    async () => { calls++; return Response.json({}); });
  assert.equal(noConfig.ok, false);
  assert.equal(noConfig.reason, "config");
  assert.equal(calls, 0);

  const forbidden = await runScheduler(env, async () => new Response("no", { status: 403 }));
  assert.equal(forbidden.ok, false);
  assert.equal(forbidden.reason, "http_403");

  const redirect = await runScheduler(env, async () => new Response(null, { status: 302 }));
  assert.equal(redirect.ok, false);
  assert.equal(redirect.reason, "redirect");

  const transport = await runScheduler(env, async () => { throw new TypeError("network"); });
  assert.equal(transport.ok, false);
  assert.equal(transport.reason, "transport");
});
