# 统一账户 API 隔离配置核对报告（2026-12-29）

适用分支：`development/unified-account-api`（已合并正式 RC6.26 `origin/main` `46593f0`，基线提交 `dd0f331`；独立开发分支，未合并 `main`、未部署生产）  
核对范围：只读检查 Cloudflare Pages 环境变量/部署、正式站公开响应、旧 dev Supabase 公开 Auth 设置与 Data API；**未修改任何 Cloudflare/Google/Supabase/Resend 配置，未启用任何 `ACCOUNT_*` 开关，未触碰生产数据库或生产账户配置。**

> 本报告不包含任何 Secret、Token、数据库密码、连接串或完整用户数据。Secret 仅记录“是否存在/类型”，不读取或输出值。
>
> 后续状态（2026-12-29）：旧 dev 16 个加性账户迁移已获批准并完成（原有 31 表数据不变；详见 [ACCOUNT-API-ISOLATED-BACKEND-STAGING-REPORT-2026-12-29.md](ACCOUNT-API-ISOLATED-BACKEND-STAGING-REPORT-2026-12-29.md)）；Cloudflare Preview 四个开关仍均为 false、缺失变量/精确 Access 例外未配置，配置方案见 [ACCOUNT-API-STAGING-ENABLEMENT-PLAN.md](ACCOUNT-API-STAGING-ENABLEMENT-PLAN.md)。

---

## 1. 总体结论

| 项目 | 核对结果 |
| --- | --- |
| 负责人已完成的 Google Staging Web OAuth / Android Debug OAuth / Resend 测试域与最小权限 Key / `food-passport-preview` Preview 基础变量 | **已确认存在于当前配置（可只读验证部分）**；Google 后台 Client 名称/SHA-1 与 Resend Key 权限类型无法通过 Cloudflare API 独立读取，沿用负责人后台配置事实并列入后续联调验证 |
| 四个开关 | `ACCOUNT_ENABLED=false`、`ACCOUNT_NATIVE_ENABLED=false`、`ACCOUNT_GOOGLE_ENABLED=false`、`ACCOUNT_AUTH_MAIL_HOOK_READY=false` **全部保持 false**，与要求一致 |
| 测试后端指向 | `SUPABASE_URL` 与 `ACCOUNT_TEST_SUPABASE_URL` 均为 `https://cvamoknezejnuqloxpat.supabase.co`（旧 dev，Free）；非生产主机；`ACCOUNT_TEST_MODE=true` |
| 主机白名单 | `ACCOUNT_TEST_ALLOWED_HOSTS=development-unified-account.food-passport-preview.pages.dev`（精确单主机，无通配） |
| 测试发信域 | `ACCOUNT_EMAIL_FROM_DOMAIN=staging.culipassia.com`；**发现并已在开发分支修复代码缺口**：`server/account-email.mjs` 原先仅识别 `culipassia.com`，其他值回退 `foodpassport.net`；现仅在 `ACCOUNT_TEST_MODE=true` 时接受 `staging.culipassia.com`，站点/反馈地址仍为 `culipassia.com`（已加回归测试） |
| Resend 测试 Key | `RESEND_API_KEY` Secret 键存在；Cloudflare API 不返回 Secret 值，无法核对权限范围；负责人已确认独立 Sending access专用密钥，需在获批启用后由一次测试发信验证 |
| Google ID 白名单 | `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` 1 个有效 `*.apps.googleusercontent.com`（Web `aud`），`ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS` 1 个有效且不同的 ID（Debug `azp`）；两者非同一 Client |
| 启用前置缺口 | 当前 Preview 环境**缺少** `liveConfig` 必需项：`ACCOUNT_RATE_SECRET`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、邀请闸门（`ACCOUNT_INVITE_DB_ENABLED=true` 或非空 `ACCOUNT_PILOT_EMAILS`）；`ACCOUNT_EMAIL_UI_ENABLED=false` 亦未配置（缺省按 true 处理）。**即使翻开关也会 fail-closed 返回不可用**；本轮不代填，待审批配置窗口处理 |
| Access 边界 | 精确预览主机 `/api/account/status` 与 `/` 匿名请求仍 302 到 Cloudflare Access；`/api/account/*` 公共路径例外尚未配置（待审批）；其他预览主机同样受 Access 保护 |
| 生产配置与正式站 | `food-passport` Production 环境 17 键未变、Preview 仅 4 键（账户关闭）；最新生产部署仍为 RC6.26 `1925cba4-f1ed-4e46-9fc2-aedc085cd1c5`（build `51c8e9ba56d68d28f851`），生产 `version.json` 与旧版账户状态响应未变；未触碰生产 |
| 旧 dev 数据库 | 公开 `/auth/v1/settings`：`google=false`、`email=true`、`mailer_autoconfirm=false`；`public.fp_alpha_review_requests` 404、`fp_account_read` 404（现行 16 个账户迁移仍未应用）。完整私有 schema/表/Auth/Hook 审计、加密备份与隔离恢复仍待负责人通过本机安全入口提供旧 dev 数据库连接凭据后执行（已另行一次性列明） |
| 合并 RC6.26 后回归 | `npm test` 342/342、`npm run test:postgres` 1/1、`pnpm run test:workers` 5 文件/17 项、`pnpm run test:built` 3/3、`npm run data:validate` 与 `data:build` 全部通过（合并提交 `dd0f331` 后；随后仅改动 `server/account-email.mjs` 与 `tests/account.test.mjs`，`tests/account.test.mjs` 76/76 与全量 `npm test` 342/342 通过） |

---

## 2. `food-passport-preview` Preview 环境变量（只读快照）

Cloudflare Pages 项目 `food-passport-preview`：

- Production 环境（2 键，未变）：`FOOD_PASSPORT_BUILD_CLOUD_PREVIEW=1`、`FOOD_PASSPORT_DEV_PUBLISHABLE_KEY`（历史公开级别 publishable key，未打印）。
- Preview 环境（15 键）：

| 键 | 类型 | 安全值/状态 | 核对 |
| --- | --- | --- | --- |
| `ACCOUNT_ENABLED` | plain_text | `false` | 符合“保持 false” |
| `ACCOUNT_NATIVE_ENABLED` | plain_text | `false` | 符合“保持 false” |
| `ACCOUNT_GOOGLE_ENABLED` | plain_text | `false` | 符合“保持 false” |
| `ACCOUNT_AUTH_MAIL_HOOK_READY` | plain_text | `false` | 符合“保持 false” |
| `ACCOUNT_TEST_MODE` | plain_text | `true` | 测试模式启用，fail-closed 校验旧 dev 主机与精确 hostname |
| `SUPABASE_URL` | plain_text | `https://cvamoknezejnuqloxpat.supabase.co` | 旧 dev，非生产主机 |
| `ACCOUNT_TEST_SUPABASE_URL` | plain_text | `https://cvamoknezejnuqloxpat.supabase.co` | 与 `SUPABASE_URL` 完全一致 |
| `ACCOUNT_TEST_ALLOWED_HOSTS` | plain_text | `development-unified-account.food-passport-preview.pages.dev` | 精确单主机、无通配 |
| `ACCOUNT_EMAIL_DELIVERY` | plain_text | `resend-api` | 符合 Resend API 投递 |
| `ACCOUNT_EMAIL_FROM_DOMAIN` | plain_text | `staging.culipassia.com` | 测试专用发信域；已补代码支持（仅 test mode） |
| `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` | plain_text | 1 个有效 Google Client ID（`aud`） | 格式有效、非 Secret |
| `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS` | plain_text | 1 个有效且不同的 Google Client ID（`azp`） | 格式有效、与 Web `aud` 不同 |
| `RESEND_API_KEY` | secret_text | 已存在（值不可读） | 仅记录存在；权限类型需由负责人确认/联调验证 |
| `FOOD_PASSPORT_BUILD_CLOUD_PREVIEW` | plain_text | `1` | 历史遗留，当前分支源码不读取 |
| `FOOD_PASSPORT_DEV_PUBLISHABLE_KEY` | plain_text | 已存在（历史旧 dev publishable key） | 当前账户分支不读取；后续获批窗口评估清理/复用 |

### 2.1 仍未配置、启用前必须补齐的键（本轮不填写）

| 键 | 用途 | 当前状态 |
| --- | --- | --- |
| `ACCOUNT_RATE_SECRET` | 账户限流/挑战 HMAC 密钥（需 ≥32 字符，测试独立生成） | **缺失** |
| `SUPABASE_PUBLISHABLE_KEY` | 测试 Supabase publishable key（旧 dev 已有历史 publishable key 可复用） | **缺失** |
| `SUPABASE_SERVICE_ROLE_KEY` | 测试 Supabase service role secret（仅 Cloudflare Secret） | **缺失** |
| `ACCOUNT_INVITE_DB_ENABLED` 或 `ACCOUNT_PILOT_EMAILS` | 邀请白名单闸门（二选一；Alpha 邀请制） | **均缺失** |
| `ACCOUNT_EMAIL_UI_ENABLED` | 推荐显式 `false` 以关闭测试预览 Web 邮箱 UI | 缺失（缺省按 true） |
| `ACCOUNT_GOOGLE_ENABLED` / `ACCOUNT_NATIVE_ENABLED` / `ACCOUNT_ENABLED` / `ACCOUNT_AUTH_MAIL_HOOK_READY` | 测试接口/登录总开关 | 按批准保持 `false`；未审批不得改为 true |
| Cloudflare Access `/api/account/*` 精确主机公共路径例外 | 允许原生客户端访问账户 API，同时保持其余路径/其他预览主机受 Access 保护 | **未配置**（当前精确主机匿名请求仍 302） |

---

## 3. 正式项目 `food-passport` 未受影响核对

- Production 环境变量 17 键（与整改报告一致）：账户/管理功能保持原生产配置；`ACCOUNT_EMAIL_FROM_DOMAIN=culipassia.com`。
- Preview 环境 4 键：`ACCOUNT_ENABLED=false`、`ALPHA_ADMIN_DIRECTORY_ENABLED=false`、`ALPHA_REVIEW_DB_ENABLED=false`、`RESTRICTED_SITE_PASSWORD`（未改动）。
- 最新部署：`1925cba4-f1ed-4e46-9fc2-aedc085cd1c5`，production，commit `db2f900d3c42dd75ddef4edb4bd8a5dbd4a1bec2`，aliases `culipassia.com` / `foodpassport.net`（RC6.26 正式发布）。
- `GET https://culipassia.com/version.json`：build `51c8e9ba56d68d28f851`，manifestVersion `2026-12-28-alpha-0.1-rc6.26-preview`。
- `GET https://culipassia.com/api/account/status`：仍返回 RC6.26 正式生产行为旧字段 `{"available":true,...,"emailUiEnabled":false}`（生产 main 未合并账户分支，未包含 native 字段），证明账户开发分支未进入生产。

---

## 4. 代码变更与回归（`development/unified-account-api`）

1. **合并 RC6.26 正式基线**：`dd0f331`（合并 `origin/main` `46593f0` 到开发分支；未合并回 main）。仅 `workers-tests/built-smoke.spec.mjs` 一处两侧同时修改，自动合并保留账户 native 断言与 RC6.26 归档/地图归属断言。
2. **测试发信域支持（修复配置与代码不一致）**：
   - `server/account-email.mjs`：`accountMailProfile(env)` 增加 `staging.culipassia.com`，仅当 `ACCOUNT_TEST_MODE === "true"` 时采用；`from` 为 `Culipassia <noreply@staging.culipassia.com>`，`siteUrl`/`feedbackEmail` 仍指向 `https://culipassia.com/` 与 `feedback@culipassia.com`。
   - 非测试模式或其他未识别域仍回退 `foodpassport.net`；`culipassia.com` 行为不变；测试发信 Key 仍仅来自 Preview Secret `RESEND_API_KEY`，未读取/修改任何 Resend 配置。
   - `tests/account.test.mjs` 新增断言：非测试模式设置 staging 域回退；测试模式设置 staging 域使用 staging 发信域 + 正式站点/反馈地址；测试模式设置 `culipassia.com` 不变。
3. **回归结果**：
   - `node --test tests/account.test.mjs`：76/76 通过（含新增邮件域断言）。
   - `npm test`：342/342 通过。
   - `npm run test:postgres`：1/1 通过。
   - `pnpm run test:workers`：5 文件 / 17 项通过。
   - `pnpm run test:built`：3/3 通过。
   - `npm run data:validate` / `npm run data:build`：通过（238 稳定记录；246 现役 + 2 归档国家；42 L4；232 可搜索门店 + 1 纪念条目）。

---

## 5. 待负责人动作（一次性凭据与审批）

- **旧 dev 数据库完整审计/加密备份/隔离恢复**：仅需一项凭据——`food-passport-dev`（ref `cvamoknezejnuqloxpat`）的数据库连接串（Session pooler 5432 或 Direct，保留 `[YOUR-PASSWORD]` 占位符）+ 数据库密码。通过本机一次性 `127.0.0.1` 安全入口录入，DPAPI 加密保存；**不要**在聊天、日志、Git 或截图中发送密码/连接串。其余凭据（Cloudflare Token、历史 publishable key）已在本机/Cloudflare 安全存在，无需额外提供。
- **审批后才可执行**：旧 dev 加性账户迁移/Hook/Google Provider 测试配置、`ACCOUNT_*` 开关改为 true、补齐缺失 Preview 变量、Cloudflare Access `/api/account/*` 精确主机例外、真实账号联调写入测试库。当前全部保持关闭。
