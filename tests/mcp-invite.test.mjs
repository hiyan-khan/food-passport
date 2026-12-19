import assert from "node:assert/strict";
import test from "node:test";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createInterface } from "node:readline";

test("MCP stdio server exposes the scoped invite tools", { timeout: 60000 }, async () => {
  const requests = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      requests.push({ method: req.method, url: req.url, headers: req.headers, body });
      res.setHeader("Content-Type", "application/json");
      if (req.url === "/api/admin/invites/preview") {
        res.end(JSON.stringify({ valid: ["a@example.invalid"], invalid: [], duplicates: [], total: 1 }));
      } else if (req.url === "/api/admin/invites") {
        res.end(JSON.stringify({
          requestId: "req-1",
          summary: { total: 1, added: 1, existing: 0, invalid: 0, emailSent: 1, emailQueued: 0, emailFailed: 0 },
          results: [{ email: "a@example.invalid", outcome: "added", emailStatus: "accepted", reason: null }]
        }));
      } else if (req.url === "/api/admin/invites/result?key=req-1") {
        res.end(JSON.stringify({ state: "done", response: { status: 200, body: { requestId: "req-1" } } }));
      } else {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: "not_found" }));
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;

  const child = spawn(process.execPath, ["scripts/mcp-invite-server.mjs"], {
    env: {
      ...process.env,
      FOOD_PASSPORT_ADMIN_URL: `http://127.0.0.1:${port}`,
      FOOD_PASSPORT_INVITE_TOKEN: "t".repeat(40)
    },
    stdio: ["pipe", "pipe", "pipe"]
  });
  const lines = [];
  const waiters = [];
  createInterface({ input: child.stdout, crlfDelay: Infinity }).on("line", (line) => {
    const waiter = waiters.shift();
    if (waiter) waiter(line);
    else lines.push(line);
  });
  const next = () => lines.length ? Promise.resolve(lines.shift())
    : new Promise((resolve) => waiters.push(resolve));
  const send = async (message) => {
    child.stdin.write(JSON.stringify(message) + "\n");
    return JSON.parse(await next());
  };

  try {
    const initialized = await send({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    assert.equal(initialized.result.serverInfo.name, "food-passport-invites");
    assert.equal(initialized.result.protocolVersion, "2024-11-05");

    const listed = await send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    assert.deepEqual(listed.result.tools.map((tool) => tool.name),
      ["preview_invites", "create_invites", "get_invite_result"]);

    const preview = await send({
      jsonrpc: "2.0", id: 3, method: "tools/call",
      params: { name: "preview_invites", arguments: { text: "a@example.invalid" } }
    });
    assert.equal(preview.result.isError, false);
    assert.equal(JSON.parse(preview.result.content[0].text).valid[0], "a@example.invalid");

    const created = await send({
      jsonrpc: "2.0", id: 4, method: "tools/call",
      params: { name: "create_invites", arguments: { text: "a@example.invalid", locale: "ja-JP", idempotencyKey: "mcp-test-key" } }
    });
    assert.equal(created.result.isError, false);
    assert.equal(JSON.parse(created.result.content[0].text).summary.added, 1);

    const createRequest = requests.find((request) => request.url === "/api/admin/invites");
    assert.equal(createRequest.headers.authorization, `Bearer ${"t".repeat(40)}`);
    assert.equal(createRequest.headers["idempotency-key"], "mcp-test-key");
    assert.equal(JSON.parse(createRequest.body).locale, "ja-JP");

    const result = await send({
      jsonrpc: "2.0", id: 5, method: "tools/call",
      params: { name: "get_invite_result", arguments: { requestId: "req-1" } }
    });
    assert.equal(result.result.isError, false);
    assert.equal(JSON.parse(result.result.content[0].text).state, "done");
  } finally {
    child.stdin.end();
    await new Promise((resolve) => child.on("exit", resolve));
    await new Promise((resolve) => server.close(resolve));
  }
});
