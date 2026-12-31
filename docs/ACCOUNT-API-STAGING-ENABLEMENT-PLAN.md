# 统一账户 API 隔离后端配置方案（旧 dev 迁移完成后 · 待批准）

日期：2026-12-31（最终收尾更新）<br>
适用分支：`development/unified-account-api`（已合并正式 `origin/main` 至 `b0a9e9e`，含 RC6.26 与 Admin V2.0.5–V2.0.7，本地合并提交 `9fc9e8f`；真机验收整改提交 `3f1522b`；账户图标整改提交 `d5f6fa7`；最终候选 build `ad515367bb90950d150b`；不合并 `main`、不部署生产）<br>
目标后端：**仅** `food-passport-dev` / `cvamoknezejnuqloxpat`（旧 dev，Free）；预览项目仅 `food-passport-preview` 的 **Preview** 环境。<br>
状态：**方案已准备，尚未执行任何配置变更**。所有 `ACCOUNT_*` 开关仍为 `false`，未启用 Auth Hooks/Google Provider，未插入测试邀请，未配置 Access 例外，未进行真实账户联调。2026-12-31 菜单/主题及账户图标整改回归通过，新候选 build 已重新登记（详见 `RC6.26.1-PRE-RELEASE-ACCEPTANCE.md`）。

> 边界：严禁修改生产数据库、生产配置、生产用户数据与印章发放规则；严禁合并 `main`、删除历史数据、升级付费服务。所有 Secret/Token/密码只由负责人在对应后台或本机安全入口录入，不写入仓库、聊天、日志或截图。Android 当前冻结基线为 `feature/phase-1.3-full-web-parity` 提交 `4961f51`（含 `03efa1c` 全链路同步与冲突测试、Phase 1.3 收尾报告；本轮只读，未修改 Android 文件），待本阶段验收后再协调双端联调。

---

## 0. 当前基线（已核对）

| 项目 | 当前状态 |
| --- | --- |
| 旧 dev 数据库 | 16 个加性账户迁移已应用；现有 39 表（原 public 21 + fp_internal 10 + `fp_account` 7 + `public.fp_alpha_review_requests` 1）；原有 31 表数据指纹未变；34 个账户/Alpha 函数；新表均空 |
| 旧 dev Auth 公开设置 | `email=true`、`google=false`、`mailer_autoconfirm=false`；`auth` 四表 0 行；三个 Hook 函数已创建但 Dashboard Hooks 未启用 |
| `food-passport-preview` Preview | 15 键：`ACCOUNT_ENABLED=false`、`ACCOUNT_NATIVE_ENABLED=false`、`ACCOUNT_GOOGLE_ENABLED=false`、`ACCOUNT_AUTH_MAIL_HOOK_READY=false`；`ACCOUNT_TEST_MODE=true`；`SUPABASE_URL`/`ACCOUNT_TEST_SUPABASE_URL` 均为旧 dev；`ACCOUNT_TEST_ALLOWED_HOSTS=development-unified-account.food-passport-preview.pages.dev`；Google Web `aud` / Android Debug `azp` 各 1 个有效且不同 ID；`ACCOUNT_EMAIL_DELIVERY=resend-api`、`ACCOUNT_EMAIL_FROM_DOMAIN=staging.culipassia.com`、`RESEND_API_KEY` Secret 存在 |
| 缺失变量 | `ACCOUNT_RATE_SECRET`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、`ACCOUNT_INVITE_DB_ENABLED`/`ACCOUNT_PILOT_EMAILS`、`ACCOUNT_EMAIL_UI_ENABLED=false`（`ACCOUNT_PASSWORD_ENABLED` 未显式设置，默认 false） |
| Cloudflare Access | 精确分支域名和 `/api/account/status` 匿名请求仍 302；公共路径例外未配置 |
| 生产 | `food-passport` Production 17 键、Preview 4 键；截至 2026-12-31 收尾核对的正式部署为 `fed4586f-de75-4c63-a1c3-a9460223644e`（`rc6.26-admin-v2.0.7`，build `46ed68eac36d587d7a5a`，sourceCommit `3fb92cd47dc2f8f55f5485658d19005f21f77f4a`）；账户配置未改动，`/api/account/status` 仍无 native 字段 |
| 加密备份 | 位于本机 EFS+DPAPI 加密目录 `dev-cvamoknezejnuqloxpat-20261228-172537`；完整恢复受 `supabase_vault` 平台扩展限制已记录；项目 schema 恢复与回滚验证通过 |

---

## 1. 阶段顺序（每步需负责人确认/执行，异常立即停止）

建议执行顺序：**先完成旧 dev Auth/邀请/Resend 准备与验证 → 补齐 Preview 变量但保持开关 false → 获批后翻开关并重试部署 → 验证正向/负向 → 最后才配置精确 Access 例外并做真机联调（另行批准）**。

### 1.1 Google OAuth（旧 dev Supabase Auth，生产零改动）

负责人在旧 dev Supabase Dashboard → Authentication → Providers → Google 配置（**不是生产项目**）：

- Enable Google；**Client ID** = Staging Web Client ID（与 Cloudflare `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES`、Android `culipassia.googleServerClientId` 同一值，`aud`）；**Client Secret** = 负责人密码库中的 Staging Web Client Secret（只填旧 dev Dashboard，不入 Cloudflare/Android/仓库/聊天）。
- Google Staging Web Client 的 Authorized redirect URI 应为 `https://cvamoknezejnuqloxpat.supabase.co/auth/v1/callback`（之前已创建的新 Staging Client，不修改生产 Web Client）。
- 如界面显示 **Authorized Client IDs**：填入 Staging Web Client ID；**Skip nonce checks 保持 OFF**。
- 旧 dev Authentication → URL Configuration：Site URL = `https://development-unified-account.food-passport-preview.pages.dev`；Redirect URLs 仅加 `https://development-unified-account.food-passport-preview.pages.dev/api/account/oauth-callback*`（星号仅放开回调路径；不要添加生产 URL）。
- 核对：`GET https://cvamoknezejnuqloxpat.supabase.co/auth/v1/settings` 应变为 `google=true`（当前 false）；`email=true` 不变；旧 dev `auth.users` 仍应为 0（未做真实登录前）。
- 回滚：在旧 dev Supabase 关闭 Google Provider（或移除测试 Client ID/Secret）；生产 Google Client/生产 Supabase 从未修改。Android Debug Client（包名 `com.culipassia.app.debug` + Debug SHA-1）保持仅用于 Cloudflare `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`（`azp`），不填 `setServerClientId`。

### 1.2 Auth Hooks（旧 dev Supabase Dashboard）

在旧 dev Authentication → Hooks 启用三项（**仅在批准窗口启用；当前全部未启用**）：

| Hook | 数据库函数（已存在） | 作用 |
| --- | --- | --- |
| Send Email Hook | `public.fp_account_deny_direct_auth_email` | 拒绝绕过 Pages 网关直接向 Auth 请求发送 OTP/邀请邮件 |
| Before User Created | `public.fp_account_allow_invited_user` | 只允许 `fp_account.invited_emails` 中的邮箱创建 Auth 用户 |
| Custom Access Token | `public.fp_account_require_invited_token` | 只为受邀邮箱签发/刷新 Access Token |

- 函数权限已在迁移中设为仅 `supabase_auth_admin` EXECUTE（`anon`/`authenticated`/`service_role` 均 false）。
- 启用前先插入第 1.3 节的测试邀请邮箱；启用后必须先验证：
  - 未受邀测试邮箱被拒绝（Before User Created 返回 403；Token Hook 返回 403；直接 Auth 邮件被 Send Email Hook 拒绝）；
  - 已受邀测试邮箱可通过（在后续获批的真实账号测试时才创建用户；当前阶段不创建真实用户）。
- 回滚顺序：先将 `ACCOUNT_ENABLED`/`ACCOUNT_NATIVE_ENABLED`/`ACCOUNT_GOOGLE_ENABLED`/`ACCOUNT_AUTH_MAIL_HOOK_READY` 保持/恢复 `false` 并重试部署，确认无测试账号/同步，再在获批后禁用 Hooks；禁止在账户仍启用时单独关闭 Hooks 破坏邀请边界。

### 1.3 邀请机制

- 当前 `fp_account.invited_emails` 为空；Preview 环境缺 `ACCOUNT_INVITE_DB_ENABLED` 与 `ACCOUNT_PILOT_EMAILS`。
- 获批后由负责人提供 **2 个负责人可控测试邮箱**（1 个受邀测试、1 个未受邀负向测试；不写入仓库/报告/聊天记录），仅插入旧 dev `fp_account.invited_emails`：
  ```sql
  insert into fp_account.invited_emails(email) values ('<TEST_INVITED_EMAIL_1>');
  ```
  （仅测试邮箱；不要把真实用户邮箱写入测试库；当前尚未执行。）
- Cloudflare Preview 设置 `ACCOUNT_INVITE_DB_ENABLED=true`；`ACCOUNT_PILOT_EMAILS` 保持不存在或空（避免静态白名单与数据库名单漂移）。BFF 通过 `service_role` 调 `fp_account_invite_check` / 邀请管理 RPC。
- 验证：`fp_account_invite_check('<invited>')` 返回 true、未邀返回 false（只读/受控测试）；旧 dev 前端/Android 无邀请列表暴露。
- 回滚/清理：测试结束删除测试邀请行（记录审计）、将 `ACCOUNT_INVITE_DB_ENABLED` 设回 false 或移除变量；不删除旧历史数据。

### 1.4 Resend 测试发信

- 当前 Preview 已存在 `RESEND_API_KEY` Secret（负责人已配置独立 `culipassia-account-staging` Sending access Key，域名 `staging.culipassia.com`）；`ACCOUNT_EMAIL_DELIVERY=resend-api`、`ACCOUNT_EMAIL_FROM_DOMAIN=staging.culipassia.com` 已配置。
- 服务端代码已支持 `staging.culipassia.com`（仅 `ACCOUNT_TEST_MODE=true` 时采用）：`from = Culipassia <noreply@staging.culipassia.com>`，OTP/邀请邮件正文的站点与反馈地址仍为 `https://culipassia.com/` 与 `feedback@culipassia.com`（已经回归测试）。
- 启用阶段验证（获批后）：仅向负责人测试邮箱触发一次密码重置/删除验证码或测试邀请邮件；在 Resend Dashboard Emails 确认发送成功且 From 为 `staging.culipassia.com`；不得向真实用户地址发信，不升级 Resend 套餐。
- 回滚：联调结束在 Resend 撤销/删除测试 Key；`RESEND_API_KEY` Secret 从 Cloudflare 移除或保持关闭；生产 Key/生产发信零改动。

### 1.5 Cloudflare `food-passport-preview` Preview 变量补齐（仅 Preview，Production 零改动）

负责人通过 Cloudflare Dashboard → Workers & Pages → `food-passport-preview` → Settings → Variables and Secrets → **Preview** 逐项处理（**当前不执行，等待批准**）：

| 变量 | 建议值 | 类型 | 说明 |
| --- | --- | --- | --- |
| `ACCOUNT_RATE_SECRET` | 测试专用 32+ 随机串（本地生成直接粘贴到 Cloudflare Secret） | Secret | 当前缺失；不复用生产 |
| `SUPABASE_PUBLISHABLE_KEY` | 旧 dev publishable key（可复用现有 `FOOD_PASSPORT_DEV_PUBLISHABLE_KEY` 对应值或从旧 dev Dashboard 复制） | Plain text | 当前缺失；旧 dev 公开级别 key |
| `SUPABASE_SERVICE_ROLE_KEY` | 旧 dev service_role key（负责人从旧 dev Dashboard 复制到 Secret 输入框） | Secret | 当前缺失；不得入仓库/聊天/日志/APK |
| `ACCOUNT_INVITE_DB_ENABLED` | `true` | Plain text | 启用数据库邀请闸门 |
| `ACCOUNT_EMAIL_UI_ENABLED` | `false` | Plain text | 显式关闭测试预览 Web 邮箱 UI |
| `ACCOUNT_PASSWORD_ENABLED` | `false` | Plain text | 首轮保持 Google-first，不开放密码登录 |
| `TURNSTILE_ENABLED` | `false`（可选显式） | Plain text | 测试预览不启用 Turnstile |
| `ACCOUNT_ENABLED` | `true`（仅获批启用窗口） | Plain text | 总开关；当前 false |
| `ACCOUNT_NATIVE_ENABLED` | `true`（仅获批启用窗口） | Plain text | 原生 API 开关；当前 false |
| `ACCOUNT_GOOGLE_ENABLED` | `true`（仅获批启用窗口） | Plain text | Google 登录开关；当前 false |
| `ACCOUNT_AUTH_MAIL_HOOK_READY` | `true`（仅获批启用窗口，且在 Hooks 已启用后） | Plain text | liveConfig 门禁；当前 false |

- 保持不变的已有测试值：`ACCOUNT_TEST_MODE=true`、`SUPABASE_URL=https://cvamoknezejnuqloxpat.supabase.co`、`ACCOUNT_TEST_SUPABASE_URL=https://cvamoknezejnuqloxpat.supabase.co`、`ACCOUNT_TEST_ALLOWED_HOSTS=development-unified-account.food-passport-preview.pages.dev`、`ACCOUNT_EMAIL_DELIVERY=resend-api`、`ACCOUNT_EMAIL_FROM_DOMAIN=staging.culipassia.com`、`RESEND_API_KEY`（测试 Secret）、`ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES`、`ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`。
- 历史遗留 `FOOD_PASSPORT_BUILD_CLOUD_PREVIEW`、`FOOD_PASSPORT_DEV_PUBLISHABLE_KEY` 当前分支源码不读取；可在获批配置窗口评估清理，暂不影响本阶段。
- 保存后必须对 `development/unified-account-api` 最新 Preview 部署点 **Retry deployment** 使变量生效；每次仅改 `food-passport-preview` 的 Preview 环境，绝不动 `food-passport` 项目的 Production/Preview 变量、部署或域名。
- 验证：`GET https://development-unified-account.food-passport-preview.pages.dev/api/account/status`（需先完成 1.6 Access 例外）应返回 200 且 `available:true`、`nativeBearerEnabled:true`、`nativeGoogleIdTokenEnabled:true`；其他预览分支/部署 hash host 仍不可用（服务端 host 白名单拒绝）；生产 status 仍为 RC6.26 旧字段无 native 字段。
- 回滚：将四个开关恢复/保持 `false` 并 Retry deployment，立即回到 fail-closed；随后移除新增测试变量（或全部测试变量）与 Access 例外。

### 1.6 Cloudflare Access 精确主机例外（最后配置，另行确认后执行）

- 仅对精确主机 `development-unified-account.food-passport-preview.pages.dev` 创建/编辑独立 Self-hosted Access 应用（**不要修改覆盖 `*.food-passport-preview.pages.dev` 的通配应用**）；在 Destinations → Public path overrides 仅添加 `/api/account/*`；根页面 `/`、`/admin`、`/api/admin/*`、`/api/internal/*` 等保持 Access/Basic Auth 保护。
- 验证（获批后）：
  - 精确主机 `/api/account/status` 返回 BFF JSON 200（不再 302）；
  - 精确主机 `/`、`/admin`、`/api/admin/invites`、`/api/internal/status` 仍 302/401；
  - 其他预览 host（如 `main.food-passport-preview.pages.dev`、`release-rc6-26-registration...`、部署 hash 子域）的 `/api/account/status` 仍 302，且即使被绕过也因 `ACCOUNT_TEST_ALLOWED_HOSTS` 拒绝而 `available:false`；
  - 生产 `https://culipassia.com/version.json`、`/api/account/status` 保持不变（截至 2026-12-31 为 `rc6.26-admin-v2.0.7` build `46ed68eac36d587d7a5a`，status 仍仅返回旧字段、无 native 字段）。
- 回滚：移除 `/api/account/*` public path override 恢复 302；不删除原有覆盖其他预览的 Access 应用。**当前尚未配置，禁止提前开放。**

---

## 2. 建议批准后的执行与验收顺序

1. 负责人确认本方案，提交测试邀请邮箱（2 个，仅旧 dev 插入）与 Google Staging Web Client Secret/旧 dev Service Role Key 的 Dashboard 录入安排（Secret 不经聊天/仓库传递）。
2. 负责人配置旧 dev Google Provider 与三个 Auth Hooks；执行 1.1/1.2 验证（Google settings 启用、未受邀拒绝；不创建真实用户）。
3. 负责人补齐 Preview 变量（先保持四开关 false）并 Retry deployment；验证仍 fail-closed（status 应不可用/被 Access 拦截）。
4. 获批翻开关：`ACCOUNT_ENABLED=true`、`ACCOUNT_NATIVE_ENABLED=true`、`ACCOUNT_GOOGLE_ENABLED=true`、`ACCOUNT_AUTH_MAIL_HOOK_READY=true`；Retry deployment；配置 Access 精确主机 `/api/account/*` 例外。
5. 验证 status、负向 host 隔离、未受邀登录拒绝、发送一次测试邮件（仅负责人测试邮箱）、Google ID Token 非真实登录逻辑/模拟验证；如全部通过，提交启用验收报告。
6. 最后由负责人另行批准真实测试账号双端联调；Android 当前冻结基线 `4961f51` 重新构建 Debug 包时仅在本地 `gradle.properties` 设置精确 `culipassia.apiBaseUrl=https://development-unified-account.food-passport-preview.pages.dev` 与 `culipassia.googleServerClientId=<STAGING_WEB_CLIENT_ID>`（不入仓库/APK 生产地址），Release 仍固定 `https://culipassia.com`。

> 2026-12-31 收尾复核补充：当前隔离预览 `/api/account/status` 仍为 Cloudflare Access `302`；旧 dev `google=false`、三个 Hook 未启用、新表为空；上述负责人操作清单全部仍待执行。整改后最终候选的 ZIP、测试结果与剩余阻塞集中记录在 `RC6.26.1-PRE-RELEASE-ACCEPTANCE.md`（历史 `9fc9e8f` 收尾见 `RC6.26.1-FINAL-CLOSEOUT-REPORT.md`）。

## 3. 需要负责人提供/确认的信息（不通过聊天传递 Secret）

- 2 个负责人可控测试邮箱（1 受邀 / 1 未受邀；仅用于旧 dev `fp_account.invited_emails` 与负向验证，不记录到报告/仓库）。
- 负责人已在密码库持有的 **Staging Web OAuth Client Secret**（仅填入旧 dev Supabase Dashboard，不发给 OpenCode/聊天/仓库）。
- 旧 dev Supabase **Service Role Key**（仅由负责人粘贴到 Cloudflare Preview Secret 输入框；本机若需用于验证请通过安全入口，不通过聊天）。
- 确认 Google Staging Web Client ID 与 Android Debug Client ID 对应关系（Cloudflare `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` / `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS` 已各存 1 个且不同；值本身非 Secret，可现场核对）。
- 批准翻开关与 Access 精确例外的具体时间窗口（当前全部保持关闭）。

> 本方案不包含任何 Secret 值；在负责人批准执行前，不修改任何后台配置、不启用任何开关、不开放 Access 例外、不插入测试邀请、不进行真实账户联调。
