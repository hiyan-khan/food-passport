# Alpha 0.1 验证码 503 根因与修复候选

日期：2026-12-09（日本时间）  
状态：**根因已在 Cloudflare Workers 真实运行时复现；RC2 修复候选已批准并推送到 release 分支，等待负责人手动部署**。

生产部署：`5d86a0f7-d376-4f44-8bd8-5afcf16af8f7`（仍运行旧候选）。

## 现象

P2 启用后：

- `/api/account/status` 返回 `{"available":true}`
- 网站「我的」正常显示登录入口
- 提交受邀 Gmail 后，`POST /api/account/otp` 返回 `HTTP 503 {"error":"account_unavailable"}`
- Cloudflare 实时日志：`wallTime=2`、`cpuTime=2`、`outcome=ok`、`exceptions=[]`、`logs=[]`
- Supabase API Gateway 没有 `fp_account_take_limit` 或 `generate_link` 请求
- `fp_account.attempts` 无新增行，`auth.users` 仍为 0

## 根因

服务端所有上游请求都使用了：

```js
fetch(url, { redirect: "error" })
```

Cloudflare Workers 当前运行时不接受 `redirect: "error"`。在真正发出网络请求之前，`Request` 构造就会抛出：

```text
TypeError: Invalid redirect value, must be one of "follow" or "manual"
("error" won't be implemented since it does not make sense at the edge;
use "manual" and check the response status code).
```

`server/account.mjs` 的顶层 `catch` 把这个异常统一转换成 503，因此表现为 2ms 内失败、没有任何 Supabase 或 Resend 请求。

Node.js 的 `fetch` 支持 `redirect: "error"`，所以原有 Node 测试全部通过；这是典型的“Node 模拟测试通过、Workers 真实运行环境失败”。

## 修复

### 服务端

- 所有 Cloudflare Workers 服务端上游请求从 `redirect: "error"` 改为 `redirect: "manual"`：
  - Supabase Auth / PostgREST 请求
  - Resend 发信请求
- 新增 `upstreamRequest()`：
  - 捕获 fetch 阶段的运行时/网络异常
  - 显式拒绝 `opaqueredirect` 和 301/302/303/307/308
  - 不跟随重定向，避免把 `apikey`、service key 或 Resend key 带到其他主机
- 浏览器端 `app/account/controller.mjs` 的 `redirect: "error"` 未改动；浏览器 Fetch 支持该模式。

### 脱敏诊断日志

新增统一失败日志，仅记录：

```json
{
  "event": "account_failure",
  "stage": "rate_limit_ip | rate_limit_email | rate_limit_hour | rate_limit_day | generate_link | generate_link_validation | email_render | resend | verify | session | refresh | state_read | state_write | ...",
  "category": "transport | upstream_redirect | upstream_rejected | invalid_json | invalid_provider_response | invalid_provider_otp | ...",
  "exception": "TypeError | AccountFailure | Redirect | Error",
  "upstreamStatus": 0
}
```

不记录：邮箱、IP、验证码、Cookie、Authorization、API Key、完整请求/响应正文、异常 message。

## 测试结果

### Node.js 回归

```text
node --test
tests 101
pass 101
fail 0
```

新增覆盖：

- 上游请求使用 `redirect: "manual"`
- 3xx 上游响应被拒绝，不被跟随
- 失败日志只包含 stage / category / exception / upstreamStatus
- 日志不包含测试邮箱、IP 或验证码

### Cloudflare Workers 真实运行时

使用 `@cloudflare/vitest-plugin` + workerd，而不是 Node 模拟：

```text
pnpm run test:workers
Test Files 1 passed
Tests 4 passed
```

覆盖：

- workerd 中 `new Request(..., { redirect: "error" })` 在发出网络前抛出 `Invalid redirect value`
- workerd 中 `redirect: "manual"` 被接受
- 完整 OTP 流程在 workerd 中返回 202
- 每个上游请求都携带 `redirect: "manual"`
- 失败日志字段严格受限，未包含邮箱、IP 或验证码

### 数据与构建

```text
node scripts/validate-data.mjs
tokyo: 156 unique stable IDs / 156 records
Valid manifest, 248 countries, 39 local cuisine nodes.

node scripts/build-restricted.mjs
tokyo: 150 searchable stores, 1 memorial entries (tokyo-2026-12-08-dietary-r1)
```

构建产物 `dist/` 共 115 个文件；`dist/_worker.js` 已确认只包含 `redirect: "manual"` 和脱敏失败日志。

### 构建产物 workerd 冒烟

直接加载 `dist/_worker.js`：

- 匿名请求 `/api/account/status` → 401，带 `X-Robots-Tag: noindex`
- 通过 Basic Auth 请求 `/api/account/status` → 200 `{"available":true}`

说明打包后的 Worker 能正常加载并保持访问保护。

## 修复候选包

```text
food-passport-alpha01-rc2-otpfix.zip
SHA-256: FDD6A0B2E89BF87889AC0FE94BECDEC24FE0569F28322C39E6042D54053B0E13
```

源码提交：

```text
9d9bf9a55b1ca6cfa61b27842f0cc9913bae3fe8
```

已推送到 `origin/release/alpha01-account-email-security`，未合并 `main`。该 ZIP 已批准，等待负责人手动部署；RC1/RC2 与回滚记录见 [构建包与回滚记录](./ALPHA01-RELEASE-ROLLBACK.md)。

## 部署与回滚

批准后：

1. 保持 `RESTRICTED_SITE_PASSWORD` 不变。
2. 保持两个 Auth Hook 不变，不修改远程数据库。
3. 用 rc2 ZIP 重新部署，不重新构建。
4. 部署后先验证匿名仍为 401，再确认 `/api/account/status` 为 `available:true`。
5. 用受邀测试邮箱重新请求真实验证码。

如异常：保持 Basic Auth，将 `ACCOUNT_ENABLED=false` 并重新部署受限包；不要单独关闭 Send Email Hook，不要解除访问保护，不要执行逆向数据库迁移。
