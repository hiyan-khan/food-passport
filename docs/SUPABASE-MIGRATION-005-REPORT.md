# Supabase 005 RPC 白名单迁移验收报告

日期：2026-12-09（日本时间）  
项目：`food-passport-auth` / `ntlovpzuiurbhfnxgbql`  
状态：**005 已执行并通过验收；003 未执行**。

## 1. 执行信息

```text
迁移文件: 20261209005000_account_rpc_allowlist.sql
SHA-256:  CA7F55BB8A84BA95A412249EF3747FB2F60BBDF95078DDC0A03FDC36660CDBE7
执行方式: 文件内 begin/commit；psql ON_ERROR_STOP=1
结果:     COMMIT；退出码 0
连接用户: postgres.ntlovpzuiurbhfnxgbql
连接主机: aws-1-ap-northeast-1.pooler.supabase.com
```

执行前备份：`20261209-215541`  
执行后备份：`20261209-215616`

## 2. RPC 权限验证

受邀账户（使用现有用户 UUID 和 authenticated 角色）：

- `fp_account_read()` 成功，返回 UID；
- `fp_account_nickname('Temp Verify')` 成功；
- `fp_account_write(16, snapshot)` 成功，revision 从 16 增加到 17；
- 上述写操作在事务内完成后回滚，未永久修改资料。

权限：

```text
authenticated.can_read              true
authenticated.can_write             true
authenticated.can_nickname          true
authenticated.can_call_is_invited   false
anon.can_read                       false
service_role.can_read               false
```

## 3. 邀请撤销与绕过测试

- 在同一事务内删除现有用户的邀请记录后，原有 JWT 调用 `fp_account_read()` 被拒绝：`account not invited`；
- 事务回滚，邀请记录恢复为 2 条，现有用户未被永久移除邀请；
- 未受邀随机 UUID 调用 `fp_account_read()` 被拒绝；
- `anon` 角色不能执行 `fp_account_read()`。

## 4. 数据完整性

```text
profiles                 1
profiles.uid 非空        1
distinct UID             1
uid_registry             1
auth.users               1
invited_emails           2
```

- 迁移前后 nickname、revision、snapshot 摘要和 UID 一致；
- 护照、印章、收藏、打卡及同步快照未被改写；
- 未修改现有 Auth Hook、未启用密码/Turnstile、未重新部署 RC6.4。

## 5. 限制

- 未实际发送邮件 OTP；受邀账户的读写和昵称修改已通过现有用户 UUID 的 authenticated 会话验证。最终验证码登录仍需负责人在手机完成一次。
- 003 Custom Access Token Hook 尚未应用或启用。

## 6. 下一步

申请执行 **003 `20261209003000_invited_access_token.sql`**，并在 Supabase Dashboard 将 Custom Access Token Hook 指向 `public.fp_account_require_invited_token`。该步骤包含 Auth Hook 配置变更，需单独批准。
