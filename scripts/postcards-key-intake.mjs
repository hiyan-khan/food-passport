#!/usr/bin/env node
// One-time local-only Gemini API key intake for Postcards Phase 2.
// Binds 127.0.0.1 only, expires in 30 minutes, never logs or echoes secrets,
// and writes %USERPROFILE%\.food-passport\postcards-phase2.env with restricted
// permissions. No network request is made by this script.
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import http from "node:http";

const host = "127.0.0.1";
const targetFile = process.env.FOOD_PASSPORT_POSTCARDS_ENV_FILE
  ? resolve(process.env.FOOD_PASSPORT_POSTCARDS_ENV_FILE)
  : join(homedir(), ".food-passport", "postcards-phase2.env");
const targetDir = dirname(targetFile);
const pathToken = randomBytes(24).toString("base64url");
const expiresAt = Date.now() + 30 * 60 * 1000;
let submitted = false;

const headers = (type = "text/html; charset=utf-8") => ({
  "Content-Type": type,
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
});

const page = (body) => `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Culipassia Gemini Key 本机录入</title>
<style>body{margin:0;background:#0b131a;color:#f4efe4;font:16px/1.6 system-ui,sans-serif}main{max-width:520px;margin:0 auto;padding:24px 18px 40px}h1{font-size:22px;margin:0 0 8px}p{color:#b7c3ca;font-size:14px}label.field{display:block;margin:16px 0 6px;font-size:13px;color:#e5cd97}input[type=password]{box-sizing:border-box;width:100%;padding:12px;border:1px solid #38505e;border-radius:10px;background:#111e27;color:#fff;font:16px/1.4 ui-monospace,Consolas,monospace}button{width:100%;margin-top:20px;padding:13px;border:0;border-radius:10px;background:linear-gradient(140deg,#d7b66c,#a9853e);color:#10261e;font-weight:700;font-size:16px}.note{margin-top:18px;padding:12px;border:1px solid #3b3427;border-radius:10px;background:#1b1913;color:#d8c9a9;font-size:12px}.check{display:flex;gap:10px;align-items:flex-start;margin-top:16px;padding:12px;border:1px solid #38505e;border-radius:10px;background:#111e27;color:#e8e1d2;font-size:13px}.check input{margin-top:3px}.ok{color:#9fe0b6}.err{color:#ffb4a8}code{color:#f0dca7}</style>
<main>${body}</main></html>`;

function form(error = "") {
  return page(`<h1>Culipassia Gemini Key 本机录入</h1>
<p>一次性本机录入页面，仅监听 127.0.0.1。Key 不会显示在页面、日志或聊天中。</p>
${error ? `<p class="err">${error}</p>` : ""}
<form method="post" action="/${pathToken}">
<label class="field" for="key">Gemini API Key（GEMINI_API_KEY）</label>
<input id="key" name="GEMINI_API_KEY" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" required>
<label class="check"><input type="checkbox" name="confirm_probe" value="yes" required><span>我已核对：该 Key 所属 AI Studio 项目关联显示约 9,583 日元 Prepay 余额的账单账户、Billing Tier 为 Paid/Prepay、Auto-reload 已关闭；批准仅进行 Gemini Nano Banana 2.1 首轮真实测试，预算上限 300 日元，先做单张 1K 探针，不充值。</span></label>
<button type="submit">保存到本机安全文件</button>
</form>
<div class="note">文件位置：<code>%USERPROFILE%\\.food-passport\\postcards-phase2.env</code>（限制为当前用户读写）。<br>保存内容：<code>GEMINI_API_KEY</code>，并仅在本机配置中写入 <code>POSTCARDS_IMAGE_ENABLED=true</code>、<code>POSTCARDS_PROVIDER=gemini</code>、<code>POSTCARDS_RESOLUTION=1K</code>、<code>POSTCARDS_TOTAL_BUDGET_JPY=300</code>。其他行（含 Qwen/Wan 配置）保持不变。<br>页面 30 分钟后自动失效；保存后立即失效，请关闭页面。</div>`);
}

function saved() {
  return page(`<h1 class="ok">已安全保存</h1><p>Gemini Key 与 1K / 300 日元探针本机门禁已写入安全文件，Key 未回显。</p><p>请关闭此页面。下一步先运行离线预检，再由负责人批准执行单张 1K 探针。</p><p class="note">预检：<code>node scripts/postcards-provider-benchmark.mjs --dry-run</code></p>`);
}

function parseBody(request) {
  return new Promise((resolvePromise, reject) => {
    let data = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      data += chunk;
      if (data.length > 8192) reject(new Error("body too large"));
    });
    request.on("end", () => resolvePromise(new URLSearchParams(data)));
    request.on("error", reject);
  });
}

function validKey(value) {
  return typeof value === "string" && value.length >= 16 && value.length <= 512 && /^[A-Za-z0-9._~+/:-]+$/.test(value);
}

function upsertEnv(existingText, updates) {
  const lines = existingText ? existingText.split(/\r?\n/) : [];
  const seen = new Set();
  const output = [];
  for (const line of lines) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=/);
    if (!match || !Object.hasOwn(updates, match[1])) { output.push(line); continue; }
    const key = match[1];
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(`${key}=${updates[key]}`);
  }
  for (const [key, value] of Object.entries(updates)) {
    if (!seen.has(key)) output.push(`${key}=${value}`);
  }
  while (output.length && output.at(-1) === "") output.pop();
  return `${output.join("\n")}\n`;
}

function writeSecretFile(key) {
  mkdirSync(targetDir, { recursive: true, mode: 0o700 });
  let existing = "";
  if (existsSync(targetFile)) existing = readFileSync(targetFile, "utf8");
  const existingLines = existing;
  const updates = {
    GEMINI_API_KEY: key,
    POSTCARDS_IMAGE_ENABLED: "true",
    POSTCARDS_PROVIDER: "gemini",
    POSTCARDS_RESOLUTION: "1K",
    POSTCARDS_TOTAL_BUDGET_JPY: "300"
  };
  if (!/^\s*POSTCARDS_FX_USD_JPY=/m.test(existingLines)) updates.POSTCARDS_FX_USD_JPY = "150";
  if (!/^\s*POSTCARDS_DAILY_LIMIT=/m.test(existingLines)) updates.POSTCARDS_DAILY_LIMIT = "5";
  const header = existing ? "" : "# Culipassia Phase 2 local provider configuration. Do not commit or paste into chat.\n# Written by scripts/postcards-key-intake.mjs; Gemini probe gate enabled locally.\n";
  writeFileSync(targetFile, header + upsertEnv(existing, updates), { mode: 0o600 });
  try {
    const user = process.env.USERNAME || process.env.USER || "";
    if (user) execFileSync("icacls", [targetFile, "/inheritance:r", "/grant:r", `${user}:(R,W)`], { stdio: "ignore" });
  } catch { /* ACL best effort; file is still outside the repository */ }
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (Date.now() > expiresAt) {
      response.writeHead(410, headers("text/plain; charset=utf-8"));
      return response.end("expired");
    }
    if (request.method === "GET" && url.pathname === `/${pathToken}`) {
      response.writeHead(200, headers());
      return response.end(form());
    }
    if (request.method === "POST" && url.pathname === `/${pathToken}`) {
      if (submitted) {
        response.writeHead(409, headers("text/plain; charset=utf-8"));
        return response.end("already submitted");
      }
      const body = await parseBody(request);
      const key = (body.get("GEMINI_API_KEY") || "").trim();
      const confirmed = body.get("confirm_probe") === "yes";
      if (!validKey(key)) {
        response.writeHead(400, headers());
        return response.end(form("Key 格式无效：请检查是否粘贴完整（无空格/换行）。"));
      }
      if (!confirmed) {
        response.writeHead(400, headers());
        return response.end(form("请先勾选确认：已核对 Prepay 余额/账单归属、Auto-reload 关闭，并批准 300 日元以内单张 1K 探针。"));
      }
      try {
        writeSecretFile(key);
      } catch {
        response.writeHead(500, headers());
        return response.end(page(`<h1 class="err">保存失败</h1><p>无法写入本机安全文件，请检查路径权限后重试。未输出或记录 Key。</p>`));
      }
      submitted = true;
      response.writeHead(200, headers());
      response.end(saved());
      setTimeout(() => server.close(() => process.exit(0)), 300);
      return;
    }
    response.writeHead(404, headers("text/plain; charset=utf-8"));
    response.end("not found");
  } catch {
    response.writeHead(400, headers("text/plain; charset=utf-8"));
    response.end("bad request");
  }
});

server.listen(0, host, () => {
  const port = server.address().port;
  console.log(`OPEN_ON_THIS_COMPUTER: http://${host}:${port}/${pathToken}`);
  console.log("One-time local page expires in 30 minutes. Do not paste the key or URL into chats/logs.");
  setTimeout(() => server.close(() => process.exit(0)), 30 * 60 * 1000).unref();
});
