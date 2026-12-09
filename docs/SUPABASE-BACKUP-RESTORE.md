# Supabase 备份、恢复与迁移操作方案

日期：2026-12-09（日本时间）  
唯一允许项目：`food-passport-auth` / `ntlovpzuiurbhfnxgbql`  
当前生产：RC6.4 `50e8e19a-9b21-4966-b3d1-c4b86d4791ad`

本文件是远程数据库操作前的执行手册。**未获得负责人明确批准前，不连接正式数据库、不执行备份、不执行迁移。**

## 1. 范围

完整备份必须覆盖：

- `auth.users`：Auth 用户、邮箱、加密密码摘要、确认状态、app/user metadata；
- `fp_account`：`profiles`（昵称、快照、revision）、`uid_registry`、`invited_emails`、`attempts`；
- `supabase_migrations.schema_migrations`：迁移版本记录；
- 相关 schema、函数、触发器、RLS 策略和权限。

照片和精确位置只在本机，不在 Supabase。Auth 刷新令牌、会话和邮件内容不单独导出；它们由 Supabase 管理。

## 2. 凭据与文件

- 数据库连接串放在本机 `%USERPROFILE%\.food-passport\supabase.env` 的 `SUPABASE_DB_URL`，不进入 Git、日志或聊天。
- 优先使用 Supabase 直连或 Session pooler 连接串；Transaction pooler 不适合 `pg_dump`。
- `pg_dump` 客户端主版本应不低于数据库主版本；连接用户需要读取 `auth` 和 `fp_account` schema 的权限。
- 备份文件包含密码摘要和个人数据，必须：
  - 存放到加密磁盘或加密归档；
  - 记录 SHA-256、时间、项目引用和执行人；
  - 不放进仓库、不通过聊天或公开链接传输；
  - 恢复验收完成后按保留策略销毁临时副本。

## 3. 备份前只读预检

```powershell
$env:REMOTE_STRICT = "true"
node scripts/remote-preflight.mjs
```

检查：

- Auth 配置是否与当前生产一致；
- `fp_account.profiles.uid`、`uid_registry`、RPC 签名、RLS 和函数权限；
- 数据库连通性和数据库版本。

预检不得写入任何数据。

## 4. 真实备份

在批准的执行窗口运行：

```bash
pg_dump "$SUPABASE_DB_URL" \
  --format=custom \
  --verbose \
  --file=food-passport-$(date +%Y%m%d-%H%M%S).dump

pg_dump "$SUPABASE_DB_URL" \
  --schema-only \
  --file=food-passport-schema-$(date +%Y%m%d-%H%M%S).sql
```

Windows PowerShell 可使用对应输出路径。不要添加 `--schema` 限制；默认全库导出才能包含 `auth`、`fp_account` 和 `supabase_migrations`。

### 备份后立即校验

```bash
pg_restore --list food-passport-YYYYMMDD-HHMMSS.dump > dump-list.txt
```

确认列表包含：

```text
TABLE DATA auth users
TABLE DATA fp_account profiles
TABLE DATA fp_account uid_registry
TABLE DATA fp_account invited_emails
TABLE DATA fp_account attempts
TABLE DATA supabase_migrations schema_migrations
```

并记录：

```bash
sha256sum food-passport-YYYYMMDD-HHMMSS.dump
```

## 5. 隔离恢复

只在新建的免费隔离项目或本地 PostgreSQL 执行，不对正式项目做清理式恢复。

```bash
export RESTORE_DB_URL="postgresql://...隔离项目..."
pg_restore \
  --clean --if-exists \
  --no-owner --no-acl \
  --verbose \
  --dbname="$RESTORE_DB_URL" \
  food-passport-YYYYMMDD-HHMMSS.dump
```

注意：

- 隔离项目必须没有需要保留的数据；
- `--clean --if-exists` 只允许用于隔离项目；
- 如果目标项目已有 Supabase 自带 `auth` 表，先确认 `pg_restore` 不会破坏目标项目自身配置；必要时使用空白 PostgreSQL 并创建 `auth`/`anon`/`authenticated`/`service_role`/`supabase_auth_admin` 角色。
- 恢复完成后不要连接正式项目。

## 6. 恢复验收

在隔离库运行 `docs/sql/verify-restore.sql`，逐项核对：

| 检查 | 预期 |
| --- | --- |
| `auth.users` | 与备份前计数一致，抽样邮箱和创建时间一致 |
| `fp_account.profiles` | 行数、UID、昵称、snapshot、revision、updated_at 一致 |
| `fp_account.uid_registry` | 总数、已绑定/已退休数量一致 |
| `fp_account.invited_emails` | 受邀邮箱数量一致 |
| `fp_account.attempts` | 短期计数可恢复；不要求与备份后新增值一致 |
| `supabase_migrations.schema_migrations` | 迁移版本数和文件名一致 |
| RLS/函数/触发器 | `profiles`、`uid_registry`、`fp_account_read/write/nickname` 存在且权限正确 |

建议同时对比备份前记录的校验和：

```sql
select md5(string_agg(user_id::text || ':' || revision::text || ':' || coalesce(md5(snapshot::text), ''), ',' order by user_id))
from fp_account.profiles;
```

```sql
select md5(string_agg(id::text || ':' || email, ',' order by id)) from auth.users;
```

校验和只记录摘要，不输出邮箱或快照内容。

## 7. 迁移顺序

先备份，再按以下顺序执行；每一步都需要负责人批准：

1. `20261208002000_account_pilot.sql`：账户 schema 和基础 RPC（如已在正式库应用，不重复执行）。
2. `20261209001000_deny_direct_auth_email.sql`：Send Email Hook，拒绝绕过网关的直发邮件。
3. `20261209002000_invited_auth_users.sql`：受邀邮箱表和允许注册 Hook。
4. `20261209003000_invited_access_token.sql`：Custom Access Token Hook。
5. `20261209004000_public_uid.sql`：永久 UID 列、注册表、触发器和函数。
6. `20261209005000_account_rpc_allowlist.sql`：RPC 白名单和移除邀请后的即时拒绝。

执行方式二选一：

- Supabase Dashboard → SQL Editor，逐文件执行；
- `supabase db push --db-url "$SUPABASE_DB_URL"`（需 Supabase CLI、连接串和批准）。

不要用 `psql` 或脚本批量执行，除非该批次已单独批准。

## 8. 迁移后验证

每个迁移后、进入下一步前：

1. 现有受邀账户验证码登录；
2. 昵称读取；
3. 护照/印章/收藏/打卡同步；
4. 匿名访问仍为 401；
5. 未受邀邮箱仍被拒绝；
6. 账户删除流程仍要求新验证码；
7. 查看 Worker 日志是否有新的 `account_failure` 类别。

任何一项失败：停止后续迁移，保留现场，按上一节回滚。

## 9. 回滚与保留

- 数据库异常：使用最近一次已验证的备份恢复点，不在正式库执行逆向删除。
- Hook 异常：先在 Dashboard 停用对应 Hook，再恢复上一版函数定义。
- RPC/UID 异常：恢复上一版函数定义，保留 UID 列和注册表，不删除历史。
- 迁移记录：保留 `supabase_migrations.schema_migrations`，不要手工删除版本来“重跑”。
- 备份保留：至少保留最近一次已验证恢复点；包含个人数据的旧备份按负责人确定的期限销毁。

## 10. 本机演练的边界

`node scripts/backup-restore-drill.mjs` 已在 PGlite 中验证：

- `auth.users`、`fp_account.profiles`（含 UID、快照、revision）、`uid_registry`、`invited_emails`、`attempts`、`schema_migrations` 的逻辑导出与导入；
- 依赖顺序、触发器暂停、UID 保留、逐行一致。

该演练**不能替代**真实 `pg_dump`/`pg_restore`，也不验证 Supabase 自带 `auth` schema 的完整对象、扩展、角色和网络权限。真实恢复仍需数据库连接串和隔离项目。
