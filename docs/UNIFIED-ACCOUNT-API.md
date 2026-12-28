# Web / Android / iOS 统一账户 API：安全审计、契约与人工配置

日期：2026-12-28  
状态：**开发分支实现与隔离测试完成；生产未部署，未修改生产数据库/Auth 配置/真实用户数据。**  
实现分支：`development/unified-account-api`（自 RC6.25 稳定基线 `30be210f146335aa2ef5111405544b77b5ed519d` 建立，未混入 RC6.26 地图提交）。  
审计的 Android 基线：`D:\projects\culipassia-android` 的 `feature/phase-1.3-full-web-parity`，提交 `51fc05e31a312f031b88a815cdf71e2de352c9cb`（`NATIVE-ACCOUNT-API-SPEC.md`、`CulipassiaAccountApiClient.kt`、`GoogleCredentialHelper.kt`；当前分支 `330a2bc` 对这三个文件无修改）。

---

## 1. 总体结论

- 统一账户仍以 **Supabase Auth + `fp_account` schema + Cloudflare Pages `/api/account/*` BFF** 为唯一权威。Android / iOS 只持有 Supabase 用户级 Access/Refresh Token，**不内置** Google Client Secret、`service_role` 或数据库凭据，也不直连 Supabase。
- Web 的 HttpOnly Cookie 登录、OAuth PKCE 回调、邀请/密码门槛、snapshot v3 同步、邀请白名单、Auth Hooks、RLS 与既有账户 RPC 均保留；**无数据库迁移、无表结构/权限变更**。
- 新增原生入口 `POST /api/account/google-id-token`、`POST /api/account/token-refresh`，以及既有 `/api/account/*` 的严格互斥 Bearer 模式。原生请求永不返回 `Set-Cookie`。
- 原生功能默认关闭：需显式设置 `ACCOUNT_NATIVE_ENABLED=true` 且配置 `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES`。未启用时 `/status` 两个开关为 `false`，原生入口 fail-closed 返回 `503 account_unavailable`。
- 同一 Google 账户无论经 Web OAuth 还是 Android/iOS ID Token 登录，都由 Supabase Auth 的同一 Google `sub` / 邮箱关联到同一个 `auth.users.id`，由既有 `fp_account_read` 返回同一永久 10 位 UID 与同一 snapshot；代码未创建第二用户库或第二 UID 体系。
- **尚未执行**：Google Cloud/Supabase/Cloudflare 人工配置、真实 Google ID Token 真机联调、真实账户/真实邀请验收。上述步骤见第 7 节，必须由负责人在隔离预览环境审批后执行。

---

## 2. 审计结论与 Android 客户端核对

### 2.1 已确认安全的设计（保留并复用）

- Android 使用 AndroidX Credential Manager + `GetGoogleIdOption.setServerClientId(...)`，客户端 `SecureRandom` 生成 32 字节 `rawNonce`（十六进制），将 `SHA-256(rawNonce)` 交给 Google，并把 `rawNonce` 发给 BFF；与 Supabase 文档（Google 场景对 raw nonce 做 SHA-256 并比对 token 的 `nonce`）一致。
- Android `CulipassiaAccountApiClient` 只访问 `https://culipassia.com/api/account/*`，`followRedirects(false)`，不伪造 Web `Origin`，仅发送 `Authorization: Bearer` 与 `X-Culipassia-Client`；无 Cookie 请求。
- Android Token 存储 `AndroidKeystoreTokenStore` 使用 Android Keystore AES-256-GCM 加密后写入 `noBackupFilesDir/culipassia_session.enc`；Manifest `allowBackup="false"`，`backup_rules.xml` / `data_extraction_rules.xml` 排除 file/database/sharedpref；未发现日志打印 Token。
- Refresh 使用协程 `Mutex` 单飞，只有一枚并发请求真正消费 Refresh Token，避免并发触发 Supabase 重放吊销；401 时最多刷新并重放一次。
- 客户端快照序列化与 Web `accountSnapshot()` 对齐（`schemaVersion: 3`，字段白名单），服务端继续以 `accountSnapshot()` + `fp_account_write()` 双重校验。

### 2.2 审计发现、修正与实现决策

| 发现 | 处理 |
| --- | --- |
| Android 规格建议“把 Android OAuth Client ID 登记到 Supabase Authorized Client IDs 作为 `aud`”。实际 Credential Manager `setServerClientId` 生成 token 的 `aud` 是 **Web/server Client ID**，Android OAuth Client ID 体现在 `azp`，用于 Google Play services 校验调用 App 包名/SHA-1。 | 本地 BFF 验签与 `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` 按 **aud = Web/server Client ID** 配置；Supabase Authorized Client IDs 同样登记该 Web Client ID。Android OAuth Client ID 仍必须在同一 Google Cloud 项目创建（`com.culipassia.app` + 签名证书 SHA-1），但不是默认 `aud` 白名单。若未来改为让 aud 为 Android Client ID，需同时把该确切 ID 加入两端白名单。 |
| 原规格只列了 `google-id-token` / `token-refresh` 与 Bearer 既有接口，但 Android 客户端已实现 `password-login`、`otp`、`verify` 的原生无 Origin 调用，并期望 JSON Token 回复。 | 不改变 Web 响应；新增“原生预认证模式”：无 `Origin`、无 `__Host-fp-*` Cookie、`Content-Type: application/json` 且带合法 `X-Culipassia-Client: android/...`（未来 `ios/...`）时，既有预认证接口返回 Bearer Token JSON 且不设置 Cookie。Header 仅用于区分响应形态，不作为授权信任依据；浏览器跨站无法设置该自定义头且会带 Origin。 |
| Android 端未实现密码设置 UI；在 `ACCOUNT_PASSWORD_ENABLED=true` 时，非 Google 无密码邮箱通过原生 OTP 验证会得到 `passwordRequired: true`，随后 `state/nickname/review` 返回 `403 registration_incomplete`。 | 服务端保留 Web 同一密码门槛，不放行绕过。后端已支持原生 `password-code` / `password-set`（及 `reset-verify` 的 `resetToken`）带会话绑定的 `challengeToken`；Android 若开放邮箱验证码登录，需由 Antigravity 补齐设置密码 UI 或明确只开放 Google / 密码登录。 |
| Android `logout()` 直接使用当前 Access Token；若已过期，服务端返回 401，客户端仍清除本地 Token（`runCatching`），但服务端会话未被 `scope=local` 吊销，直到 Refresh Token 过期/轮换。 | 不构成数据越权；服务端按规格返回 401。建议 Android 在登出前先尝试刷新一次，或接受该会话自然过期。此客户端改动不在本仓库范围。 |
| 原规格未明确 Google ID Token 的服务端验签位置；只依赖 Supabase 转发校验虽可行，但缺少 BFF 侧独立的签发方/受众/有效期/重放防线。 | 在 BFF 增加独立 RS256/JWKS 验签模块 `server/google-id-token.mjs`：本地校验 `alg=RS256`、`kid`、`iss`（Google 两种合法值）、`aud` 白名单、`exp/iat/nbf`、`sha256(rawNonce)` 与签名；随后仍转发 Supabase `grant_type=id_token`（双重校验）。同时以 `fp_account_take_limit` 对 ID Token 做 65 分钟一次性消费防重放。 |
| Refresh Token 重放与邀请撤销需要实际配置才生效。 | BFF 转发 Supabase `grant_type=refresh_token`（依赖 Supabase Refresh Token Rotation + Reuse Detection）；刷新后仍调用 `/auth/v1/user` 并做邀请检查，未受邀/未知一律撤销新会话并返回 401/503。 |
| 原生敏感操作复用 Web HMAC 挑战时，Web Cookie 挑战未绑定会话且删除挑战未消费 nonce。 | 原生路径使用独立校验函数：`delete`/`password` 挑战绑定 `userId + email + code + SHA-256(access_token)`，`reset` 挑战绑定 `userId + email + SHA-256(access_token)`，600 秒 TTL；`delete`/`password`/`reset` 成功后通过既有 `fp_account_take_limit` 原子消费 nonce（15 分钟/1 次）。Web 既有 Cookie 挑战语义保持不变，避免影响在途 Web 会话。 |
| 原生模式若只信任请求头或 JSON 字段中的邮箱/UID 会绕过邀请制。 | 原生 Google 登录在写入任何 metadata/profile/UID/昵称前，先以新会话调用 `/auth/v1/user` 获取权威 Google identity、已验证邮箱；`inviteStatus` 三态（true/false/unknown）明确区分，false → 撤销 `scope=global` 后 403 `invite_required`，unknown/错误 → 撤销后 503 fail-closed。profile/UID 由既有 `fp_account_read` 触发器创建。 |

### 2.3 安全边界核对清单

- **签发方/受众/有效期**：BFF 校验 Google `iss`、`aud` ∈ `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES`、`exp > now`、`nbf/iat` 合理且 `exp - iat <= 3660s`；Supabase 再次校验签名、受众白名单与 nonce。
- **签名与算法**：仅接受 `RS256`；拒绝 `none`、`HS256`、未知 `kid`、错误签名、畸形 JWT/JWKS。Google JWKS 缓存（生产默认按 `Cache-Control max-age` 限制 60–3600 秒；未知 `kid` 最多每 30 秒强制刷新一次，防放大）。
- **重放**：Google ID Token 以 HMAC 后的 token 作为 `fp_account_take_limit` key，65 分钟窗口最多 1 次；Supabase Refresh Token Rotation + Reuse Detection 拒绝旧 Refresh Token；原生挑战 token 由 15 分钟 consume 窗口防并发重放。
- **邀请名单/Auth Hook/RLS**：
  - 保留 `fp_account.invited_emails`、`fp_account_require_invited_token`、`fp_account_allow_invited_user`、`fp_account_deny_direct_auth_email` 与所有既有迁移（未新增 SQL）。
  - `fp_account_require_invited_token` 对所有非匿名签发路径（含 `id_token`、`token_refresh`）按邀请表放行/拒绝；`fp_account_read/write/nickname` 内 `fp_account_is_invited()` 二次守卫；表保持 RLS 与角色最小权限。
  - 原生 Google 登录/刷新额外做 BFF 邀请检查，失败时撤销 Supabase 会话（`logout?scope=global`）。
- **快照 v3**：`POST /state` 仍经过 `accountSnapshot()` 白名单与 `fp_account_write()`（`schemaVersion===3`、≤256KB、禁止 `photoData/gps/email`、墓碑/重印不变式、乐观锁 revision）。原生与 Web 写同一 `fp_account.profiles` 行。
- **令牌与日志**：Access/Refresh Token、ID Token、nonce、OTP、challengeToken、邮箱不写入 `console.error`；`reportFailure` 仅输出 `event/stage/category/exception/upstreamStatus`。原生响应无 `Set-Cookie`，`Vary: Cookie, Authorization` 保持。
- **CSRF/模式互斥**：同时携带 `Authorization: Bearer` 与任一 `__Host-fp-*` Cookie → 400 `invalid_auth_mode`；`google-id-token`/`token-refresh` 出现 Bearer 或 Cookie → 400 `invalid_auth_mode`；Web Cookie POST 仍严格校验 `Origin === URL.origin`；Web OAuth PKCE/state/cookie 流程未改。
- **限流**（复用 `fp_account_take_limit`，key 均为 HMAC 后 `scope:64hex`）：
  - `google-id-token`：IP 10 分钟 20 次 + ID Token 65 分钟 1 次（重放）。
  - `token-refresh`：IP 10 分钟 120 次 + Refresh Token 10 分钟 20 次。
  - 既有 OTP/密码/验证/删除等限制保持不变；删除/密码/重置 consume 为 15 分钟 1 次。
- **功能开关**：`ACCOUNT_NATIVE_ENABLED` 未设置或非 `"true"` 时所有新原生路径关闭；`ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` 为空时 Google 原生登录关闭，但 Bearer 仍可用于密码登录（若启用）。

---

## 3. 统一 API 契约

### 3.1 通用约定

- Base URL：`https://culipassia.com`（预览环境同路径，生产域名以负责人批准为准）。
- 原生请求头：
  - `Content-Type: application/json; charset=utf-8`（带 body 的 POST）。
  - `X-Culipassia-Client: android/<version>` 或 `ios/<version>`（仅分类/原生预认证响应识别；正则 `^(android|ios)/[A-Za-z0-9._+-]{1,40}$`）。
  - 已认证接口：`Authorization: Bearer <accessToken>`（不发送 Cookie、不发送 Origin）。
- 通用响应头：`Cache-Control: no-store`、`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`X-Robots-Tag: noindex, nofollow, noarchive`、`Vary: Cookie, Authorization`。原生模式无 `Set-Cookie`。
- 错误体统一：`{ "error": "<code>" }`。常见状态码：
  - `400 invalid_request`（字段缺失/格式非法）、`invalid_body`、`invalid_snapshot`、`invalid_credentials`（密码错误）、`invalid_code`（OTP/删除挑战失败）、`invalid_auth_mode`（Cookie/Bearer 混用或原生专用接口携带 Cookie/Bearer）。
  - `401 authentication_required`（Bearer 无效/过期需刷新）、`invalid_credentials`（Google ID Token 无效）、`session_expired`（Refresh Token 失效/重放/邀请撤销）。
  - `403 invalid_origin`（Web POST Origin 不匹配）、`oauth_unavailable`、`invite_required`、`registration_incomplete`、`reauthentication_required`、`captcha_required`、`captcha_unavailable`（503）。
  - `429 rate_limited`；`503 account_unavailable`（原生未启用、配置缺失、上游/网络/邀请查询异常，均 fail-closed）。

### 3.2 认证模式判定

| 请求特征 | 模式 | 行为 |
| --- | --- | --- |
| `Authorization: Bearer …` 且无 `__Host-fp-*` Cookie | Native Bearer | 仅允许 `session/state/nickname/locale/review/logout/delete-code/delete/password-code/password-set`；免 Origin；无 Set-Cookie；不自动刷新。 |
| Bearer 与任一 `__Host-fp-*` Cookie 同时存在 | 冲突 | `400 invalid_auth_mode`（包括 `/status`）。 |
| 有 `__Host-fp-*` Cookie、无 Authorization | Web | 既有 Cookie 会话/自动刷新/Set-Cookie；POST 必须同源 Origin。 |
| 无 Authorization、无 Cookie、`Origin === URL.origin` | Web（预认证） | 既有 OTP/注册/密码登录/重置等返回既有 Web JSON + Set-Cookie。 |
| 无 Authorization、无 Cookie、无 Origin、`X-Culipassia-Client` 合法 | Native 预认证 | 仅 `otp/register/reset/verify/reset-verify/password-login`；返回原生 JSON；无 Set-Cookie。 |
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
- `nativeGoogleIdTokenEnabled = nativeBearerEnabled && googleEnabled && ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES 非空`。
- 未配置/配置不完整时上述两字段为 `false`；不会返回任何 secret。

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

`platform` 仅接受 `android` / `ios`；`nonce` 匹配 `^[A-Za-z0-9_-]{32,128}$`（Android 当前发送 64 位十六进制）。`idToken` 长度 32–4096。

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
- 失败：`400 invalid_request`、`401 invalid_credentials`（本地验签失败/过期/受众/签发方/nonce/重放/Supabase 拒绝）、`403 oauth_unavailable`（Google 开关关闭）、`403 invite_required`（明确未受邀，已撤销会话）、`429 rate_limited`、`503 account_unavailable`（原生/受众配置缺失、Google JWKS 不可用、上游 5xx、邀请查询未知，均 fail-closed 并撤销已创建会话）。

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
- 旧 Refresh Token 重放 / 失效 / Token Hook 拒绝 → `401 session_expired`；受邀被撤销 → 撤销新会话（`scope=global`）并返回 `401 session_expired`；邀请未知/上游 5xx/网络异常 → 撤销新会话并返回 `503 account_unavailable`；限流 → `429 rate_limited`；格式非法 → `400 invalid_request`。
- 服务端不保存 Refresh Token；Supabase 必须人工开启 Refresh Token Rotation + Reuse Detection（见第 7 节）。

### 3.6 Native Bearer 既有接口

| 接口 | 方法 | Native 行为 |
| --- | --- | --- |
| `/api/account/session` | GET | 校验 Bearer → `/auth/v1/user` + `fp_account_read`；成功 200 返回与 Web 相同字段（含永久 UID/昵称/`passwordSetup:false`）；无效 → `401 authentication_required`（Web 仍返回 200 `{authenticated:false}`）。 |
| `/api/account/state` | GET | 校验 Bearer 与注册完成态；返回 `fp_account_read` 的 `{nickname,snapshot,revision,uid}`；未完成 → `403 registration_incomplete`。 |
| `/api/account/state` | POST | `{expectedRevision, snapshot}`（最大 272000 字节）；`accountSnapshot()` + `fp_account_write`；返回 `{conflict,revision}`；冲突仍 200 `conflict:true`；非法快照 400。 |
| `/api/account/nickname` | POST | `{nickname}`；`validNickname`；必要时补全注册态（与 Web 同一规则）；调 `fp_account_nickname`；返回 `{nickname}`。 |
| `/api/account/locale` | POST | `{locale}`；更新 Supabase `user_metadata.email_locale`，返回 `{emailLocale}`。 |
| `/api/account/review` | POST | 需 `ALPHA_REVIEW_DB_ENABLED=true`、注册完成、邀请有效、限流 10 次/小时；体同 Web `validateReview`，调 `fp_alpha_submit_review`。 |
| `/api/account/logout` | POST | `{}`；调用 Supabase `/auth/v1/logout?scope=local`，返回 `{signedOut:true, sessionRevoked:boolean}`；不影响其他设备/Web 会话。 |
| `/api/account/delete-code` | POST | `{locale}`；保存 locale、发送删除 OTP，返回 `202 {accepted:true,retryAfter:60,challengeToken:"v1...."}`（绑定当前会话，600s）。 |
| `/api/account/delete` | POST | `{code, challengeToken}`；校验会话绑定挑战 + `verifyOtp` + `fp_account_take_limit(delete_consume, 15min/1)` → 管理员删除当前 userId；成功 `{deleted:true}`。 |
| `/api/account/password-code` | POST | 需 `ACCOUNT_PASSWORD_ENABLED=true`；发送密码 OTP，返回 `202 {accepted:true,retryAfter:60,challengeToken}`（绑定当前会话，600s）；Turnstile 开启时需 `captchaToken`。 |
| `/api/account/password-set` | POST | 需密码开启；普通改密传 `{password,currentPassword}`；首次设密传 `{password,code,challengeToken}`（来自 `password-code`）；重置传 `{password,reset:true,challengeToken}`（来自 `reset-verify` 的 `resetToken`）；成功返回 `{passwordSet:true,hasPassword:true}`，重置返回 `{passwordSet:true,signedOut:true}` 并 `logout?scope=global`。 |

### 3.7 Native 预认证兼容接口

仅在 3.2 的 Native 预认证条件下启用，响应无 Cookie：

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
2. 声明：`iss ∈ {https://accounts.google.com, accounts.google.com}`；`aud` 字符串/数组与 `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` 有交集；`now < exp`；`nbf <= now+60`；`iat <= now+60` 且 `exp-iat <= 3660`；`sub` 非空；`email_verified` 不得为 false。
3. nonce：`payload.nonce === lowercaseHex(SHA-256(rawNonce))`；比较使用定长逐字符异或。
4. 签名：从 `https://www.googleapis.com/oauth2/v3/certs` 获取 JWKS（`redirect:"manual"`、仅 `kty=RSA/use=sig/alg=RS256`），导入 `RSASSA-PKCS1-v1_5 + SHA-256` 公钥验签；生产缓存 60–3600 秒，未知 `kid` 刷新有 30 秒节流。
5. 重放：验签通过后在调用 Supabase 前以 `fp_account_take_limit` 消费该 ID Token 的 HMAC key（65 分钟/1 次）；重复提交返回 `401 invalid_credentials`。
6. 换取会话：`POST /auth/v1/token?grant_type=id_token`，体 `{provider:"google", id_token, nonce}`（`apikey` 为可公开 publishable key；绝不使用 service_role 调用户交换）。
7. 交换后二次校验：用新 `access_token` 调 `/auth/v1/user`，必须 `isGoogleUser`、`food_passport_registration`、邮箱已验证且格式合法、`user.id === session.user.id`；再邀请检查、资料收尾，最后才返回会话。

---

## 5. 限流与重放参数

| 范围 | 窗口 | 上限 | 备注 |
| --- | ---: | ---: | --- |
| `google_id_token_ip` | 10 分钟 | 20 | 按 `CF-Connecting-IP` |
| `google_id_token` | 65 分钟 | 1 | 按 ID Token 原文的 HMAC，防重放 |
| `token_refresh_ip` | 10 分钟 | 120 | 按 IP |
| `token_refresh` | 10 分钟 | 20 | 按 Refresh Token 原文的 HMAC |
| `delete_consume` / `password_consume` / `reset_consume` | 15 分钟 | 1 | 原生挑战成功后消费 |
| 既有 `otp_*` / `verify_*` / `password_*` | 不变 | 不变 | 继续生效 |

所有 key 均由 `ACCOUNT_RATE_SECRET` 做 HMAC-SHA256 后发送，RPC 入参不含明文邮箱/Token。

---

## 6. 隔离测试范围

- Node 专项：`tests/google-id-token.test.mjs`（验签/声明/JWKS 失败）、`tests/account-native.test.mjs`（Google 登录、邀请撤销、feature gates、Bearer 既有接口、模式互斥、刷新/重放/撤销、原生密码/OTP、删除/密码/重置挑战、脱敏日志）、既有 `tests/account.test.mjs`（Web 回归）。
- Cloudflare Workers 运行时（workerd）：`workers-tests/account-native.spec.mjs`（真实 WebCrypto RS256 验签、Google 登录、未受邀撤销、Bearer/刷新/互斥、status 开关），连同既有 4 个 Workers 测试文件。
- 构建产物冒烟：`workers-tests/built-smoke.spec.mjs`（构建后 `dist/_worker.js` 在 workerd 中验证 status 开关与原生关闭时三个入口 503、无 Cookie）。
- 隔离测试不访问真实 Supabase/Google/Resend，不读取或修改真实账户数据；mock fetcher 仅在测试进程内模拟上游。

---

## 7. 人工配置步骤（尚未执行，需负责人批准）

> 以下操作会修改 Google Cloud / Supabase / Cloudflare **预览项目** 配置；本仓库提交不执行它们。先在预览项目完成并验收，禁止直接改生产。不要把 Client Secret、`service_role` 或任何 Token 写入 App/仓库/日志。

### 7.1 Google Cloud Console（项目与现有 Web OAuth 相同）

1. 确认 OAuth consent screen 已配置；scopes 保持 `openid email profile`。
2. 找到现有 **Web application** OAuth 2.0 Client ID（Supabase Google Provider 正在使用、也是 Android `BuildConfig.GOOGLE_SERVER_CLIENT_ID` 需要填的值）。记下该 Client ID 作为 `aud`；**不要**在 App 内置 Client Secret。
3. 在同一 Google Cloud 项目 → Credentials → Create Credentials → OAuth client ID → **Android**：
   - Package name：`com.culipassia.app`（若 debug 使用 `applicationIdSuffix ".debug"`，另建 `com.culipassia.app.debug` 客户端）；
   - SHA-1：对应签名证书（debug 与 release 分别登记；用 Gradle `signingReport` 或 `keytool -list -v -keystore <keystore>` 获取）。  
   - 该 Android Client ID 让 Google Play services 验证调用方 App；它通常出现在 token 的 `azp`，不是 `setServerClientId` 产生的 `aud`。
4. 若未来 iOS 端使用 Google Sign-In，另建 iOS Client ID（bundle ID 对应）；同样不写 Client Secret 到 App。
5. 无需要修改 Android App 的 `serverClientId` 语义：`culipassia.googleServerClientId` 仍填 Web/server Client ID。

### 7.2 Supabase Dashboard（项目 `ntlovpzuiurbhfnxgbql`）

1. Authentication → Providers → Google：Client ID/Secret 保持现有 Web 配置；若界面有 **Authorized Client IDs**，加入与 `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` 完全相同的 Web/server Client ID（逗号分隔）。只有当你接受某个额外 `aud`（例如未来把 Android Client ID 当作 aud）时才加入该确切 ID；**不要**把未核对的值加入白名单。
2. 确认没有开启 “Skip nonce checks”（必须保持关闭，让 Supabase 核对 `SHA-256(rawNonce) === id_token.nonce`）。
3. Authentication → Sessions / Token：
   - JWT expiry 建议 900 秒（允许 900–3600 秒；BFF 会钳制至 3600）；Refresh Token 生命周期按产品策略设 7–30 天。
   - 开启 **Refresh Token Rotation**；**Reuse Detection** 开启；如存在 reuse interval，设为 0（最严格）或最小可用值；确保旧 Refresh Token 重放会被拒绝/吊销 Token Family。
4. Authentication → Auth Hooks：确认现有 `Before User Created`、`Custom Access Token Hook`、`Send Email` 均已启用并指向既有函数；核验 `fp_account_require_invited_token` 允许受邀用户的 `id_token` / `token_refresh` 签发、拒绝非受邀与匿名。不要关闭 Hook 来“排查”原生登录（关闭会放开非受邀注册/刷新）。
5. 邀请名单：确认测试邮箱已在 `fp_account.invited_emails` 与 Pages 名单/DB 名单一致；不要使用真实用户做破坏性测试，建议使用明确可删除的受邀测试邮箱。
6. 权限/RLS：确认所有既有迁移已应用；**本次不需要新 SQL 迁移**。不要修改 `fp_account` 表权限/RLS 或 RPC `grant execute`。

### 7.3 Cloudflare Pages（先仅 `food-passport-preview`）

在预览项目环境变量中添加/确认：

| 变量 | 预览建议值 | 说明 |
| --- | --- | --- |
| `ACCOUNT_NATIVE_ENABLED` | `true` | 显式开启原生/Bearer；未配置或 false 时全部 fail-closed |
| `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` | 现有 Web/server OAuth Client ID（可逗号分隔多个 aud） | 必须与 Supabase Authorized Client IDs 的 aud 对应；不是 Android Client ID（除非未来 aud 就是它） |
| `ACCOUNT_GOOGLE_ENABLED` | 保持现有 `true` | Google 登录总开关 |
| `ACCOUNT_PASSWORD_ENABLED` | 按产品策略保持现有值 | 影响非 Google 无密码用户门槛 |
| 其他既有 `ACCOUNT_*` / Supabase / Resend 变量 | 不改 | 不要把 Google Client Secret 放入 Pages |

- 部署预览候选后先访问 `GET /api/account/status`，确认 `available:true`、`nativeBearerEnabled:true`、`nativeGoogleIdTokenEnabled:true`。
- 生产项目 `food-passport` 的环境变量与部署**暂不修改**，等待预览验收和正式发布批准。

### 7.4 验收检查清单（预览 / 真机）

1. Node：`npm test`、`pnpm run test:workers`、`pnpm run test:built`、`npm run test:postgres`、`npm run data:validate`、`npm run data:build`。
2. 预览 `status` 开关正确；关闭 `ACCOUNT_NATIVE_ENABLED` 后三个原生入口返回 503 且无 Set-Cookie。
3. Android debug 包填入 Web/server Client ID，使用受邀 Google 测试账号登录：响应无 Cookie，`uid` 为 10 位数字；记录 `id`/`uid`。
4. 同一 Google 账号在 Web 完成 OAuth 登录：`auth.users.id`、UID、昵称、护照/收藏 snapshot 一致；在 Android 修改收藏/打卡后 Web 刷新可见，反之亦然（snapshot v3 往返）。
5. 使用未受邀 Google 账号：返回 `invite_required`；日志无邮箱/Token；DB 未新增 profile/UID（可用测试项目只读检查）。
6. 等待 Access Token 过期或调低 JWT expiry：Android 自动 `/token-refresh` 单飞成功；人为重放旧 Refresh Token 应 401 `session_expired` 并触发 Supabase 重用保护（按配置）。
7. 从 `fp_account.invited_emails` 移除测试邮箱（仅测试账号）：刷新应 401 且新会话被撤销；RPC 读写也被拒绝。
8. 原生注销仅撤销当前设备（`scope=local`），Web 会话仍有效；跨设备/重置密码/删除账号的全局撤销语义符合预期。
9. 观察日志：无 `idToken`、`accessToken`、`refreshToken`、nonce、邮箱、OTP、challengeToken 泄漏。

### 7.5 回滚

- 首选：Cloudflare 预览项目设 `ACCOUNT_NATIVE_ENABLED=false`（或移除变量）并重新部署；原生路径立即 fail-closed，`status` 开关变 false；Web 登录/会话不受影响。无需数据库回滚。
- 若 Google 配置异常：先在 Google Cloud/Supabase 撤回新增的 Android Client ID 或 Authorized Client ID，并保持 `ACCOUNT_NATIVE_ENABLED=false`；不要通过关闭 Auth Hooks 恢复服务（会破坏邀请制边界）。
- 生产尚未部署本次改动；正式发布须另行审批并记录候选构建/ZIP/回滚点。

---

## 8. 后续建议（不阻断本次后端验收）

1. Android 端补全密码设置/修改 UI（消费 `password-code` 的 `challengeToken` 调用 `password-set`），或产品上明确 Android 仅开放 Google 登录与已有密码登录。
2. Android `logout()` 在 Access Token 可能过期时先尝试单飞刷新再调用 `logout`，避免仅清本地而未吊销服务端当前会话。
3. 未来若把 Android OAuth Client ID 作为 `aud` 或增加 iOS Client ID，同时更新 `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` 与 Supabase Authorized Client IDs，并补充 BFF 可选 `azp` 校验。
4. 可在后续独立变更中把 Web 删除挑战也升级为会话绑定 + nonce 一次性消费（本次为保持 Web 兼容未改）。
5. 真实手机（Android/iOS）与真实 Google 账号验收、Cloudflare Access 预览审批与生产发布仍需负责人执行。
