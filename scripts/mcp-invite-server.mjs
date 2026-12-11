#!/usr/bin/env node
// Minimal MCP stdio server for Food Passport invite tools.
// The token is read from FOOD_PASSPORT_INVITE_TOKEN and never logged.
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";

const base = (process.env.FOOD_PASSPORT_ADMIN_URL || "https://foodpassport.net").replace(/\/+$/, "");
const token = process.env.FOOD_PASSPORT_INVITE_TOKEN || "";

const localeSchema = { type: "string", enum: ["zh-CN", "ja-JP", "en-US"] };
const tools = [
  {
    name: "preview_invites",
    description: "Parse mixed text or an item list into valid, duplicate and invalid invite emails. Read-only; never writes or sends mail.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", description: "Mixed text. One or more emails per line; optional 'email | ja-JP' suffix." },
        items: {
          type: "array",
          items: { type: "object", required: ["email"], properties: { email: { type: "string" }, locale: localeSchema } }
        },
        locale: localeSchema
      }
    }
  },
  {
    name: "create_invites",
    description: "Add invite eligibility and optionally send the official invitation email. Returns one result per address. Reusing idempotencyKey never duplicates a send.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string" },
        items: {
          type: "array",
          items: { type: "object", required: ["email"], properties: { email: { type: "string" }, locale: localeSchema } }
        },
        locale: localeSchema,
        sendEmail: { type: "boolean", default: true, description: "Set false to add eligibility without sending mail." },
        idempotencyKey: { type: "string", description: "Optional retry key. The server generates one when omitted." }
      }
    }
  },
  {
    name: "get_invite_result",
    description: "Read the structured result of an earlier create_invites call by request id.",
    inputSchema: {
      type: "object",
      required: ["requestId"],
      properties: { requestId: { type: "string" } }
    }
  }
];

async function callApi(path, { method = "GET", body, key } = {}) {
  if (!token) throw new Error("FOOD_PASSPORT_INVITE_TOKEN is not configured");
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (key) headers["Idempotency-Key"] = key;
  headers.Authorization = `Bearer ${token}`;
  const response = await fetch(base + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  if (!response.ok) {
    const error = new Error(data?.error || `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

async function callTool(name, args = {}) {
  if (name === "preview_invites") {
    return callApi("/api/admin/invites/preview", {
      method: "POST", body: { text: args.text, items: args.items, locale: args.locale }
    });
  }
  if (name === "create_invites") {
    if (!args.text && !Array.isArray(args.items)) throw new Error("text or items is required");
    return callApi("/api/admin/invites", {
      method: "POST",
      key: String(args.idempotencyKey || randomUUID()),
      body: { text: args.text, items: args.items, locale: args.locale, sendEmail: args.sendEmail !== false }
    });
  }
  if (name === "get_invite_result") {
    if (!args.requestId) throw new Error("requestId is required");
    return callApi(`/api/admin/invites/result?key=${encodeURIComponent(args.requestId)}`);
  }
  throw new Error(`unknown tool: ${name}`);
}

function reply(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
}
function replyError(id, code, message) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } }) + "\n");
}

const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
let queue = Promise.resolve();

input.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  queue = queue.then(async () => {
    let message;
    try {
      message = JSON.parse(trimmed);
    } catch {
      replyError(null, -32700, "parse error");
      return;
    }
    if (message.method === "initialize") {
      reply(message.id, {
        protocolVersion: "2024-11-05",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "food-passport-invites", version: "1.0.0" }
      });
      return;
    }
    if (message.method === "notifications/initialized") return;
    if (message.method === "ping") {
      reply(message.id, {});
      return;
    }
    if (message.method === "tools/list") {
      reply(message.id, { tools });
      return;
    }
    if (message.method === "tools/call") {
      const name = message.params?.name;
      try {
        const data = await callTool(name, message.params?.arguments || {});
        reply(message.id, {
          content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
          isError: false
        });
      } catch (error) {
        reply(message.id, {
          content: [{ type: "text", text: error?.message || "tool failed" }],
          isError: true
        });
      }
      return;
    }
    replyError(message.id, -32601, "method not found");
  }).catch(() => {
    replyError(null, -32603, "internal error");
  });
});

input.on("close", () => {
  queue.finally(() => process.exit(0));
});
