# Supabase 迁移方案（RC6.4 备份后）

日期：2026-12-09（日本时间）  
项目：`food-passport-auth` / `ntlovpzuiurbhfnxgbql`  
前置：真实备份与隔离恢复已通过，见 [SUPABASE-BACKUP-2026-12-09.md](./SUPABASE-BACKUP-2026-12-09.md)。

**当前进度：004 UID 与 005 RPC 白名单已于 2026-12-09 执行并验收，见 [SUPABASE-MIGRATION-004-REPORT.md](./SUPABASE-MIGRATION-004-REPORT.md) 与 [SUPABASE-MIGRATION-005-REPORT.md](./SUPABASE-MIGRATION-005-REPORT.md)。003 尚未执行。**

## 0. 当前远程状态

| 项目 | 状态 |
| --- | --- |
| `20261209001000_deny_direct_auth_email.sql` | 函数已存在；Send Email Hook 需在 Dashboard 复核 |
| `20261209002000_invited_auth_users.sql` | 函数和 `invited_emails` 已存在，2 条邀请 |
| `20261209003000_invited_access_token.sql` | **未应用**；Custom Access Token Hook 未配置 |
| `20261209004000_public_uid.sql` | **未应用**；`profiles.uid`、`uid_registry`、UID 函数缺失 |
| `20261209005000_account_rpc_allowlist.sql` | **未应用**；RPC 未做邀请二次校验 |
| `supabase_migrations` schema | 不存在 |
| `auth.schema_migrations` | 85 条，已备份 |

现有 `profiles` 1 行、`invited_emails` 2 行、`auth.users` 1 行。迁移前会再次备份。

## 1. 执行原则

- 一次只执行一个迁移；每步完成后复验验证码登录和数据同步，再进入下一步。
- 迁移文件本身包含 `begin; ... commit;`，失败时事务回滚。
- 不使用 `--clean`，不删除现有列、用户、UID 或业务数据。
- 每步前记录当前函数定义和行数；不把待审核数量当作上线数量。
- 不启用密码、Turnstile 或 CAPTCHA；不改 Pages 变量。
- 不修改现有正常的 Send Email Hook / Before User Created Hook；先只读核对。

## 2. 步骤 1：UID 迁移（004）

文件：`supabase/migrations/20261209004000_public_uid.sql`

### 前置检查

```sql
select count(*) from fp_account.profiles;
select column_name from information_schema.columns
 where table_schema='fp_account' and table_name='profiles' and column_name='uid';
select to_regclass('fp_account.uid_registry');
```

预期：

- `profiles` 1 行；
- `uid` 列和 `uid_registry` 均不存在；
- 备份 `20261209-211940` 已完成。

### 应用

在 Supabase Dashboard → SQL Editor 执行整个文件；或经批准使用：

```bash
psql "$SUPABASE_DB_URL" --single-transaction --variable ON_ERROR_STOP=1 \
  -f supabase/migrations/20261209004000_public_uid.sql
```

### 验收

```sql
select count(*) from fp_account.profiles where uid is null; -- 0
select count(*) from fp_account.uid_registry where user_id is not null; -- 1
select count(*) from fp_account.uid_registry where user_id is null; -- 0
select p.uid, r.user_id from fp_account.profiles p
  left join fp_account.uid_registry r on r.uid=p.uid
 where r.user_id is distinct from p.user_id; -- 0
select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname in
 ('fp_account_new_uid','fp_account_assign_uid','fp_account_protect_uid','fp_account_retire_uid');
```

业务验收：

- 既有受邀账户验证码登录；
- 昵称读取；
- 护照/印章/收藏/打卡同步；
- 匿名 401；
- 非受邀邮箱仍拒绝。

### 回滚

- 迁移失败：文件内事务自动回滚。
- 已提交但需回退：恢复备份中的上一版 `fp_account_read` 等函数；保留 `uid` 列和注册表，不删除 UID。只有在负责人明确批准时才使用备份恢复点。

## 3. 步骤 2：RPC 白名单（005）

文件：`supabase/migrations/20261209005000_account_rpc_allowlist.sql`

### 前置检查

- `fp_account.uid_registry` 已存在；
- `invited_emails` 至少包含当前测试账户；
- 004 验收通过。

### 应用

Dashboard SQL Editor 或：

```bash
psql "$SUPABASE_DB_URL" --single-transaction --variable ON_ERROR_STOP=1 \
  -f supabase/migrations/20261209005000_account_rpc_allowlist.sql
```

### 验收

```sql
select public.fp_account_is_invited();
select has_function_privilege('authenticated','public.fp_account_is_invited()','execute');
```

使用受邀账户 JWT 调用 `fp_account_read`、`fp_account_nickname`、`fp_account_write`：

- 受邀账户成功；
- 从邀请名单移除后同一 JWT 失败（在隔离/测试账户执行，不在生产移除真实邀请）；
- 匿名调用失败。

### 回滚

恢复 004 版本的 `fp_account_read`、`fp_account_nickname`、`fp_account_write` 函数定义；保留 UID 数据。

## 4. 步骤 3：Custom Access Token Hook（003）

文件：`supabase/migrations/20261209003000_invited_access_token.sql`

### 应用

1. 通过 SQL Editor/psql 执行文件；
2. Supabase Dashboard → Authentication → Hooks → Custom Access Token；
3. 选择 `public.fp_account_require_invited_token`；
4. 保存并启用。

### 验收

- 受邀用户 OTP 登录、刷新令牌正常；
- 未受邀用户新令牌签发失败；
- 匿名方式被拒绝；
- 现有没有 Hook 的邮件流程不受影响。

### 回滚

在 Dashboard 停用 Hook，恢复上一版函数。

## 5. 现有 Hook 复核（不重装）

- Send Email Hook：确认仍为 `public.fp_account_deny_direct_auth_email`；
- Before User Created Hook：确认仍为 `public.fp_account_allow_invited_user`；
- 不重复安装，不修改正常工作的配置；
- 记录 Dashboard 当前配置和修改前后状态。

## 6. 后续，不在本批执行

- Turnstile / CAPTCHA；
- 密码策略、原生密码注册/登录；
- 密码上线前的并发/重放/部分写入验证；
- 真实账户安全验收。

## 7. 批准请求

请先只批准 **步骤 1（004 UID）**。执行前我会再做一次只读检查和临时备份；执行后提交验收结果，再申请 005。
