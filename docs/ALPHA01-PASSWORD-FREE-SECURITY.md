# Alpha 0.1 原生密码认证免费安全方案

日期：2026-12-09（日本时间）  
状态：**本地实现与验证完成，默认关闭；未修改远程 Auth 配置、未部署密码 UI**。  
> 实现说明见 [原生密码登录本地实现](./ALPHA01-PASSWORD-LOCAL-IMPLEMENTATION.md)。  
目标：Supabase 原生邮箱密码认证 + 现有验证码/Resend + 免费限流与 Turnstile，不购买付费套餐，不自行保存密码哈希。

## 一、结论

在 Free 套餐下，可以安全地使用 Supabase 原生邮箱密码认证，但**不能依赖 Password Verification Attempt Hook**（该 Hook 仅 Teams/Enterprise）。

可用的免费安全组合：

1. Supabase 原生邮箱密码认证（密码哈希由 Supabase Auth 保存）。
2. Supabase 内置限流（token / sign-in / OTP / email）。
3. Cloudflare Turnstile CAPTCHA（Supabase Auth 原生支持）。
4. **Custom Access Token Hook**（Free）：每次签发 JWT 时检查受邀名单，覆盖 `password`、`otp`、`token_refresh`、`recovery` 等方法。
5. 现有 RLS、`SECURITY DEFINER` 账户函数和 `auth.uid()` 隔离。
6. 现有 Send Email Hook + Pages `admin/generate_link` + Resend 邮件路径。

这样，直接访问 Supabase Auth 仍需要有效密码、Turnstile token，并通过受邀名单 Hook；数据访问仍受 RLS 与函数权限限制。

## 二、直接访问 Supabase Auth 的核查

### `/auth/v1/token?grant_type=password`

- 密码由 Supabase Auth 校验；不经过 Pages。
- 开启 CAPTCHA 后，Supabase 对 password grant 检查 `captcha_token`；refresh token、PKCE、id_token grant 不检查 CAPTCHA。
- 受 Supabase token 端点 IP 限流（默认 150/5 分钟，可调）。
- 邮箱必须已确认；未确认用户失败。
- Custom Access Token Hook 在 JWT 签发前运行，非受邀用户即使密码正确也不能取得 JWT。
- 因此，直接密码登录**不会绕过受邀名单或数据权限**，但会绕过 Pages 自己的同源校验和更严格的邮件/邮箱限流；安全边界改为 Supabase CAPTCHA + 内置限流 + 受邀名单 Hook + RLS。

### `/auth/v1/token?grant_type=refresh_token`

- 不检查 CAPTCHA。
- Custom Access Token Hook 仍会在新 JWT 签发前运行；被移出受邀名单的用户无法继续刷新。
- 已签发的 access token 在过期前仍有效；移除用户时应同时撤销会话/refresh token。

### `/auth/v1/recover` 与密码重置

- 开启 CAPTCHA 后会检查 `captcha_token`。
- Send Email Hook 继续拒绝 Supabase 原生邮件；直接 `/recover` 不会发出原生邮件。
- Pages 使用 `admin/generate_link` 生成 recovery OTP，经 Resend 发单语言邮件，再走现有验证流程；不新增密码哈希存储。

### `/auth/v1/signup`

- Before User Created Hook 继续阻止非受邀邮箱创建用户。
- CAPTCHA 保护 signup。
- Send Email Hook 阻止原生确认邮件。
- Pages 仍使用 `admin/generate_link` 完成受邀账户创建；直接 signup 即使被受邀 Hook 放行，也不会收到原生确认邮件，不构成绕过。

### `/auth/v1/user` 修改密码

- 需要有效 JWT；只能修改本人账户。
- 建议开启 Supabase 的“Require current password when updating”和“Secure password change”（若 Free 套餐可用），并在 Pages 侧再要求近期 OTP 挑战。
- 若这些设置受套餐限制，残余风险是“被盗 JWT 可修改本人密码”；通过 HttpOnly Cookie、短 access token、会话撤销和 Pages 二次验证缓解，需在启用前确认。

### 网站 Basic Auth

- Basic Auth 保护的是 Pages 站点，不是 Supabase Auth 域名。
- 直接访问 Supabase Auth 不经过 Basic Auth，这是预期；真正的账户边界是受邀名单 Hook、CAPTCHA、限流、密码和 RLS。
- 不能把 Basic Auth 当作 Supabase Auth 的访问控制。

## 三、免费组件与建议配置

### 1. Supabase 原生邮箱密码

- Email provider 保持启用；Confirm Email 保持启用。
- 密码最小长度：**12**。
- 建议要求大小写字母、数字和符号；支持密码管理器、粘贴和长密码。
- 不启用 leaked password protection（Pro 套餐）；不使用外部密码检查 API。
- 不自行保存密码哈希。

### 2. Supabase 内置限流

默认值（可在 Authentication → Rate Limits 修改）：

- `/token`（password + refresh + PKCE）：150/5 分钟/IP。
- sign-up/sign-in 相关：30/5 分钟/IP。
- OTP：同一用户 60 秒。
- 邮件：现有 20 封/小时；Pages 另有 20/小时、90/天、每邮箱 1/分钟、每 IP 12/10 分钟。

建议：

- `/token` 初始设为 **60/5 分钟/IP**，观察正常刷新与登录；不要低于 30，因为 refresh 与 password 共享该桶。
- 保持 OTP 60 秒和邮件小时限额。
- Pages 继续保留自己的邮箱/IP 限流；直接 Auth 路径由 Supabase 限流 + CAPTCHA 承担。

### 3. Cloudflare Turnstile

- Cloudflare Turnstile 免费。
- Supabase Auth 原生支持 Turnstile CAPTCHA；在 Supabase Dashboard → Authentication → Bot and Abuse Protection 启用，填入 Turnstile Secret。
- Site Key 公开，由 Pages `/api/account/status` 下发；Secret 放 Supabase 和 Pages 服务端环境变量。
- Turnstile widget hostnames：`foodpassport.net`、`localhost`（本地测试）。
- CAPTCHA 覆盖 signup、password sign-in、OTP、magic link、recovery、resend；refresh 不要求 CAPTCHA。
- 每次登录/重试都使用新的 Turnstile token；失败后重置 widget。
- Pages OTP 发信已在 `server/account.mjs` 实现可选校验（`TURNSTILE_ENABLED`、Site Key、Secret）；默认关闭，启用后只校验 `otp` 与密码重置发信，缺 token/无效 token/服务不可用均 fail closed，关闭时原 OTP 流程不变。
- 密码登录把同一个 Turnstile token 通过 `gotrue_meta_security.captcha_token` 交给 Supabase 校验；不要让 Pages 与 Supabase 重复消耗同一 token。
- 本地可用 Turnstile 测试 key 验证前端；远程 Supabase CAPTCHA 配置需另行批准。

### 4. Custom Access Token Hook（免费）

新增本地迁移草案：

```text
supabase/migrations/20261209003000_invited_access_token.sql
```

函数 `public.fp_account_require_invited_token(jsonb)`：

- 读取 `event->>'user_id'` 和 `authentication_method`。
- 查询 `auth.users.email` 是否存在于 `fp_account.invited_emails`。
- 受邀用户返回原 event；非受邀或匿名返回 403。
- `SECURITY DEFINER`、空 `search_path`、仅 `supabase_auth_admin` 可执行。
- 覆盖 password、OTP、token refresh、recovery 等 JWT 签发。

本地 PGlite 验证已通过：

- 受邀用户 password/OTP/token_refresh 允许。
- 非受邀用户 password/OTP/token_refresh/recovery 全部 403。
- `anon`、`authenticated`、`service_role` 无 EXECUTE；`supabase_auth_admin` 有 EXECUTE。

### 5. RLS 与账户权限

- 直接密码 JWT 使用 `authenticated` 角色。
- `fp_account` 表未授予 API 角色 SELECT；账户数据只经函数访问。
- 函数使用 `auth.uid()`，只读写本人记录。
- 现有 PGlite 验证通过：匿名拒绝、Alice/Bob 隔离、私有字段拒绝、修订号冲突、重印防重放、限流、删除级联。
- 直接密码 JWT 不能读取他人数据；这一点与 OTP JWT 相同。
- 额外数据库层复查：`fp_account_read/write/nickname` 入口查询受邀名单；移出白名单后，即使旧 JWT 未过期，直接 RPC 也会被拒绝。迁移草案 `20261209005000_account_rpc_allowlist.sql`，PGlite 2 项通过。

### 6. 保留 OTP 与 Resend

- Email provider 同时支持 OTP 与密码；Pages 继续使用 `admin/generate_link` + Resend。
- Send Email Hook 继续拒绝 Auth 原生邮件。
- 密码重置使用 Pages recovery OTP，不恢复 Supabase 原生 SMTP 邮件。

## 四、本地验证结果

```text
node --test tests/security-password-hook.test.mjs
2 pass / 0 fail

scripts/account-db-verify.mjs
anon denial, default grants, Alice/Bob isolation, private-field rejection,
CAS, reprint replay, rate limiting, account cascade passed.
```

安全方案来源：

- Supabase Auth Hooks 计划表：Before User Created、Custom Access Token、Send Email 为 Free；Password Verification Attempt 为 Teams/Enterprise。
- Supabase CAPTCHA 文档：支持 Cloudflare Turnstile，覆盖 password sign-in。
- Supabase Auth 源码/测试：Custom Access Token Hook 可按 `authentication_method = password` 拒绝 JWT。
- Supabase Rate Limits 文档：token 端点按 IP 限流且可配置。
- GoTrue token.go：password grant 检查 CAPTCHA，refresh 不检查；密码确认和用户状态检查保留。

## 五、启用前的远程配置清单（需批准）

1. 确认当前 Auth 用户全部在受邀名单；非受邀用户先清理或撤销会话。
2. 启用 Email password provider，保持 Confirm Email。
3. 密码最小长度 12，要求字符组合；不启用 leaked password protection。
4. 启用 Turnstile CAPTCHA，填入 Secret；前端放 Site Key。
5. 调整 token 限流到 60/5 分钟/IP（或经测试的安全值）。
6. 应用 Custom Access Token Hook 迁移，并在 Dashboard 启用。
7. 保持 Before User Created、Send Email Hook。
8. 用测试账户验证：
   - 非受邀用户直接 password grant 403，无 JWT。
   - 受邀用户直接 password grant 需 Turnstile；无 token 失败。
   - 错误密码、未确认邮箱、移除受邀后 refresh 失败。
   - 直接 JWT 只能读写本人数据，不能读表或他人数据。
   - Pages 密码登录、OTP 登录、退出、刷新、删除回归通过。

## 六、残余风险

- Free 套餐没有 Password Verification Attempt Hook，无法按用户统计失败次数；依赖 Turnstile + IP 限流 + 密码长度 + 监控。
- 直接 password grant 绕过 Pages 自己的邮箱/IP 限流；Supabase token 限流和 Turnstile 是替代控制。
- 若“Require current password / Secure password change”受套餐限制，被盗 JWT 修改密码的风险需通过短会话、HttpOnly、撤销会话和 Pages 二次验证缓解。
- 现有 access token 在移除受邀用户后可能继续有效至过期；必须同时撤销会话/refresh token。
- Basic Auth 不保护 Supabase Auth 域名；不要把它当作账户安全边界。

## 七、结论

该方案不购买付费套餐、不自行保存密码哈希，使用 Supabase 原生密码认证，并用免费 Custom Access Token Hook + Turnstile + 内置限流 + RLS 保护直接 Auth 路径。  
在远程 Auth 配置、Turnstile Secret、限流和 Hook 获批并完成真实验收前，不启用密码登录、不部署相关 UI。

远程执行顺序与操作清单见 [远程配置与迁移操作清单](./ALPHA01-REMOTE-CONFIG-CHECKLIST.md)。
