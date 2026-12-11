# RC6.20 注册与撤销并发安全

状态：本地真实 PostgreSQL 双连接测试完成；**未修改生产 Auth Hook**。

## 1. 事务边界结论

- `public.fp_account_allow_invited_user(jsonb)` 是 Supabase “Before User Created”数据库 Hook，由 Auth 服务在创建用户时调用。
- `public.fp_account_require_invited_token(jsonb)` 是 Custom Access Token Hook，在签发/刷新 JWT 时调用。
- 撤销 RPC 与注册 Hook 属于两个独立事务。即使 Hook 与用户插入在同一事务内，撤销事务仍可能在 Hook 读取邀请之后、用户插入提交之前删除邀请（MVCC 快照）。
- 本环境没有 Supabase Management API/GoTrue 日志凭据，无法实证 Hook 的事务边界；测试按最坏情况构造。

## 2. 实测（embedded PostgreSQL，双连接）

测试文件：`tests/invite-concurrency.test.mjs`

流程：

1. 注册连接 `BEGIN`，调用 `fp_account_allow_invited_user`，返回允许。
2. 在用户插入尚未提交时，撤销连接调用 `fp_account_invite_revoke`，返回 `revoked`。
3. 注册连接插入 `auth.users` 并 `COMMIT`。
4. 结果：用户存在、邀请不存在。
5. 调用 `fp_account_require_invited_token`：返回 403 “restricted to invited email addresses”（账户已创建但暂时无法取得 JWT）。
6. 调用 `fp_account_invite_reconcile()`：恢复邀请，写 `restore` 审计。
7. 再次调用令牌 Hook：返回原 event，允许签发。
8. 之后撤销该邮箱：返回 `registered`，拒绝。

其他验证：

| 场景 | 结果 |
|---|---|
| 已注册后撤销 | `registered`，邀请保留 |
| 正常撤销（无账户） | 删除成功；reconcile 不恢复 |
| 账户删除后重新邀请 | Hook 通过，可重新注册 |
| 撤销时未发送邮件 | 立即标记 `cancelled`，不再发送 |
| 再次邀请 | 新 `dedupe_key`，可重新发信 |
| 补偿是否误恢复 | 仅当存在 Auth 用户且邀请不存在时恢复 |

## 3. 补偿机制

- 撤销后 Worker 延迟约 1.5 秒调用 reconcile（`waitUntil`）。
- 管理列表请求也触发 reconcile。
- **调度器每 5 分钟 drain 时也会先 reconcile**，因此即使没有管理员打开后台，窗口也会在 ≤5 分钟内修复。
- 审计记录 `restore`，后台可见。

残余风险：极端情况下新账户在 reconcile 前可能短暂无法签发 JWT（秒级到 5 分钟）。

## 4. 彻底方案（需单独批准）

在注册 Hook 与撤销 RPC 中对同一邮箱加事务级 advisory lock：

```sql
-- fp_account_allow_invited_user 内，读取邀请前
perform pg_advisory_xact_lock(hashtextextended(v_email, 0));

-- fp_account_invite_revoke 内，检查 auth.users 前
perform pg_advisory_xact_lock(hashtextextended(v_email, 0));
```

效果：同一邮箱的注册与撤销串行化；撤销能看到已提交的注册用户，避免“先删后建”窗口。

风险：

- 每个邮箱一把锁，正常注册/撤销是短事务；冲突概率低。
- Hook 超时或异常会阻塞该邮箱的注册；需在测试环境验证 Supabase Auth 超时设置。
- `hashtextextended` 为 64 位哈希，碰撞概率极低。
- 修改的是生产 Auth Hook，必须单独评审、备份原函数定义并准备回滚 SQL。

未执行；本轮不修改生产 Hook。

## 5. 回滚方案（Hook 方案获批后）

1. 备份原 `fp_account_allow_invited_user` 定义。
2. 应用新定义。
3. 回滚时 `create or replace` 回原定义；advisory lock 随事务结束自动释放，无残留。
4. 撤销 RPC 的锁可保留或随迁移回滚。

## 6. 建议

- 在开放大规模招募前批准 Hook advisory lock，消除窗口。
- 未批准前：保持 reconcile；监控 `restore` 审计与 `account_failure` 日志。
- 不对已注册账户执行撤销；管理后台已禁用该操作。
