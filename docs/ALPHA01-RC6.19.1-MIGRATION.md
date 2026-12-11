# RC6.19.1 生产迁移记录

日期：2026-12-11/12（UTC/JST）。状态：**迁移已执行，部署已完成**。

## 1. 备份

目录：`C:\Users\Administrator\.food-passport\backups\rc6.19.1-pre-20261211-164919`

| 文件 | SHA-256 |
|---|---|
| `fp_account-schema-data.sql` | `B2405D37AEEDA070F86F8EA0DD8459EA725AD02C5C7C7272C1AC9B60BABD8779` |
| `auth-users-schema-data.sql` | `75EFC4D4AA418A7380762B9A02C8AF66082B825A257B90E9673F92573F8269CE` |
| `public-functions-before.sql` | `2A45DC5B517E84E659D2F0196FEDC8577EB72D6BEA37036DF9E6855253B59BE2` |
| `function-fp_account_write-before.sql` | `773DF4963F1C814455D296F338E7136D5C412F9E0E8502D1A1768E14427D853D` |
| `function-fp_account_write-after.sql` | `8D0D26E2F8115051B3B504A51F311F44D9FD440CDC313D042A597EC224FC59F3` |
| `baseline.json` | `43CA3A79BA91F9EA36C1BF291F9D5B4B8D3B10C0BDDDF7B64F6003EE02E0DB60` |

备份未上传公共仓库。

## 2. 迁移前基线

- auth.users：2
- profiles：2
- uid_registry：7
- invited_emails：3
- sessions：3；未撤销 refresh tokens：3

两个账户：

| 邮箱 | 昵称 | UID | revision | snapshot | last_sign_in |
|---|---|---|---|---|---|
| shulunfu@gmail.com | hiyan | 1796157129 | 0 | null | 2026-12-10T20:21:02Z |
| shulunfu@163.com | hiyan | 4865484397 | 0 | null | 2026-12-11T08:47:35Z |

## 3. 迁移

执行：

```sql
supabase/migrations/20261212010000_first_write_tombstones.sql
```

结果：`BEGIN / CREATE FUNCTION / REVOKE / GRANT / COMMIT` 成功。

函数差异（before → after）仅：

- 首次写入（旧 snapshot 为 null）允许 `visitTombstones`；
- 旧 snapshot 已存在时，允许匹配旧 visits 或旧墓碑；
- 其他逻辑（awards、placements、reprint、revision）完全不变；
- 文件/格式差异不影响语义。

## 4. 权限

迁移后：

| 项目 | 值 |
|---|---|
| owner | `postgres` |
| security definer | true |
| search_path | `""` |
| ACL | `postgres=X/postgres, authenticated=X/postgres` |
| authenticated EXECUTE | true |
| anon EXECUTE | false |
| service_role EXECUTE | false |

Auth Hook、UID、昵称、密码、账户 RPC 权限未修改。

## 5. 迁移后数据

- users 2、profiles 2、invites 3，数量不变。
- 163 账户 UID `4865484397`、昵称 `hiyan`、密码与 last_sign_in 不变。
- 迁移本身未写入 snapshot。

## 6. 回滚兼容性（重要）

迁移后，163 账户的旧客户端在 16:50:33Z 完成首次同步：

- revision `0 → 1`；
- snapshot 已写入；
- `visitTombstones` 共 **7** 个；
- visits 0、favorites 0、awards 1、placements 1、volumes 1。

这证明原根因确实是 guest 墓碑：数据库修复后，旧客户端立即同步成功。

**回滚风险**：如果现在恢复旧的 `fp_account_write`，该账户后续写入会因 7 个历史墓碑再次失败（本地测试已复现）。

因此：

- **应用回滚到 RC6.19 时，必须保留新的数据库函数**；新函数向后兼容旧客户端。
- 不要直接执行 `docs/sql/rollback-rc6.19.1.sql`，除非同时过滤/清除客户端墓碑（本轮不采用）。
- 不得恢复旧数据库快照，避免丢失新同步数据。

## 7. 部署

- Deployment：`bdd985f7-c9d3-461c-9e49-b855242847c9`
- Build：`4b39cd71a999bf9e9ae8`
- Manifest：`2026-12-12-alpha-0.1-rc6.19.1`
- 固定地址：`https://bdd985f7.food-passport-dyk.pages.dev/`
- 正式域名：`https://foodpassport.net/`
- 回滚基线保留：RC6.19 `8a76575b`、RC6.18 `72df4112`、RC6.17 `c88b977a`、RC6.16 `6e8f1c4f`。
