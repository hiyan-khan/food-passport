# Supabase 备份、恢复与迁移操作方案

日期：2026-12-09（日本时间）  
唯一允许项目：`food-passport-auth` / `ntlovpzuiurbhfnxgbql`  
当前生产：RC6.4 `50e8e19a-9b21-4966-b3d1-c4b86d4791ad`

本文件按 Supabase 官方迁移指南复核。**未获得负责人明确批准前，不连接正式数据库、不执行备份、不执行迁移。** 保持 Free 套餐，不使用付费物理备份、PITR、Restore to a new project 或泄漏密码保护。

## 1. 官方流程与边界

Supabase 官方迁移指南使用：

```bash
supabase db dump --remote="[CONNECTION_STRING]" -f roles.sql --role-only
supabase db dump --remote="[CONNECTION_STRING]" -f schema.sql
supabase db dump --remote="[CONNECTION_STRING]" -f data.sql --use-copy --data-only
```

`supabase db dump` 在容器内运行 `pg_dump`，会排除 Supabase 管理的 `auth`、`storage`、`realtime`、扩展 schema 等内部结构，并过滤平台保留角色。**不要直接用完整 `pg_dump` 导出整个数据库再 `pg_restore --clean` 到 Supabase 项目**，否则会尝试覆盖平台管理结构并产生 owner/permission 错误。

官方恢复顺序：

```bash
psql \
  --single-transaction \
  --variable ON_ERROR_STOP=1 \
  --file roles.sql \
  --file schema.sql \
  --command 'SET session_replication_role = replica' \
  --file data.sql \
  --dbname "$RESTORE_DB_URL"
```

本项目只恢复自己的 schema 和数据；平台管理的 `auth`/`storage`/`realtime` 结构由目标项目提供，不覆盖、不删除、不重建。

## 2. 本项目备份范围

必须备份：

- `public`：账户 RPC、Hook 函数、权限；
- `fp_account`：`profiles`、`uid_registry`、`invited_emails`、`attempts`；
- `supabase_migrations.schema_migrations`：迁移历史；
- 自定义扩展（如有）；
- 角色和权限清单（用于核对，不盲目恢复平台角色）；
- Auth 用户数据：单独导出/校验，不恢复到平台 `auth` schema。

照片和精确位置只在本机，不在 Supabase。

## 3. 凭据和工具

- `SUPABASE_DB_URL` 放在 `%USERPROFILE%\.food-passport\supabase.env`，不进入 Git、日志或聊天。
- 使用直连或 Session pooler；不要使用 Transaction pooler。
- 需要 Supabase CLI 和 Docker Desktop（官方 `db dump` 在容器中运行 `pg_dump`）；本机当前未安装时，先完成本地工具安装，不接触正式库。
- 备份文件包含个人数据和密码摘要，必须加密保存并限制访问。

## 4. 备份前只读预检

```powershell
$env:REMOTE_STRICT = "true"
node scripts/remote-preflight.mjs
```

并记录：

```sql
select count(*) from auth.users;
select md5(string_agg(id::text || ':' || email, ',' order by id)) from auth.users;
select count(*) from fp_account.profiles;
select md5(string_agg(user_id::text || ':' || revision::text || ':' || coalesce(md5(snapshot::text), ''), ',' order by user_id)) from fp_account.profiles;
select count(*) from fp_account.uid_registry;
select count(*) from supabase_migrations.schema_migrations;
select version, name from supabase_migrations.schema_migrations order by version;
select * from pg_extension;
```

这些查询只读，不在聊天输出邮箱或快照内容。

## 5. 官方 CLI 备份

```bash
supabase db dump --remote="$SUPABASE_DB_URL" -f roles.sql --role-only
supabase db dump --remote="$SUPABASE_DB_URL" -f schema.sql -s public,fp_account
supabase db dump --remote="$SUPABASE_DB_URL" -f data.sql --use-copy --data-only -s public,fp_account
```

迁移历史单独导出：

```bash
supabase db dump --remote="$SUPABASE_DB_URL" -f history_schema.sql -s supabase_migrations
supabase db dump --remote="$SUPABASE_DB_URL" -f history_data.sql --use-copy --data-only -s supabase_migrations
```

说明：

- 不导出 `auth`、`storage`、`realtime` 等平台管理 schema 到恢复流程；
- 如需对 Auth 用户做独立校验，另存只读查询结果或加密的 Auth 数据导出，**不得把 `auth` schema 恢复到目标平台项目**；
- `roles.sql` 只用于核对；目标项目已有平台角色，盲目恢复可能产生 `supabase_admin`/`cli_login_postgres` 权限错误；
- 官方提示：恢复前撤销目标 schema 的默认公开权限，避免新对象被默认授予 `anon`/`authenticated`：

```sql
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema fp_account revoke all on tables from anon, authenticated;
alter default privileges in schema fp_account revoke all on functions from anon, authenticated;
alter default privileges in schema fp_account revoke all on sequences from anon, authenticated;
```

## 6. 隔离恢复

只在新建的免费隔离项目或本地 PostgreSQL 执行。

```bash
## 1) 目标项目先启用本项目使用的扩展（如有）
## 2) 检查/精简 roles.sql，跳过平台保留角色的 OWNER/GRANT
## 3) 恢复自有 schema 和数据
psql \
  --single-transaction \
  --variable ON_ERROR_STOP=1 \
  --file schema.sql \
  --command 'SET session_replication_role = replica' \
  --file data.sql \
  --dbname "$RESTORE_DB_URL"

## 4) 恢复迁移历史
psql \
  --single-transaction \
  --variable ON_ERROR_STOP=1 \
  --file history_schema.sql \
  --file history_data.sql \
  --dbname "$RESTORE_DB_URL"
```

不要对正式项目执行 `--clean`、`DROP SCHEMA auth`、`DROP SCHEMA storage` 或整库 `pg_restore`。如果目标项目不是空白项目，停止并重新创建隔离项目。

## 7. 独立验证

### 业务数据与迁移历史

在隔离库运行 `docs/sql/verify-restore.sql`，核对：

- `fp_account.profiles` 行数、UID、snapshot、revision、updated_at；
- `fp_account.uid_registry` 绑定/退休数量；
- `fp_account.invited_emails`；
- `supabase_migrations.schema_migrations` 版本和文件名；
- RLS、函数、触发器和权限。

### Auth 用户数据

Auth 用户不随平台项目恢复流程覆盖。单独验证：

1. 备份前在源库记录 `auth.users` 数量、邮箱摘要和抽样用户 ID；
2. 使用只读查询或加密的 Auth 数据导出核对同一组用户；
3. 不在目标平台项目恢复 `auth` schema；
4. 如需完整 Auth 迁移，使用 Supabase 官方支持的 Auth 管理/项目克隆流程，另行批准；
5. 验证结果只记录数量、摘要和时间，不输出邮箱、密码摘要或 Token。

### 权限

- `authenticated` 不能读取 `fp_account.uid_registry`；
- `authenticated` 不能执行 UID 生成/分配函数；
- `anon`、`authenticated` 不能执行平台 Hook 函数；
- `fp_account` schema 不通过 Data API 暴露；
- 恢复后重新执行 `scripts/remote-preflight.mjs` 只读检查。

## 8. 迁移顺序

先备份和隔离恢复验收，再按顺序执行；每一步都需要负责人批准：

1. `20261209001000_deny_direct_auth_email.sql`（Send Email Hook）
2. `20261209002000_invited_auth_users.sql`（受邀邮箱表和允许注册 Hook）
3. `20261209004000_public_uid.sql`（永久 UID）
4. `20261209005000_account_rpc_allowlist.sql`（RPC 白名单）
5. `20261209003000_invited_access_token.sql`（Custom Access Token Hook，密码启用前完成）

应用方式：Supabase Dashboard SQL Editor 或 `supabase db push --db-url "$SUPABASE_DB_URL"`。不要批量执行未经批准的文件。

每个迁移后复验：

- 现有受邀账户验证码登录；
- 昵称和同步；
- 匿名 401；
- 非受邀邮箱拒绝；
- 删除流程仍需新验证码；
- 日志无新异常类别。

## 9. 回滚与保留

- 数据库异常：使用最近一次已验证恢复点；不在正式库执行逆向删除。
- Hook 异常：先在 Dashboard 停用 Hook，再恢复上一版函数。
- RPC/UID 异常：恢复上一版函数，保留 UID 列和注册表。
- 迁移历史：保留 `schema_migrations`，不要手工删除版本“重跑”。
- 备份保留：至少保留最近一次已验证恢复点；含个人数据的旧备份按负责人确定的期限加密销毁。

## 10. 本机演练的边界

`node scripts/backup-restore-drill.mjs` 已在 PGlite 中验证：

- `auth.users`、`fp_account.profiles`（含 UID、快照、revision）、`uid_registry`、`invited_emails`、`attempts`、`schema_migrations` 的逻辑导出与导入；
- 依赖顺序、触发器暂停、UID 保留、逐行一致。

该演练不能替代真实 Supabase CLI `db dump` / `psql` 恢复，也不验证平台管理 schema、扩展、角色、Docker/CLI 或网络权限。真实恢复仍需数据库连接串、Supabase CLI、Docker 和隔离项目。

## 11. 2026-12-09 实际执行

由于本机没有 Docker/WSL，经负责人批准使用 EnterpriseDB 官方 PostgreSQL 17.12 便携客户端执行等价备份：

- ZIP SHA-256 与官方 `.sha256` 一致；
- `pg_dump`/`psql` 等 Authenticode 签名有效；
- 使用 `pg_dump --schema=public --schema=fp_account`，不导出平台 `auth`/`storage`/`realtime`；
- Auth 仅单独导出 `auth.users`、`auth.identities`、`auth.schema_migrations`；
- 源库不存在 `supabase_migrations` schema/table；
- 隔离本地 PostgreSQL 恢复后，Auth 用户、密码摘要、业务数据、权限和迁移历史指纹一致。

详细记录见 [SUPABASE-BACKUP-2026-12-09.md](./SUPABASE-BACKUP-2026-12-09.md)。
