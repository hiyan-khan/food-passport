# Web ↔ Android（Antigravity）统一账户 API 联调对齐契约

日期：2026-12-29（2026-12-31 最终收尾更新）
Web 后端分支：`development/unified-account-api`（已合并正式 `origin/main` 至 `b0a9e9e`（含 RC6.26 与 Admin V2.0.5–V2.0.7），本地合并提交 `9fc9e8f`；真机验收整改提交 `3f1522b`；账户图标整改提交 `d5f6fa7`；最终候选 build `ad515367bb90950d150b`；独立开发分支，不合并 `main`、不进入正式发布）
Android 基线：`feature/phase-1.3-full-web-parity` 当前 HEAD `4961f51`（收尾归档；含 `b3b6518` 安全加固、`03efa1c` 全链路 UID/打卡/收藏/护照/印章/重印/三向冲突同步测试与 Phase 1.3 收尾报告；Debug 精确单主机 `development-unified-account.food-passport-preview.pages.dev`、Release 固定生产；详情以 Android 提交与 `docs/reports/PHASE-1.3-FINAL-CLOSEOUT-REPORT.md` 为准）
用途：与 Antigravity 对齐三方（Snapshot v3 冲突合并、Token 单飞刷新、Debug API 地址覆盖）；Android 侧改动由 Antigravity 实施并自行编译/真机验证，本仓库不修改 Android 文件。

---

## 1. Snapshot v3 冲突合并契约

### 1.1 服务端接口

- `GET /api/account/state`（Headers：`Authorization: Bearer <accessToken>`、`Accept: application/json`、`X-Culipassia-Client: android/<version>`；禁止 Cookie/Origin）
  - 200：`{ "nickname": string|null, "snapshot": UserStateV3|null, "revision": integer>=0, "uid": "10位数字" }`
  - 401 `authentication_required`；403 `invite_required` / `registration_incomplete`；503 `account_unavailable`
- `POST /api/account/state`
  - 请求：`{ "expectedRevision": integer>=0, "snapshot": UserStateV3 }`（Content-Type JSON；服务端按 `accountSnapshot()` 投影并校验）
  - 无冲突：`200 { "conflict": false, "revision": <递增后的 revision> }`
  - 冲突：`200 { "conflict": true, "revision": <数据库当前 revision> }`（**不返回 snapshot**；客户端必须重新 `GET /state`）
  - 非法快照：`400 { "error": "invalid_snapshot" }`；401 `authentication_required`；403 `invite_required`；429 `rate_limited`；503 `account_unavailable`
- Snapshot 约束（两端必须一致）：
  - `schemaVersion === 3`；总 JSON 大小 ≤ 262144 字节；顶层字段白名单与 Web `createUserState()` 相同。
  - 严禁云端字段：`photoData`、`gps`、`email`（照片仅保存在本机，通过 `attachLocalPhotos` 合并回本地显示）。
  - `volumes/visits/awards/placements/favorites` 保留；`visitTombstones`、`favoriteTombstones` 去重排序；`memorialRevocations` 受规则验证；`placements` 中 `awardId` 唯一、`reprintId`/`reprintedAt` 与原位置不变式由数据库 `fp_account_write` 校验。
  - `fp_account_write` 使用 `FOR UPDATE` 行锁 + `expectedRevision` 乐观锁；同 revision 并发只有一个成功，另一方收到 `conflict:true`，绝不会静默覆盖。

### 1.2 客户端必须实现的三方合并循环（与 Web `app/account/sync.mjs` 1:1）

Android `CulipassiaAccountApiClient.syncAccount` 当前已是此循环，联调时必须保持以下语义：

```text
projectedLocal = accountSnapshot(local)
projectedGuest = guestToMerge ? accountSnapshot(guestToMerge) : null
repeat up to 4 attempts:
  remote = GET /state
  remoteState = remote.snapshot ?? createEmptyState()
  reconciled = reconcileAccount(baseline, projectedLocal, remoteState)
  target = projectedGuest ? mergeGuestIntoAccount(projectedGuest, reconciled) : reconciled
  if sameAccountSnapshot(target, remoteState):
      return attachLocalPhotos(remoteState, local) to remoteState
  result = POST /state { expectedRevision: remote.revision, snapshot: target }
  if !result.conflict:
      return attachLocalPhotos(target, local[, guest]) to target
after 4 conflicts: throw AccountApiException("sync_retry", 409)
```

必须遵守：

1. 收到 `conflict:true` 不得直接重发相同 `expectedRevision` 或丢弃远端数据；必须重新 `GET /state`，以同一 `baseline` 重新 reconcile 后再写。
2. `baseline` 只在该次写入成功或远端已与目标一致后更新；失败/冲突期间保留原 baseline。
3. 远端 `snapshot` 为 null 时按空状态处理；本地 `photoData` 永不发送云端，成功返回后用 `attachLocalPhotos` 附回。
4. 冲突重试 4 次仍失败时返回 `sync_retry`（409），保留本地状态与 `accountSyncPending=true`，提示稍后重试；不得清空本地数据或切换账户。
5. 任何 `401 authentication_required` 由统一单飞刷新逻辑处理；`403 invite_required`/`registration_incomplete` 不清空本地用户数据但停止云端同步并提示；`400 invalid_snapshot` 属客户端数据/版本问题，不得无限重试。
6. 删除打卡/收藏依靠 tombstones（`visitTombstones`/`favoriteTombstones`）防止旧设备复活；跨册重印 `reprintId` 只允许一次且保持 id/placedAt；Android 端不得自行改写这些规则。

### 1.3 真机联调必测冲突用例（Antigravity 端 + Web 测试后端）

- 两端同时收藏不同餐厅：先写者成功，后写者冲突→读取→合并→重试，两端最终都保留两枚收藏。
- 两端同时打卡/盖章：visits/awards/placements 合并，不丢任何一方。
- 一端删除打卡、另一端离线新增其他打卡：tombstone 生效且不复活已删打卡，新增打卡保留。
- 重印冲突：同一印章两端不同重印请求只能接受一个，另一请求被拒绝/合并不重复。
- 冲突响应后立即再次并发写入（压力测试）：不产生 500/数据覆盖。
- 服务端 `fp_account_write` 真实 PostgreSQL 并发测试已由 Web 侧覆盖（`tests/native-account-postgres.test.mjs`）；Android 侧需要自己的 Mock/单元测试 + 真机与 Web 双端操作验收。

---

## 2. Token 单飞刷新契约

### 2.1 服务端接口行为

- `POST /api/account/token-refresh`（无 Authorization、无 Cookie、无 Origin；`X-Culipassia-Client` 可选）
  - 请求：`{ "refreshToken": "<opaque>" }`
  - 200：`{ "authenticated": true, "tokenType": "Bearer", "accessToken": "...", "refreshToken": "<rotated>", "expiresIn": 900, "expiresAt": <epoch秒> }`（**无 `user` 字段**；保留原 `userId`）
  - 400 `invalid_request`：格式非法（不刷新/不清空？按客户端参数错误处理）
  - 401 `session_expired`：Refresh Token 失效、超出 reuse interval 的重放、Token Hook 拒绝、邀请已撤销 → 客户端必须清空 TokenStore 并进入未登录态
  - 403/401 其他：按未认证处理；429 `rate_limited`：保留 Token，退避后可重试；503 `account_unavailable` / 网络错误：保留 Token，稍后重试
- 授权接口返回 `401 authentication_required`（含 `GET /session`、`GET /state`、POST 等）时客户端只能刷新并重放一次；重放后仍 401 必须清空 TokenStore 并停止循环。
- 并发/多设备：
  - Web/Supabase 侧保留默认 10 秒 reuse interval；BFF 不缓存 Refresh Token；客户端必须单飞，禁止多个协程同时 POST 同一 Refresh Token。
  - 客户端收到 429 时**不要**触发 401 清空逻辑；只有 401/403（且错误码为 `session_expired`/`authentication_required`）清空 TokenStore。

### 2.2 Android 客户端必须保持/补齐

1. **全局单飞 Mutex**：`refreshAccessToken(failedAccessToken)` 在 Mutex 内检查 tokenStore 当前 Access Token 是否已更新（其他协程刚刷新）或 `expiresAt` 是否仍有效（> now+60s）；若是直接返回新 Token，不再调用接口。现有 `CulipassiaAccountApiClient` 已实现，需保留并覆盖并发 401 场景测试（现有 `CatalogQueryAndAccountSyncTest` 已验证 3 个并发请求只触发 1 次刷新）。
2. **主动刷新窗口**：在每次 authorizedRequest 前检查 `expiresAtEpochSec <= nowSec + 60` 时主动刷新；`expiresAt` 来自服务器 `expiresAt`（epoch 秒），若为 0 用本地 `now + expiresIn`。
3. **刷新写入原子性**：成功后同时更新 `accessToken`、`refreshToken`、`expiresAtEpochSec`、`userId` 到加密 TokenStore 后再释放 Mutex；异常中断不得留下“新 Access + 旧 Refresh”半更新状态（整对象写入）。
4. **401 刷新重放一次**：`authorizedRequest` 捕获 401 后调用 `refreshAccessToken(failedAccessToken)`；若刷新失败（401/403）清空 Token 并抛出；若重放仍 401，清空 Token 并抛出，不无限重试。
5. **禁止对预认证/刷新端点自动刷新**：`/status`、`/google-id-token`、`/token-refresh`、`/password-login`、`/otp`、`/verify`、`/reset*` 不得走自动刷新重放；`/logout` 失败仍应本地清 Token（现状符合，但若需服务端吊销建议先确保 Access Token 有效）。
6. **敏感挑战与刷新边界（重要对齐项）**：
   - 原生 `delete-code` / `delete`、`password-code` / `password-set` 的 `challengeToken` 由服务端绑定到**请求时使用的 Access Token**（`SHA-256(accessToken)`），600 秒有效。
   - 如果客户端在 `delete-code` 与 `delete` 之间自动刷新了 Access Token，旧 `challengeToken` 会因会话绑定不匹配返回 `400 invalid_code`。
   - 对齐约定：Antigravity 在提交 `delete`/`password-set` 时使用**与申请 challenge 相同的 Access Token**（不要在该请求内触发自动刷新）；若申请后已刷新或 Access Token 已过期，客户端应重新调用 `delete-code`/`password-code` 获取新验证码与新 challenge（用户提示重发）。`requestDeleteCode` 前可先确保 Access Token 剩余有效期足够（例如 > 2 分钟）或先主动刷新一次，再申请挑战。
   - `reset-verify` 返回的 `resetToken` 同理绑定该次 `verify-access`；`password-set reset:true` 必须继续使用同一 Access Token，若已刷新需重新 `reset`/`reset-verify`。
7. **并发刷新与 429/5xx**：429/5xx/网络异常不要清空 TokenStore；仅 401/403 `session_expired` 清空。若刷新请求超时未知是否成功，下一次使用旧 Refresh Token 重试可能处于 Supabase reuse interval 内（返回当前 token）或超出窗口触发 401 需要重新登录；客户端不得自行并行重试多枚旧 Token。

---

## 3. Debug API 地址覆盖契约（与 Antigravity 最新加固一致）

### 3.1 现状与目标

- Android 最新提交已收紧 `AccountApiOriginPolicy` + debug build config：**Debug 默认 `API_BASE_URL=""`，默认拒绝所有账户网络请求，零回退生产**；仅显式设置**唯一精确隔离预览主机** `https://development-unified-account.food-passport-preview.pages.dev` 才允许账户请求；apex `food-passport-preview.pages.dev`、其他分支/子域、其他路径/查询/用户信息与非 443 端口全部拒绝（`:443` 规范化为无端口）。`CulipassiaAccountApiClient` 运行时也使用同一 origin 策略校验（测试保留 `127.0.0.1/localhost` loopback 例外，仅测试使用）。Release 固定 `https://culipassia.com`。
- 与 Web 测试环境对齐：客户端与服务端 `ACCOUNT_TEST_ALLOWED_HOSTS` 均只允许精确主机 `development-unified-account.food-passport-preview.pages.dev`（无通配）；其他预览 host（RC6.26 分支别名、`main`、部署 hash 子域）在服务端被拒绝（`available:false`/503），在 Debug 客户端也被拒绝。

### 3.2 约定字段与校验

| 项目 | 契约 |
| --- | --- |
| Gradle 属性名 | `culipassia.apiBaseUrl`（唯一规范名；仅 Debug 生效；旧名 `culipassia.debugApiBaseUrl` 及拼写变体被忽略并保持账户网络禁用；建议写在用户级 `~/.gradle/gradle.properties`，不提交仓库） |
| Debug 默认值 | **空字符串 `""`**（未配置/配置非法 → Debug 账户网络请求全部拒绝，零回退生产） |
| 允许值（Debug） | 仅 `https://` 绝对 origin：无用户名/密码、无路径（仅可选 `/`）/查询/片段、无自定义端口（443 规范化）；host **必须精确等于** `development-unified-account.food-passport-preview.pages.dev`；拒绝 apex `food-passport-preview.pages.dev`、其他分支/子域、`culipassia.com`、`foodpassport.net`、`food-passport-dyk.pages.dev` 及其子域 |
| Release 约束 | Release 忽略 `culipassia.apiBaseUrl`，固定 `https://culipassia.com`；`IS_DEBUG_ISOLATED_API=false` |
| Debug 构建 | `BuildConfig.API_BASE_URL` = 通过策略校验的规范化 origin，否则 `""`；`IS_DEBUG_ISOLATED_API=true` |
| 客户端校验 | `CulipassiaAccountApiClient` 运行时再校验 `baseUrl`（Debug 仅允许批准预览 host；Release 仅允许 `https://culipassia.com`）；空/未批准时**不得发起任何 OkHttp 请求**；禁止明文 HTTP（除单元测试 loopback 特例）；保留 `followRedirects(false)`/`followSslRedirects(false)` |
| 状态展示/日志 | BuildConfig 地址可通过 Debug 构建信息核对；拒绝时输出不含 Secret 的构建警告；不要把 Token/Authorization 写入日志 |

### 3.3 联调构建配置（Antigravity 实施后）

用户级 `%USERPROFILE%\.gradle\gradle.properties`（或本项目联调临时配置，不提交）：

```properties
# Staging Web OAuth Client ID（新创建的 staging Web Client，不是生产 Web Client，也不是 Android Client ID）
culipassia.googleServerClientId=<STAGING_WEB_CLIENT_ID>
# 仅 Debug 构建读取；必须精确为预览分支域名；Release 永远为 https://culipassia.com
culipassia.apiBaseUrl=https://development-unified-account.food-passport-preview.pages.dev
```

验收：

1. **默认拒绝**：删除/不设 `culipassia.apiBaseUrl` 构建 Debug，`BuildConfig.API_BASE_URL` == `""`；App 启动/点击账户动作**不产生任何账户网络请求**（抓包无 `/api/account/*`），游客/离线功能正常。
2. **错误配置拒绝**：将 `culipassia.apiBaseUrl` 设为 `https://culipassia.com`、`https://foodpassport.net`、`https://5f9f84ca.food-passport-dyk.pages.dev`、`https://food-passport-preview.pages.dev`（apex）、`https://main.food-passport-preview.pages.dev`、`https://foo.food-passport-preview.pages.dev`、`http://...`、非 443 端口、含路径/查询的 URL 或拼写错误的属性名 → 构建警告且 `API_BASE_URL=""`，零账户请求；`https://development-unified-account.food-passport-preview.pages.dev:443/` 规范化为精确 origin 允许。
3. **正确联调配置**：设置 `https://development-unified-account.food-passport-preview.pages.dev` 后，Debug `BuildConfig.API_BASE_URL` == 该精确 origin、`GOOGLE_SERVER_CLIENT_ID` == staging Web Client ID；App `/api/account/status` 命中该预览域名（而非 `https://culipassia.com`），状态返回 `nativeBearerEnabled:true`、`nativeGoogleIdTokenEnabled:true`。
4. Release 构建（或 `assembleRelease` 配置检查）`BuildConfig.API_BASE_URL` == `https://culipassia.com`，`IS_DEBUG_ISOLATED_API=false`，`GOOGLE_SERVER_CLIENT_ID` == 生产 Web Client ID（尚未配置 release 签名时不发布，仅验证构建常量）。
5. 预览域名只对 `/api/account/*` 有 Cloudflare Access 公共路径例外；`/privacy.html`、`/terms.html` 等外链仍按现有正式地址打开（保持现状，不改生产链接）。

### 3.4 Google Client ID 对齐（与 `ACCOUNT-API-REAL-INTEGRATION-SETUP.md` 一致）

- **推荐隔离方案**：在同一现有 Google Cloud 项目内新建 **Staging Web OAuth Client**（仅用于测试 Supabase + Debug App）+ **Android Debug OAuth Client**（包名 `com.culipassia.app.debug` + Debug SHA-1）。生产 Web OAuth Client / Secret 与生产 Supabase **完全不改**。
- Debug 构建：`setServerClientId(<STAGING_WEB_CLIENT_ID>)`；Google ID Token 的 `aud` = staging Web Client ID，`azp` = Android Debug Client ID。
- 云端环境：`ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES=<STAGING_WEB_CLIENT_ID>`；`ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS=<ANDROID_DEBUG_CLIENT_ID>`。
- 未来 Release：继续使用生产 Web Client ID（`aud`）+ 未来 Release/Play App Signing Android Client ID（`azp`）；Release 环境 `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` 包含生产 Web Client ID，`ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS` 追加未来 Release Client ID（这不影响当前 Debug 联调名单）。

---

## 4. 其他接口/错误码对齐

| 场景 | 服务端响应 | Android 处理 |
| --- | --- | --- |
| Google ID Token 成功 | `200 {authenticated,tokenType:"Bearer",accessToken,refreshToken,expiresIn,expiresAt,user:{id,email,nickname,uid,emailLocale,registration,hasPassword,google,passwordRequired,passwordSetup}}`，无 Set-Cookie | 写入 Keystore TokenStore；`user.authenticated && user.id` 可进入已登录态；用 `user.uid` 显示 10 位 UID |
| Google ID Token 无效/过期/aud/azp/nonce/签名/重放 | `401 {"error":"invalid_credentials"}` | 保持未登录，提示重试/检查配置；不清空无关本地数据 |
| 未受邀 Google | `403 {"error":"invite_required"}`，服务端撤销新会话 | 显示邀请提示页（现有 `INVITE_REQUIRED` 模式） |
| 原生未启用/配置缺失/JWKS 或 Supabase 故障 | `503 {"error":"account_unavailable"}` | 保留 Token（若已登录），提示稍后重试/待后端配置 |
| Bearer 无效/过期 | `401 {"error":"authentication_required"}` | 单飞刷新一次后重放；仍失败清 Token 转未登录 |
| Cookie 与 Bearer 混用 | `400 {"error":"invalid_auth_mode"}` | 客户端不应出现；检查 OkHttp 是否误带 Cookie（必须禁用 CookieJar/不共享 WebView） |
| 邀请撤销 | 读写受保护接口 `403 {"error":"invite_required"}`；刷新 `401 session_expired` | 停止同步、清云端会话 Token（按刷新 401 规则），保留本机数据备份提示 |
| 写入冲突 | `200 {"conflict":true,"revision":N}` | 重读/合并/重试（见第 1 节），不覆盖 |
| 非法快照 | `400 {"error":"invalid_snapshot"}` | 视为客户端 schema 不兼容，记录版本并提示更新 App，不循环重试 |
| 登录密码门槛 | `session/state/nickname/review` `403 registration_incomplete` | 测试期 `ACCOUNT_PASSWORD_ENABLED=false`；正式若要开放邮箱无密码登录需补密码设置 UI |

Headers 约定：已认证请求仅 `Authorization: Bearer` + `Accept: application/json` + `X-Culipassia-Client: android/<version>`；绝不由 Android 发送 `Cookie` 或 `Origin`；Google ID Token 登录请求 `{idToken,nonce,platform:"android",locale}`，其中 `nonce` 为 `SecureRandom` 32 字节十六进制原串（64 字符），传给 Google 的是其 SHA-256 hex。

---

## 5. 联调前 Antigravity 侧验收清单

- [ ] Debug 默认 `API_BASE_URL=""` 拒绝全部账户网络请求；仅显式精确主机 `https://development-unified-account.food-passport-preview.pages.dev` 允许（apex/其他预览/通配子域/非 443/路径/查询全部拒绝）；生产/`-dyk`/非法属性/HTTP 全部拒绝且零网络调用；Release 固定 `https://culipassia.com`；HTTPS 校验/no-redirect 保持。
- [ ] `GOOGLE_SERVER_CLIENT_ID` Debug = staging Web Client ID；Android Debug Client ID 只在 Cloudflare 环境变量中，不填 `setServerClientId`。
- [ ] 单飞 Mutex 覆盖并发 401 + 主动提前 60 秒刷新；429/5xx/网络异常不清 Token；401/403 session_expired 清 Token。
- [ ] `delete-code`/`delete`、`password-code`/`password-set` 在同一 Access Token 生命周期内提交；若中途刷新，重新申请验证码/challenge；不自动刷新破坏 challengeToken。
- [ ] Snapshot v3 冲突合并：3 个单元/集成用例（双向收藏、删除 tombstone、重印冲突）通过；4 次冲突重试后保留本地并提示。
- [ ] OkHttp 不携带 Web Cookie、不跟随重定向、日志不含 Token/nonce/OTP/challengeToken。
- [ ] 真机联调仅使用测试 Supabase 项目、staging Web Client、Debug 包；记录设备型号/Android 版本/构建源提交/预览部署 ID/测试项目 ref 到验收报告。

---

## 6. 2026-12-31 最终收尾核对（只读）

- **Android 仓库状态**：`D:\projects\culipassia-android` 当前工作树干净，分支 `feature/phase-1.3-full-web-parity`，HEAD `4961f51`（`docs(reports): archive Phase 1.3 final closeout and freeze verification report`），前序 `03efa1c`（端到端 UID/打卡/收藏/护照/印章/重印/三向冲突同步测试）；`main` 维持冻结未合并、未发布 Release。本轮 Web 收尾仅只读查看，未修改或 reset 任何 Android 文件，也未在 Android 工程执行并行干扰操作。
- **Android 归档报告摘录**（由 Android 侧出具，Web 收尾未重新执行）：`docs/reports/PHASE-1.3-FINAL-CLOSEOUT-REPORT.md` 记录 JVM 单元测试 34/34、模拟器 `Medium_Phone_API_37.0` Instrumentation 9/9 通过（覆盖三语 × 明暗 × 14 页面 84 张运行态审计）；小米 17 Pro（USB `ebafac69`）执行了冷启动/视觉/性能实测（地球仪 1330 帧 0 掉帧、UI P99 7ms、PSS 约 214.6 MB），另文档记载 HyperOS 对真机 test APK 安装保护仍使部分测试包受限，未关闭系统安全保护。上述数字为 Android 侧历史验证结论，不替代真实账户联网联调。
- **Web 对齐基线**：候选 build `ad515367bb90950d150b` / sourceCommit `d5f6fa7`（在合并 Admin V2.0.7 的 `9fc9e8f` 基础上完成全局菜单、外观主题整改及账户界面官方独立图标替换；不改统一账户 API 契约）。最终回归与候选登记见 `docs/RC6.26.1-PRE-RELEASE-ACCEPTANCE.md` 与 `release/rc6.26.1-unified-candidate.json`；未修改 `server/account*.mjs`、`supabase/**`、`schema/**` 的契约字段。
- **当前外部阻塞（真实联调前置）**：隔离预览精确主机 `https://development-unified-account.food-passport-preview.pages.dev/api/account/status` 仍返回 `302` 至 Cloudflare Access；旧 dev `food-passport-dev`/`cvamoknezejnuqloxpat` 仍 `google=false`、三个 Auth Hooks 未启用、新账户表为空；Preview 缺 `ACCOUNT_RATE_SECRET`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、`ACCOUNT_INVITE_DB_ENABLED`/`ACCOUNT_EMAIL_UI_ENABLED=false`/`ACCOUNT_PASSWORD_ENABLED=false`，四个 `ACCOUNT_*` 开关保持 `false`，Access 精确主机 `/api/account/*` 例外未配置；负责人本地 `gradle.properties` 尚未写入 staging Web Client ID 与精确 `culipassia.apiBaseUrl`。真实 Google 登录、Refresh 轮换、Resend 发信、Web/Android 同 UID 与打卡/收藏/护照/印章同步联调均待负责人批准并完成上述配置后执行。
- **正式站现状**：`https://culipassia.com` 为 `rc6.26-admin-v2.0.7`（build `46ed68eac36d587d7a5a`、sourceCommit `3fb92cd47dc2f8f55f5485658d19005f21f77f4a`）；`/api/account/status` 仍只返回旧字段（无 native 字段），说明统一账户 API 尚未进入生产。Android Release 仍按规范固定 `https://culipassia.com`，Debug 默认拒绝账户网络，联调仅允许精确预览主机；不得在未获批准前修改。
