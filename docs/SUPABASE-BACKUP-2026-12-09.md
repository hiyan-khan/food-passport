# Supabase 真实备份与隔离恢复记录

日期：2026-12-09（日本时间）  
项目：`food-passport-auth` / `ntlovpzuiurbhfnxgbql`  
状态：**备份完成，隔离恢复验收通过；未执行生产迁移或 Auth 配置变更**。

## 1. 工具来源与完整性

官方注册表不可用，采用 EnterpriseDB 官方二进制包：

```text
URL:      https://get.enterprisedb.com/postgresql/postgresql-17.12-1-windows-x64-binaries.zip
SHA-256:  a2cd8a774389347b70be7748ac4a37ef43cb6ee539c5fc3e85ae264b15e4a04c
校验文件: https://get.enterprisedb.com/postgresql/postgresql-17.12-1-windows-x64-binaries.zip.sha256
```

实际 ZIP SHA-256 与官方校验文件一致。`pg_dump.exe`、`pg_restore.exe`、`psql.exe`、`postgres.exe`、`initdb.exe`、`pg_ctl.exe` 的 Authenticode 签名均为 **Valid**，签名者为 **EnterpriseDB Corporation**。

工具目录：`%USERPROFILE%\.food-passport\tools\pgsql`  
未安装 Docker 或 WSL。

## 2. 备份位置与加密

```text
备份目录: C:\Users\Administrator\.food-passport\backups\20261209-211940
加密:     Windows EFS，AES-256；仅当前 Windows 用户可解密
```

注意：当前 EFS 未创建恢复证书；若 Windows 用户配置丢失，备份可能无法解密。后续应创建 EFS 恢复证书，或制作加密归档副本。

## 3. 备份内容

| 文件 | 内容 |
| --- | --- |
| `schema-public-fp_account.sql` | `public` + `fp_account` 结构，无平台 schema |
| `schema-with-grants.sql` | 同上，含权限语句 |
| `grants-public-fp_account.sql` | 仅 GRANT/REVOKE |
| `data-public-fp_account.sql` | `fp_account` 业务数据 |
| `auth-users-schema.sql` | `auth.users`、`auth.identities`、`auth.schema_migrations` 结构 |
| `auth-users-data.sql` | 上述 Auth 表数据 |
| `source-fingerprints.txt` / `source-fingerprints-utc.txt` | 源库计数与摘要 |
| `source-permissions.txt` | 源库权限检查 |
| `restore-verification.txt` | 隔离恢复结论 |
| `sha256.txt` | 全部备份文件 SHA-256 |

未包含：

- `storage` 对象文件；
- `storage`、`realtime`、`extensions` 等平台 schema；
- 会话、刷新令牌、OTP；
- `supabase_migrations`：源库不存在该 schema/table；
- `auth.schema_migrations` 已单独备份，共 85 条。

## 4. 源库指纹

```text
auth.users                    1
auth.identities               1
fp_account.profiles           1
fp_account.invited_emails     2
fp_account.attempts          14
auth.schema_migrations       85
supabase_migrations          不存在
```

Auth 密码摘要和业务快照摘要已记录在备份目录，不输出原始密码哈希或邮箱。

## 5. 隔离恢复

使用同一 PostgreSQL 17.12 在独立临时数据目录启动本地实例，创建独立数据库 `restore_drill`，未连接正式库写入。

恢复顺序：

1. 创建平台所需角色和 `auth.uid()` 兼容函数；
2. 恢复 `auth-users-schema.sql`；
3. 恢复 `auth-users-data.sql`；
4. 重建 `public` schema；
5. 恢复 `schema-public-fp_account.sql`；
6. 恢复 `data-public-fp_account.sql`；
7. 应用 `grants-public-fp_account.sql`。

## 6. 验收结果

```text
PASS isolated restore
source and restored fingerprints match
auth.users=1, auth.identities=1, password hash digest match
fp_account.profiles=1, invited_emails=2, attempts=14
auth.schema_migrations=85
supabase_migrations schema absent in source and restored
app permissions match source
profiles.fk=1
profiles.rls=t
own_profile.policy=1
public.functions=4
auth.identities.link=1
auth.users.email_nonempty=1
auth.users.password_nonempty=1
profiles.snapshot_nonempty=1
```

- Auth 用户、身份记录、密码摘要、业务快照、限流记录和 Auth 迁移历史逐项一致；
- RLS、策略、外键和 RPC 函数存在；
- `authenticated` 不能直接读取 `fp_account.profiles`，RPC 执行权限与源库一致；
- 未执行 GoTrue 登录测试；密码哈希可恢复，但真实登录需在隔离 Supabase Auth 环境另行验证。

临时本地实例已停止并删除，正式库未写入。

## 7. 结论

真实备份和隔离恢复验收通过。可以提交迁移方案，但**尚未批准或执行任何生产迁移**。
