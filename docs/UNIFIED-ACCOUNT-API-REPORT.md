# 统一跨平台账户 API 实现与审计报告

日期：2026-12-28  
分支：`development/unified-account-api`（基线 `origin/main` = `30be210f146335aa2ef5111405544b77b5ed519d`，独立于 RC6.26 地图分支）  
状态：**后端实现、隔离测试与契约文档完成；未手动部署生产/预览、未修改生产数据库、Supabase 或 Google Cloud 配置、未修改真实用户数据。**分支 push 由既有 `food-passport-preview` 项目自动生成受 Cloudflare Access 保护的预览分支部署（未修改任何环境变量，原生开关保持环境默认关闭）。

## 一、本次交付

| 文件 | 内容 |
| --- | --- |
| `server/google-id-token.mjs` | 新增 Google ID Token 验签模块：RS256/JWKS、`iss`/`aud`/`exp`/`iat`/`nbf`、`SHA-256(rawNonce)`、签名验证与生产 JWKS 缓存/刷新节流。 |
| `server/account.mjs` | 新增 `google-id-token`、`token-refresh`；为既有 `/api/account/*` 增加严格互斥的 Native Bearer 模式、原生预认证兼容（`password-login`/`otp`/`verify` 等）、会话绑定的删除/密码/重置挑战、BFF 邀请三态检查与失败撤销；`/status` 增加 `nativeBearerEnabled` / `nativeGoogleIdTokenEnabled`；Web Cookie 路径保持原语义。 |
| `tests/google-id-token.test.mjs` | 5 项验签专项：有效令牌，错误 nonce/issuer/audience/过期/签名/未知 kid，非 RS256/畸形输入，audience 数组与未验证邮箱，JWKS 失败 fail-closed。 |
| `tests/account-native.test.mjs` | 13 项账户流程专项：Google 登录与首次 profile/UID/昵称/locale、既有账户同 UID/snapshot、无效令牌、未受邀/未知邀请/非 Google 撤销、feature gates/JWKS/限流/上游故障、Bearer 全接口、模式互斥与 Web CSRF 回归、Refresh 轮换/重放/邀请撤销、原生密码/OTP、删除挑战、密码与重置挑战、脱敏日志。 |
| `workers-tests/account-native.spec.mjs` | workerd 真实运行时 4 项：WebCrypto RS256 验签与 Google 登录、未受邀撤销、Bearer 会话/刷新/互斥、status 开关。 |
| `workers-tests/built-smoke.spec.mjs` | 构建产物冒烟增加原生关闭时 `google-id-token` / `token-refresh` / Bearer session 均 503 且无 Set-Cookie；status 字段断言更新。 |
| `tests/account.test.mjs` | 仅更新 status 新增两个原生布尔字段的既有断言；Web 回归 76/76 通过。 |
| `vitest.workers.config.mjs` | 注册新 workerd 专项测试文件。 |
| `docs/UNIFIED-ACCOUNT-API.md` | 统一 API 契约、Android 客户端审计发现与修正、安全边界、限流/重放规则、隔离测试说明、Google Cloud/Supabase/Cloudflare **人工配置步骤**、验收清单与回滚。 |
| `README.md` | 增加统一账户 API 文档入口。 |

未改动：`supabase/migrations/**`（无新迁移、无 RLS/权限变更）、`schema/**`、`app/account/sync.mjs`、`app/passport/**`、`server/restricted-pages.mjs` 管理边界、`data/**`、Android 仓库文件。

## 二、安全审计结论摘要

- **Android 提交核对**：已审阅 `feature/phase-1.3-full-web-parity` 的 `51fc05e`（`NATIVE-ACCOUNT-API-SPEC.md`、`CulipassiaAccountApiClient.kt`、`GoogleCredentialHelper.kt`）以及 TokenStore/Manifest/backup 规则；客户端未内置密钥、HTTPS、禁止重定向、Keystore 加密、刷新单飞、备份排除均符合要求。
- **修正的规格偏差**：
  1. Credential Manager `setServerClientId(WebClientId)` 的 ID Token `aud` 是 Web/server Client ID，Android OAuth Client ID 为 `azp`。`ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` 与 Supabase Authorized Client IDs 按 Web/server Client ID 配置；Android Client ID 仍需在 Google Cloud 绑定包名 `com.culipassia.app` 与签名 SHA-1。
  2. 为 Android 客户端已调用的 `password-login` / `otp` / `verify` 增加原生预认证模式（无 Origin/Cookie + 合法 `X-Culipassia-Client`），返回 Bearer Token JSON 且不写 Cookie；Web 带 Origin 的调用保持原 Cookie 响应。
- **签发方/受众/有效期/重放**：BFF 本地验签（RS256、`iss`、`aud` 白名单、`exp/iat/nbf`、nonce 哈希、Google JWKS）+ Supabase `grant_type=id_token` 双重校验；ID Token 65 分钟一次性消费；Refresh Token 依赖 Supabase Rotation/Reuse Detection，BFF 刷新后再次校验用户与邀请；旧令牌/撤销邀请 fail-closed。
- **同一 Google 账户同 UID**：Web OAuth 与 Android/iOS ID Token 都经 Supabase Auth 关联到同一 `auth.users.id`，由 `fp_account_read` 返回同一永久 10 位 UID 与 snapshot v3；没有新建用户数据库或第二 UID 体系。
- **邀请/Hook/RLS/快照**：既有 `fp_account.invited_emails`、Before User Created / Send Email / Custom Access Token Hooks、`fp_account_is_invited()` RPC 守卫、RLS、`fp_account_read/write/nickname` 与 snapshot v3 校验全部保留；Google 登录/刷新由 BFF 做三态邀请检查，未受邀/未知时撤销会话并 fail-closed。
- **模式与 CSRF**：Cookie 与 Bearer 同时出现返回 `400 invalid_auth_mode`；`google-id-token`/`token-refresh` 出现 Cookie 或 Bearer 返回 `400`；Web 缺失/错误 Origin 仍 `403 invalid_origin`；原生响应无 `Set-Cookie`。
- **敏感操作挑战**：原生 `delete-code` / `password-code` 返回 `challengeToken`，绑定 userId/email/code/SHA-256(access token)，600 秒 TTL；删除/密码/重置成功后经 `fp_account_take_limit` 一次性消费（15 分钟/1 次）；跨会话/错误码/过期/重放被拒绝。
- **日志脱敏**：新增阶段均复用 `reportFailure` 仅输出固定字段；专项断言日志不含 ID Token、Access/Refresh Token、nonce、邮箱、OTP、challengeToken。
- **客户端遗留建议**（详见契约文档第 2.2、8 节）：Android 密码设置 UI 尚未实现（密码开启时邮箱验证码登录仍受 `registration_incomplete` 门槛限制，服务端已提供 `password-code`/`password-set` 能力）；Android `logout` 在 Access Token 已过期时可能只清本地未吊销服务端会话，建议先刷新再登出。

## 三、验证结果

| 检查 | 结果 |
| --- | --- |
| Node.js 全量回归 `npm test` | **321/321 通过**（含新增 5 项验签 + 13 项原生账户流程专项；原 Web 账户 76/76 通过） |
| Cloudflare Workers 运行时 `pnpm run test:workers` | **5 文件 / 17 项通过**（含 workerd WebCrypto 真实 RS256 验签与原生流程 4 项） |
| 构建产物冒烟 `pnpm run test:built` | **3/3 通过**（构建成功；原生关闭时新入口 503 且无 Cookie；status 字段正确） |
| 隔离 PostgreSQL `npm run test:postgres` | **1/1 通过** |
| 数据校验 `npm run data:validate` | 通过：238 稳定 ID/238 记录，248 国家，39 本地料理节点（该分支未含 RC6.26 分类迁移） |
| 数据构建 `npm run data:build` | 通过：232 可搜索门店，1 条纪念条目 |
| 依赖检查 `npm ls --depth=0` | 无缺失/无新增依赖 |
| 真实 Google / Supabase / 真机 | **未测试**（无生产配置修改，无真实账户操作；需人工配置后在隔离预览/真机验收） |

## 四、未执行与等待授权

- 未手动执行生产或预览部署，未修改 Cloudflare 预览/生产环境变量；GitHub 分支 push 仅由既有 `food-passport-preview` 项目自动构建分支预览（Cloudflare Access 保护，原生开关在该环境保持默认关闭）。未写入 `release/releases.json` 或新的发布候选记录。
- 未改动 Supabase SQL/Auth Hooks/RLS/Google Provider 配置，未在 `fp_account` 执行任何 SQL，未触碰真实用户数据。
- 未修改 Android 仓库；Android 侧需按契约文档接入后由 Antigravity 独立编译、真机验收。
- 人工配置步骤与验收/回滚见 [统一账户 API 契约与配置](UNIFIED-ACCOUNT-API.md) 第 7 节；正式发布仍需负责人明确批准。
