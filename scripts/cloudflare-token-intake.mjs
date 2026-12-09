#!/usr/bin/env node
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { homedir } from "node:os";
import { join } from "node:path";
import http from "node:http";

const host = process.env.FOOD_PASSPORT_INTAKE_HOST || "0.0.0.0";
const targetDir = join(homedir(), ".food-passport");
const targetFile = join(targetDir, "cloudflare.env");
const pathToken = randomBytes(8).toString("base64url");
const expiresAt = Date.now() + 30 * 60 * 1000;
let submitted = false;

function lanAddress() {
  for (const list of Object.values(networkInterfaces())) {
    for (const item of list || []) {
      if (item.family === "IPv4" && !item.internal) return item.address;
    }
  }
  return "127.0.0.1";
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
function headers(type = "text/html; charset=utf-8") {
  return {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
  };
}
function page(body) {
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Food Passport Cloudflare 授权</title>
<style>body{margin:0;background:#0b131a;color:#f4efe4;font:16px/1.6 system-ui,sans-serif}main{max-width:420px;margin:0 auto;padding:24px 18px 40px}h1{font-size:22px;margin:0 0 8px}p{color:#b7c3ca;font-size:14px}label{display:block;margin:16px 0 6px;font-size:13px;color:#e5cd97}input{box-sizing:border-box;width:100%;padding:12px;border:1px solid #38505e;border-radius:10px;background:#111e27;color:#fff;font:16px/1.4 system-ui,sans-serif}button{width:100%;margin-top:20px;padding:13px;border:0;border-radius:10px;background:linear-gradient(140deg,#d7b66c,#a9853e);color:#10261e;font-weight:700;font-size:16px}.note{margin-top:18px;padding:12px;border:1px solid #3b3427;border-radius:10px;background:#1b1913;color:#d8c9a9;font-size:12px}.ok{color:#9fe0b6}</style>
<main>${body}</main></html>`;
}
function form() {
  return page(`<h1>Food Passport 授权</h1>
<p>一次性本机录入。Token 不会显示、记录或发送到聊天。</p>
<form method="post" action="/${escapeHtml(pathToken)}">
<label for="token">Cloudflare Pages API Token</label>
<input id="token" name="CLOUDFLARE_API_TOKEN" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" required>
<label for="account">Cloudflare Account ID</label>
<input id="account" name="CLOUDFLARE_ACCOUNT_ID" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" required>
<button type="submit">保存到本机</button>
</form>
<div class="note">仅在同一可信 Wi-Fi 下使用。保存后本页立即失效；请关闭页面。Token 只写入本机 <code>%USERPROFILE%\\.food-passport\\cloudflare.env</code>，并限制文件权限。页面 10 分钟后自动失效。</div>`);
}
function saved() {
  return page(`<h1 class="ok">已保存</h1><p>授权已写入本机安全文件。关闭此页面即可。</p><p>下一步由开发方运行 <code>auth-check</code> 并部署 RC3。</p>`);
}
function parseBody(request) {
  return new Promise((resolve, reject) => {
    let data = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      data += chunk;
      if (data.length > 8192) reject(new Error("body too large"));
    });
    request.on("end", () => resolve(new URLSearchParams(data)));
    request.on("error", reject);
  });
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
      const token = (body.get("CLOUDFLARE_API_TOKEN") || "").trim();
      const accountId = (body.get("CLOUDFLARE_ACCOUNT_ID") || "").trim();
      if (token.length < 20 || !/^[0-9a-f]{32}$/i.test(accountId)) {
        response.writeHead(400, headers());
        return response.end(page(`<h1>输入无效</h1><p>请返回上一页检查 Token 和 Account ID。</p>`));
      }
      mkdirSync(targetDir, { recursive: true });
      writeFileSync(targetFile, `CLOUDFLARE_API_TOKEN=${token}\nCLOUDFLARE_ACCOUNT_ID=${accountId}\n`, { mode: 0o600 });
      try {
        const user = process.env.USERNAME || process.env.USER || "";
        if (user) execFileSync("icacls", [targetFile, "/inheritance:r", "/grant:r", `${user}:(R,W)`], { stdio: "ignore" });
      } catch { /* ACL is best-effort; file is still outside the repository */ }
      submitted = true;
      response.writeHead(200, headers());
      response.end(saved());
      setTimeout(() => server.close(() => process.exit(0)), 500);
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
  const address = host === "0.0.0.0" ? lanAddress() : host;
  console.log(`OPEN_ON_PHONE: http://${address}:${port}/${pathToken}`);
  console.log("One-time page expires in 30 minutes. Do not share this URL.");
  setTimeout(() => server.close(() => process.exit(0)), 30 * 60 * 1000).unref();
});
