# Alpha 0.1 RC6.10 开放访问安全评估

日期：2026-12-09（日本时间）  
状态：**已部署 RC6.10**，构建 `55d85c68ea212dad7688`、部署
`360791b1-5e21-4583-95dc-cc1e1a479cfa`；RC6.8 `17762e9f` 保留为回滚基线。

## 1. 访问边界

公开（无需 Basic Auth）：

- 首页、`app/`、`assets/`、`data/` 公开静态资源与 `manifest.webmanifest`；
- `/version.json`、`/offline-worker.js`；
- `/api/account/*` 的现有账户动作，由各动作自己的会话、Origin、CSRF 挑战、
  Turnstile、邀请名单和限流保护；
- `/api/account/oauth-callback` 仅 GET，PKCE/state/一次性消费保护。

仍受 Basic Auth 保护：

- `/_worker.js`；
- `/api/admin/*`、`/api/internal/*`、`/api/diagnostic/*`、`/api/debug/*`；
- `/admin/*`、`/internal/*`、`/diagnostic/*`、`/debug/*`、`/private/*`、
  `/backups/*`、`/staging/*`。

若 `RESTRICTED_SITE_PASSWORD` 未配置，管理路径 fail closed 503；配置后无
Basic 凭据为 401，凭据正确也不提供管理内容（404）。

## 2. 已核查风险

- **静态泄露**：`dist/` 仅含 `app/`、`assets/`、`data/`、`index.html`、
  `manifest.webmanifest`、`robots.txt`、`version.json`、`offline-worker.js`；
  未发现 `server/`、`supabase/`、`docs/`、`release/`、`tests/`、`.env` 或密钥。
  公开 app 模块可被读取，但其中不含服务端密钥或账户数据。
- **源文件/Worker**：`/_worker.js` 不再公开；服务端密钥只在 Cloudflare env。
- **账户 API**：所有写操作保持 Origin 检查；OTP/注册/重置/密码登录使用邀请名单和
  多级限流；Turnstile 开关保留；Google 回调保留 state/PKCE；管理接口不在
  `handleAccount` 动作白名单。
- **邮件滥用**：非受邀邮箱不进入 `generate_link`/Resend；每邮箱 60 秒、每 IP
  12/10 分钟、全局 20/小时和 90/天预算仍在；密码重置/登录另有独立限流。
- **索引**：所有 HTML/静态/API 响应保留 `X-Robots-Tag: noindex, nofollow,
  noarchive`；`robots.txt` 仍 `Disallow: /`。
- **游客数据**：仍在本机 IndexedDB/localStorage；只有账户 API 和 OAuth 会访问网络。

## 3. 验证

```text
node --test                  183 通过 / 0 失败
tests/account.test.mjs       63 通过 / 0 失败
tests/security-public-id.test.mjs 3 通过 / 0 失败
tests/security-rpc-write-gate.test.mjs 2 通过 / 0 失败
workerd 运行时                 4 通过 / 0 失败
构建产物 workerd 冒烟          2 通过 / 0 失败
真实数据库集成（事务回滚）     4 用户场景通过
```

新增开放边界测试：公开首页/状态接口无 Basic Auth 为 200 + noindex；
`_worker.js`、`/api/admin`、`/api/internal`、`/private` 无凭据 fail closed；
OAuth callback 仅 GET 公开；管理路径凭据正确仍不返回内容；直接 RPC 对
`pending`、`password_set`、`password_required` 写入 fail closed。

## 4. 部署前人工确认

- 保留 `RESTRICTED_SITE_PASSWORD`（仅供管理路径）与三个 Auth Hook；
- 保留 `ACCOUNT_PILOT_EMAILS` 与 `fp_account.invited_emails` 同步；
- 应用 `20261210000000_public_id.sql`（RC6.9 引入，开放前必须）；
- 不在开放前移除 `noindex`，不解除管理路径 Basic Auth；
- 真实设备验证游客访问、OTP/Google 登录、邮件限流、管理路径 401。
