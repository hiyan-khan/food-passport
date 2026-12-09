#!/usr/bin/env node
// One-time local-only Supabase credential intake.
// The page is bound to 127.0.0.1, expires in 30 minutes, and never logs secrets.
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import http from "node:http";

const host = process.env.FOOD_PASSPORT_INTAKE_HOST || "127.0.0.1";
const projectRef = "ntlovpzuiurbhfnxgbql";
const targetDir = join(homedir(), ".food-passport");
const targetFile = join(targetDir, "supabase.env");
const pathToken = randomBytes(16).toString("base64url");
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

const page = (body) => `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Food Passport Supabase 授权</title>
<style>body{margin:0;background:#0b131a;color:#f4efe4;font:16px/1.6 system-ui,sans-serif}main{max-width:560px;margin:0 auto;padding:24px 18px 40px}h1{font-size:22px;margin:0 0 8px}p{color:#b7c3ca;font-size:14px}label{display:block;margin:16px 0 6px;font-size:13px;color:#e5cd97}input,textarea{box-sizing:border-box;width:100%;padding:12px;border:1px solid #38505e;border-radius:10px;background:#111e27;color:#fff;font:14px/1.5 ui-monospace,Consolas,monospace}textarea{min-height:92px;resize:vertical}button{width:100%;margin-top:20px;padding:13px;border:0;border-radius:10px;background:linear-gradient(140deg,#d7b66c,#a9853e);color:#10261e;font-weight:700;font-size:16px}.note{margin-top:18px;padding:12px;border:1px solid #3b3427;border-radius:10px;background:#1b1913;color:#d8c9a9;font-size:12px}.ok{color:#9fe0b6}.err{color:#ffb4a8}</style>
<main>${body}</main></html>`;

const form = (error = "") => page(`<h1>Food Passport Supabase 授权</h1>
<p>一次性本机录入。连接串和密码只写入本机安全文件，不发送到聊天或日志。</p>
${error ? `<p class="err">${error}</p>` : ""}
<form method="post" action="/${pathToken}">
<label for="template">Session pooler 连接串模板</label>
<textarea id="template" name="template" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="postgresql://postgres.${projectRef}:[YOUR-PASSWORD]@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres"></textarea>
<label for="password">数据库密码</label>
<input id="password" name="password" type="password" required autocomplete="new-password" autocapitalize="none" spellcheck="false">
<button type="submit">编码并保存到本机</button>
</form>
<div class="note">模板中的 <code>[YOUR-PASSWORD]</code> 会被替换为自动 URL 编码后的密码；不要在这里填写其他项目。保存后页面立即失效。文件位置：<code>%USERPROFILE%\\.food-passport\\supabase.env</code>。仅在同一台电脑打开。</div>`);

const saved = (dbUrl) => page(`<h1 class="ok">已保存</h1><p>连接串已写入本机安全文件。密码已自动 URL 编码，页面不会显示完整连接串。</p><p>可以关闭此页面。下一步由开发方运行只读预检。</p>`);

function encodePassword(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

function buildConnectionUrl(template, password) {
  if (typeof template !== "string" || typeof password !== "string") throw new Error("请输入连接串模板和密码");
  const trimmed = template.trim();
  if (!trimmed) throw new Error("连接串模板为空");
  if (!password || password.length > 256) throw new Error("密码为空或过长");
  const placeholder = /\[YOUR[-_ ]?PASSWORD\]|\{YOUR[-_ ]?PASSWORD\}|<YOUR[-_ ]?PASSWORD>/i;
  const replaced = placeholder.test(trimmed) ? trimmed.replace(placeholder, "FP_PASSWORD_PLACEHOLDER") : trimmed;
  let parsed;
  try { parsed = new URL(replaced); } catch { throw new Error("连接串格式无效"); }
  if (!/^postgres(ql)?:$/.test(parsed.protocol)) throw new Error("只接受 postgresql:// 连接串");
  if (!parsed.hostname || !parsed.username) throw new Error("连接串缺少用户名或主机");
  const hostOk = parsed.hostname.endsWith(".pooler.supabase.com") ||
    parsed.hostname === `db.${projectRef}.supabase.co`;
  if (!hostOk) throw new Error("连接串不是本项目允许的 Supabase 连接地址");
  if (!parsed.username.includes(projectRef) && parsed.hostname !== `db.${projectRef}.supabase.co`) {
    throw new Error("连接串用户名不包含本项目引用");
  }
  const path = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : "/postgres";
  const port = parsed.port ? `:${parsed.port}` : "";
  const query = parsed.search || "";
  const hash = parsed.hash || "";
  return `${parsed.protocol}//${parsed.username}:${encodePassword(password)}@${parsed.hostname}${port}${path}${query}${hash}`;
}

function parseBody(request) {
  return new Promise((resolve, reject) => {
    let data = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      data += chunk;
      if (data.length > 16384) reject(new Error("请求过大"));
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
      let dbUrl;
      try {
        dbUrl = buildConnectionUrl(body.get("template") || "", body.get("password") || "");
      } catch (error) {
        response.writeHead(400, headers());
        return response.end(form(String(error.message || "输入无效").replace(/[&<>"']/g, "")));
      }
      mkdirSync(targetDir, { recursive: true });
      writeFileSync(targetFile, [
        "# Food Passport Supabase credentials. Do not commit or paste into chat.",
        `SUPABASE_PROJECT_REF=${projectRef}`,
        `SUPABASE_DB_URL=${dbUrl}`,
        "# Optional for Management API preflight/Auth config:",
        "# SUPABASE_ACCESS_TOKEN=",
        ""
      ].join("\n"), { mode: 0o600 });
      try {
        const user = process.env.USERNAME || process.env.USER || "";
        if (user) execFileSync("icacls", [targetFile, "/inheritance:r", "/grant:r", `${user}:(R,W)`], { stdio: "ignore" });
      } catch { /* ACL best effort */ }
      submitted = true;
      response.writeHead(200, headers());
      response.end(saved(dbUrl));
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
  console.log(`OPEN_ON_PHONE: http://${host === "0.0.0.0" ? "127.0.0.1" : host}:${port}/${pathToken}`);
  console.log("One-time page expires in 30 minutes. Do not share this URL.");
  setTimeout(() => server.close(() => process.exit(0)), 30 * 60 * 1000).unref();
});
