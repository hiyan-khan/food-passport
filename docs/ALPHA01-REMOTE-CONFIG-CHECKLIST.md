# Alpha 0.1 远程配置与迁移操作清单

日期：2026-12-09（日本时间）  
状态：**待负责人审核；当前未执行任何远程数据库迁移或 Auth 配置变更**。  
完整启用顺序、CAPTCHA 与 OTP 兼容性、回滚矩阵见 [RC6 远程启用与回滚方案](./ALPHA01-RC6-REMOTE-ROLLOUT.md)。  
目标项目：`food-passport-auth` / `ntlovpzuiurbhfnxgbql`  
目标站点：`food-passport` / `foodpassport.net`

## 0. 执行前

- [ ] 只读审计确认当前 Auth 用户均在 `fp_account.invited_emails`。
- [ ] 备份数据库并记录恢复点。
- [ ] 轮换本次在聊天中暴露的 Cloudflare Token。
- [ ] 确认 Free 套餐、不购买任何付费功能。
- [ ] 保持 `RESTRICTED_SITE_PASSWORD`、Before User Created、Send Email Hook 不变。
- [ ] 记录当前生产 Deployment ID：`e2008bce-3192-4d52-9d6d-418a7028b741`（RC5）。
- [ ] RC3 回滚基线：`3741a025-c3b8-43e0-a4df-860d4ca79ee8`；RC2：`9a4d8126-a1ea-404b-bfd0-de75f07f3900`。

## 1. 数据库迁移顺序

在目标项目 SQL Editor 按顺序执行，每步后做只读检查：

1. 确认 `20261209001000_deny_direct_auth_email.sql` 与
   `20261209002000_invited_auth_users.sql` 已应用；先写入受邀邮箱。
2. `supabase/migrations/20261209003000_invited_access_token.sql`
   - Custom Access Token Hook：非受邀用户 password/OTP/refresh/recovery 拒绝。
3. `supabase/migrations/20261209004000_public_uid.sql`
   - `uid_registry`、`profiles.uid`、首次读取分配、ON CONFLICT 防孤儿、UID 不可变、删除保留。
4. `supabase/migrations/20261209005000_account_rpc_allowlist.sql`
   - `fp_account_read/write/nickname` 入口复查受邀名单，阻止旧 JWT 直接 RPC。

迁移后只读核对：

```sql
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'fp_account' and table_name = 'profiles';

select count(*) as registry_rows,
       count(*) filter (where user_id is null) as retired_rows
from fp_account.uid_registry;

select p.proname, p.prosecdef, p.proconfig
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'fp_account_new_uid', 'fp_account_assign_uid', 'fp_account_retire_uid',
    'fp_account_protect_uid', 'fp_account_is_invited',
    'fp_account_require_invited_token'
  )
order by p.proname;
```

## 2. Auth Hook 配置

仅使用 Free 可用 Hook：

- [ ] Authentication → Auth Hooks → **Custom Access Token**：
  - 函数：`public.fp_account_require_invited_token`
- [ ] 保持 **Before User Created**：`public.fp_account_allow_invited_user`
- [ ] 保持 **Send Email**：`public.fp_account_deny_direct_auth_email`
- [ ] 不要启用 Password Verification Attempt（Teams/Enterprise，付费）。

## 3. Turnstile

Pages OTP 发信已实现可选的 Turnstile 校验（默认关闭）。Supabase Auth CAPTCHA 仍需单独启用，用于直接 password/signup/recovery 请求；两者互不替代。

- [ ] Cloudflare Dashboard → Turnstile → Add widget：
  - Hostnames：`foodpassport.net`、`localhost`
  - 复制 Site Key（公开）和 Secret Key（仅后台）
- [ ] Supabase Dashboard → Authentication → Bot and Abuse Protection：
  - 启用 CAPTCHA
  - Provider：Cloudflare Turnstile
  - 填入 Turnstile Secret
- [ ] Pages 环境变量启用 OTP 发信校验：
  - `TURNSTILE_ENABLED=true`
  - `TURNSTILE_SITE_KEY=<公开 Site Key>`
  - `TURNSTILE_SECRET_KEY=<Secret>`
  - Site Key 只经 `/api/account/status` 返回；Secret 不得进入构建产物。
- [ ] 验证 CAPTCHA 覆盖：
  - Pages OTP 登录发信与再次发送
  - password sign-in
  - signup
  - OTP / magic link
  - recovery / resend
  - refresh token 不要求 CAPTCHA（Supabase 设计）

## 4. Supabase Auth 设置

- [ ] Email provider 启用，Confirm Email 启用。
- [ ] 密码最小长度：12。
- [ ] 要求大小写字母、数字和符号。
- [ ] 不启用 leaked password protection（Pro 才有）。
- [ ] 如 Free 可用，启用：
  - Require current password when updating
  - Secure password change / reauthentication
- [ ] Rate Limits：
  - `/token`：60/5 分钟/IP（refresh 与 password 共享；不要低于 30）
  - sign-up/sign-in：30/5 分钟/IP
  - OTP：60 秒
  - 邮件：20/小时（保持）
- [ ] Site URL：`https://foodpassport.net`
- [ ] 保持 Custom SMTP（Resend）配置。

## 5. Cloudflare 变量与部署

- [ ] 不修改 `RESTRICTED_SITE_PASSWORD`。
- [ ] 不修改 Supabase/Resend 既有密钥。
- [ ] 新增（密码功能启用时）：
  - `ACCOUNT_PASSWORD_ENABLED=true`
  - `TURNSTILE_ENABLED=true`
  - `TURNSTILE_SITE_KEY=<公开 Site Key>`
  - `TURNSTILE_SECRET_KEY=<Secret>`
- [ ] Secret 仅放 Cloudflare 环境变量；Site Key 由 `/api/account/status` 下发，不写入仓库。
- [ ] RC5 已部署构建不含密码 UI；启用密码必须重新构建并部署后续候选，不能只改变量。
- [ ] 使用 `scripts/deploy-cloudflare.mjs` 部署新候选包；不手动上传 ZIP。
- [ ] 部署后验证匿名 401/noindex，保持访问保护。

## 6. 远程安全验收

先运行只读预检：

```bash
node scripts/remote-preflight.mjs
REMOTE_STRICT=true node scripts/remote-preflight.mjs
```

### 6.1 直接密码登录

- [ ] 无 Turnstile token 的 `/auth/v1/token?grant_type=password` 失败。
- [ ] 有有效 token 的受邀用户可登录。
- [ ] 非受邀用户密码正确也拿不到 JWT（Custom Access Token Hook 403）。
- [ ] 未确认邮箱失败。
- [ ] 错误密码、弱密码、限流响应统一。

### 6.2 移出白名单

- [ ] 移出 `fp_account.invited_emails` 后：
  - 旧 JWT 调用 `fp_account_read/write/nickname` 被数据库拒绝。
  - refresh token 无法取得新 JWT。
  - 旧 access token 在过期前不能通过 Pages；数据库 RPC 也已拒绝。
- [ ] 撤销会话/refresh token，记录操作。

### 6.3 密码设置/修改/重置

- [ ] 设置密码：当前会话 + 近期 OTP 挑战；可跳过。
- [ ] 修改密码：当前密码/重认证按 Supabase 设置；Pages 二次 OTP。
- [ ] 忘记密码：Pages recovery OTP + Resend；不使用 Supabase 原生邮件。
- [ ] 验证码绑定账户、用途、签发时间；600 秒；一次性；跨用途失败。
- [ ] 密码最少 12 字符，密码管理器可用。

### 6.4 回归

- [ ] 密码登录：未启用时 `/password-login` 403；启用后受邀用户成功、错误密码统一失败。
- [ ] 设置/修改密码：12 字符下限、当前密码校验、弱密码提示。
- [ ] 忘记密码：recovery 邮件、验证码一次性、设置新密码后可登录。
- [ ] Pages OTP：`TURNSTILE_ENABLED=false` 时现有流程完全不变。
- [ ] Pages OTP：启用后无 token 被拒，有效 token 可发信，再次发送同样携带 token。
- [ ] Turnstile 半配置（启用但缺 Site/Secret Key）时账户服务 fail closed，不发信。
- [ ] 现有 OTP 注册/登录
- [ ] Resend 三语邮件
- [ ] 会话恢复 / refresh token
- [ ] 账户删除
- [ ] 双账户隔离
- [ ] 匿名 401 / noindex
- [ ] iPhone Safari / 主屏幕 App

## 7. 回滚

- [ ] 保留 RC5 `e2008bce`、RC3 `3741a025` 与 RC2 `9a4d8126`。
- [ ] 密码功能异常时先 `ACCOUNT_PASSWORD_ENABLED=false` 并部署上一已验证候选；
      OTP 保持可用。
- [ ] 新版本异常时先 `ACCOUNT_ENABLED=false` 并重新部署受限包。
- [ ] 不单独关闭 Send Email Hook。
- [ ] UID/Hook 迁移不执行逆向删除；保留列和注册表。
- [ ] 需要回滚数据库时，由负责人批准并记录恢复点。

## 8. 自动化程度

- Cloudflare 部署、检查、日志、回滚：已由 `scripts/deploy-cloudflare.mjs` 自动化。
- Supabase 迁移与 Auth 配置：当前无已授权的 Management API/CLI 凭据；需负责人在 SQL Editor/Dashboard 执行，或后续提供最小权限 Supabase 管理凭据后再脚本化。
- 本地迁移与安全测试：PGlite 自动执行。
- 远程验收：Cloudflare 匿名检查自动执行；真实账户/邮件/iPhone 由负责人执行。
