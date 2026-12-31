# 统一跨平台账户 API 实现与安全复核报告

日期：2026-12-29（初始两轮复核；2026-12-31 最终收尾更新）  
分支：`development/unified-account-api`（已合并正式 `origin/main` 至 `b0a9e9e`（含 RC6.26 及 Admin V2.0.5–V2.0.7），本地合并提交 `9fc9e8f`；仍为独立开发分支，不合并 `main`、不部署生产）  
状态：**后端实现、第二轮安全复核、隔离测试、受限范围云配置整改（`food-passport` Preview 关闭账户/移除生产密钥/删除 6 个历史 Preview 部署）、逐步联调教程、旧 dev 审计/加密备份/隔离恢复/16 个迁移与 RC6.26/Admin 基线合并均已完成；2026-12-31 真机验收后完成全局菜单与外观主题整改，并完成账户界面旧 FP 占位图标替换为 Culipassia V1.0 官方独立图形 Logo，重新回归（Node 367/367、Workers 6 文件/20 项、built 4/4、PostgreSQL 1/1、浏览器回归与正式站只读 33/33），最终候选 build `ad515367bb90950d150b`（sourceCommit `d5f6fa7`）已重新生成登记与校验 ZIP，自动预览已更新但未部署生产。四个 `ACCOUNT_*` 开关保持 false；未部署生产、未修改生产环境变量/生产部署/生产数据库/Google Cloud/Supabase/Auth 配置或真实用户数据。详细交付与整改说明见 `RC6.26.1-PRE-RELEASE-ACCEPTANCE.md`（历史收尾见 `RC6.26.1-FINAL-CLOSEOUT-REPORT.md`）。**

## 一、第二轮复核交付

| 文件 | 第二轮更新 |
| --- | --- |
| `server/google-id-token.mjs` | 新增 `azp` 授权方检查（Android/iOS 各自白名单）；保持 RS256/JWKS、`iss`/`aud`/`exp`/`iat`/`nbf`、`SHA-256(rawNonce)`、签名校验与 JWKS 缓存/30 秒未知 `kid` 节流。 |
| `server/account.mjs` | ① `google-id-token` 按平台校验 `azp`（`ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS` / `ACCOUNT_GOOGLE_IOS_CLIENT_IDS`）；② `nativeGoogleIdTokenEnabled` 需 `aud` 与 Android `azp` 白名单均配置；③ 测试模式 fail-closed：`ACCOUNT_TEST_MODE=true` 必须拒绝生产 Supabase，`ACCOUNT_TEST_SUPABASE_URL` 与 `SUPABASE_URL` 精确一致，请求 hostname 精确命中 `ACCOUNT_TEST_ALLOWED_HOSTS`（禁止通配，缺失/不匹配/非法值即 liveConfig null）；④ 邀请守卫覆盖 `locale`/`password-code`/`password-set`/`delete-code`/`delete`/`nickname`/`review`；⑤ `fp_account_read/write/nickname` 的 401/403 映射为 `authentication_required`/`invite_required`；原生预认证同样受 `ACCOUNT_NATIVE_ENABLED` 总开关约束。 |
| `tests/google-id-token.test.mjs` | 增加 `azp` 存在/匹配/缺失/错误授权方测试（共 6 项）。 |
| `tests/account-native.test.mjs` | 增加并发 Google ID Token 重放只有一个成功、全部受保护接口邀请撤销拒绝（含 logout 可用）、RPC 403 映射、测试模式拒绝生产 Supabase/缺失或不一致测试地址/非白名单 host（共 18 项）。 |
| `tests/native-account-postgres.test.mjs` | 新增真实 PostgreSQL 并发测试：`fp_account_take_limit` 共享重放桶两连接并发仅一个成功、2 天前旧 bucket 机会式清理而近期记录保留；`fp_account_write` 同 revision 并发一个成功一个冲突，合并重试保留双方收藏，过期 revision 继续冲突。 |
| `docs/ACCOUNT-API-REAL-INTEGRATION-SETUP.md` | 逐步操作教程（第三版）：Staging Web OAuth Client 隔离、Supabase Free 额度核对、Google Cloud/Supabase/Cloudflare Preview 环境变量、精确主机名 Access `/api/account/*` 例外及负向验证、Android Debug/Release SHA-1、API 地址覆盖、每步验证与回滚。 |
| `docs/ACCOUNT-API-ISOLATION-REVIEW.md` | 隔离联调前 8 项核查：历史 Preview 部署盘点与整改方案、测试 Supabase 免费额度、Google OAuth/正式站影响、邀请撤销接口矩阵、PostgreSQL 重放清理与增长、Access 匹配范围、待批准事项。 |
| `docs/ACCOUNT-API-ANDROID-ALIGNMENT.md` | Web ↔ Android（Antigravity）对齐契约：Snapshot v3 冲突合并、Token 单飞刷新与 challenge 绑定边界、Debug 默认拒绝账户网络/仅允许精确主机 `development-unified-account.food-passport-preview.pages.dev`/Release 固定生产、错误码与验收清单。 |
| `docs/ACCOUNT-API-REMEDIATION-REPORT-2026-12-29.md` | 限定范围整改报告：`food-passport` Preview 关闭账户/移除生产密钥、删除 6 个历史 Preview 部署（Production 未动）、整改前后正式站/Google 登录/账户状态核对、`ACCOUNT_TEST_MODE`/host 白名单加固、Resend 最小权限指导、Google `azp` 与 Supabase 校验源码核实。 |
| `docs/UNIFIED-ACCOUNT-API.md` | 更新第二轮审计结论、`azp`/`test origin`/邀请守卫/并发刷新说明、完整契约与配置摘要；修正 Supabase reuse interval 指引为保留默认 10 秒。 |
| `README.md` | 增加统一账户 API 契约与真实隔离联调教程入口。 |
| `workers-tests/account-native.spec.mjs`、`tests/account.test.mjs` 等 | 同步 `azp` 测试令牌/环境与 status 断言；Web 回归通过。 |

未改动：`supabase/migrations/**`（无新迁移、无 RLS/权限变更）、`schema/**`、`app/account/sync.mjs`、`app/passport/**`、`server/restricted-pages.mjs` 管理边界、`data/**`、Android 仓库文件、`development/hk-mo-tw-l4-classification` 分支文件。

## 二、第二轮复核结论

### 1. Google ID Token：验签、`aud`、`azp`、nonce、重放

- 本地 BFF 校验 `alg=RS256`、`kid`、`iss`（Google 两种合法值）、`aud ∈ ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES`、`azp ∈ ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`（Android；iOS 未来用 `ACCOUNT_GOOGLE_IOS_CLIENT_IDS`）、`exp > now`、`nbf/iat` 合法且 `exp-iat <= 3660s`、`subject` 非空、`email_verified != false`、`nonce === SHA-256(rawNonce)` 与 RS256 签名；通过后再转发 Supabase `grant_type=id_token` 二次校验，并以新会话调 `/auth/v1/user` 验证 Google 身份、已验证邮箱与同一 userId，再执行邀请三态检查/撤销。
- 说明：Credential Manager `setServerClientId(WebClientId)` 的 `aud` 是 Web/server Client ID，`azp` 是 Android OAuth Client ID；配置教程明确区分 Debug 包名 `com.culipassia.app.debug` 与未来 Release 包名 `com.culipassia.app`，各自绑定不同签名 SHA-1 与不同 Android OAuth Client ID。
- 重放：ID Token 原文以 HMAC key 写入 `fp_account_take_limit`，65 分钟窗口上限 1；PostgreSQL `INSERT ... ON CONFLICT DO UPDATE ... RETURNING count` 原子串行化，多 Worker/并发提交只有一个成功，其余 `401 invalid_credentials` 且不会调用 Supabase 交换。新增 BFF 并发测试与真实 PostgreSQL 双连接并发测试均通过。
- 本地验签失败在限流前即拒绝；Google JWKS 不可用、Supabase 交换 5xx、邀请查询未知均 fail-closed `503 account_unavailable` 并撤销已创建会话。

### 2. Refresh Token 轮换及并发刷新安全

- BFF 不保存 Refresh Token；`/token-refresh` 只转发 Supabase `grant_type=refresh_token`，成功后用新 Access Token 调 `/auth/v1/user` 校验同一 userId/邮箱并复检邀请；失效/重放/邀请撤销映射 `401 session_expired`（撤销新会话），未知/5xx fail-closed `503`（撤销新会话）。
- 并发：Android 客户端已有协程 `Mutex` 单飞（既有单元测试验证 3 个并发 401 只触发 1 次刷新）；服务端按 Supabase 官方建议设置 **Refresh Token Rotation 开启 + Reuse interval 保持默认 10 秒（不设 0）**，容忍短时并发/网络重试，超出 reuse interval 的旧 Token 重放触发重用检测并吊销 Token Family，BFF 将拒绝映射为 `401 session_expired`。教程已修正早先“设为 0”的错误建议。
- 限制：BFF 不提供跨 Worker 的刷新互斥锁，并发安全由“客户端单飞 + Supabase 服务端原子轮换/重用检测”共同保证；若客户端绕过单飞并发刷新且超过容忍窗口，会被 Supabase 吊销会话（安全默认）。

### 3. Cookie 与 Bearer 模式隔离、Web 登录及 CSRF

- 同时携带 `Authorization: Bearer` 与任一 `__Host-fp-*` Cookie（含 `/status`）→ `400 invalid_auth_mode`；`google-id-token`/`token-refresh` 携带 Bearer 或 Cookie → `400 invalid_auth_mode`；Bearer 用于非 Bearer 允许动作 → `400 invalid_auth_mode`；原生模式响应永远无 `Set-Cookie`；Web Cookie 模式未携带 Bearer 时完整沿用原逻辑。
- Web Cookie POST 仍要求 `Origin === URL.origin`；原生预认证仅在无 Origin、无 Cookie、JSON 且带合法 `X-Culipassia-Client` 时启用，并受 `ACCOUNT_NATIVE_ENABLED` 开关约束；跨站浏览器请求会带 Origin/触发 CORS 预检而无法伪装。既有 Web 账户测试 76 项（登录、OTP、密码、OAuth PKCE、CSRF、注销、同步）全部通过，Web 账户 UI 浏览器测试通过。

### 4. 邀请撤销、会话吊销、同一账户同 UID

- 邀请被移除后：BFF 原生 `google-id-token`/`token-refresh` 撤销新会话并拒绝；Token Hook 拒绝后续刷新；`fp_account_read/write/nickname` 内 `fp_account_is_invited()` 立即拒绝并映射 `403 invite_required`；`locale`/`password-code`/`password-set`/`delete-code`/`delete`/`nickname`/`review` 前置 BFF 邀请守卫，在上游写元数据/发信/改密/删除/评价前拒绝；`logout` 仍允许用户撤销本地会话；受保护读写接口逐一自动化验证均 `403 invite_required` 且无副作用。残余边界：已签发的短命 Access Token 在过期前仍可调用 Supabase 直连 Auth metadata 等非业务端点（业务 RPC 被数据库 `fp_account_is_invited()` 拒绝），建议 JWT expiry 设 900 秒；必要时由 Supabase 管理端手动吊销会话。
- 同一 Google 账户：Web OAuth 与 Android/iOS ID Token 都经 Supabase Auth 同一 `auth.users.id`，由既有 `fp_account_read` 返回同一永久 10 位 UID 与 snapshot；测试验证首次创建/既有 profile 复用/Web 与 native session 返回同一 UID。
- 环境隔离：`food-passport-preview` Preview 已配置隔离测试基础变量（旧 dev 测试 URL、`ACCOUNT_TEST_MODE=true`、精确 host 白名单、Google 测试 `aud`/`azp`、测试发信域等），但四个 `ACCOUNT_*` 开关仍为 `false` 且关键密钥/邀请闸门变量仍待补齐；账户 API fail-closed 关闭，分支预览受 Cloudflare Access 保护，不写任何数据库。`food-passport` 生产项目下 6 个历史 Preview 部署（`alpha01-qa`）原绑定生产 Supabase + Service Role Key，**已完成授权范围内整改**：Preview 环境关闭账户并移除生产账户密钥/URL，6 个 Preview 部署已删除（`preview=0, production=39`），Production 环境/部署/正式站未变；详见 [ACCOUNT-API-REMEDIATION-REPORT-2026-12-29.md](ACCOUNT-API-REMEDIATION-REPORT-2026-12-29.md)。真实联调必须新建独立测试 Supabase，并使用 `ACCOUNT_TEST_MODE=true`（拒绝生产地址）+ `ACCOUNT_TEST_SUPABASE_URL` + `ACCOUNT_TEST_ALLOWED_HOSTS` 精确 host 白名单（共享 Preview 环境不会让其他分支启用账户 API）。

### 5. snapshot v3 并发更新、冲突处理与数据丢失风险

- 原生 `GET/POST /state` 复用 Web 同一 `accountSnapshot()` 白名单与 `fp_account_write()`：`FOR UPDATE` 行锁 + `expectedRevision` 乐观锁，同 revision 并发只有一个成功，另一个返回 `conflict:true` 且不覆盖；`schemaVersion`、≤256KB、禁止 `photoData/gps/email`、墓碑/重印不变式全部保留。
- 真实 PostgreSQL 双连接测试：并发同 revision 写入 1 成功 + 1 冲突；客户端读取新 revision 合并双方收藏后重试成功（revision=2）且双方收藏均保留；过期 revision 再次写入仍被拒绝。
- 客户端风险：Android `syncAccount` 已实现 4 次“读远端-三方合并-重写”循环；若未来客户端收到 `conflict:true` 却直接丢弃/覆盖本地，可能产生用户可见数据丢失，需在真机联调中核对冲突场景（两端同时收藏/打卡/盖章）与同步状态提示。

### 6. Token、验证码及敏感信息日志脱敏

- `reportFailure` 仅输出 `event/stage/category/exception/upstreamStatus`；专项断言日志不含 ID Token、Access/Refresh Token、nonce、邮箱、OTP、challengeToken；限流 key 均经 `ACCOUNT_RATE_SECRET` HMAC 后才发送到数据库，RPC 入参不含明文邮箱/Token；测试日志无新增敏感字段。

## 三、验证结果

| 检查 | 结果（2026-12-31 账户图标整改后候选 build `ad515367bb90950d150b`） |
| --- | --- |
| Node.js 全量回归 `npm test` | **367/367 通过**（含 6 项验签、18 项原生账户流程、真实 PostgreSQL 并发专项、3 项主题测试、官方账户图标/无 FP 占位回归与既有 Web 回归） |
| Cloudflare Workers 运行时 `npm run test:workers` | **6 文件 / 20 项通过**（workerd WebCrypto 真实 RS256 验签与原生流程） |
| 构建产物冒烟 `npm run test:built` | **4/4 通过**（构建成功；原生关闭时新入口 503 且无 Cookie；status 字段正确） |
| 隔离 PostgreSQL `npm run test:postgres` | **1/1 通过**（首次写入/tombstones/墓碑/重印不变式） |
| 额外真实 PostgreSQL 并发（已含在 `npm test`） | `native-account-postgres.test.mjs` 通过：重放桶并发仅 1 成功；snapshot 同 revision 冲突与合并重试无数据丢失；`postgres-concurrency.test.mjs` UID 并发分配/退役复用测试通过 |
| 数据校验 `npm run data:validate` | 通过：238 unique stable IDs / 238 records；246 active + 2 archived countries；42 local cuisine nodes |
| 数据构建 `npm run data:build` | 通过：232 可搜索门店，1 条纪念条目（`tokyo-2026-12-27-rc6.25`） |
| 浏览器回归（整改后最终 dist） | `account-brand-ui`（桌面 + Pixel 7：登录/账户中心官方独立图标、无 FP 占位、浅/深/跟随系统、比例保持）通过；`menu-theme-ui`（桌面 + Pixel 7：双行菜单、移除旧动作、系统/浅色/深色、持久化、三语、关于在「我的」、动态品牌锁图）通过；`admin-entry-browser`（桌面点击/移动触控/Worker 含入口且排除 admin 路由）通过；`rc6261-upgrade-ui` 6/6；`map-ownership-ui` 5 组；`brand-ui`（5 环境 + PWA 升级/缓存隔离/性能对比）通过；`exploration-ui` 8 组；`alpha-ui`、`stamp-drawer-ui`、`legacy-migration-ui` 全部通过（`admin-ui/run` 17 项沿用上一轮既有结果，本轮未修改管理后台） |
| 正式站只读检查 | `node final-prod-check.mjs` **33/33 通过**（`https://culipassia.com`，桌面/移动、地球仪/港澳台归属/L4 中国地方料理、搜索/随机/筛选、游客登录提示与护照预览、三语、暗/亮、PWA 注册与缓存命名空间；HTTP 头与版本核对） |
| 依赖检查 | `package.json`/锁文件未新增依赖（沿用既有 Playwright/Vitest/Wrangler） |
| 真实 Google / 测试 Supabase / 真机 | **未测试**（隔离后端开关仍为 false、Access 例外未开放；需负责人按教程与 `RC6.26.1-FINAL-CLOSEOUT-REPORT.md` 清单批准后联调） |

## 四、未执行与等待负责人

- 未部署生产；未修改 `food-passport-preview` 的任何环境变量/Access 策略；分支推送后仅由 GitHub 集成自动更新受 Access 保护的预览部署（最新记录见 `release/rc6.26.1-unified-candidate.json`），未从候选 ZIP 手动部署。最终候选未写入 `release/releases.json` 生产记录，仅以独立候选记录 `release/rc6.26.1-unified-candidate.json` 登记（状态 `candidate-verified-preview-deployed-not-production`）。旧 `fix/rc6.26.1-globe-ownership` 分支及整改前 `9fc9e8f` 候选的预览与 ZIP 仅作历史参考，不代表当前候选。
- 已按负责人限定授权完成 `food-passport` Preview 安全整改：Preview 关闭账户/移除生产账户密钥；删除 6 个 `alpha01-qa` Preview 部署；Production 环境/部署/正式站配置未动。详见 [ACCOUNT-API-REMEDIATION-REPORT-2026-12-29.md](ACCOUNT-API-REMEDIATION-REPORT-2026-12-29.md)。
- 正式站只读复核（2026-12-31 最新）：`https://culipassia.com` 当前为 `rc6.26-admin-v2.0.7`，build `46ed68eac36d587d7a5a`，sourceCommit `3fb92cd47dc2f8f55f5485658d19005f21f77f4a`，部署 `fed4586f-de75-4c63-a1c3-a9460223644e`；`foodpassport.net` 根路径 301 到 `culipassia.com`；`/api/account/status` 仍只返回旧字段（`available:true,captchaRequired:false,passwordEnabled:true,googleEnabled:true,emailUiEnabled:false`，无 native 字段）。最新只读探测 `/offline-worker.js` 为 `no-cache` / `DYNAMIC`、`/version.json` 为 `no-store` / `DYNAMIC`；匿名访问 `/offline-worker-<build>.js` 不再 302，而是返回 `200 text/html` SPA 回退（非 Worker 字节），部署后需复核实际版本化 Worker 返回 `application/javascript` 与 `no-cache` / `DYNAMIC`（详见 `CLOUDFLARE-CACHE-RULE.md`）。
- 未改动 Supabase（生产/测试均未创建项目、未执行 SQL）、Auth Hooks/RLS、Google Cloud OAuth 客户端、Android 仓库；未触碰真实用户数据。Android 仓库为只读核对（当前 `feature/phase-1.3-full-web-parity` HEAD `4961f51`，工作树干净，已归档 Phase 1.3 收尾报告），本轮未修改任何 Android 文件，也未独立执行 Android 测试。
- 下一步：负责人按 [ACCOUNT-API-STAGING-ENABLEMENT-PLAN.md](ACCOUNT-API-STAGING-ENABLEMENT-PLAN.md) 与 [ACCOUNT-API-REAL-INTEGRATION-SETUP.md](ACCOUNT-API-REAL-INTEGRATION-SETUP.md) 完成旧 dev Google Provider/Auth Hooks/2 个测试邮箱、补齐 Preview 变量、翻四个 `ACCOUNT_*` 开关与精确主机 Access `/api/account/*` 例外；随后另行批准真实 Google 登录、发信、Web/Android 同步联调。Cloudflare 负责人还需复核 `culipassia.com` 的 zone 缓存规则，并在正式部署后核验版本化 Worker 返回实际 JavaScript 与 `no-cache` / `DYNAMIC`；保持 `/offline-worker-*.js` 公开策略且不扩大其他受保护路径。Android 对齐契约见 [ACCOUNT-API-ANDROID-ALIGNMENT.md](ACCOUNT-API-ANDROID-ALIGNMENT.md)。正式发布/合并 `main` 仍需另行明确批准；本分支不得混入现有正式发布。
