# RC6.20 邀请管理迁移、并发与回滚方案

状态：**未执行生产迁移**。仅提交迁移草案与本地测试。

## 1. 文件

| 文件 | 用途 |
|---|---|
| `supabase/migrations/20261215000000_invite_management.sql` | 新增表、函数、列 |
| `docs/sql/verify-invite-management.sql` | 只读核对 |
| `docs/sql/rollback-invite-management.sql` | 回滚新增对象 |
| `scripts/invite-allowlist-export.mjs` | 回滚到 RC6.19 前导出当前邀请名单 |

## 2. 迁移内容

### 2.1 表结构

- `fp_account.invited_emails` 仅追加列：
  - `invited_by`、`source`、`note`。
- 新增 `fp_account.invite_audit`：邀请、撤销、恢复、重发、导出审计。
- 新增 `fp_account.invite_outbox`：持久化邮件任务；`dedupe_key` 唯一；状态含 `cancelled`；尝试上限 10；`sending` 超 10 分钟回收；积压 1000 拒绝新任务。
- 新增 `fp_account.invite_requests`：幂等请求状态与响应缓存。

### 2.2 RPC（全部 `security definer`，仅 `service_role` 可执行）

| 函数 | 用途 |
|---|---|
| `fp_account_invite_check(text)` | 发码前权威判断 |
| `fp_account_take_budget(text, int, int, int)` | 批量/邮件预算 |
| `fp_account_invite_add(text[], text, text)` | 校验、去重、写入、审计 |
| `fp_account_invite_revoke(text, text)` | 仅撤销未注册邀请 |
| `fp_account_invite_reconcile()` | 并发注册补偿 |
| `fp_account_invite_list(...)` / `fp_account_invite_stats()` | 列表与概览 |
| `fp_account_invite_audit_list(...)` | 审计 |
| `fp_account_invite_outbox_*` | 入队、抢占、完成、状态、统计 |
| `fp_account_invite_request_*` | 幂等请求 |
| `fp_account_invite_audit_write(...)` | 批量操作审计 |

现有两个 Auth Hook、`fp_account_read/write/nickname`、`uid_registry`、`profiles` 均未修改。

## 3. 影响分析

- 对 `auth.users`：只读查询（注册时间、已注册判断），不写入。
- 对账户数据：无改动，不触碰昵称、快照、UID、同步 revision。
- 对发码路径：每次 OTP/注册前多一次主键查询；失败即拒绝，不自动开放。
- 对已有会话：不新增数据库查询，避免扩大旧账户登录故障范围。
- 对新表：RLS 开启，`public/anon/authenticated/service_role` 均无表权限。
- 对函数：仅 `service_role` 有 execute；`anon/authenticated` 无法调用。

## 4. 注册与撤销并发

详细测试与 Hook 方案见 `ALPHA01-RC6.20-CONCURRENCY.md`。

### 4.1 事实与边界

- 现有 `public.fp_account_allow_invited_user(jsonb)` 是 Supabase “Before User Created”数据库 Hook，由 Auth 服务在创建用户时调用。
- 撤销 RPC 与注册 Hook 属于两个独立事务；即使 Hook 与用户插入在同一事务内，撤销事务仍可能在 Hook 读取邀请之后、用户插入提交之前删除邀请（MVCC 快照）。
- 因此**不能**仅凭撤销 RPC 内部的 `auth.users` 检查宣布没有竞争条件。
- 本环境没有 Supabase Management API 凭据，无法读取 GoTrue 事务日志来实证 Hook 的事务边界；该结论按最坏情况设计。

### 4.2 本轮采用的补偿方案（未改 Hook）

1. 撤销前检查 `auth.users`；已注册返回 `registered`，不删除。
2. 删除邀请并写审计。
3. Worker 在撤销后延迟约 1.5 秒调用 `fp_account_invite_reconcile()`；所有管理列表请求也会触发一次。
4. 若在撤销窗口内出现该邮箱的 Auth 用户，reconcile 自动恢复邀请并写 `restore` 审计，避免新账户被令牌 Hook 锁死。
5. 管理后台对已注册账户禁用撤销按钮。

### 4.3 残余风险

- 极端情况下，新账户在 reconcile 运行前可能短暂无法签发令牌（秒级到下一次管理请求）。
- 要彻底消除窗口，需要在注册 Hook 中加入按邮箱的 advisory lock，并让撤销 RPC 获取同一锁。该修改属于 Hook 变更，**需单独批准**，本轮未实施。

建议的后续 Hook 方案（未执行）：

```sql
-- 在 fp_account_allow_invited_user 内、读取邀请前：
perform pg_advisory_xact_lock(hashtextextended(v_email, 0));
-- 在 fp_account_invite_revoke 内、检查 auth.users 前：
perform pg_advisory_xact_lock(hashtextextended(v_email, 0));
```

这样注册与撤销按邮箱串行化，撤销 RPC 能看到已提交的注册用户。

## 5. 应用步骤（待批准）

1. 评审本迁移与回滚 SQL。
2. 备份：`pg_dump` 覆盖 `fp_account` 与 `auth.users`，记录 SHA-256 与时间。
3. 在本地 PGlite/embedded-postgres 跑正向迁移 + 回滚 + 再次迁移。
4. 生产执行迁移文件（自带 `begin/commit`）。
5. 运行 `docs/sql/verify-invite-management.sql`。
6. 单独批准后部署 RC6.20 代码。
7. 观察 `invite_outbox` 与账户状态接口。

迁移本身不改变现有行为；在代码部署前，新增对象保持惰性。

## 6. 回滚到 RC6.19

RC6.19 使用 `ACCOUNT_PILOT_EMAILS`，而 RC6.20 期间新增的邀请只存在数据库。**不能只重新部署旧构建。**

步骤：

1. 暂停新增邀请。
2. 读取当前权威名单：

```bash
SUPABASE_DB_URL="postgresql://…" node scripts/invite-allowlist-export.mjs
```

3. 将输出完整写入 Pages Production `ACCOUNT_PILOT_EMAILS`（保留所有已注册用户）。
4. 核对 `auth.users` 中每个邮箱都在导出结果内。
5. 重新部署 RC6.19 构建包。
6. 验证：已注册账户登录、UID、昵称、会话；未受邀邮箱仍被拒绝。
7. 可选：执行 `docs/sql/rollback-invite-management.sql`（新对象惰性，可保留）。
8. 停用 Cron Worker，移除 `INVITE_SCHEDULER_TOKEN`；未发送任务保留在 outbox。

注意：

- 撤销是硬删除；导出结果不会包含已撤销邮箱，回滚不会让它们重新获得资格。
- 若数据库不可用，禁止盲目回滚；使用最近一次已核对导出或保持 RC6.20。
- 回滚后不要继续使用旧的 `ACCOUNT_PILOT_EMAILS` 值，必须以最新导出为准。

## 7. 验证 SQL

```sql
select 'invites' as check_name, count(*)::text as value from fp_account.invited_emails
union all
select 'auth_users_without_invite', count(*)::text
  from auth.users u
  where not exists (select 1 from fp_account.invited_emails i where i.email = lower(btrim(u.email)))
union all
select 'outbox_queued', count(*)::text from fp_account.invite_outbox where status = 'queued';
```

要求：

- `auth_users_without_invite = 0`。
- 现有三个邮箱仍在。
- profiles/auth.users 数量不变（迁移前后一致）。
- UID 仍为 10 位。

## 8. 本地测试结果

`tests/invite-management-db.test.mjs`（PGlite）：

- 迁移应用、列与查找函数。
- 新增/去重/无效分类/审计。
- 撤销未注册、拒绝已注册、并发注册补偿恢复。
- outbox 唯一键、抢占互斥、状态更新、统计。
- 幂等请求 `new → in_progress → done`。
- 批量预算超额拒绝。
- 函数权限仅 `service_role`。
- 回滚后邀请行保留、新增对象移除。

全部通过（9/9）。另有真实 PostgreSQL 双连接并发测试 1 项通过，见 `ALPHA01-RC6.20-CONCURRENCY.md`。
