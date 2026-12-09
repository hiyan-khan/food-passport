# Alpha 0.1 RC6 远程启用与回滚方案

日期：2026-12-09（日本时间）  
状态：**方案与预检工具完成；未执行任何远程迁移、Auth 配置或部署**。  
适用范围：RC5 之后的候选（含密码 UI/接口、UID 展示、Turnstile）。RC5 已部署构建不含密码功能。

## 一、启用前决策

以下任一项未完成，不启用密码登录：

- [ ] 负责人批准本方案和远程变更窗口。
- [ ] 数据库备份与恢复点已记录。
- [ ] RC5 体验反馈已处理，且没有阻断账户/离线/更新的问题。
- [ ] RC6 候选已在独立预览完成 Node、workerd、构建产物、WebKit/Chromium 和真机验收。
- [ ] Cloudflare Token 已轮换，旧 Token 已撤销。
- [ ] 确认继续使用 Free 套餐，不启用付费 Hook/服务。

## 二、CAPTCHA 与现有邮箱验证码的兼容性

已核对 Supabase Auth（GoTrue）当前源码：

- `/verify` 路由只应用 `limitHandler`，**没有** `verifyCaptcha` 中间件：
  <https://github.com/supabase/auth/blob/master/internal/api/api.go>
- `/otp`、`/magiclink`、`/recover`、`/resend`、`/signup`、`/token` 才应用 CAPTCHA。
- `/admin/generate_link` 使用管理员凭据，CAPTCHA 中间件会跳过管理员请求。

本项目的验证码路径是：

1. Pages 调用 `admin/generate_link` 生成 OTP（管理员请求，不受 CAPTCHA 拦截）；
2. Resend 发送自定义三语邮件；
3. Pages 调用 `/auth/v1/verify` 用 6 位 OTP 换取会话（该路由不受 CAPTCHA 拦截）。

因此开启 Supabase CAPTCHA 不会要求 `/verify` 再提交一个 CAPTCHA token，也不会破坏现有邮箱验证码登录。密码登录则通过 `/token?grant_type=password`，会把 Turnstile token 放入 `gotrue_meta_security.captcha_token`，由 Supabase 校验。

本地回归测试 `tests/account.test.mjs` 已覆盖：CAPTCHA 开启时，Pages OTP 发送成功，`/verify` 请求体不包含第二次 Turnstile token，并成功建立会话。

启用前仍需在远程预发布做一次真实检查，因为托管版 GoTrue 版本可能变化：

- [ ] 开启 CAPTCHA 后，现有受邀邮箱仍能收到验证码并登录。
- [ ] 不带 CAPTCHA 的直接 `/token?grant_type=password` 失败。
- [ ] 带有效 CAPTCHA 的密码登录成功。
- [ ] `/verify` 不需要 CAPTCHA；若托管版行为变化，暂停启用并回退 CAPTCHA 配置。

## 三、数据库迁移顺序

在 Supabase SQL Editor 或受控迁移工具中按顺序执行；每步完成后运行只读检查。

### 3.1 前置检查

```sql
select count(*) as profiles from fp_account.profiles;
select count(*) as invited from fp_account.invited_emails;
select user_id, email from auth.users order by created_at;
```

确认所有 Auth 用户邮箱都在 `fp_account.invited_emails`，否则先补齐并复核。

### 3.2 确认 9001 / 9002 已应用

- `20261209001000_deny_direct_auth_email.sql`
- `20261209002000_invited_auth_users.sql`
- 先写入受邀邮箱，再启用 Send Email Hook 与 Before User Created Hook。

### 3.3 应用 9004 UID

`20261209004000_public_uid.sql`

- 新增 `uid_registry`、`profiles.uid`、UID 分配/保护/退休函数；
- 为既有 profile 回填 UID；
- 不删除历史数据。

检查：

```sql
select count(*) total,
       count(*) filter (where uid is null) missing
from fp_account.profiles;

select count(*) registry_rows,
       count(*) filter (where user_id is null) retired_rows,
       count(*) filter (where retired_at is not null) retired_marked
from fp_account.uid_registry;

select has_function_privilege('authenticated', 'public.fp_account_new_uid()', 'execute') as bad_new_uid,
       has_function_privilege('authenticated', 'public.fp_account_assign_uid()', 'execute') as bad_assign,
       has_function_privilege('authenticated', 'public.fp_account_retire_uid()', 'execute') as bad_retire,
       has_function_privilege('authenticated', 'public.fp_account_protect_uid()', 'execute') as bad_protect;
```

期望：`missing = 0`，`retired_rows` 合理，四个 `bad_*` 均为 `false`。

### 3.4 应用 9005 RPC 白名单

`20261209005000_account_rpc_allowlist.sql`

检查签名和授权：

```sql
select p.oid::regprocedure::text as signature
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('fp_account_read','fp_account_write','fp_account_nickname')
order by signature;
```

期望：

```text
fp_account_nickname(text)
fp_account_read()
fp_account_write(bigint,jsonb)
```

### 3.5 应用 9003 Custom Access Token Hook

`20261209003000_invited_access_token.sql`

- 在 Dashboard 启用 Custom Access Token Hook；
- 不要启用 Password Verification Attempt（Teams/Enterprise）。

### 3.6 注册状态（不需要数据库迁移）

注册流程使用 Supabase **`app_metadata`**（仅服务端 service role 可写）：

- `food_passport_registration: "pending"`：邮箱已开始注册，尚未设置密码/昵称；
- `"password_set"`：密码已设置，尚未完成昵称；
- `"complete"`：注册完成；
- 旧账户没有该字段，按 `legacy` 处理，继续使用验证码登录。

这不是身份认证凭据，只用于恢复未完成注册和界面路由；真正权限仍由 Auth、受邀 Hook、RLS 与 RPC 白名单决定。

## 四、Auth 与 Turnstile 配置

- [ ] Email provider：启用，Confirm Email 启用。
- [ ] 密码最小长度：12；建议要求当前密码才能修改。
- [ ] Site URL：`https://foodpassport.net`。
- [ ] CAPTCHA：Cloudflare Turnstile，Supabase 与 Pages 共用同一 widget；Secret 只放服务端。
- [ ] 限流：保持现有 OTP/邮件预算，补充 `/token`、sign-up/sign-in 限流。
- [ ] Pages 环境变量：
  - `ACCOUNT_PASSWORD_ENABLED=true`
  - `TURNSTILE_ENABLED=true`
  - `TURNSTILE_SITE_KEY=<public>`
  - `TURNSTILE_SECRET_KEY=<secret>`
- [ ] 不要修改 `RESTRICTED_SITE_PASSWORD`、Supabase/Resend 密钥。
- [ ] 环境变量变更后必须重新构建/部署 RC6 候选，RC5 构建不含密码 UI。

### 版本更新与 CDN

- `/version.json` 与 `/offline-worker.js` 在 RC6 中公开读取，仅含构建号和公开静态资源清单；
- HTML 返回 `no-store`，JS/CSS 返回 `no-cache`，并带构建号查询参数；
- 不需要为版本更新清空 CDN 缓存或用户站点数据；如发现边缘异常，先运行
  `pnpm release:check-version` 对比正式域名、项目别名和固定部署地址。

## 五、分阶段启用

1. **只应用数据库迁移**：部署 RC5 应用不变；UID 字段对旧代码是增量，回滚不需要逆向迁移。
2. **启用 Auth Hooks**：保持 Basic Auth 与 `ACCOUNT_ENABLED` 现状；先验证 OTP 登录、refresh、移出白名单拒绝。
3. **启用 CAPTCHA**：先只配置 Supabase CAPTCHA，验证 OTP 与直接 password grant；再配置 Pages Turnstile，验证 OTP 发信和密码登录 token 路径。
4. **启用密码开关**：部署 RC6，设置 `ACCOUNT_PASSWORD_ENABLED=true`；先只对测试账户开放。
5. **观察窗口**：检查 401/403/429/5xx、OTP 成功率、密码登录、重置邮件、UID 分配与 RPC 拒绝。
6. **扩大范围**：仅负责人批准后扩大受邀名单；不开放公众注册、不解除 Basic Auth。

## 六、回滚矩阵

| 故障 | 立即动作 | 数据影响 | 注意 |
| --- | --- | --- | --- |
| RC6 页面/缓存异常 | 用 `deploy-cloudflare.mjs rollback rc5 --yes` 回到 RC5 | 无数据库变化 | 保留 UID 列/注册表 |
| 密码登录异常 | `ACCOUNT_PASSWORD_ENABLED=false`，重新部署上一候选 | 已设密码保留但暂停使用 | 环境变量变更需新部署；也可直接回滚 RC5 |
| Turnstile 配置错误 | 先关闭 Supabase CAPTCHA，再设置 Pages `TURNSTILE_ENABLED=false` 并重新部署 | 无 | OTP 应继续可用；密码登录暂停；不要只关 Supabase 而保留 Pages 密码开关 |
| Turnstile 返回 503 | 检查 Site/Secret 是否同源同 widget；修正后重新部署；必要时关闭 `TURNSTILE_ENABLED` | 无 | 账户 API 当前 fail closed；Basic Auth 不变 |
| 只开 Supabase CAPTCHA、未开 Pages Turnstile | 暂停密码登录；补齐 Pages Turnstile 或关闭 Supabase CAPTCHA | 无 | 密码请求会因缺少 token 统一失败 |
| Custom Access Token Hook 异常 | 保持 Basic Auth + `ACCOUNT_ENABLED=false`，恢复上一 Hook 定义 | 无 | 不直接关闭 Hook 放行非受邀用户 |
| RPC 白名单函数异常 | 用 Git 中上一版函数定义 `create or replace`；保留列/注册表 | 无 | 不 `drop` UID 列或注册表 |
| UID 分配/触发器异常 | 暂停新登录，恢复上一版函数；保留已分配 UID | 无 | 不重置 UID，不逆向删除 |
| OTP 完全不可用 | 保持 Basic Auth，先回退 CAPTCHA/Auth 配置；必要时回滚 RC5 | 无 | 不要关闭 Send Email Hook 绕过审计 |
| 数据库迁移失败 | 停止后续步骤，按事务/备份恢复点处理 | 以备份为准 | 不执行未经验证的逆向 SQL |

### 紧急总开关

- `ACCOUNT_ENABLED=false`：账户 API 返回不可用，网站仍受 Basic Auth 保护；游客/本机数据保留。
- `RESTRICTED_SITE_PASSWORD` 始终保留，不因认证故障解除访问保护。
- 应用回滚优先使用已验证 RC5/RC3/RC2 包；数据库迁移只前进，不回删。

## 七、预检自动化

新增只读工具：

```bash
node scripts/remote-preflight.mjs
# or
pnpm remote:preflight
```

它不会修改远程数据：

- 有 `SUPABASE_ACCESS_TOKEN` 时，只读检查 Auth 配置（CAPTCHA、密码长度、Site URL、当前密码策略）；
- 有 `SUPABASE_DB_URL` 时，只读检查 UID 列/注册表、RPC 签名、RLS 和函数权限；
- 无凭据时输出 SKIP 和需要人工完成的清单，不输出密钥。

可选环境文件（不要提交）：

```text
%USERPROFILE%\.food-passport\supabase.env
SUPABASE_ACCESS_TOKEN=...
SUPABASE_PROJECT_REF=ntlovpzuiurbhfnxgbql
SUPABASE_DB_URL=postgresql://...
REMOTE_STRICT=true
```

`REMOTE_STRICT=true` 时缺少必需配置或检查失败会返回非零退出码，适合在批准窗口执行。

## 八、审批点

以下操作仍需负责人明确批准，不在本轮自动执行：

- 远程 SQL 迁移/回填；
- Auth provider、CAPTCHA、Hook、密码策略、限流变更；
- Pages 环境变量变更；
- RC6 生产部署；
- 扩大受邀名单或解除访问保护。
