# RC6 最终远程操作清单

日期：2026-12-09（日本时间）  
状态：**RC6.5 已部署为受限生产 `cb80fb6c-8aaf-418b-89e8-6de254153729`；RC6.4 `50e8e19a`、RC6.3 `69051053` 为回滚基线；RC6.2 `b48c88e5` 为更深回滚基线；远程数据库/Auth 变更尚未执行**。  
下一步负责人操作入口见 [NEXT-REMOTE-ACTIONS.md](./NEXT-REMOTE-ACTIONS.md)；本文件保留完整迁移、安全验收和回滚细节。
唯一 Supabase 项目：`food-passport-auth` / `ntlovpzuiurbhfnxgbql`  
唯一 Pages 项目：`food-passport` / `foodpassport.net`  
RC6.3 候选：`food-passport-alpha01-rc6.3-40f5a7e.zip`，SHA-256 `D8B119B27D1384003CC6F00784BE71DE51BE7F1D64CF1DDB45658E79F09E1465`，源码 `40f5a7e`，构建 `536c2c72f46b128e9df9`。RC6.2 `b48c88e5` 为当前生产与回滚基线。

## A. 可由现有工具自动执行的步骤

这些步骤只需要已授权的本机凭据，不需要负责人逐项操作：

1. **只读预检**
   ```bash
   REMOTE_STRICT=true pnpm remote:preflight
   ```
   检查 Auth 配置、UID 列/注册表、RPC 签名、RLS、函数权限。
2. **构建包校验**
   ```bash
   node scripts/deploy-cloudflare.mjs verify rc6.3
   ```
3. **Cloudflare 当前生产与部署元数据核对**
   ```bash
   node scripts/deploy-cloudflare.mjs auth-check
   node scripts/deploy-cloudflare.mjs list
   ```
4. **RC6.3 生产部署（批准后）**
   ```bash
   node scripts/deploy-cloudflare.mjs deploy rc6.3 --yes
   ```
   工具会再次校验 ZIP、文件清单、`_worker.js`、固定地址和正式域名匿名 401。
5. **部署后版本一致性**
   ```bash
   pnpm release:check-version
   ```
   对比正式域名、项目别名、固定地址的 `version.json`、Worker 构建号和缓存头。
6. **回滚应用**
   ```bash
   node scripts/deploy-cloudflare.mjs rollback rc6.2 --yes
   node scripts/deploy-cloudflare.mjs rollback rc6.1 --yes
   ```

## B. 需要负责人亲自处理或授权

Supabase Dashboard / Auth 配置、数据库迁移和密钥输入目前没有本机自动化凭据，必须由负责人执行或提供受限凭据：

1. 轮换聊天中暴露的 Cloudflare Token，并撤销旧 Token。
2. **已完成**：Cache Rules 仅对 `/offline-worker.js` 和 `/version.json` 设置 `cache:false` + `browser_ttl:respect_origin`；实测 `max-age=14400` 已消失，两个路径为 `no-cache`/`no-store` + `cf-cache-status: DYNAMIC`。详见 [CLOUDFLARE-CACHE-RULE.md](./CLOUDFLARE-CACHE-RULE.md)。
3. **已完成（2026-12-09）**：备份 Supabase 数据库，记录恢复点（使用 EnterpriseDB PostgreSQL 17.12 便携客户端；不覆盖平台管理的 `auth`/`storage` 结构）：
   ```bash
   supabase db dump --remote="$SUPABASE_DB_URL" -f roles.sql --role-only
   supabase db dump --remote="$SUPABASE_DB_URL" -f schema.sql -s public,fp_account
   supabase db dump --remote="$SUPABASE_DB_URL" -f data.sql --use-copy --data-only -s public,fp_account
   supabase db dump --remote="$SUPABASE_DB_URL" -f history_schema.sql -s supabase_migrations
   supabase db dump --remote="$SUPABASE_DB_URL" -f history_data.sql --use-copy --data-only -s supabase_migrations
   ```
   自有 schema 和数据必须备份；`auth.users` 单独只读校验或加密导出，不恢复到平台 `auth` schema。照片只在本机。
   恢复演练只在隔离项目进行，按官方顺序用 `psql --single-transaction --variable ON_ERROR_STOP=1` 恢复 `schema.sql`、`data.sql` 和迁移历史；不要整库 `pg_restore --clean`。
   不要在正式项目直接验证恢复，除非负责人批准并记录维护窗口。完整命令见 [SUPABASE-BACKUP-RESTORE.md](./SUPABASE-BACKUP-RESTORE.md)。
   真实备份与隔离恢复已完成：Auth 用户/密码摘要、业务数据、权限和 `auth.schema_migrations` 85 条指纹一致；源库无 `supabase_migrations` schema。详见 [SUPABASE-BACKUP-2026-12-09.md](./SUPABASE-BACKUP-2026-12-09.md)。
4. 在 SQL Editor 或受控 CLI 按顺序应用：
   - `20261209001000_deny_direct_auth_email.sql`（若未应用）
   - `20261209002000_invited_auth_users.sql`（若未应用，先写入受邀邮箱）
   - `20261209004000_public_uid.sql`
   - `20261209005000_account_rpc_allowlist.sql`
   - `20261209003000_invited_access_token.sql`
5. 在 Dashboard 启用：
   - Custom Access Token Hook：`public.fp_account_require_invited_token`
   - Before User Created：`public.fp_account_allow_invited_user`
   - Send Email：`public.fp_account_deny_direct_auth_email`
6. 配置 Supabase Auth：
   - Email provider、Confirm Email
   - 密码最少 12 字符
   - Secure password change / 修改密码需当前密码
   - CAPTCHA：Cloudflare Turnstile
   - Site URL：`https://foodpassport.net`
   - 限流：`/token`、sign-up/sign-in、OTP、邮件
7. 创建 Turnstile widget，取得 Site Key 与 Secret。
8. 在 Pages Production Variables 添加：
   - `TURNSTILE_ENABLED=true`
   - `TURNSTILE_SITE_KEY=<公开值>`
   - `TURNSTILE_SECRET_KEY=<Secret>`
   - `ACCOUNT_PASSWORD_ENABLED=true`
9. 批准下一个候选（RC6.2 或后续）生产部署；不解除 `RESTRICTED_SITE_PASSWORD`。
10. 用真实受邀账户和 iPhone 完成验收。

### 自动化与最小权限

- `supabase db push --db-url "$SUPABASE_DB_URL"` 可应用仓库迁移；需要只读项目引用、数据库连接串及负责人批准，执行前先备份。
- Supabase Management API `GET/PATCH /v1/projects/{ref}/config/auth` 可读取/修改部分 Auth 配置，需要 `SUPABASE_ACCESS_TOKEN`；Hook 是否可由 API 完整配置以实际响应为准，不能确认的部分保留 Dashboard 一次性操作。
- Cloudflare Pages 环境变量和 Turnstile 可通过账户 API 配置，但需要 Pages:Edit、Turnstile:Edit；当前 Token 已有 Cache Rules:Read/Write，尚缺 Turnstile 权限。
- 最小权限建议：Cloudflare Pages:Edit + Account:Read + Zone Cache Rules:Edit + Turnstile:Edit；Supabase Access Token（Auth config 只读/更新）和数据库连接串；两者均不入库、不写入日志。

## C. 分步验收门

每一步之后都必须复验现有邮箱验证码登录和账户数据；失败则停在该步，不进入下一步。

### 步骤 1：UID 迁移

**已完成（2026-12-09）**：`20261209004000_public_uid.sql` 已事务执行；`profiles.uid` 无空值、`uid_registry` 1 条绑定、UID 格式/唯一性/不可变性/权限通过。详见 [SUPABASE-MIGRATION-004-REPORT.md](./SUPABASE-MIGRATION-004-REPORT.md)。

- 执行前备份 `20261209-213708`；执行后备份 `20261209-213832`。
- 未发送真实邮件 OTP；需负责人在手机完成一次验证码登录确认。

### 步骤 2：RPC 白名单

**已完成（2026-12-09）**：005 已事务执行；受邀 read/write/nickname 通过，移除邀请后的旧 JWT、未受邀 UUID 和匿名调用均被拒绝；现有 UID、快照、护照和邀请名单完整。详见 [SUPABASE-MIGRATION-005-REPORT.md](./SUPABASE-MIGRATION-005-REPORT.md)。

### 步骤 3：Custom Access Token Hook

- 应用并启用 `20261209003000_invited_access_token.sql`。
- 复验：受邀 OTP 登录、refresh、旧账户登录正常；非受邀用户无法取得 JWT。
- 检查现有 OTP 发信和 `/verify` 未受影响。

### 步骤 4：Turnstile / Supabase CAPTCHA

- 先在 Supabase 开启 CAPTCHA，保持 Pages Turnstile 关闭，复验 OTP 发信和登录。
- 再开启 Pages `TURNSTILE_ENABLED`，复验 OTP、注册、重置发信；密码登录 token 路径。
- 若 OTP 失败，先关闭 Supabase CAPTCHA，不关闭 Basic Auth，不删除账户数据。

### 步骤 5：密码 UI 与下一个候选部署

- 部署 RC6.2 或后续候选，设置 `ACCOUNT_PASSWORD_ENABLED=true`。
- 复验：新注册完整流程、旧账户验证码登录/设置密码、密码登录、重置、UID、双账户隔离、游客合并。
- 若异常：`ACCOUNT_PASSWORD_ENABLED=false` 并重新部署，或回滚 RC6.1。

### 步骤 6：真机与更新

- 正式域名、项目别名、固定地址均运行 `release:check-version`，确认同一构建号。
- iPhone Safari + 主屏幕 PWA：旧版→下一个候选、版本提示、离线、Basic Auth、数据保留。
- 不做清除全部网站数据；必要时只重新认证。

## D. 安全回滚

| 故障 | 动作 |
| --- | --- |
| RC6.3 页面/缓存 | `rollback rc6.2 --yes`；必要时再回滚 `rc6.1` |
| 密码功能 | `ACCOUNT_PASSWORD_ENABLED=false` 并重新部署 |
| Turnstile 配置 | 先关 Supabase CAPTCHA，再关 Pages `TURNSTILE_ENABLED` |
| Hook/RPC/UID 函数 | 恢复上一版函数定义，保留列与注册表 |
| 数据库异常 | 使用备份恢复点，不执行逆向删除 |
| 更新再次卡住 | 检查 `version.json`/worker 200、`X-Food-Passport-Build`、`release:check-version`；不回退到 RC3 作为长期状态 |

## E. 集中审批清单

以下操作一次批准后仍按顺序执行；任何一步失败先停止并保留现场。

| 操作 | 需要的批准/凭据 | 说明 |
| --- | --- | --- |
| 部署 RC6.3 | 负责人批准 `40f5a7e` / `D8B119B2…` | 仅 Pages 部署；密码/Turnstile 仍关闭 |
| Supabase 数据库备份 | 已完成 | EFS 加密备份 `20261209-211940`；工具 SHA-256 与官方校验一致 |
| 隔离恢复演练 | 已完成 | 本地独立 PostgreSQL 恢复；Auth/业务/权限/迁移历史指纹一致 |
| 应用迁移 | 负责人逐条批准 + 数据库连接串 | `002` 邀请、`004` UID、`005` RPC 白名单；`001/003` Hook |
| Auth CAPTCHA/密码策略/限流 | Supabase Access Token 或 Dashboard | 记录修改前后值 |
| Pages 密码/Turnstile 变量 | Pages:Edit、Turnstile:Edit | 先配置测试 Site/Secret，再切换 |
| Zone Cache Rules | Zone Cache Rules:Edit | 已完成：仅 bypass `/offline-worker.js` 和 `/version.json`，`max-age=14400` 已消失 |
| Cloudflare Token 轮换 | 账户管理员 | 撤销旧 Token，更新本机安全文件 |
| 真实账户/iPhone 验收 | 受邀账户和真实设备 | 登录、同步、删除、PWA 更新 |

## F. 当前状态

- RC6.2 已部署：`b48c88e5-cfa4-4f15-843d-acd6f58f9f50`；固定地址 `https://b48c88e5.food-passport-dyk.pages.dev/`；线上构建 `89c984a4`。
- RC6.3 已部署：`69051053-a870-4fb6-8e81-ea8ebfc9a15d`；固定地址 `https://69051053.food-passport-dyk.pages.dev/`；构建 `536c2c72f46b128e9df9`。
- 未执行任何远程 SQL；
- 未修改 Supabase Auth/Hook/CAPTCHA/密码策略；
- 未启用密码/Turnstile Pages 变量；
- 未验证真实 iPhone/真实账户；
- 未轮换 Cloudflare Token。

GitHub 已推送源码、迁移文件、截图和报告；RC6.1 ZIP 已上传到 GitHub Release `rc6.1-7047298`。

