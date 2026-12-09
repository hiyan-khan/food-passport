# Supabase 004 UID 迁移验收报告

日期：2026-12-09（日本时间）  
项目：`food-passport-auth` / `ntlovpzuiurbhfnxgbql`  
状态：**004 已执行并通过验收；005 和 003 未执行**。

## 1. 执行信息

```text
迁移文件:   20261209004000_public_uid.sql
SHA-256:    5F7196F4633276F406123FEAA57D25BC2634D9CF1D77A3D7B184398446B9266F
执行方式:   psql --single-transaction 语义；文件内 begin/commit
ON_ERROR_STOP=1
结果:       COMMIT；退出码 0
连接用户:   postgres.ntlovpzuiurbhfnxgbql
连接主机:   aws-1-ap-northeast-1.pooler.supabase.com
```

执行前备份：`20261209-213708`  
执行后备份：`20261209-213832`  
EFS 证书备份：`%USERPROFILE%\.food-passport\cert-backup-20261209`

## 2. UID 验收

```text
profiles                          1
profiles.uid 空值                 0
UID 格式异常                      0
uid_registry 总数                 1
uid_registry 已绑定               1
uid_registry 已退休               0
profiles/registry 孤儿            0
UID 重复 profile                  0
UID 函数                          4
profiles RLS                      true
uid_registry RLS                  true
```

## 3. 安全验证

- `uid_immutable` 触发器拒绝对 `profiles.uid` 的直接更新；测试事务回滚，实际改动 0 行。
- `authenticated`：
  - 不能 select/insert `fp_account.uid_registry`；
  - 不能 update/insert `fp_account.profiles`；
  - 不能执行 `fp_account_new_uid()` / `fp_account_assign_uid()`；
  - 只能通过受控 RPC `fp_account_read` / `fp_account_write` 访问。
- 两个并发 authenticated 读取返回同一 UID，该用户 registry 行数仍为 1。
- `security-uid.test.mjs` 4/4 通过；真实 PostgreSQL 并发 UID/退休 UID 测试 1/1 通过。
- 未删除生产用户；删除后不重复分配由本地真实 PostgreSQL 测试覆盖。

## 4. 数据保留

```text
auth.users                1
fp_account.invited_emails 2
fp_account.attempts      14
profiles.revision        16
```

- 迁移前后 profile `snapshot`、昵称、revision 深度一致；
- Auth 密码摘要前后一致；
- 护照、印章、收藏、打卡和同步快照未被改写；
- 邀请名单未变。

## 5. 尚未完成

- 未发送真实邮件验证码；现有 Auth 用户、函数、邀请和快照未变，RPC 读取/同步已通过。最终验证码登录需负责人在手机完成一次。
- 005 RPC 白名单未执行。
- 003 Custom Access Token Hook 未执行。
- 未修改现有 Auth Hook、未启用密码/Turnstile、未重新部署 RC6.4。

## 6. 下一步

申请执行 **005 `20261209005000_account_rpc_allowlist.sql`**。执行前会再做一次只读检查，并在需要时创建迁移前备份。
