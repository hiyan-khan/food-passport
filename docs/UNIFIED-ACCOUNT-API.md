# Web / Android / iOS 统一账户 API：安全审计、契约与人工配置

日期：2026-12-29（第三轮更新：合并正式 RC6.26 基线；2026-12-31 最终收尾更新：合并至 `origin/main` `b0a9e9e`，含 Admin V2.0.5–V2.0.7；真机验收整改：全局菜单与外观主题；账户图标整改：Culipassia V1.0 官方独立图形 Logo）<br>
状态：**开发分支实现、第二轮安全复核、隔离测试、正式基线与管理员后台基线合并（本地合并提交 `9fc9e8f`）、真机验收整改（提交 `3f1522b`）、账户图标整改（提交 `d5f6fa7`）、最终回归（Node 367/367、Workers 6/20、built 4/4、PostgreSQL 1/1、浏览器回归与正式站只读 33/33）与配置核对完成；最终候选 build `ad515367bb90950d150b`（未部署生产，自动预览受 Access 保护）；生产未部署账户分支，未修改生产数据库/Auth 配置/真实用户数据。**<br>
实现分支：`development/unified-account-api`（已合并正式 `origin/main` 至 `b0a9e9e`，本地合并提交 `9fc9e8f`，真机验收整改提交 `3f1522b`，账户图标整改提交 `d5f6fa7`；仍为独立开发分支，不合并 `main`、不部署生产）。<br>
当前 Android 只读基线：`D:\projects\culipassia-android` 的 `feature/phase-1.3-full-web-parity`，HEAD `4961f51`（含 `03efa1c` 全链路 UID/打卡/收藏/护照/印章/重印/三向冲突测试与 Phase 1.3 收尾归档；初始审计基线为 `51fc05e`，本轮未修改 Android 文件）。`NATIVE-ACCOUNT-API-SPEC.md`、`CulipassiaAccountApiClient.kt`、`GoogleCredentialHelper.kt` 持续作为对接规范。

> 逐步后台操作教程（登录哪个后台、菜单、字段、Client ID、Debug/Release SHA-1、验证与回滚）见单独文档：[统一账户 API 真实隔离联调配置教程](ACCOUNT-API-REAL-INTEGRATION-SETUP.md)。隔离联调前 8 项核查与历史 Preview 整改方案见 [ACCOUNT-API-ISOLATION-REVIEW.md](ACCOUNT-API-ISOLATION-REVIEW.md)；Android 对齐契约见 [ACCOUNT-API-ANDROID-ALIGNMENT.md](ACCOUNT-API-ANDROID-ALIGNMENT.md)。本文保留安全审计结论、API 契约与配置摘要。

---

## 1. 总体结论

- 统一账户仍以 **Supabase Auth + `fp_account` schema + Cloudflare Pages `/api/account/*` BFF** 为唯一权威。Android / iOS 只持有 Supabase 用户级 Access/Refresh Token，**不内置** Google Client Secret、`service_role` 或数据库凭据，也不直连 Supabase。
- Web 的 HttpOnly Cookie 登录、OAuth PKCE 回调、邀请/密码门槛、snapshot v3 同步、邀请白名单、Auth Hooks、RLS 与既有账户 RPC 均保留；**无数据库迁移、无表结构/权限变更**。
- 新增原生入口 `POST /api/account/google-id-token`、`POST /api/account/token-refresh`，以及既有 `/api/account/*` 的严格互斥 Bearer 模式。原生请求永不返回 `Set-Cookie`。
- 原生功能默认关闭：需显式设置 `ACCOUNT_NATIVE_ENABLED=true`、`ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES`（`aud` 白名单）与 `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`（`azp` 白名单，未来 iOS 用 `ACCOUNT_GOOGLE_IOS_CLIENT_IDS`）。未启用时 `/status` 两个开关为 `false`，原生入口 fail-closed 返回 `503 account_unavailable`。
- 同一 Google 账户无论经 Web OAuth 还是 Android/iOS ID Token 登录，都由 Supabase Auth 的同一 Google `sub` / 邮箱关联到同一个 `auth.users.id`，由既有 `fp_account_read` 返回同一永久 10 位 UID 与同一 snapshot；代码未创建第二用户库或第二 UID 体系。
- **隔离测试后端**：`food-passport-preview` Preview 已由负责人配置 15 个基础测试变量（旧 dev 测试 URL、`ACCOUNT_TEST_MODE=true`、精确 `ACCOUNT_TEST_ALLOWED_HOSTS`、Google Staging Web `aud` 与 Android Debug `azp`、`staging.culipassia.com` 测试发信域与 `RESEND_API_KEY` Secret 等），但截至 2026-12-31 收尾核对：`ACCOUNT_ENABLED`、`ACCOUNT_NATIVE_ENABLED`、`ACCOUNT_GOOGLE_ENABLED`、`ACCOUNT_AUTH_MAIL_HOOK_READY` **仍为 false**，仍缺 `ACCOUNT_RATE_SECRET`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、邀请闸门与 `ACCOUNT_EMAIL_UI_ENABLED=false`；精确主机 `/api/account/status` 仍 302 至 Cloudflare Access，账户 API 仍 fail-closed 关闭、不会写任何数据库。`food-passport` 生产项目 Preview 已整改（4 键、账户关闭、6 个历史 Preview 部署删除）；Production 配置未动，正式站为 `rc6.26-admin-v2.0.7` build `46ed68eac36d587d7a5a` / sourceCommit `3fb92cd47dc2f8f55f5485658d19005f21f77f4a` / 部署 `fed4586f-de75-4c63-a1c3-a9460223644e`（`/api/account/status` 仍仅返回旧字段，无 native 字段；详见 `ACCOUNT-API-REMEDIATION-REPORT-2026-12-29.md` 与 `ACCOUNT-API-STAGING-CONFIG-CHECK-2026-12-29.md`）。
- **尚未执行**：旧 dev 已完成只读 SQL 审计、DPAPI/EFS 加密备份、本地隔离恢复验证与 16 个加性账户迁移（原有 31 表数据指纹未变，`google=false`、三个 Hook 未启用、新增账户表为空）；仍待负责人审批后执行旧 dev Google Provider 与 Auth Hooks 测试配置、插入 2 个测试邮箱、补齐 Preview 缺失变量、翻四个开关与精确 Access `/api/account/*` 例外，然后进行真实 Google ID Token/Refresh、发信、Web/Android 同步与邀请验收（方案见 [ACCOUNT-API-STAGING-ENABLEMENT-PLAN.md](ACCOUNT-API-STAGING-ENABLEMENT-PLAN.md)）。另：最新只读探测 `culipassia.com/offline-worker.js` 已为 `no-cache` / `DYNAMIC`，`/version.json` 为 `no-store` / `DYNAMIC`；版本化 `/offline-worker-<build>.js` 当前匿名返回 `200 text/html` SPA 回退（不再 302，亦非实际 Worker），正式部署后需复核实际 Worker 字节与缓存头（见 `CLOUDFLARE-CACHE-RULE.md`）。

---

## 2. 第二轮复核结论与 Android 客户端核对

### 2.1 已确认安全的设计（保留并复用）

- Android 使用 AndroidX Credential Manager + `GetGoogleIdOption.setServerClientId(...)`，客户端 `SecureRandom` 生成 32 字节 `rawNonce`（十六进制），将 `SHA-256(rawNonce)` 交给 Google，并把 `rawNonce` 发给 BFF；与 Supabase 文档（Google 场景对 raw nonce 做 SHA-256 并比对 token 的 `nonce`）一致。
- Android `CulipassiaAccountApiClient` 只访问配置的 BFF `/api/account/*`，`followRedirects(false)`，不伪造 Web `Origin`，仅发送 `Authorization: Bearer` 与 `X-Culipassia-Client`；无 Cookie 请求。其单元测试包含并发请求只触发一次刷新（单飞 Mutex）与乐观锁重试。
- Android Token 存储 `AndroidKeystoreTokenStore` 使用 Android Keystore AES-256-GCM 加密后写入 `noBackupFilesDir/culipassia_session.enc`；Manifest `allowBackup="false"`，`backup_rules.xml` / `data_extraction_rules.xml` 排除 file/database/sharedpref；未发现日志打印 Token。
- Refresh 使用协程 `Mutex` 单飞，只有一枚并发请求真正消费 Refresh Token；401 时最多刷新并重放一次。
- 客户端快照序列化与 Web `accountSnapshot()` 对齐（`schemaVersion: 3`，字段白名单），服务端继续以 `accountSnapshot()` + `fp_account_write()` 双重校验。

### 2.2 审计发现、修正与实现决策

| 发现 | 处理 |
| --- | --- |
| Android 规格建议“把 Android OAuth Client ID 登记到 Supabase Authorized Client IDs 作为 `aud`”。实际 Credential Manager `setServerClientId` 生成 token 的 `aud` 是 **Web/server Client ID**，Android OAuth Client ID 体现在 `azp`，用于 Google Play services 校验调用 App 包名/SHA-1。 | 本地 BFF 验签同时校验 `aud ∈ ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` 与 `azp ∈ ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`（iOS 未来用 `ACCOUNT_GOOGLE_IOS_CLIENT_IDS`）；Supabase Authorized Client IDs 登记 Web/server Client ID。Android 源在 Google Cloud 创建 Android OAuth Client（Debug 包名 `com.culipassia.app.debug` + Debug SHA-1；未来 Release `com.culipassia.app` + Release/Play App Signing SHA-1），其 Client ID 只进 `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`，不作为 `setServerClientId`。 |
| 原规格只列了 `google-id-token` / `token-refresh` 与 Bearer 既有接口，但 Android 客户端已实现 `password-login`、`otp`、`verify` 的原生无 Origin 调用，并期望 JSON Token 回复。 | 不改变 Web 响应；新增“原生预认证模式”：无 `Origin`、无 `__Host-fp-*` Cookie、`Content-Type: application/json` 且带合法 `X-Culipassia-Client: android/...`（未来 `ios/...`）时，既有预认证接口返回 Bearer Token JSON 且不设置 Cookie。Header 仅用于区分响应形态，不作为授权信任依据；浏览器跨站无法设置该自定义头且会带 Origin。 |
| Android 端未实现密码设置 UI；在 `ACCOUNT_PASSWORD_ENABLED=true` 时，非 Google 无密码邮箱通过原生 OTP 验证会得到 `passwordRequired: true`，随后 `state/nickname/review` 返回 `403 registration_incomplete`。 | 服务端保留 Web 同一密码门槛，不放行绕过。后端已支持原生 `password-code` / `password-set`（及 `reset-verify` 的 `resetToken`）带会话绑定的 `challengeToken`；Android 若开放邮箱验证码登录，需由 Antigravity 补齐设置密码 UI 或明确只开放 Google / 密码登录。首次联调建议测试后端设 `ACCOUNT_PASSWORD_ENABLED=false`。 |
| Android `logout()` 直接使用当前 Access Token；若已过期，服务端返回 401，客户端仍清除本地 Token（`runCatching`），但服务端会话未被 `scope=local` 吊销，直到 Refresh Token 过期/轮换。 | 不构成数据越权；服务端按规格返回 401。建议 Android 在登出前先尝试刷新一次，或接受该会话自然过期。此客户端改动不在本仓库范围。 |
| 原规格未明确 Google ID Token 的服务端验签位置；只依赖 Supabase 转发校验虽可行，但缺少 BFF 侧独立的签发方/受众/有效期/重放防线。 | 在 BFF 增加独立 RS256/JWKS 验签模块 `server/google-id-token.mjs`：本地校验 `alg=RS256`、`kid`、`iss`（Google 两种合法值）、`aud` 白名单、`azp` 授权方白名单、`exp/iat/nbf`、`sha256(rawNonce)` 与签名；随后仍转发 Supabase `grant_type=id_token`（双重校验）。 |
| 单实例内存重放缓存无法在多个 Worker 实例间共享；并发重复提交可能同时通过。 | 以现有 PostgreSQL `fp_account_take_limit` 的原子 `INSERT ... ON CONFLICT DO UPDATE ... RETURNING count` 作为共享重放桶：ID Token 原文 HMAC 后 65 分钟最多 1 次；跨 Worker/并发请求由数据库行锁串行化。新增真实 PostgreSQL 并发测试与 BFF 并发测试证明只有一个成功。 |
| Refresh Token 轮换/并发刷新若配置过严（如 reuse interval=0）会在网络重试或并发时误吊销整个会话；BFF 也不能假设 Supabase 只返回一次。 | 客户端继续单飞；BFF 不缓存 Refresh Token，每次转发 Supabase，刷新后用新 Access Token 调 `/auth/v1/user` 并复检邀请；人工配置**保留 Supabase 默认 10 秒 reuse interval**（不要设为 0），并发/短时重复请求由 Supabase 返回当前有效令牌，超过窗口的旧 Token 重放触发重用检测并被 BFF 映射为 `401 session_expired`。 |
| 邀请撤销后，既有 Access Token 在过期前仍可能调用不经过 `fp_account_is_invited()` 的 BFF 动作（`locale`、`password-code`、`password-set`、`delete-code` 在 locale 更新前；`nickname`/`delete`/`review` 也有上游写入前窗口）。 | 新增 `INVITE_GUARDED_ACTIONS`（`locale`/`password-code`/`password-set`/`delete-code`/`delete`/`nickname`/`review`）：这些动作先执行 BFF 邀请检查，未受邀返回 `403 invite_required`，不再产生元数据写入/发信/改密/删除；`fp_account_read/write/nickname` 返回 401/403 时映射为 `401 authentication_required` / `403 invite_required`。`logout` 仍允许撤销本地会话。Token Hook 仍阻止刷新；未过期 Access Token 的剩余有效期上限建议设 900 秒。 |
| 原生敏感操作复用 Web HMAC 挑战时，Web Cookie 挑战未绑定会话且删除挑战未消费 nonce。 | 原生路径使用独立校验函数：`delete`/`password` 挑战绑定 `userId + email + code + SHA-256(access_token)`，`reset` 挑战绑定 `userId + email + SHA-256(access_token)`，600 秒 TTL；`delete`/`password`/`reset` 成功后通过既有 `fp_account_take_limit` 原子消费 nonce（15 分钟/1 次）。Web 既有 Cookie 挑战语义保持不变，避免影响在途 Web 会话。 |
| 原生模式若只信任请求头或 JSON 字段中的邮箱/UID 会绕过邀请制。 | 原生 Google 登录在写入任何 metadata/profile/UID/昵称前，先以新会话调用 `/auth/v1/user` 获取权威 Google identity、已验证邮箱；`inviteStatus` 三态（true/false/unknown）明确区分，false → 撤销 `scope=global` 后 403 `invite_required`，unknown/错误 → 撤销后 503 fail-closed。profile/UID 由既有 `fp_account_read` 触发器创建。 |
| Snapshot v3 在并发 Worker 下若只靠先读后写可能丢数据。 | 未改 Web 同步语义：`fp_account_write` 用 `SELECT ... FOR UPDATE` 行锁 + `revision` 乐观锁，冲突返回 `{conflict:true, revision}` 不覆盖；客户端 `syncAccount` 最多 4 次读取-三方合并-重写。新增真实 PostgreSQL 并发测试：两个连接同 revision 写入只有一方成功，另一方冲突；按新 revision 合并重试后两方收藏均保留，过期 revision 继续被拒绝。 |
| 预览环境可能误连生产 Supabase / 共享 Preview 环境意外启用其他分支。 | 已执行限定整改：`food-passport` Preview 关闭账户并移除生产密钥、删除 6 个历史 `alpha01-qa` Preview 部署（Production 未动，见整改报告）。代码侧加严：`ACCOUNT_TEST_MODE=true` 时拒绝生产 Supabase（即使同时填测试 URL）、`ACCOUNT_TEST_SUPABASE_URL` 缺失/非法/不一致 fail-closed、必须精确命中 `ACCOUNT_TEST_ALLOWED_HOSTS`（禁止通配；缺失/不匹配 fail-closed），非法 `ACCOUNT_TEST_MODE` 值也 fail-closed；共享 `food-passport-preview` Preview 环境中仅精确联调分支 hostname 生效，其他预览分支/部署 hash 域名的 status available=false / 账户接口 503。 |

### 2.3 安全边界核对清单

- **签发方/受众/授权方/有效期**：BFF 校验 Google `iss`、`aud` ∈ `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES`、`azp` ∈ 对应平台（Android `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`，iOS `ACCOUNT_GOOGLE_IOS_CLIENT_IDS`）、`exp > now`、`nbf/iat` 合理且 `exp - iat <= 3660s`；Supabase 再次校验签名、受众白名单与 nonce。
- **签名与算法**：仅接受 `RS256`；拒绝 `none`、`HS256`、未知 `kid`、错误签名、畸形 JWT/JWKS。Google JWKS 缓存（生产默认按 `Cache-Control max-age` 限制 60–3600 秒；未知 `kid` 最多每 30 秒强制刷新一次，防放大）。
- **重放**：Google ID Token 以 HMAC 后的 token 作为 `fp_account_take_limit` key，65 分钟窗口最多 1 次；PostgreSQL 行锁保证多 Worker 并发只有一个请求通过；重复/并发失败返回 `401 invalid_credentials` 且不调用 Supabase 交换。Supabase Refresh Token Rotation + Reuse Detection（默认 10 秒 reuse interval）处理并发/重放；原生挑战 token 由 15 分钟 consume 窗口防并发重放。
- **邀请名单/Auth Hook/RLS**：
  - 保留 `fp_account.invited_emails`、`fp_account_require_invited_token`、`fp_account_allow_invited_user`、`fp_account_deny_direct_auth_email` 与所有既有迁移（未新增 SQL）。
  - `fp_account_require_invited_token` 对所有非匿名签发路径（含 `id_token`、`token_refresh`）按邀请表放行/拒绝；`fp_account_read/write/nickname` 内 `fp_account_is_invited()` 二次守卫；表保持 RLS 与角色最小权限。
  - 原生 Google 登录/刷新额外做 BFF 邀请检查，失败时撤销 Supabase 会话（`logout?scope=global`）；`locale/password-code/password-set/delete-code` 额外 BFF 邀请守卫；RPC 403 映射 `invite_required`。
  - 残余边界：Supabase Access Token 为短命 JWT，邀请被移除后当前 Access Token 在过期前仍可调用 Supabase 直连 Auth/Storage 能力（不经过 BFF）；建议 JWT expiry 900 秒并保留 Token Hook/RPC 守卫；确需立即吊销全部会话时由负责人在 Supabase 管理端撤用户会话。
- **快照 v3**：`POST /state` 仍经过 `accountSnapshot()` 白名单与 `fp_account_write()`（`schemaVersion===3`、≤256KB、禁止 `photoData/gps/email`、墓碑/重印不变式、乐观锁 revision）。原生与 Web 写同一 `fp_account.profiles` 行；真实 PostgreSQL 并发测试验证冲突不覆盖、重试合并保留双方数据。
- **令牌与日志**：Access/Refresh Token、ID Token、nonce、OTP、challengeToken、邮箱不写入 `console.error`；`reportFailure` 仅输出 `event/stage/category/exception/upstreamStatus`。原生响应无 `Set-Cookie`，`Vary: Cookie, Authorization` 保持。
- **CSRF/模式互斥**：同时携带 `Authorization: Bearer` 与任一 `__Host-fp-*` Cookie → 400 `invalid_auth_mode`（含 `/status`）；`google-id-token`/`token-refresh` 出现 Bearer 或 Cookie → 400 `invalid_auth_mode`；Web Cookie POST 仍严格校验 `Origin === URL.origin`；Web OAuth PKCE/state/cookie 流程未改；原生预认证仅在无 Origin、无 Cookie、带合法客户端头时启用，且受 `ACCOUNT_NATIVE_ENABLED` 总开关约束。
- **限流**（复用 `fp_account_take_limit`，key 均为 HMAC 后 `scope:64hex`）：
  - `google-id-token`：IP 10 分钟 20 次 + ID Token 65 分钟 1 次（重放）。
  - `token-refresh`：IP 10 分钟 120 次 + Refresh Token 10 分钟 20 次。
  - 既有 OTP/密码/验证/删除等限制保持不变；删除/密码/重置 consume 为 15 分钟 1 次。
- **功能开关**：`ACCOUNT_NATIVE_ENABLED` 未设置或非 `"true"` 时所有新原生路径关闭；`ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` 或对应平台 `azp` 白名单为空时该平台 Google 原生登录关闭并返回 503；Bearer 仍可用于密码登录（若原生已开启）。
- **测试源白名单**：非测试模式只接受生产 Supabase 主机；`ACCOUNT_TEST_MODE=true` 时必须拒绝生产 Supabase、`ACCOUNT_TEST_SUPABASE_URL` 合法且与 `SUPABASE_URL` 完全一致、请求 hostname 精确在 `ACCOUNT_TEST_ALLOWED_HOSTS` 中；缺失/不一致/非法/非白名单 host 一律 fail-closed（`liveConfig` null）。

---

## 3. 统一 API 契约

### 3.1 通用约定

- Base URL：`https://culipassia.com`（正式）；联调用独立预览域名（例如 `https://development-unified-account.food-passport-preview.pages.dev`，仅测试后端）。
- 原生请求头：
  - `Content-Type: application/json; charset=utf-8`（带 body 的 POST）。
  - `X-Culipassia-Client: android/<version>` 或 `ios/<version>`（仅分类/原生预认证响应识别；正则 `^(android|ios)/[A-Za-z0-9._+-]{1,40}$`）。
  - 已认证接口：`Authorization: Bearer <accessToken>`（不发送 Cookie、不发送 Origin）。
- 通用响应头：`Cache-Control: no-store`、`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`X-Robots-Tag: noindex, nofollow, noarchive`、`Vary: Cookie, Authorization`。原生模式无 `Set-Cookie`。
- 错误体统一：`{ "error": "<code>" }`。常见状态码：
  - `400 invalid_request`（字段缺失/格式非法）、`invalid_body`、`invalid_snapshot`、`invalid_credentials`（密码错误）、`invalid_code`（OTP/删除挑战失败）、`invalid_auth_mode`（Cookie/Bearer 混用或原生专用接口携带 Cookie/Bearer）。
  - `401 authentication_required`（Bearer 无效/过期需刷新、RPC 401）、`invalid_credentials`（Google ID Token 无效）、`session_expired`（Refresh Token 失效/重放）。
  - `403 invalid_origin`（Web POST Origin 不匹配）、`oauth_unavailable`、`invite_required`（未受邀/邀请撤销/邀请 RPC 403）、`registration_incomplete`、`reauthentication_required`、`captcha_required`、`captcha_unavailable`（503）。
  - `429 rate_limited`；`503 account_unavailable`（原生未启用、配置缺失、上游/网络/邀请查询异常，均 fail-closed）。

### 3.2 认证模式判定

| 请求特征 | 模式 | 行为 |
| --- | --- | --- |
| `Authorization: Bearer …` 且无 `__Host-fp-*` Cookie | Native Bearer | 仅允许 `session/state/nickname/locale/review/logout/delete-code/delete/password-code/password-set`；免 Origin；无 Set-Cookie；不自动刷新。 |
| Bearer 与任一 `__Host-fp-*` Cookie 同时存在 | 冲突 | `400 invalid_auth_mode`（包括 `/status`）。 |
| 有 `__Host-fp-*` Cookie、无 Authorization | Web | 既有 Cookie 会话/自动刷新/Set-Cookie；POST 必须同源 Origin。 |
| 无 Authorization、无 Cookie、`Origin === URL.origin` | Web（预认证） | 既有 OTP/注册/密码登录/重置等返回既有 Web JSON + Set-Cookie。 |
| 无 Authorization、无 Cookie、无 Origin、`X-Culipassia-Client` 合法 | Native 预认证（仅当 `ACCOUNT_NATIVE_ENABLED=true`） | 仅 `otp/register/reset/verify/reset-verify/password-login`；返回原生 JSON；无 Set-Cookie；原生关闭时 503。 |
| 无 Origin、无合法客户端头，或 `google-id-token`/`token-refresh` 携带 Cookie/Bearer | 拒绝 | 预认证 → `403 invalid_origin`；原生专用接口 → `400 invalid_auth_mode`。 |

### 3.3 `GET /api/account/status`

保持原字段并新增：

```json
{
  "available": true,
  "captchaRequired": false,
  "captchaSiteKey": "",
  "passwordEnabled": true,
  "googleEnabled": true,
  "emailUiEnabled": false,
  "nativeBearerEnabled": true,
  "nativeGoogleIdTokenEnabled": true
}
```

- `nativeBearerEnabled = ACCOUNT_NATIVE_ENABLED === "true" && liveConfig 有效`。
- `nativeGoogleIdTokenEnabled = nativeBearerEnabled && googleEnabled && ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES 非空 && ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS 非空`。
- 未配置/配置不完整时上述两字段为 `false`；不会返回任何 secret；不暴露测试后端地址。

### 3.4 `POST /api/account/google-id-token`

请求（最大 8192 字节）：

```json
{
  "idToken": "<Google OIDC RS256 JWT>",
  "nonce": "<32 字节随机数的十六进制或 base64url，32–128 字符>",
  "platform": "android",
  "locale": "zh-CN"
}
```

`platform` 仅接受 `android` / `ios`；`nonce` 匹配 `^[A-Za-z0-9_-]{32,128}$`（Android 当前发送 64 位十六进制）。`idToken` 长度 32–4096。`aud` 必须在 `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` 中；`azp` 必须在平台对应白名单中（Android：`ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`；iOS：`ACCOUNT_GOOGLE_IOS_CLIENT_IDS`）。

成功 `200`（无 Cookie）：

```json
{
  "authenticated": true,
  "tokenType": "Bearer",
  "accessToken": "<supabase_user_access_jwt>",
  "refreshToken": "<supabase_refresh_token>",
  "expiresIn": 900,
  "expiresAt": 1798470000,
  "user": {
    "authenticated": true,
    "id": "<auth.users.id uuid>",
    "email": "user@example.com",
    "nickname": "Culipassia",
    "uid": "1234567890",
    "emailLocale": "zh-CN",
    "registration": "complete",
    "hasPassword": false,
    "google": true,
    "passwordRequired": false,
    "passwordSetup": false
  }
}
```

- `expiresIn` 取自 Supabase `expires_in` 并钳制在 1–3600 秒（缺省 900）；`expiresAt = floor(now/1000) + expiresIn`。
- 首次受邀 Google 用户：先检查邀请，再补全 `app_metadata`（`food_passport_registration:"complete"`、`food_passport_password_required:false`、无真实密码时 `food_passport_passwordless:true`）；若 user_metadata 无 `email_locale` 则写入请求 locale；调用 `fp_account_read` 创建 profile/永久 UID；无昵称时按 Web 同一清洗规则（`defaultNickname`，32 字符、过滤危险 Unicode 控制/双向字符、兜底 `Culipassia`）调用 `fp_account_nickname`。
- 已有同 Google 账户：沿用原 `auth.users.id`、UID、昵称、snapshot、revision，不重置密码/元数据。
- 失败：`400 invalid_request`、`401 invalid_credentials`（本地验签失败/过期/受众/授权方/签发方/nonce/重放/Supabase 拒绝）、`403 oauth_unavailable`（Google 开关关闭）、`403 invite_required`（明确未受邀，已撤销会话）、`429 rate_limited`、`503 account_unavailable`（原生/受众/授权方配置缺失、Google JWKS 不可用、上游 5xx、邀请查询未知，均 fail-closed 并撤销已创建会话）。

### 3.5 `POST /api/account/token-refresh`

请求（最大 4096 字节，无 Authorization/Cookie）：

```json
{ "refreshToken": "<refresh_token>" }
```

成功 `200`（无 Cookie、无 `user` 字段，客户端保留原 userId）：

```json
{
  "authenticated": true,
  "tokenType": "Bearer",
  "accessToken": "<new_access_token>",
  "refreshToken": "<rotated_refresh_token>",
  "expiresIn": 900,
  "expiresAt": 1798470900
}
```

- 顺序：校验格式 → IP 与 Refresh Token 限流 → Supabase `grant_type=refresh_token` → 用新 Access Token 调 `/auth/v1/user` 校验同一 userId/邮箱 → 邀请检查 → 返回轮换后的令牌。
- 旧 Refresh Token 失效 / 超出 reuse interval 的重放 / Token Hook 拒绝 → `401 session_expired`；受邀被撤销 → 撤销新会话（`scope=global`）并返回 `401 session_expired`；邀请未知/上游 5xx/网络异常 → 撤销新会话并返回 `503 account_unavailable`；限流 → `429 rate_limited`；格式非法 → `400 invalid_request`。
- 并发说明：Supabase 默认 10 秒 reuse interval 内重复使用刚轮换的 Refresh Token 属于受容忍的重试；Android 客户端继续用 Mutex 单飞；BFF 不做额外进程内锁，不保存 Refresh Token；超过 reuse interval 的旧 Token 重放由 Supabase 吊销 Token Family。
- 服务端不保存 Refresh Token；Supabase 必须人工开启 Refresh Token Rotation + Reuse Detection（见第 7 节与教程）。

### 3.6 Native Bearer 既有接口

| 接口 | 方法 | Native 行为 |
| --- | --- | --- |
| `/api/account/session` | GET | 校验 Bearer → `/auth/v1/user` + `fp_account_read`；成功 200 返回与 Web 相同字段（含永久 UID/昵称/`passwordSetup:false`）；无效 → `401 authentication_required`（Web 仍返回 200 `{authenticated:false}`）；RPC 401/403 分别映射 `authentication_required`/`invite_required`。 |
| `/api/account/state` | GET | 校验 Bearer 与注册完成态；返回 `fp_account_read` 的 `{nickname,snapshot,revision,uid}`；未完成 → `403 registration_incomplete`；RPC 401/403 映射同上。 |
| `/api/account/state` | POST | `{expectedRevision, snapshot}`（最大 272000 字节）；`accountSnapshot()` + `fp_account_write`；返回 `{conflict,revision}`；冲突仍 200 `conflict:true`；非法快照 400；RPC 403 → `invite_required`。 |
| `/api/account/nickname` | POST | `{nickname}`；`validNickname`；必要时补全注册态（与 Web 同一规则）；调 `fp_account_nickname`；返回 `{nickname}`；RPC 403 → `invite_required`。 |
| `/api/account/locale` | POST | 先邀请守卫；`{locale}`；更新 Supabase `user_metadata.email_locale`，返回 `{emailLocale}`。 |
| `/api/account/review` | POST | 需 `ALPHA_REVIEW_DB_ENABLED=true`、注册完成、邀请有效、限流 10 次/小时；体同 Web `validateReview`，调 `fp_alpha_submit_review`。 |
| `/api/account/logout` | POST | `{}`；调用 Supabase `/auth/v1/logout?scope=local`，返回 `{signedOut:true, sessionRevoked:boolean}`；不影响其他设备/Web 会话；邀请被撤销时仍允许登出。 |
| `/api/account/delete-code` | POST | 先邀请守卫；`{locale}`；保存 locale、发送删除 OTP，返回 `202 {accepted:true,retryAfter:60,challengeToken:"v1...."}`（绑定当前会话，600s）。 |
| `/api/account/delete` | POST | `{code, challengeToken}`；校验会话绑定挑战 + `verifyOtp` + `fp_account_take_limit(delete_consume, 15min/1)` → 管理员删除当前 userId；成功 `{deleted:true}`。 |
| `/api/account/password-code` | POST | 先邀请守卫；需 `ACCOUNT_PASSWORD_ENABLED=true`；发送密码 OTP，返回 `202 {accepted:true,retryAfter:60,challengeToken}`（绑定当前会话，600s）；Turnstile 开启时需 `captchaToken`。 |
| `/api/account/password-set` | POST | 先邀请守卫；需密码开启；普通改密传 `{password,currentPassword}`；首次设密传 `{password,code,challengeToken}`（来自 `password-code`）；重置传 `{password,reset:true,challengeToken}`（来自 `reset-verify` 的 `resetToken`）；成功返回 `{passwordSet:true,hasPassword:true}`，重置返回 `{passwordSet:true,signedOut:true}` 并 `logout?scope=global`。 |

### 3.7 Native 预认证兼容接口

仅在 3.2 的 Native 预认证条件且 `ACCOUNT_NATIVE_ENABLED=true` 下启用，响应无 Cookie：

| 接口 | 请求 | 原生响应 |
| --- | --- | --- |
| `/api/account/password-login` | `{email,password[,captchaToken]}` | 成功 200 `{authenticated:true,tokenType:"Bearer",accessToken,refreshToken,expiresIn,expiresAt,user:{…}}`；失败 400 `invalid_credentials` / 429 `rate_limited` / 401 `authentication_required`。 |
| `/api/account/otp` | `{email,locale[,captchaToken]}` | 与 Web 相同 `202 {accepted:true,retryAfter:60}`（已邀请/未邀请统一确认，不泄露名单；Turnstile 开启时需 token）。 |
| `/api/account/verify` | `{email,code}` | 成功 200 原生 Token JSON + `user`；密码开启且非 Google 无密码时 `user.passwordRequired:true`，后续 state/nickname/review 仍被 403 门槛拦截。 |
| `/api/account/reset` / `reset-verify` | 同 Web | `reset` 返回 202 确认；`reset-verify` 返回原生 Token JSON + `reset:true, resetToken:"v1...."`。 |
| `/api/account/register` | `{email,locale[,captchaToken]}` | 与 Web 相同 202 确认；Android 当前不使用该入口。 |

Web 带同源 `Origin` 调用上述接口时仍返回原 Web JSON 与 HttpOnly Cookie，不改变 Web 流程。

---

## 4. Google ID Token 校验实现细节

1. 结构：3 段 base64url；长度与字符集校验；仅 `alg:"RS256"` 且带 `kid`。
2. 声明：`iss ∈ {https://accounts.google.com, accounts.google.com}`；`aud` 字符串/数组与 `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` 有交集；`azp` 必须存在且属于平台授权方列表（Android：`ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`；iOS：`ACCOUNT_GOOGLE_IOS_CLIENT_IDS`）；`now < exp`；`nbf <= now+60`；`iat <= now+60` 且 `exp-iat <= 3660`；`sub` 非空；`email_verified` 不得为 false。
3. nonce：`payload.nonce === lowercaseHex(SHA-256(rawNonce))`；比较使用定长逐字符异或。
4. 签名：从 `https://www.googleapis.com/oauth2/v3/certs` 获取 JWKS（`redirect:"manual"`、仅 `kty=RSA/use=sig/alg=RS256`），导入 `RSASSA-PKCS1-v1_5 + SHA-256` 公钥验签；生产缓存 60–3600 秒，未知 `kid` 刷新有 30 秒节流。
5. 重放：验签通过后在调用 Supabase 前以 `fp_account_take_limit` 消费该 ID Token 的 HMAC key（65 分钟/1 次）；PostgreSQL 原子 UPSERT + 行锁保证多 Worker/并发只有一个成功；其余返回 `401 invalid_credentials`。
6. 换取会话：`POST /auth/v1/token?grant_type=id_token`，体 `{provider:"google", id_token, nonce}`（`apikey` 为可公开 publishable key；绝不使用 service_role 调用户交换）。
7. 交换后二次校验：用新 `access_token` 调 `/auth/v1/user`，必须 `isGoogleUser`、邮箱已验证且格式合法、`user.id === session.user.id`；再邀请检查、资料收尾，最后才返回会话。

---

## 5. 限流与重放参数

| 范围 | 窗口 | 上限 | 备注 |
| --- | ---: | ---: | --- |
| `google_id_token_ip` | 10 分钟 | 20 | 按 `CF-Connecting-IP` |
| `google_id_token` | 65 分钟 | 1 | 按 ID Token 原文的 HMAC，防重放；PostgreSQL 原子共享 |
| `token_refresh_ip` | 10 分钟 | 120 | 按 IP |
| `token_refresh` | 10 分钟 | 20 | 按 Refresh Token 原文的 HMAC |
| `delete_consume` / `password_consume` / `reset_consume` | 15 分钟 | 1 | 原生挑战成功后消费 |
| 既有 `otp_*` / `verify_*` / `password_*` | 不变 | 不变 | 继续生效 |

所有 key 均由 `ACCOUNT_RATE_SECRET` 做 HMAC-SHA256 后发送，RPC 入参不含明文邮箱/Token。

---

## 6. 隔离测试范围

- Node 专项：`tests/google-id-token.test.mjs`（6 项：验签/声明/JWKS/失败/azp）、`tests/account-native.test.mjs`（18 项：Google 登录、并发重放、全部受保护接口邀请撤销拒绝、feature gates、test origin 白名单、Bearer 既有接口、模式互斥、刷新/重放/撤销、原生密码/OTP、删除/密码/重置挑战、脱敏日志）、既有 `tests/account.test.mjs`（Web 回归）。
- 真实 PostgreSQL 专项：`tests/native-account-postgres.test.mjs`（`fp_account_take_limit` 并发重放桶只有一个成功；`fp_account_write` 并发同 revision 一个成功一个冲突，合并重试保留双方收藏，过期 revision 继续冲突）+ `tests/postgres-concurrency.test.mjs`（并发 UID 分配/退役不复用）+ 原有隔离 PostgreSQL 测试。
- Cloudflare Workers 运行时（workerd）：`workers-tests/account-native.spec.mjs`（真实 WebCrypto RS256 验签、Google 登录、未受邀撤销、Bearer/刷新/互斥、status 开关），连同既有 4 个 Workers 测试文件。
- 构建产物冒烟：`workers-tests/built-smoke.spec.mjs`（构建后 `dist/_worker.js` 在 workerd 中验证 status 开关与原生关闭时三个入口 503、无 Cookie）。
- 隔离测试不访问真实 Supabase/Google/Resend，不读取或修改真实账户数据；mock fetcher 仅在测试进程内模拟上游。
- **2026-12-31 账户图标整改后最终回归（build `ad515367bb90950d150b` / sourceCommit `d5f6fa7`）**：`npm test` 367/367（含 3 项主题测试与官方账户图标/无 FP 占位回归）；`npm run test:workers` 6 文件/20 项；`npm run test:built` 4/4；`npm run test:postgres` 1/1；`npm run data:validate` 通过（238 unique stable IDs / 238 records；246 active + 2 archived；42 local cuisine nodes）；浏览器回归（账户图标桌面/Pixel 7 浅/深/跟随系统、菜单主题桌面/Pixel 7、管理员入口、PWA 旧缓存升级 6/6、地图归属 5 组、品牌 5 环境 + PWA、探索 8 组、Alpha、印章抽屉、旧域迁移）全部通过（管理后台 17 项沿用上一轮既有结果，本轮未修改管理后台）；正式站只读 33/33 为既有结果，本轮复核关键只读响应。完整证据、整改说明与新候选 ZIP 见 `RC6.26.1-PRE-RELEASE-ACCEPTANCE.md` 与 `release/rc6.26.1-unified-candidate.json`（历史 `3f1522b`/`9fc9e8f` 候选记录保留，其中旧 ZIP 不得用于当前发布；`9fc9e8f` 收尾见 `RC6.26.1-FINAL-CLOSEOUT-REPORT.md`）。

---

## 7. 人工配置与真实隔离联调摘要（详细逐步教程见单独文档）

> **逐步操作教程**：[ACCOUNT-API-REAL-INTEGRATION-SETUP.md](ACCOUNT-API-REAL-INTEGRATION-SETUP.md)（包含每个后台的菜单路径、字段、Client ID 归属、Debug/Release SHA-1 获取、Cloudflare Access 公共路径例外、验证命令与回滚步骤）。以下只列关键约束与摘要。

### 7.1 环境隔离原则

1. **不使用生产 Supabase 做联调**：仅使用旧 dev `food-passport-dev` / `cvamoknezejnuqloxpat`（已完成只读审计、加密备份、隔离恢复与 16 个加性迁移；`ACCOUNT_TEST_MODE=true` 强制拒绝生产 Supabase 并校验精确 host 白名单），只插入负责人提供的测试邀请邮箱/测试账号；不建立第二套产品用户体系，生产仍是唯一正式用户系统。
2. **复用现有 Google Cloud 项目、生产 Web OAuth Client 零改动**：在现有 Google Cloud 项目内**新建 Staging Web OAuth Client**（Web application，redirect URI 仅 `https://<TEST_REF>.supabase.co/auth/v1/callback`）与 Android Debug OAuth Client（包名 `com.culipassia.app.debug` + Debug SHA-1）；未来 Release 另建包名 `com.culipassia.app` + Release/Play App Signing SHA-1 的 Android Client。不编辑生产 Web Client/Secret、不改生产 Supabase，现有生产 Google OAuth 登录与正式网站不受影响。
3. **客户端 ID 归属**：`aud` = Web/server Client ID（填 Supabase Auth Authorized Client IDs、Cloudflare `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES`、Android `culipassia.googleServerClientId`）；`azp` = Android Client IDs（填 Cloudflare `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`，可逗号分隔 Debug/未来 Release 多个）。Web Client Secret 只放 Supabase 测试项目。
4. **Android Debug 联调前提**（Antigravity 最新加固）：Debug 默认 `API_BASE_URL=""`、拒绝全部账户网络请求、禁止生产/`food-passport-dyk.pages.dev`；仅在显式配置规范属性 `culipassia.apiBaseUrl=https://development-unified-account.food-passport-preview.pages.dev`（**仅此精确单主机**；apex/其他分支或子域/非 443/路径/查询全部拒绝）时允许请求；Release 固定 `https://culipassia.com`。`GOOGLE_SERVER_CLIENT_ID` 填用户级 `gradle.properties` 的 `culipassia.googleServerClientId=<STAGING_WEB_CLIENT_ID>`（仅 Debug；Release 用生产 Web Client ID）。
5. **Cloudflare 只改 `food-passport-preview` 的 Preview 环境**：添加测试后端变量（含 `ACCOUNT_TEST_MODE=true`、`ACCOUNT_TEST_SUPABASE_URL=https://<TEST_REF>.supabase.co`、`ACCOUNT_TEST_ALLOWED_HOSTS=development-unified-account.food-passport-preview.pages.dev`、`SUPABASE_URL=https://<TEST_REF>.supabase.co`、测试 `SUPABASE_*`、`ACCOUNT_NATIVE_ENABLED=true`、`ACCOUNT_GOOGLE_ENABLED=true`、`ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES`、`ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`、测试 `ACCOUNT_RATE_SECRET`、独立最小权限 `RESEND_API_KEY` 等），保存后在 Deployments 重试部署使变量生效。不要改 `food-passport` 生产项目变量/部署/域名。
6. **Cloudflare Access**：预览站整体受 Access 保护，Android 无法完成浏览器登录；只在**精确预览分支 hostname** 的 Access 应用 **Destinations → Public path overrides** 加 `/api/account/*`，其他路径/其他预览仍 302。不要给生产域名加例外，不要把 Service Token 放进 APK。
7. **清理高风险旧预览**：已完成（2026-12-29）：`food-passport` Preview 已关闭账户并移除生产账户密钥，6 个历史 Preview 部署已删除，Production 未动。详见 `ACCOUNT-API-REMEDIATION-REPORT-2026-12-29.md`。

### 7.2 测试 Supabase 关键配置（与生产同架构）

- 应用 `supabase/migrations` 全部 16 个文件；验证 `fp_account` 7 张表 RLS 开启、9 个函数存在。
- Authentication → Hooks：Custom Access Token = `public.fp_account_require_invited_token`；Before User Created = `public.fp_account_allow_invited_user`；Send Email = `public.fp_account_deny_direct_auth_email`；全部启用。
- Authentication → Providers → Google：Client ID = Web Client ID；Client Secret = Web Secret；如显示 Authorized Client IDs 加入 Web Client ID（`aud`）；**Skip nonce checks = OFF**。
- Authentication → Sessions：JWT expiry 建议 900；**Refresh Token Rotation 开启**；**Reuse interval 保持默认 10 秒（不要设 0）**；Refresh token 生命周期 7–30 天；**Single session per user 保持关闭**（需 Web+Android 同时在线验证同 UID）。
- 邀请名单 `fp_account.invited_emails` 只插测试邮箱；测试完成后可整体删除测试项目。

### 7.3 成功验证与回滚

- 验证：`GET https://<preview-host>/api/account/status` 返回 200 且 `available:true`、`nativeBearerEnabled:true`、`nativeGoogleIdTokenEnabled:true`；`/` 仍 302 到 Access；旧 dev `auth.users`/`profiles` 初始为空，登录后只出现测试账号；生产 `version.json` 为当前已登记正式版本（2026-12-31 核对为 `rc6.26-admin-v2.0.7` build `46ed68eac36d587d7a5a`），生产 `/api/account/status` 仍只返回旧字段、无 native 字段。
- 回滚：预览项目设 `ACCOUNT_NATIVE_ENABLED=false`（只关原生）或 `ACCOUNT_ENABLED=false`/删除测试变量（完全关闭账户），重试部署；移除 Access `/api/account/*` public path override 恢复 302；移除 Android 测试 gradle 属性/Google 测试客户端/删除测试 Supabase 项目。生产未改动无需回滚；不要通过关闭 Supabase Auth Hooks 回滚（会破坏邀请制边界）。

---

## 8. 后续建议（不阻断本次后端复核）

1. Android 端补全密码设置/修改 UI（消费 `password-code` 的 `challengeToken` 调用 `password-set`），或产品上明确 Android 仅开放 Google 登录与已有密码登录；首次真机联调建议测试后端先设 `ACCOUNT_PASSWORD_ENABLED=false`。
2. Android `logout()` 在 Access Token 可能过期时先尝试单飞刷新再调用 `logout`，避免仅清本地而未吊销服务端当前会话。
3. Android Debug 包已由 Antigravity 加固为默认 `API_BASE_URL=""` 拒绝账户网络、仅允许显式精确主机 `development-unified-account.food-passport-preview.pages.dev`、Release 固定生产；联调使用该精确主机；未来 Release 签名确定后创建 Release/Play App Signing Android OAuth Client 并追加到 `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`。
4. 可在后续独立变更中把 Web 删除挑战也升级为会话绑定 + nonce 一次性消费（本次为保持 Web 兼容未改）。
5. 真实手机（Android/iOS）与真实 Google 账号验收、Cloudflare Access 预览公共路径例外与生产发布仍需负责人执行；本分支不得混入 RC6.26 发布。
