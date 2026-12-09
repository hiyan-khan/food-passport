# 下一步远程操作：负责人需要提供什么

日期：2026-12-09（日本时间）  
当前生产：RC6.4 `50e8e19a-9b21-4966-b3d1-c4b86d4791ad`（构建 `b17ccac0d57791264f29`）。  
本地开发与测试已批准；以下远程配置和下一版生产部署仍需逐项批准。保持免费架构和现有访问保护。

**当前进度**：新 Cloudflare Token 已创建，但负责人暂时在手机上，无法访问本机安全输入页；本机输入服务已停止，旧 Token 保留。回到电脑后从第 1 步继续。

## 1. Cloudflare Token 轮换

- **需要提供**：新的受限 API Token 和 Account ID；旧 Token 撤销。
- **权限（当前阶段）**：Account Settings:Read、Cloudflare Pages:Read/Write、Zone:Read、Cache Rules:Read/Write；仅限 `foodpassport.net` 和 Pages 项目 `food-passport`。Turnstile 权限到第 9 步再添加。
- **获取入口**：Cloudflare Dashboard → My Profile → API Tokens → Create Custom Token；在同一页撤销旧 Token。
- **存入方式**：运行 `pnpm cloudflare:token`，或写入 `%USERPROFILE%\.food-passport\cloudflare.env`，不要粘贴到聊天或提交 Git。
- **验证**：`node scripts/deploy-cloudflare.mjs auth-check`。
- **回滚**：保留旧 Token 直到新 Token 验证通过，再撤销旧 Token。

## 2. Cloudflare 缓存规则

- **需要提供**：Zone Cache Rules:Edit 权限，或负责人在 Dashboard 直接配置。
- **入口**：Cloudflare Dashboard → `foodpassport.net` → Caching → Cache Rules → Create rule。
- **规则**：请求路径等于 `/offline-worker.js` 时 Bypass cache；`/version.json` 保持 no-store。
- **原因**：正式域名当前仍返回 `Cache-Control: max-age=14400`，固定地址为 `no-cache`。
- **验证**：`node scripts/release-version-check.mjs`，并确认 `CF-Cache-Status: BYPASS` 或不再出现 4 小时缓存。
- **回滚**：禁用该 Cache Rule，恢复原行为。

## 3. Supabase 真实数据库备份

- **需要提供**：项目 `food-passport-auth` / `ntlovpzuiurbhfnxgbql` 的数据库连接串（直连或 Session pooler），以及执行窗口。
- **获取入口**：Supabase Dashboard → Project Settings → Database → Connection string → URI；或 Supabase CLI 已登录的 `supabase link`。
- **工具**：Supabase CLI + Docker Desktop（官方 `db dump` 在容器内运行 `pg_dump`），保持 Free 套餐。
- **执行**：
  ```bash
  supabase db dump --remote="$SUPABASE_DB_URL" -f roles.sql --role-only
  supabase db dump --remote="$SUPABASE_DB_URL" -f schema.sql -s public,fp_account
  supabase db dump --remote="$SUPABASE_DB_URL" -f data.sql --use-copy --data-only -s public,fp_account
  supabase db dump --remote="$SUPABASE_DB_URL" -f history_schema.sql -s supabase_migrations
  supabase db dump --remote="$SUPABASE_DB_URL" -f history_data.sql --use-copy --data-only -s supabase_migrations
  ```
- **边界**：不导出/覆盖平台管理的 `auth`、`storage`、`realtime` 结构；Auth 用户数据单独只读校验或加密导出，不恢复到平台 `auth` schema。
- **记录**：备份时间、项目引用、文件 SHA-256；文件不入库、不提交 Git。
- **本地预演**：`pnpm backup:drill` 已通过，但只覆盖逻辑导出/导入，不能替代真实 `supabase db dump` / `psql`。

## 4. 隔离恢复验收

- **需要提供**：一个隔离 Supabase 项目或本地 PostgreSQL 的 `RESTORE_DB_URL`；不要在正式项目执行清理式恢复。
- **入口**：新建免费隔离项目 `food-passport-restore-drill`，完成后删除。
- **执行**：按官方顺序用 `psql --single-transaction --variable ON_ERROR_STOP=1` 恢复 `schema.sql`、`data.sql`、迁移历史；不使用整库 `pg_restore --clean`。
- **验收**：`fp_account.profiles` 快照与 revision、UID 注册表、邀请邮箱、迁移记录、RLS/权限逐项一致；Auth 用户用源库只读摘要独立核对。
- **回滚**：隔离项目直接销毁，不影响正式库。

完整命令见 [SUPABASE-BACKUP-RESTORE.md](./SUPABASE-BACKUP-RESTORE.md)。

## 5. UID 数据库迁移

- **需要提供**：负责人批准和数据库连接串；先完成第 3 步备份。
- **入口**：Supabase Dashboard → SQL Editor，或 `supabase db push --db-url "$SUPABASE_DB_URL"`。
- **迁移**：`supabase/migrations/20261209004000_public_uid.sql`。
- **验收**：`fp_account.profiles.uid`、`fp_account.uid_registry`、RLS、删除保留 UID、显式 UID 被拒绝。
- **回滚**：恢复上一版函数定义；保留 UID 列和注册表，不逆向删除。

## 6. RPC 白名单

- **前置**：`fp_account.invited_emails` 已写入受邀邮箱。
- **迁移**：`supabase/migrations/20261209005000_account_rpc_allowlist.sql`。
- **入口**：SQL Editor 或 `supabase db push`。
- **验收**：受邀 JWT 可读写；移除邀请后同一 JWT 被拒绝；匿名调用被拒绝。
- **回滚**：恢复上一版 `fp_account_read/write/nickname` 函数定义。

## 7. Custom Access Token Hook

- **迁移**：`supabase/migrations/20261209003000_invited_access_token.sql`。
- **入口**：Supabase Dashboard → Authentication → Hooks → Custom Access Token → 选择 `public.fp_account_require_invited_token`。
- **验收**：未受邀用户签发令牌失败；受邀用户 OTP/密码/刷新正常；匿名方式被拒绝。
- **回滚**：在 Hooks 页面停用并恢复上一版函数。

## 8. Send Email Hook

- **迁移**：`supabase/migrations/20261209001000_deny_direct_auth_email.sql`。
- **入口**：Supabase Dashboard → Authentication → Hooks → Send Email Hook → 选择 `public.fp_account_deny_direct_auth_email`。
- **说明**：账户验证码由 Pages 网关通过 admin/generate_link 生成，不经过该邮件发送 Hook；该 Hook 用于拒绝绕过网关的直发邮件。
- **验收**：直接调用 `/auth/v1/otp` 不发送邮件；网关邀请码流程正常。

## 9. Turnstile

- **需要提供**：Turnstile Site Key 和 Secret；Secret 只放 Supabase 服务端。
- **入口**：Cloudflare Dashboard → Turnstile → Add Site（`foodpassport.net`）→ Managed widget。
- **Supabase**：Authentication → Settings/Attack Protection → Enable CAPTCHA → Provider Turnstile → 填入 Secret。
- **Pages**：设置 `TURNSTILE_ENABLED=true`、`TURNSTILE_SITE_KEY=...`；不要把 Secret 写入 Pages。
- **验收**：注册、登录、重置密码均需通过 Turnstile；失败时返回可读错误；关闭开关可回滚。

## 10. 原生密码注册及登录

- **需要提供**：明确批准启用密码功能。
- **Supabase**：Authentication → Providers → Email → 启用密码登录；设置最小密码长度 12 和登录限流。保持 Free 套餐，不启用 Pro 的泄漏密码保护。
- **Pages**：`ACCOUNT_PASSWORD_ENABLED=true`；同时保留邀请名单和 Custom Access Token Hook。
- **顺序**：先 Hook/RPC 白名单，再 CAPTCHA，最后密码；避免未受保护的注册入口。
- **验收**：邀请用户注册、密码登录、忘记密码、重置、刷新令牌、退出、删除；非邀请邮箱被拒绝。
- **回滚**：`ACCOUNT_PASSWORD_ENABLED=false` 并重新部署；Supabase 恢复 Provider 设置。

## 11. 下一版生产部署

- **需要提供**：负责人对新构建包的明确批准。
- **执行**：`node scripts/deploy-cloudflare.mjs deploy <release> --yes`。
- **回滚**：`node scripts/deploy-cloudflare.mjs rollback rc6.3 --yes`。
- **说明**：远程配置和下一版部署分开批准；RC6.3 继续作为当前生产基线，不因本地开发自动替换。
