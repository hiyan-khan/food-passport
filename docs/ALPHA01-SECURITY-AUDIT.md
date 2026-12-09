# Alpha 0.1 只读安全审计与登录方式检查

日期：2026-12-09（日本时间）  
目标项目：`food-passport-auth`，Reference ID `ntlovpzuiurbhfnxgbql`（Tokyo）  
状态：**P0 只读审计通过；P1 白名单一致性通过；P2 已启用账户，验证码 503 的 RC2 修复已批准并推送，等待负责人部署**。修复记录见 [验证码 503 根因与修复候选](./ALPHA01-OTP-REDIRECT-FIX.md)。

本记录只保存计数、权限和设计结论，不保存邮箱、密钥、会话令牌或验证码。审计 SQL 为 `docs/ALPHA01-READONLY-AUDIT.sql`，仅含只读查询。

## 只读审计结果

负责人已在目标项目执行只读审计，结果如下：

| 检查项 | 结果 | 判断 |
|---|---:|---|
| `invited_email_count` | 2 | 与 Cloudflare 的两个受邀测试邮箱一致 |
| `auth_user_count` | 0 | 无既有 Auth 用户，消除了此前「估计 10 用户」的矛盾 |
| `non_invited_auth_user_count` | 0 | 无需要清理的非受邀用户 |
| `session_count` | 0 | 无既有会话 |
| `unrevoked_refresh_token_count` | 0 | 无未撤销 refresh token |
| `users_with_password` | 0 | 无密码身份，密码登录当前无可用账户 |
| `users_without_confirmed_email` | 0 | 无未确认邮箱用户 |
| `identity_count` | 0 | 无既有身份记录 |

### 表与权限

- `fp_account` 三张表 `attempts`、`invited_emails`、`profiles` 均启用 RLS。
- `anon`、`authenticated`、`service_role` 对三张表的 `SELECT` 权限均为 `false`。
- 内部 schema 不通过 Data API 暴露；账户数据只经 `SECURITY DEFINER` 函数按 `auth.uid()` 访问。

### 函数与 Hook 权限

- 六个账户函数的 `SECURITY` 属性及空 `search_path` 设置符合预期。
- `fp_account_deny_direct_auth_email`：`SECURITY INVOKER`；`anon`、`authenticated`、`service_role` 均无 `EXECUTE`；仅 `supabase_auth_admin` 有 `EXECUTE`。
- `fp_account_allow_invited_user`：`SECURITY DEFINER`，固定空 `search_path`；`anon`、`authenticated`、`service_role` 均无 `EXECUTE`；仅 `supabase_auth_admin` 有 `EXECUTE`。
- 四个普通账户函数的执行权限符合预期：读取/昵称/写档案仅 `authenticated`；限流函数仅 `service_role`。

### 审计结论

**通过。** 目标项目当前没有既有用户、密码身份、会话、refresh token 或身份记录；不存在需要清理的非受邀既有用户。两个 Hook 的调用面仅限 `supabase_auth_admin`，三张内部表对 API 角色不可读。Cloudflare 与 Supabase 使用相同的两个受邀测试邮箱。

## 登录方式安全检查

本次检查基于：负责人只读审计结果、最新 `docs/ALPHA01-ACCEPTANCE-REPORT.md` 的后台记录、当前代码路径，以及 `tests/account.test.mjs` 的 16 项账户安全测试（本次全部通过）。

| 登录/账户入口 | 当前设计 | 证据 | 结论 |
|---|---|---|---|
| Pages 受邀邮箱 OTP 注册/登录 | 仅受邀邮箱；Pages 服务端调用 `admin/generate_link`，再经 Resend 发单语言邮件 | 代码路径、16 项账户测试 | 通过 |
| 直连 Supabase `/auth/v1/otp` | Send Email Hook 拒绝所有 Auth 原生发信，返回 403 | 最新验收报告已实测非受邀与受邀邮箱均 403 | 通过 |
| 直连 Supabase `/auth/v1/signup` 非受邀 | Before User Created Hook 查询 `fp_account.invited_emails`，非受邀返回 403 | 最新验收报告已实测 403 | 通过 |
| `/auth/v1/verify` | 只能使用 Supabase 实际签发且未过期、未使用的 OTP | 代码校验 + P3 真实邮件验收 | 待真实 OTP 验收 |
| 密码登录 `/token?grant_type=password` | Alpha 0.1 不使用密码；当前 `users_with_password = 0` | 只读审计 | 当前无可用密码账户；继续保持禁用 |
| Refresh token | 当前 `unrevoked_refresh_token_count = 0` | 只读审计 | 当前无既有会话可续期 |
| OAuth / SAML / Web3 / 电话 / 匿名 | 最新验收报告记录为全部禁用 | 报告 + `identity_count = 0` | 通过；P2 前再确认后台开关 |
| 邮箱修改 / 恢复密码 / 直接 magic link | Send Email Hook 拒绝 Auth 原生邮件 | Hook 设计与最新验收报告 | 通过 |
| 非受邀 JWT 直接调用 Supabase REST RPC | Pages 的 `actor()` 会再查白名单；直接 RPC 不经过 Pages | 代码审查 | 当前无既有非受邀用户，且 Hook 阻止新建；保留为已记录残余风险 |

### 残余风险说明

- Pages 的受邀名单只保护 Pages 代理；直接调用 Supabase REST RPC 不经过 Pages。此次审计确认当前没有任何既有用户，且 Before User Created Hook 会阻止非受邀邮箱创建用户，因此该风险当前不可利用。
- 已受邀且已登录的用户仍可直接携带自己的 JWT 调用 Supabase RPC；这属于其本人账户权限范围，RLS 与函数内的 `auth.uid()` 仍只允许访问本人数据。
- 密码、OAuth、电话、匿名等入口必须在后台保持禁用；即使密码端点可达，当前也没有任何密码用户。

## P2 前需要负责人在 Supabase 后台最后确认

以下设置无法通过只读 SQL 验证，且最新验收报告已记录为已配置。P2 开启账户前请再核对一次：

- **Authentication → Sign In / Providers → Email**：Email 开启，Confirm Email 开启，magic link/OTP 可用；密码登录入口按项目界面保持禁用。
- **Authentication → Sign In / Providers**：匿名、电话、SAML、Web3、第三方 OAuth 全部禁用。
- **Authentication → Auth Hooks**：Send Email 为 `public.fp_account_deny_direct_auth_email`；Before User Created 为 `public.fp_account_allow_invited_user`；两者均启用。
- **Authentication → Emails / Rate Limits**：OTP 长度 6、有效期 600 秒、最短重发 60 秒、邮件限额 20 封/小时。
- **Authentication → URL Configuration**：Site URL 为 `https://foodpassport.net`。
- **Authentication → SMTP Settings**：保留现有 Resend Custom SMTP；不要在 Hook 未通过前关闭。
- **Cloudflare Pages → Production**：`ACCOUNT_PILOT_EMAILS` 与数据库两个受邀邮箱完全一致；`SUPABASE_URL` 精确为 `https://ntlovpzuiurbhfnxgbql.supabase.co`；两个 Supabase key 均属于目标项目。

## 结论与下一步

- **P0 只读安全审计：通过。**
- **P1 白名单一致性：通过（负责人确认）。**
- **登录方式安全检查：未发现需要修改代码的阻断项；真实 OTP 的过期、重放和限流仍须在 P3 用受邀测试邮箱验收。**
- **P2 可以开始**：保持 `RESTRICTED_SITE_PASSWORD`，将 `ACCOUNT_AUTH_MAIL_HOOK_READY` 与 `ACCOUNT_ENABLED` 设为 `true`，重新部署已校验的受限候选 ZIP；随后先验证匿名仍为 401、登录后 `/api/account/status` 返回 `available: true`。
- 最终对外开放、解除访问保护仍须负责人单独批准。

## 回滚

如 P2 部署异常：保持 Basic Auth，先将 `ACCOUNT_ENABLED=false` 并重新部署同一受限包；必要时在 Cloudflare Pages Deployments 回滚到先前受限部署。不要单独关闭 Send Email Hook，不要执行逆向数据库迁移，不要解除网站访问保护。
