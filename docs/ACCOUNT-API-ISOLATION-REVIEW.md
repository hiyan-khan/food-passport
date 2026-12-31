# 统一账户 API 隔离联调前核查报告（8 项）

日期：2026-12-29
状态：**本文件为 2026-12-29 只读核查与整改方案记录；指定范围整改（`food-passport` Preview 关闭账户/移除生产账户密钥 + 删除 6 个 `alpha01-qa` Preview 部署）随后已获负责人批准并完成，实际执行结果见 [ACCOUNT-API-REMEDIATION-REPORT-2026-12-29.md](ACCOUNT-API-REMEDIATION-REPORT-2026-12-29.md)。** 生产环境、Production 部署、RC6.26 候选与真实用户数据未受影响；其余步骤仍按教程逐步执行。

---

## 1. `food-passport` 生产项目下历史 Preview 部署盘点与生产数据库访问能力

Cloudflare API 只读盘点（`food-passport` 共 45 个部署：39 个 production、6 个 preview；每个部署读取其 `env_vars` 键/类型与非敏感值，不输出 Secret）：

| # | 部署 ID | 创建时间 (UTC) | 分支 / commit | 说明 | URL | 匿名访问 `/` 与 `/api/account/status` |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `5f9f84ca-6951-44d8-96e0-fb9519905298` | 2026-12-24T19:04:53Z | `alpha01-qa` / `ba36090` | RC6.23 preview；别名 `alpha01-qa.food-passport-dyk.pages.dev` | `https://5f9f84ca.food-passport-dyk.pages.dev` | 均 302 至 `tight-poetry-e14f.cloudflareaccess.com` |
| 2 | `a484c36c-2519-45ff-9411-55293afb6ef7` | 2026-12-21T13:10:21Z | `alpha01-qa` / `9dc33b4` | 无提交说明 | `https://a484c36c.food-passport-dyk.pages.dev` | 均 302 |
| 3 | `ea50d4c0-2d2c-40f8-995b-1ff4fa3ccfe6` | 2026-12-21T12:42:17Z | `alpha01-qa` / `4427809` | 无提交说明 | `https://ea50d4c0.food-passport-dyk.pages.dev` | 均 302 |
| 4 | `a1c82dfb-e86b-444d-a423-1e3970106f4e` | 2026-12-20T16:45:44Z | `alpha01-qa` / `8bd5d7b7c5` | RC6.22 protected candidate | `https://a1c82dfb.food-passport-dyk.pages.dev` | 均 302 |
| 5 | `341c8b7a-0e55-4f8d-9ae2-f929ad4bddf4` | 2026-12-20T11:18:07Z | `alpha01-qa` / `c63e004bd3` | RC6.21 protected admin preview | `https://341c8b7a.food-passport-dyk.pages.dev` | 均 302 |
| 6 | `cdf00c2b-15ef-49ea-9638-1aa09922d753` | 2026-12-20T11:08:54Z | `alpha01-qa` / `c63e004bd3` | RC6.21 protected preview | `https://cdf00c2b.food-passport-dyk.pages.dev` | 均 302 |

### 是否仍持有生产数据库访问能力？

**是（6 个全部持有，仅被 Cloudflare Access 挡在前端）。** 每个 Preview 部署对象自身携带部署时的 `env_vars` 快照，API 只读可见：

- `SUPABASE_URL = https://ntlovpzuiurbhfnxgbql.supabase.co`（生产）。
- `SUPABASE_SERVICE_ROLE_KEY` 为 `secret_text`（已绑定到部署，可绕过 RLS/执行账户 admin RPC）。
- `ACCOUNT_ENABLED = true`；其中 5 个部署还有 `ACCOUNT_GOOGLE_ENABLED=true`、`ACCOUNT_INVITE_DB_ENABLED=true`；全部还绑定 `ACCOUNT_RATE_SECRET`、`RESEND_API_KEY`、`ACCOUNT_PILOT_EMAILS`、`RESTRICTED_SITE_PASSWORD` 等 secret。
- 第 6 个（`cdf00c2b`）只有 13 个变量，无 `ACCOUNT_INVITE_DB_ENABLED`，但仍有生产 `SUPABASE_URL`、生产 `SUPABASE_SERVICE_ROLE_KEY`、`ACCOUNT_ENABLED=true`、pilot/rate/resend secret，仍可借助 pilot 名单调用生产写入路径。

对照确认：`food-passport-preview` 最新部署 `018af19d-2dc3-47c4-b190-9f9487b6299e`（`development/unified-account-api`）的部署级 `env_vars` 只有 `FOOD_PASSPORT_BUILD_CLOUD_PREVIEW`、`FOOD_PASSPORT_DEV_PUBLISHABLE_KEY` 两个非账户变量；账户 API 关闭，不能访问任何数据库。

**关键结论**：Cloudflare Pages 的环境变量绑定随部署保存；**只修改项目 Preview 环境变量不会自动更新/收回已有旧部署的绑定**。要彻底移除这 6 个部署的生产访问能力，必须在做好备份/通知后删除这些 Preview 部署（或改写/替换部署，但直接删除最彻底）。

---

## 2. 历史预览环境整改方案（等待负责人批准，本轮未执行）

### 方案与影响对比

| 步骤 | 操作（由负责人批准后执行） | 影响 | 不做的风险 |
| --- | --- | --- | --- |
| A. 修改 `food-passport` 项目 Preview 环境配置 | Cloudflare Dashboard → Workers & Pages → `food-passport` → Settings → Variables and Secrets → **Preview** 环境：把 `ACCOUNT_ENABLED` 设为 `false`；移除/清空生产 `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、`ACCOUNT_PILOT_EMAILS`、`ACCOUNT_RATE_SECRET`、`RESEND_API_KEY`、`RESTRICTED_SITE_PASSWORD` 等账户密钥（或等测试项目就绪后替换为测试后端值）。**不要改 Production 环境。** | 仅影响未来在 `food-passport` 项目新建/手动重试的 Preview 部署（账户 API 关闭/改指测试）；**不影响现有生产部署 `f6bd7389-de0e-4697-9561-11c0e4652a75`、域名 `culipassia.com`/`foodpassport.net`、Production 环境变量**；**不自动改变已有 6 个旧 Preview 的已绑定 env_vars**。 | 若只做 A，不删除旧部署，旧部署仍持有生产 Service Role Key 绑定，Access 一旦放宽仍可写生产。 |
| B. 删除 6 个历史 Preview 部署 | Cloudflare Dashboard → Workers & Pages → `food-passport` → Deployments → 对第 1 节 6 个 `environment=preview` 部署逐个 Delete（或经批准使用 Cloudflare API 删除）；**不要删除 production 部署**。预计同时移除 `alpha01-qa.food-passport-dyk.pages.dev` 别名。 | 6 个 Preview URL/别名失效（404/不可访问），历史预览链接失效（这些旧预览原本受 Access 保护、只作历史归档，不是当前 RC6.26 预览）；生产站点、生产部署、生产历史记录不变；**旧部署所绑定的临时/缓存实例移除，生产 Supabase Service Role Key 在该部署上的访问路径消失**。 | 不删则 6 个部署继续占据 Access 后的生产写入口；需要长期依赖 Access 策略且任何授权用户误操作仍可写生产。 |
| C. 重新部署 Preview（可选，按需） | 仅当确需在 `food-passport` 项目保留新 Preview 时，完成 A 后重试/新建 Preview 部署，确认新部署 `env_vars` 不含生产密钥；当前分支与 RC6.26 预览已由独立 `food-passport-preview` 项目承载，通常**无需**在 `food-passport` 项目重新部署任何 Preview。 | 新部署使用 A 后的 Preview 配置（账户关闭/测试后端）；若 A 尚未完成就重新部署会再次把生产密钥传给新 Preview（危险）；不会自动更新旧部署（仍需 B 删除）。 | 若不做 C 且无 Preview 需求，无影响；若未来需要 Preview，等测试后端配置完成后直接由 `food-passport-preview` 承担即可。 |

### 建议执行顺序与验证（等待批准）

1. **先备份记录**：保存第 1 节 6 个部署 ID/URL 清单（本报告已记录；删除不可恢复，但均非当前验收链接）。确认当前 RC6.26 预览与 unified-account 分支预览在 `food-passport-preview`，不受影响。
2. **执行 A**：修改 `food-passport` 的 Preview 环境变量（关闭/移除生产账户密钥）；再次核对 `Production` 环境未变（`SUPABASE_URL` 仍生产，仅 Production 使用；生产部署仍正常）。
3. **执行 B**：逐个删除 6 个 Preview 部署（顺序可先旧后新；别名 `alpha01-qa` 随最新部署消失）；每删一个检查生产 `https://culipassia.com/version.json` 仍返回 `3eac4deead7ae5df6c32`、生产 `/api/account/status` 仍为原字段。
4. **验证**：
   - 6 个 Preview URL 不再返回应用（预期 Cloudflare Pages 404/错误），别名 `alpha01-qa.food-passport-dyk.pages.dev` 亦不可用；
   - `food-passport` 项目剩余部署只有 Production；生产部署 `f6bd7389-de0e-4697-9561-11c0e4652a75` 仍 active，`culipassia.com`/`foodpassport.net` 正常；
   - `food-passport-preview` 项目及 RC6.26 预览 `f59ebc8f...`、分支别名仍正常（受 Access 保护）。
5. **可选 C**：不执行；未来需要 Preview 时通过测试配置后的 `food-passport-preview` 使用。
6. **是否需要轮换生产 Service Role Key**：6 个旧部署全程在 Cloudflare Access 后（匿名 302），未发现未授权访问证据；删除部署已移除绑定。若负责人要求更高保证，可在批准后于 Supabase 轮换生产 Service Role Key 并更新 Cloudflare 生产/预览配置——这属于**生产配置变更**，本轮未授权、未执行，另行审批。

> 本轮仅整理方案，**不执行 A/B/C 中任何一步，不修改/删除 Cloudflare 资源**。

---

## 3. 独立测试 Supabase 项目能否在现有免费额度内创建（不产生额外费用）

- **官方 Free 套餐（$0/月）**：每个组织最多 **2 个 active projects**；paused 项目不限数量且不占 active 名额；每项目 500 MB 数据库、50,000 MAU、5 GB egress、1 GB 文件存储、500,000 Edge Function 调用；Free 项目连续 1 周不活动会自动暂停，可暂停/恢复（Restore）。官方 FAQ 明确“Free Plan includes two free projects”，支持“一个开发、一个生产”的用途；**不要**启用 Pro（$25/月起）、Database Branching（$0.01344/小时）、PITR、自定义域名等付费项。
- **当前可确认事实**：现有生产项目 `ntlovpzuiurbhfnxgbql` 占 1 个 active 项目；仓库/本机凭据只有生产 publishable 与 DB 连接串，**没有 Supabase Management API Token，无法从本机读取组织当前 active 项目总数**（需负责人登录 Dashboard 确认）。
- **结论**：
  - 若负责人所属组织当前只有生产这 1 个 active 项目（或另有暂停项目不占名额）：可在同一组织 Free 套餐下新建第 2 个测试项目，**$0，不产生额外费用**；创建时确认 Plan=Free、不填支付信息、不点升级。
  - 若该组织已有 2 个 active 项目：创建界面会受限/提示升级；**不要点升级**；先暂停/删除一个不用的测试项目（暂停不占 active 名额）或使用单独的 Free 组织（若 Dashboard 允许），仍可保持 $0。
- 预计测试用量：迁移 7 表 + 少量测试用户/快照/attempts，< 10 MB，远低于 500 MB 与 MAU 限额。
- Google Cloud OAuth Client 新建不收费；Cloudflare Preview 变量与 Access Public path override 沿用现有套餐；Resend 复用现有 key，仅发送少量测试邮件（不新增套餐；也可在首轮 Google 联调先不触发邮件接口）。

---

## 4. 测试环境配置对现有 Google OAuth 登录及正式网站的影响检查

- **已改用/推荐“独立 Staging Web OAuth Client”而不是编辑生产 Web Client**：在同一现有 Google Cloud 项目内新建 `Culipassia Web Staging`（Web application，回调仅 `https://<TEST_REF>.supabase.co/auth/v1/callback`）与 `Culipassia Android Debug (staging)`（Android，包名 `com.culipassia.app.debug` + Debug SHA-1）。生产 Web Client ID/Secret、生产回调 URI、生产 Supabase Google Provider、生产 Android Release Client **均不修改**。
- 对生产 Google OAuth：无改动 → 现有 `culipassia.com` 的 Google OAuth 登录继续使用原生产 Web Client + 原回调 + 原 Supabase；不新增/不修改 scope，不改变同意屏幕发布状态（若为 Testing 只增加测试用户，不影响已有用户）。
- 对正式网站：`food-passport` 项目 Production 环境、生产部署、域名、Cloudflare 规则均不修改；预览变量只写在 `food-passport-preview` 的 **Preview** 环境；Access override 仅限精确预览分支域名 `/api/account/*`；Android Debug 包仅联调使用；Release 包 API 地址/Google Client ID 保持生产。
- 测试 Supabase 项目是同一架构/同一套迁移的**隔离测试后端**（测试用户只存在测试项目），不是第二套产品用户系统；生产仍是唯一正式用户体系。测试结束后可整体删除测试项目。
- 回滚：删除新建的 Staging Web Client / Android Debug Client / 测试 Supabase 项目，移除预览变量与 Access override；生产侧从未改动无需回滚。
- 若负责人执意复用生产 Web Client（备选不推荐）：仅在原 Client 上追加测试回调 URI 通常不会改变现有回调，但属于修改生产 OAuth 客户端配置且让测试项目共享生产 Client Secret；本教程默认不采用该方式。

---

## 5. 邀请撤销后受保护读写接口拒绝情况核查

### 5.1 BFF `/api/account/*` 接口矩阵

| 接口 | 类型 | 邀请撤销后行为 | 实现保障 |
| --- | --- | --- | --- |
| `session` GET | 读 | `403 {"error":"invite_required"}` | `fp_account_read` 内 `fp_account_is_invited()` 拒绝（401/403 映射）；原生 `session` 同 |
| `state` GET | 读 | `403 invite_required` | 同上 |
| `state` POST | 写 | `403 invite_required` 且不写 snapshot | 同上；`fp_account_write` 内邀请守卫 |
| `nickname` POST | 写 | `403 invite_required` 且不补全注册态/不改昵称 | 新增 BFF `INVITE_GUARDED_ACTIONS` 前置检查 + `fp_account_nickname` 内邀请守卫 |
| `locale` POST | 写（Auth metadata） | `403 invite_required`，不调用 `/auth/v1/user` PUT | 新增 BFF 前置邀请守卫（此前无 RPC 守卫的缺口已修复） |
| `review` POST | 写 | `403 invite_required`，不调用 `fp_alpha_submit_review` | BFF 前置邀请守卫（`INVITE_GUARDED_ACTIONS` + 原 review 检查）；DB RPC 仅 service_role 可执行且 BFF 以 user.id 绑定 |
| `delete-code` POST | 写/发信 | `403 invite_required`，不改 locale、不发邮件、不返回 challenge | 新增 BFF 前置邀请守卫 + `issueOtp` 邀请检查 |
| `delete` POST | 删除 | `403 invite_required`，不验证 OTP、不消费 challenge、不删用户 | 新增 BFF 前置邀请守卫 + `verifyOtp` 邀请检查 |
| `password-code` POST | 写/发信 | `403 invite_required`，不发信 | 新增 BFF 前置邀请守卫 + `issueOtp` 邀请检查 |
| `password-set` POST | 写密码 | `403 invite_required`，不消费 challenge、不改密码 | 新增 BFF 前置邀请守卫 |
| `logout` POST | 会话撤销 | **仍允许** 200（`scope=local`） | 有意保留：被撤销邀请的用户仍应能清除当前设备会话；不读取/写入业务数据 |
| `google-id-token` POST | 登录 | `403 invite_required`，新会话 `logout?scope=global` | 三态 `inviteStatus` 检查，false 撤销；未知 503 撤销 |
| `token-refresh` POST | 刷新 | `401 session_expired`，新会话 `logout?scope=global` | 刷新后 `/auth/v1/user` + 邀请检查；未知/5xx 503 撤销 |
| `oauth-start` | 预认证 | 仅生成跳转 URL/Cookie，不读业务数据；后续 `oauth-callback` 邀请检查失败撤销并跳 `invite_required` | 既有 OAuth 流程不变 |
| `otp`/`register`/`reset`/`password-login`/`verify`/`reset-verify` | 预认证 | 不泄露邀请状态/不发信/不建会话（统一 202 或 400/401 拒绝） | 既有 `inviteLookup`/`verifyOtp` 邀请检查 |
| `session`/`state` 之外的 Web 等价路径 | — | 同一 `handleAccount` 复用，Web 与 Native 同样被拒 | 同一实现 |

### 5.2 数据库直连（绕过 BFF 持有旧 JWT）与残余边界

- `fp_account_read`、`fp_account_write`、`fp_account_nickname` 均在函数内检查 `fp_account_is_invited()`；现有测试 `tests/security-rpc-allowlist.test.mjs` 已验证：从 `fp_account.invited_emails` 移除邮箱后，同一 JWT 调用这三个 RPC 全部报 `account not invited`，重新加入后可读；`fp_account_write` 另有 pending/password-required 写入门槛（`security-rpc-write-gate.test.mjs`）。
- Token Hook `fp_account_require_invited_token` 拒绝非受邀用户的新 JWT 签发（含 `id_token`/`token_refresh`）；`fp_account_invite_check` 等管理 RPC 仅 `service_role` 可执行。
- 残余：已签发的短命 Access Token 在过期前仍可直连 Supabase Auth 的“用户更新自身 metadata”等非业务端点（不经过 BFF/不经过 `fp_account` RPC）；业务表/RPC 会被 `fp_account_is_invited()` 拒绝。建议测试/生产 JWT expiry 设 900 秒；确需立即吊销时由负责人在 Supabase 管理端撤销用户会话/禁用用户；正式生产邀请管理对已注册账号本身拒绝 `fp_account_invite_revoke`（返回 `blocked_registered`），移除需明确 SQL 操作。
- 新增自动化：`tests/account-native.test.mjs` 中“Every protected native endpoint rejects a revoked invitation while logout stays available” 逐一调用上述 10 个受保护接口断言 `403 invite_required` 且无副作用（profileReads/nicknameWrites/adminWrites/mails/deletes/password/email_locale 均未变化）；另“Invite-guarded RPC refusals map to invite_required…”验证 401/403 映射。

---

## 6. PostgreSQL 重放保护记录清理机制与数据库增长风险

- 实现：`fp_account_take_limit(p_keys text[], p_minutes integer, p_limit integer)`（既有迁移 `20261208002000_account_pilot.sql`，本次无新表/无新迁移）：
  - 每次调用开头执行 `delete from fp_account.attempts where window_at < v_now - interval '2 days';`，随后对每个 bucket 执行 `insert ... on conflict (bucket) do update set count = ... returning count`（原子行锁）。
  - 重放保护 key 为 `google_id_token:<HMAC-SHA256(ACCOUNT_RATE_SECRET, idToken)>`，窗口 65 分钟、上限 1；65 分钟 < 2 天保留期，因此清理不会在重放窗口内提前删除有效记录。
  - 删除/密码/重置 consume 窗口 15 分钟；IP/Token 限流窗口 10/65 分钟等，均 < 2 天。
- 清理时机：清理是**机会式**的——在下一次任意 `fp_account_take_limit` 调用时顺带删除超过 2 天的行。若系统完全无调用，旧行不会被清理但也不会继续增长；有流量时旧行在 2 天后被清掉。
- 增长风险：
  - 活跃数据最多保留最近 2 天内的唯一 bucket 行（加上无流量期间遗留的旧行，恢复流量后首次调用清掉）。每行约 100–200 字节（bucket 文本 `scope:64hex` 约 80–110 字节 + timestamptz + int + 行开销）。
  - 正常 Alpha 内测/少量账户/邀请制下规模很小（远小于 500 MB Free 数据库上限）；攻击者若用大量不同 IP/不同有效签名 ID Token 制造 bucket，行数会随 2 天窗口内不同 bucket 数增长，且 `delete from fp_account.attempts where window_at < ...` 无 `window_at` 索引会做顺序扫描；目前在 `attempts` 仅主键 bucket 索引。需要时可在后续迁移评估加 `window_at` 索引或定时清理，但当前不新增迁移。
  - 因本地验签失败的伪造 ID Token 在重放消费前即被拒绝，不会创建 `google_id_token` bucket；只有通过 RS256/JWKS/iss/aud/azp/nonce/exp 校验的令牌才进入重放表，且 IP 限流 20 次/10 分钟先于本地验签。
- 新增真实 PostgreSQL 测试 `tests/native-account-postgres.test.mjs`：插入 3 天前与 1 天前的 attempts 行，再调用一次 `fp_account_take_limit`，断言 3 天前旧行被删除、1 天前行与新行保留；同一测试还覆盖并发重放桶原子性与 snapshot 并发冲突合并。

---

## 7. 与 Antigravity 对齐的契约（已整理文档）

已新增专门对齐文档：[ACCOUNT-API-ANDROID-ALIGNMENT.md](ACCOUNT-API-ANDROID-ALIGNMENT.md)。要点：

- **Snapshot v3 冲突合并**：`GET/POST /state` 请求/响应、`conflict:true` 时无 snapshot 必须重读；4 次“读取→`reconcileAccount`→可选 `mergeGuestIntoAccount`→同快照短路或写入”循环；baseline 仅成功后更新；`photoData` 本地保留；tombstone/favoriteTombstone/memorialRevocations/一次重印不变式；`sync_retry` 409 处理；必测双向收藏/打卡/删除/重印并发用例。
- **Token 单飞刷新**：全局 Mutex 单飞、提前 60 秒主动刷新、401 最多刷新+重放一次、401/403 清 TokenStore、429/5xx/网络错误保留 Token、不自动刷新预认证接口；并特别对齐**敏感挑战与 Access Token 绑定**：`delete-code`/`delete`、`password-code`/`password-set`、`reset-verify`/`password-set reset` 的 `challengeToken` 绑定请求时 Access Token，客户端不得在两请求之间自动刷新；若已刷新需重新申请验证码/challenge（否则 `400 invalid_code`）。Android 当前 `authorizedRequest` 可能自动刷新，需 Antigravity 处理该场景。
- **Debug API 地址覆盖**：Gradle 属性 `culipassia.apiBaseUrl`（默认生产 `https://culipassia.com`，仅 Debug 生效，Release 固定生产）；仅允许 HTTPS origin、无路径/查询/凭证；客户端校验 HTTPS、保留禁止重定向；Debug `googleServerClientId` 指向 Staging Web Client ID，Release 指向生产 Web Client ID；验收 Debug/Release 构建常量与请求地址。Android 侧改动由 Antigravity 实施，本仓库未改 Android 文件。

---

## 8. Cloudflare Access 公共路径例外匹配范围核查

- **模式语义**：Cloudflare Access Public path override 在 self-hosted 应用的某个 public hostname 下按路径 pattern 匹配；`*` 通配只匹配该层路径余下部分（`/api/account/*` 匹配 `/api/account/` 下所有子路径），不支持隐式通配（要匹配精确 `/api/account` 需另写，本服务无此端点）；命中 override 的请求跳过 Access 登录及全部 Access 策略，且不会回落到更宽泛的 Access 应用。详见教程第 5.2 节操作步骤。
- **必须精确限定**：
  - 仅对**选定的精确预览分支主机名** `development-unified-account.food-passport-preview.pages.dev`（或专用唯一预览 hostname）生效；若现有 Access 应用是通配 `*.food-passport-preview.pages.dev`，**不得直接在该通配应用加 override**（会波及 RC6.26 等其他分支预览）；需新建精确 hostname 的 Self-hosted Access 应用（沿用 Allow 策略）再加 override。若 Access 面板不允许精确 hostname 应用覆盖已有通配策略或验证失败，必须停止并改用独立专用预览主机名/项目，不能放宽到通配。
  - pattern 仅 `/api/account/*`；不要加 `/`、`/api/*`、`/admin/*`、`/api/admin/*`、`/*`。
  - `/api/account/*` 包含全部账户 BFF 路由（含公开需要的 `status`/`google-id-token`/`token-refresh`/`session`/`state` 等与 OAuth 回调 `oauth-callback`）；这些路由自身有严格认证/CSRF/邀请/限流；`/api/admin/*`、`/admin*`、`/api/internal/*`、`/api/diagnostic/*`、`/version.json`、`/offline-worker.js`、`/_worker.js`、静态页面均不在例外内，继续受 Access 与（管理路径）Basic Auth 保护。
- **验证清单（必须全部通过）**：
  1. 精确预览域名 `/api/account/status` → 200 JSON（无 302），`available/native` 开关符合预期。
  2. 同一精确域名 `/`、`/admin`、`/api/admin/invites`、`/api/internal/status` → 仍 302 到 Access（或管理 Basic Auth 401），绝不 200。
  3. **其他预览域名**（`https://f59ebc8f.food-passport-preview.pages.dev/api/account/status` 等 RC6.26/历史分支）→ 仍 302，证明例外未扩散。
  4. 生产 `https://culipassia.com/api/account/status` / `version.json` 保持原 RC6.25 行为，未被配置影响。
  5. 路径穿越/编码尝试（`curl --path-as-is` `/api/account/../admin`、`/api/account/%2e%2e/admin`）不被当作账户路径公开，且管理路径仍由 Basic Auth/Access 拒绝。
  6. 测试环境 `RESTRICTED_SITE_PASSWORD` 配置有效（Basic Auth 第二道防线）。
- 回滚：从精确 hostname 应用 Public path overrides 移除 `/api/account/*` → Apply → Save；立即恢复 302；如不再需要精确应用可删除（不影响原有通配 Access 应用）。
- 已同步更新教程第 5.2 节与最终检查表；本轮**未修改任何 Access 配置**。

---

## 9. 待负责人批准事项

1. 是否按第 2 节执行 `food-passport` 历史 Preview 整改（A 改 Preview 环境变量 + B 删除 6 个 Preview 部署；建议 A→B 顺序）；以及是否另行轮换生产 Service Role Key（更高保证，属生产配置变更，需单独授权）。
2. 确认 Supabase 组织 active 项目数 ≤1 后在 Free 计划新建测试项目（$0）；不点升级/不添加支付。
3. 按 [ACCOUNT-API-REAL-INTEGRATION-SETUP.md](ACCOUNT-API-REAL-INTEGRATION-SETUP.md) 逐步执行 Google Cloud（新建 Staging Web + Android Debug Client，不改生产 Web Client）、Supabase 测试项目、Cloudflare Preview 变量与精确 Access 例外；由 ChatGPT 逐步指导负责人完成。
4. Antigravity 按 [ACCOUNT-API-ANDROID-ALIGNMENT.md](ACCOUNT-API-ANDROID-ALIGNMENT.md) 完成 Debug API 地址覆盖、Token 单飞/challenge 不跨刷新处理、Snapshot v3 冲突合并测试，然后安排真机端到端联调。
5. 继续不将本分支合并 `main` 或进入 RC6.26 正式发布；RC6.26 候选、生产环境与真实用户数据保持当前状态。
