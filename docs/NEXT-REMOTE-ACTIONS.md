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

**已完成（2026-12-09）**：Cache Rules entrypoint `e12d455e24fa4186afc45cdbe6eb38c3`，仅对 `/offline-worker.js` 和 `/version.json` 设置 `cache:false` + `browser_ttl:respect_origin`。实测 `max-age=14400` 已消失，两个路径均为 `no-cache`/`no-store` + `cf-cache-status: DYNAMIC`。详见 [CLOUDFLARE-CACHE-RULE.md](./CLOUDFLARE-CACHE-RULE.md)。

- **回滚**：删除该 entrypoint 或对应 rule。
- **其他资源**：未修改缓存策略。

## 3. Supabase 真实数据库备份

**已完成（2026-12-09）**：使用 EnterpriseDB 官方 PostgreSQL 17.12 便携客户端，ZIP SHA-256 与官方校验一致，二进制 Authenticode 有效。备份位于本机 EFS 加密目录，隔离恢复指纹（Auth 用户、密码摘要、业务数据、权限、Auth 迁移历史）全部一致。详见 [SUPABASE-BACKUP-2026-12-09.md](./SUPABASE-BACKUP-2026-12-09.md)。

- **注意**：源库没有 `supabase_migrations` schema；已备份 `auth.schema_migrations` 85 条。
- **下一步**：迁移方案见 [SUPABASE-MIGRATION-PLAN.md](./SUPABASE-MIGRATION-PLAN.md)，尚未执行。

## 4. 隔离恢复验收

**已完成（2026-12-09）**：在本地独立 PostgreSQL 17.12 实例恢复 Auth 用户、业务数据和权限；Auth 用户/密码摘要、profiles、邀请邮箱、限流记录、`auth.schema_migrations` 85 条、RLS/策略/外键/RPC 权限指纹全部一致。源库无 `supabase_migrations` schema。详见 [SUPABASE-BACKUP-2026-12-09.md](./SUPABASE-BACKUP-2026-12-09.md)。

- **限制**：未运行 GoTrue 登录；密码哈希已验证可恢复，真实 Auth 登录需在隔离 Supabase 项目另行验证。

## 5. UID 数据库迁移

**待批准**。完整步骤和验收 SQL 见 [SUPABASE-MIGRATION-PLAN.md](./SUPABASE-MIGRATION-PLAN.md)。

- **前置**：备份和隔离恢复已通过；当前 `profiles` 1 行，`uid`/`uid_registry` 不存在。
- **入口**：Supabase Dashboard → SQL Editor，或经批准使用 `psql --single-transaction`。
- **迁移**：`supabase/migrations/20261209004000_public_uid.sql`。
- **验收**：`profiles.uid` 无空值、`uid_registry` 绑定一致、RLS/函数权限正确、验证码登录和同步正常。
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
