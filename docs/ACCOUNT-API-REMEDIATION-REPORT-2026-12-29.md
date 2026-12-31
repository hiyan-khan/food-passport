# 统一账户 API 隔离安全整改报告（limited scope）

日期：2026-12-29
授权范围：仅修改 `food-passport` 项目 Preview 环境并移除生产账户相关密钥；删除报告列出的 6 个历史 `alpha01-qa` Preview 部署；加固测试模式与共享预览隔离；更新 Android 联调教程；Resend 最小权限指导；核实 Google ID Token `azp` 与 Supabase 校验行为。
**未授权/未执行**：RC6.26 正式发布、合并 `main`、修改生产环境变量/生产部署/生产数据库、修改真实用户数据、修改 Google Cloud/Supabase 配置。
执行状态：**已完成授权范围内的 Cloudflare 整改与代码/文档加固；等待负责人验收。**

---

## 1. 整改前基线（只读核查）

### 1.1 正式网站 / Google 登录配置 / 账户 API 状态（整改前）

| 检查 | 结果 |
| --- | --- |
| `GET https://culipassia.com/version.json` | `200`；build `3eac4deead7ae5df6c32`；manifestVersion `2026-12-27-alpha-0.1-rc6.25-preview` |
| `GET https://culipassia.com/` | `200`；响应头 `X-Food-Passport-Build: 3eac4deead7ae5df6c32` |
| `GET https://culipassia.com/api/account/status` | `200`；`available:true, captchaRequired:false, captchaSiteKey:"", passwordEnabled:true, googleEnabled:true, emailUiEnabled:false`（旧 RC6.25 字段，无 native 字段） |
| `GET https://culipassia.com/api/account/session`（无 Cookie） | `200` `{"authenticated":false}` |
| `GET https://culipassia.com/api/account/oauth-callback`（无参数） | `302` `Location: /?account_error=oauth`（Google OAuth 开关启用且错误路径正常） |
| 生产部署（Cloudflare API） | `f6bd7389-de0e-4697-9561-11c0e4652a75`，environment `production`，branch `main`，commit `99f3805429`，stage `deploy/success` |

> 说明：未使用真实用户执行 Google 登录（避免任何生产写入/OAuth 交互）；通过生产 status 的 `googleEnabled:true`、OAuth callback 错误路径及生产部署/环境未变验证 Google 登录配置未被触碰。

### 1.2 `food-passport` 整改前部署与 Preview 环境

- 部署：共 45 个（Production 39、Preview 6），6 个 Preview 全为 `alpha01-qa`，详见下表。
- Preview 环境变量（17 键）：`ACCOUNT_ENABLED=true`、`ACCOUNT_GOOGLE_ENABLED=true`、`ACCOUNT_INVITE_DB_ENABLED=true`、`ACCOUNT_PASSWORD_ENABLED=false`、`ACCOUNT_AUTH_MAIL_HOOK_READY=true`、`ACCOUNT_EMAIL_DELIVERY=resend-api`、`ACCOUNT_EMAIL_FROM_DOMAIN=culipassia.com`、`ACCOUNT_EMAIL_UI_ENABLED=false`、`ACCOUNT_PILOT_EMAILS`(secret)、`ACCOUNT_RATE_SECRET`(secret)、`RESEND_API_KEY`(secret)、`SUPABASE_URL=https://ntlovpzuiurbhfnxgbql.supabase.co`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SERVICE_ROLE_KEY`(secret)、`ALPHA_ADMIN_DIRECTORY_ENABLED=true`、`ALPHA_REVIEW_DB_ENABLED=true`、`RESTRICTED_SITE_PASSWORD`(secret)。
- Production 环境变量 17 键（生产账户配置，保持未动）。

---

## 2. 已执行的 Cloudflare 整改（严格限定范围）

### 2.1 修改 `food-passport` Preview 环境（仅 Preview）

通过 Cloudflare Pages API PATCH `accounts/{account}/pages/projects/food-passport` 的 `deployment_configs.preview.env_vars`（未包含 production 字段）：

- 设置：`ACCOUNT_ENABLED=false`、`ALPHA_ADMIN_DIRECTORY_ENABLED=false`、`ALPHA_REVIEW_DB_ENABLED=false`。
- 删除（置 null）：`ACCOUNT_AUTH_MAIL_HOOK_READY`、`ACCOUNT_EMAIL_DELIVERY`、`ACCOUNT_EMAIL_FROM_DOMAIN`、`ACCOUNT_EMAIL_UI_ENABLED`、`ACCOUNT_GOOGLE_ENABLED`、`ACCOUNT_INVITE_DB_ENABLED`、`ACCOUNT_PASSWORD_ENABLED`、`ACCOUNT_PILOT_EMAILS`、`ACCOUNT_RATE_SECRET`、`RESEND_API_KEY`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、`SUPABASE_URL`。
- 保留：`RESTRICTED_SITE_PASSWORD`（原 secret，未改值；管理路径 Basic Auth 用，不连接账户数据库）。
- 整改后 Preview 环境键：`ACCOUNT_ENABLED`（plain_text false）、`ALPHA_ADMIN_DIRECTORY_ENABLED`（false）、`ALPHA_REVIEW_DB_ENABLED`（false）、`RESTRICTED_SITE_PASSWORD`（secret_text）。
- 已核对 `deployment_configs.production.env_vars` 与整改前逐键完全一致（`JSON.stringify` 比较为 true）；生产部署未触发/未变。

### 2.2 删除 6 个历史 `alpha01-qa` Preview 部署

删除前脚本再次枚举并校验：`environment === "preview"`、`branch === "alpha01-qa"`、Preview 部署 ID 集合与报告 6 个完全一致，任何不符即中止；删除时仅对带别名部署使用 `?force=true`（首次删除尝试因别名被 API 拒绝 `8000035`，未删除任何部署；确认后带 `force=true` 继续）：

| # | 部署 ID（已删除） | 删除前校验 environment | 删除前校验 branch | 别名 |
| --- | --- | --- | --- | --- |
| 1 | `5f9f84ca-6951-44d8-96e0-fb9519905298` | preview | alpha01-qa | `alpha01-qa.food-passport-dyk.pages.dev`（随部署移除） |
| 2 | `a484c36c-2519-45ff-9411-55293afb6ef7` | preview | alpha01-qa | 无 |
| 3 | `ea50d4c0-2d2c-40f8-995b-1ff4fa3ccfe6` | preview | alpha01-qa | 无 |
| 4 | `a1c82dfb-e86b-444d-a423-1e3970106f4e` | preview | alpha01-qa | 无 |
| 5 | `341c8b7a-0e55-4f8d-9ae2-f929ad4bddf4` | preview | alpha01-qa | 无 |
| 6 | `cdf00c2b-15ef-49ea-9638-1aa09922d753` | preview | alpha01-qa | 无 |

整改后 Cloudflare API 枚举：`total=39, preview=0, production=39`；最新 Production 仍为 `f6bd7389-de0e-4697-9561-11c0e4652a75`（branch `main`、commit `99f3805429`、deploy `success`、aliases `culipassia.com`/`foodpassport.net`）。被删 URL 仍可能被 Cloudflare Access 通配应用拦截返回 302，但对应 Pages 部署已不存在（API preview=0）。

### 2.3 整改后核查正式网站 / Google 登录配置 / 账户 API

| 检查 | 整改前 | 整改后 | 结论 |
| --- | --- | --- | --- |
| `version.json` | build `3eac4deead7ae5df6c32` / manifestVersion `2026-12-27-alpha-0.1-rc6.25-preview` | 完全相同 | 未变 |
| `/` | `200`，`X-Food-Passport-Build: 3eac4...` | 完全相同 | 未变 |
| `/api/account/status` | `available:true,passwordEnabled:true,googleEnabled:true,emailUiEnabled:false` 旧字段 | 完全相同 | 未变 |
| `/api/account/session`（无 Cookie） | `{"authenticated":false}` | 相同 | 未变 |
| `/api/account/oauth-callback`（无参数） | `302 /?account_error=oauth` | 相同 | Google OAuth 路由/开关未变 |
| 生产部署/别名 | `f6bd7389...` + `culipassia.com`/`foodpassport.net` | 相同 | 未变 |
| `food-passport` Preview 环境 | 17 键含生产账户密钥 | 4 键（账户关闭、无生产密钥/DB URL） | 已整改 |
| `food-passport` Preview 部署 | 6 个 | 0 个 | 已删除 |
| `food-passport-preview` Preview 环境 | 2 个非账户变量 | 未修改（2 个非账户变量） | 未变；RC6.26 预览稳定 |

- 未修改生产环境变量、生产部署、Supabase/生产数据库/真实用户数据；未执行真实用户 Google 登录写入。

---

## 3. 代码与安全加固（`development/unified-account-api`）

### 3.1 `ACCOUNT_TEST_MODE` 加固（fail-closed）

`server/account.mjs` `liveConfig` 新规则：

1. `ACCOUNT_TEST_MODE` 仅允许缺省/`"true"`/`"false"`；其他值直接视为配置非法（返回 null，账户接口 503/status available false）。
2. `ACCOUNT_TEST_MODE=true` 时：
   - `SUPABASE_URL` **必须不是生产主机** `ntlovpzuiurbhfnxgbql.supabase.co`（即使同时配置测试 URL 也拒绝，测试模式永不指向生产）；
   - 必须提供合法 `ACCOUNT_TEST_SUPABASE_URL`：HTTPS、无用户名密码/查询/片段、路径为 `/`、主机匹配 `*.supabase.co` 且不是生产主机、并与 `SUPABASE_URL` 主机完全一致；缺失/非法/不一致一律失败；
   - 必须提供 `ACCOUNT_TEST_ALLOWED_HOSTS`（逗号分隔精确 hostname，不支持通配），且当前请求 hostname 必须在列表中；缺失/不匹配一律返回配置不可用（fail-closed）。
3. 非测试模式只接受生产 Supabase 主机；不接受测试项目地址；`ACCOUNT_TEST_ALLOWED_HOSTS` 不影响生产。
4. 仅测试模式允许 `*.supabase.co` 测试项目；状态接口不暴露测试地址/密钥。

专项测试 `tests/account-native.test.mjs`（18 项）新增覆盖：测试模式拒绝生产 Supabase、测试 URL 缺失/不一致/非法、非法 `ACCOUNT_TEST_MODE`、允许 host 缺失/错误/通配、共享预览环境其他 host 请求 status 不可用且 `google-id-token` 返回 503。

### 3.2 共享 Preview 环境的分支级隔离（$0，无额外 Pages 项目）

- 继续使用现有 `food-passport-preview` 项目（与 Antigravity `AccountApiOriginPolicy` 的 `*.food-passport-preview.pages.dev` 白名单一致，不新建项目/不产生费用）。
- 后续在 `food-passport-preview` 的 **Preview** 环境配置测试后端时，必须设置 `ACCOUNT_TEST_ALLOWED_HOSTS=development-unified-account.food-passport-preview.pages.dev`（精确分支别名）。`food-passport-preview` 的其他分支预览（RC6.26 `development-hk-mo-tw-l4-clas...`、任何 `<hash>` 部署子域、其他特性分支）共享同一 Preview 环境，但请求 hostname 不在白名单 → `liveConfig` 返回 null → `status.available=false`、所有账户接口 503，不会启用账户 API。
- `food-passport-preview` 当前 Preview/Production 环境未配置任何账户变量（保持 2 个非账户变量），RC6.26 预览候选未受影响；待负责人按教程配置测试环境时才会启用，且仅精确分支别名生效。
- 本分支自动预览部署 `ed956458-7411-43db-9c56-21c81417a813`（源 `07e8ee3`，别名 `development-unified-account.food-passport-preview.pages.dev`）仍无账户变量、账户 API 关闭。

### 3.3 邀请撤销进一步加固

- `INVITE_GUARDED_ACTIONS` 扩展为 `locale`、`password-code`、`password-set`、`delete-code`、`delete`、`nickname`、`review`：邀请撤销后在 BFF 前置检查即返回 `403 invite_required`，不会先写 Auth metadata/发信/改密/删用户/提交 review。
- `fp_account_read/write/nickname` 的 401/403 继续映射为 `authentication_required`/`invite_required`；`logout` 仍允许 200 登出。
- 新增测试“Every protected native endpoint rejects a revoked invitation while logout stays available”逐一验证 10 个受保护接口均 403 `invite_required` 且无副作用。

### 3.4 PostgreSQL 重放清理机制验证

- 新增测试 `tests/native-account-postgres.test.mjs` 验证 `fp_account_take_limit` 在调用时删除 `window_at < now()-2 days` 的 attempts 行，保留 1 天内与新行；重放窗口 65 分钟 < 2 天保留期；并发重放桶仅一个请求成功；并发 snapshot revision 冲突与合并重试保留双方数据。

### 3.5 Antigravity 对齐与 Debug 默认拒绝账户网络

- 已核对 Android 最新 `6951777` 及工作区 `AccountApiOriginPolicy`/`build.gradle.kts`/`SecureTokenStore.kt`：Debug 默认 `culipassia.apiBaseUrl` 未配置 → `BuildConfig.API_BASE_URL=""` → 账户网络调用拒绝；仅允许 `https://*.food-passport-preview.pages.dev`（非生产/非 `food-passport-dyk.pages.dev`）；Release 固定 `https://culipassia.com`；旧/拼写错误属性失败关闭。
- 已更新 `docs/ACCOUNT-API-ANDROID-ALIGNMENT.md` 与教程，与上述策略及 Web `ACCOUNT_TEST_ALLOWED_HOSTS` 保持一致（联调地址只能是精确分支别名 `https://development-unified-account.food-passport-preview.pages.dev`）。
- 提醒：`delete-code`/`delete`、`password-code`/`password-set` challengeToken 绑定当前 Access Token，客户端不得在两请求间自动刷新；若刷新须重新申请 challenge（契约保持不变）。

### 3.6 Resend 测试最小权限

- 教程第 1.3 节新增：在 Resend 新建独立 `culipassia-account-staging` API Key，权限选 **Sending access**（非 Full access），如可用限制域；仅放 `food-passport-preview` Preview 的 `RESEND_API_KEY`；不复用生产全权限 Key；联调后撤销。未读取/修改任何 Resend 配置或生产 Key。

### 3.7 Google Credential Manager `azp` 与 Supabase 验证行为核实

- **Google 官方文档**（OpenID Connect / ID Token claims）：`azp` = "The `client_id` of the authorized presenter. This claim is only needed when the party requesting the ID token is not the same as the audience of the ID token. This may be the case at Google for hybrid apps where a web application and Android app have a different OAuth 2.0 client_id but share the same Google APIs project."；`aud` = "The audience that this ID token is intended for. It must be one of the OAuth 2.0 client IDs of your application."
- **Google Credential Manager**：`GetGoogleIdOption.setServerClientId(...)` 设置的 Web/server Client ID 成为 `aud`；同一 Google Cloud 项目登记的 Android OAuth Client（包名+SHA-1）对应 `azp`（混合应用场景）。（真实设备 token 的最终抓取在联调步骤中执行，见教程第 6 节；不在本轮伪造。）
- **Supabase GoTrue 源码核对**（`internal/api/token_oidc.go`、`internal/api/provider/oidc.go`、`provider/google.go`，当前 master）：
  - `IdTokenGrant` 使用 go-oidc 从固定 Google issuer `https://accounts.google.com` 获取 JWKS 并验证签名/issuer/exp；`aud` 必须命中 `config.External.Google.ClientID` 列表（含 Authorized Client IDs）；若开启 nonce 检查，要求 token 与请求 nonce 同时存在且 `SHA-256(raw nonce)` 小写 hex 与 token `nonce` 匹配；**Supabase 代码不校验 `azp`**（`googleUser`/OIDC 解析均未使用 azp）。
- **结论**：BFF 本地 `server/google-id-token.mjs` 的 `azp ∈ ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS` 校验不能依赖 Supabase 代劳，必须继续严格执行；**本轮未为通过测试而放宽任何验签/aud/azp/nonce/exp/iss 规则**。真实设备上应在隔离调试器中确认 `aud`/`azp`/`nonce` 与预期一致；若 `azp` 不符返回 `401 invalid_credentials`，应修正 Google Cloud Android Client 包名/SHA-1 或 Staging Web Client 配置，不得删除校验。

---

## 4. 文档与测试更新

- `docs/ACCOUNT-API-REAL-INTEGRATION-SETUP.md`：更新为第四版（历史 Preview 整改完成、独立 Staging Web Client、测试模式 fail-closed + `ACCOUNT_TEST_ALLOWED_HOSTS`、精确 Access 例外、Debug 默认拒绝账户网络、Resend 独立最小权限 Key、`azp` 实测步骤、回滚）。
- `docs/ACCOUNT-API-ANDROID-ALIGNMENT.md`：更新 Debug API 地址契约为默认拒绝/批准预览后缀/Release 固定生产，对齐 Antigravity 最新加固。
- `docs/ACCOUNT-API-ISOLATION-REVIEW.md`：历史盘点与整改方案保留；本报告记录实际执行结果。
- 测试：`server/account.mjs`、`tests/account-native.test.mjs` 更新；全量验证结果见下节。

---

## 5. 验证与交付

| 检查 | 结果 |
| --- | --- |
| `npm test` | **328/328 通过**（含 18 项 native 账户专项与真实 PostgreSQL 并发/清理专项） |
| `pnpm run test:workers` | **5 文件 / 17 项通过** |
| `pnpm run test:built` | **3/3 通过** |
| `npm run test:postgres` | **1/1 通过** |
| `data:validate` / `data:build` | 通过（238 记录；232 可搜索门店，1 条纪念条目） |
| Cloudflare API 核查 | `food-passport`: production=39, preview=0；Preview 环境仅 4 键；Production 环境逐键未变；最新生产 `f6bd7389...` |
| 正式站 HTTP 核查 | 版本 build `3eac4deead7ae5df6c32`、status/session/oauth-callback/root 与整改前完全一致 |

**待负责人下一步**：按更新后的 `docs/ACCOUNT-API-REAL-INTEGRATION-SETUP.md` 逐步创建测试 Supabase、在现有 Google Cloud 项目新建 Staging Web/Android Debug Client、创建 Resend 独立 Sending access Key、配置 `food-passport-preview` Preview 变量（含 `ACCOUNT_TEST_ALLOWED_HOSTS`）与精确 Access `/api/account/*` 例外；Antigravity 完成 Debug 默认拒绝/地址覆盖验证后安排真机联调。正式发布/合并 `main`/生产改动仍需另行授权。
