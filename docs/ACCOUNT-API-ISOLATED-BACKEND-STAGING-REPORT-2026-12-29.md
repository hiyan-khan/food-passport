# 隔离账户后端阶段验收报告（旧 dev 迁移演练与加性迁移完成）

日期：2026-12-29  
分支：`development/unified-account-api`（独立开发分支，未合并 `main`、未部署生产）  
授权依据：负责人审阅 `84e31d3` 审计/加密备份/隔离恢复报告，原则接受验收结果，批准方案 A 并进入隔离账户后端配置阶段（旧 dev 迁移演练与加性迁移执行）。  
目标项目：**仅** `food-passport-dev` / ref `cvamoknezejnuqloxpat`（旧 dev，Free）；未触碰生产或任何其他 Supabase 项目。  
当前状态：**旧 dev 已应用全部 16 个加性账户迁移并通过数据完整性/对象/权限核对；本地恢复库预演、安全行为与回滚验证通过；所有 `ACCOUNT_*` 开关仍为 false、未开放 Access 例外、未配置 Auth Hooks/Google Provider、未插入测试邀请、未进行真实账户联调；等待负责人批准下一阶段。**

---

## 1. 本地恢复库预演（先于任何远端写入）

加密备份目录：`C:\Users\Administrator\.food-passport\backups\dev-cvamoknezejnuqloxpat-20261228-172537\`（EFS + DPAPI 加密保留）。

从该加密备份解密并恢复本地临时 PostgreSQL 17.12 实例（平台专有扩展 `supabase_vault` 本地不可用，采用 `public` / `fp_internal` / `supabase_migrations` / `auth` scope 恢复；详见第 4 节），在**本地临时库**完成全部预演：

| 预演项 | 结果 |
| --- | --- |
| 迁移文件 | `supabase/migrations/` 全部 **16** 个文件，按文件名升序；13 个自带 `begin;...commit;`，3 个无显式事务（`20261209003000`、`20261220001000`、`20261220002000`）由执行器显式包在单事务中 |
| 历史迁移冲突 | `supabase_migrations.schema_migrations` 9 行历史记录；与 16 个现行迁移的版本号冲突 **0**；历史存在同名的旧 `20261208144617 account_pilot`（另有 `20261208144929 rollback_misrouted_account_pilot`）与现行 `20261208002000_account_pilot.sql` **版本不同**，且旧 schema/对象已不存在，无对象冲突 |
| 原有 31 张表 | 迁移前后逐表行数 + 全行 MD5 指纹 **完全一致**（public 21 + fp_internal 10） |
| 新账户对象 | `fp_account` schema 创建；7 表（`attempts`、`invite_audit`、`invite_outbox`、`invite_requests`、`invited_emails`、`profiles`、`uid_registry`）全部 RLS 启用；`public.fp_alpha_review_requests` 存在且 RLS 启用；public 账户/Alpha 函数共 **34** 个；策略 **2** 个（`fp_account.profiles.own_profile`、`public.fp_alpha_review_requests.fp_alpha_review_service_only`） |
| 权限/RLS 静态核对 | `permissionsAllExpected=true`：`anon`/`authenticated` 无 `fp_account` schema USAGE、无 `fp_account` 表 SELECT、无 `public.fp_alpha_review_requests` SELECT；`service_role` 有 `fp_alpha_review_requests` SELECT；`anon` 对账户/Alpha 函数 EXECUTE 全部 false；`authenticated` 仅可执行 `fp_account_read()`、`fp_account_nickname(text)`、`fp_account_write(bigint,jsonb)`；`anon`/`authenticated`/`service_role` 无 Hook 函数 EXECUTE，`supabase_auth_admin` 有 |
| 行为测试（本地合成用户，16 项全部通过） | 认证用户读/昵称写入/快照写入/UID（10 位数字）读取；认证用户直读 `fp_account.profiles` 被拒；anon 直读 profiles、`fp_alpha_review_requests`、执行 `fp_account_take_limit` 均被拒；`service_role` 限流预算 2 次后第 3 次拒绝；Send Email Hook 拒绝直接 Auth 邮件；Before User Created Hook 允许已邀邮箱/拒绝未邀；Custom Access Token Hook 允许已邀/拒绝未邀；`service_role` Alpha review 提交/审核状态流转成功 |
| 回滚能力 | 迁移按事务执行（单文件失败可原子回滚）；预演后重新从**同一加密备份**恢复全新本地实例并核对：`fp_account` 不存在、表数恢复为 31、31 表指纹与迁移前完全一致 → **回滚基线恢复验证通过** |
| 预演报告 | 加密备份目录内 `migration_rehearsal_report.json`（`status: LOCAL_REHEARSAL_PASSED`，不提交仓库；仅本地加密保存） |

预演通过后才执行远端旧 dev 迁移；未在旧 dev 上运行任何预演写入或合成数据。

---

## 2. 旧 dev 加性迁移执行与迁移后核对

通过本机 DPAPI 凭据连接旧 dev（`aws-0-ap-northeast-1.pooler.supabase.com:5432`，`postgres.cvamoknezejnuqloxpat`，数据库 `postgres`，服务端 PostgreSQL 17.12）；连接前核对：旧 dev 当前数据指纹与本地预演基线完全一致、`fp_account` 不存在、31 表、历史版本冲突 0；否则中止（实际全部通过）。

| 项目 | 结果 |
| --- | --- |
| 应用迁移 | **16 / 16 全部 PASS**（逐文件执行，错误即停止；耗时 0.2–0.9s/文件） |
| 原有 31 表数据完整性 | 迁移前后逐表行数 + 全行 MD5 指纹 **完全一致**；旧目录数据（156 restaurants、166 restaurant_countries、54 restaurant_cuisines、156 internal reviews、`tokyo-2026-12-07-content-r2` 发布包等）保持原样 |
| 迁移后表总数 | **39** = 原 public 21 + fp_internal 10 + 新 `fp_account` 7 表 + 新 `public.fp_alpha_review_requests` 1 表 |
| 新账户对象 | `fp_account` 7 表全部存在且 RLS 启用；`public.fp_alpha_review_requests` 存在且 RLS 启用；public 账户/Alpha 函数 **34** 个；策略 **2** 个 |
| 数据初始状态 | 7 张 `fp_account` 表与 `fp_alpha_review_requests` 均 0 行（无测试账号/邀请/资料） |
| Auth 与旧私人数据 | `auth.users/identities/sessions/refresh_tokens` 均 0；旧私人表 `fp_profiles/fp_visits/fp_favorites` 等仍 0 |
| 安全权限核对 | 与预演一致：`permissionsAllExpected=true`；`anon` 可执行账户/Alpha 函数数 0；`authenticated` 仅 3 个 RPC 可执行（`fp_account_read`、`fp_account_nickname`、`fp_account_write`）；`uid_registry` 对 authenticated 不可读；Hook 函数仅 `supabase_auth_admin` 可执行 |
| 公开只读边界验证 | 旧 dev 公开 REST（使用既有旧 dev publishable key，只读 GET）：`fp_restaurants` 200（旧目录仍可读）、`fp_catalog_heads` 200；`anon` 访问 `fp_alpha_review_requests` 返回 **401 `42501` permission denied**；`anon` 调 `fp_account_read` / `fp_account_take_limit` 返回 **401 permission denied** |
| 历史迁移记录 | `supabase_migrations.schema_migrations` 仍为历史 9 行（手工 SQL 文件应用不写该表；历史行 `20261208144617 account_pilot` / `20261208144929 rollback_misrouted_account_pilot` 保留作审计）；与 16 个现行文件版本号无冲突 |
| 执行报告 | 加密备份目录内 `migration_apply_report.json`（`status: REMOTE_MIGRATIONS_APPLIED_VERIFIED`） |

未执行/未修改：未在旧 dev 创建测试用户/邀请/资料/快照；未启用 Auth Hooks 或 Google Provider；未修改 Cloudflare/Resend/Google/Supabase 配置；未触碰生产。

---

## 3. 加密备份与完整恢复限制记录

- 加密备份继续保留：`dev-full.dump.dpapi`（DPAPI CurrentUser + EFS；明文 SHA-256 `79424b9a0764ff959c813a44a55d6fd8d8c6d94a57dd69b320a5976080e058cd`，密文大小 801,574 字节，SHA-256 `554e6ac4d450de739a654e67d31875ea53593edd4b996fab41f863d92ba2bb23`），连同 `metadata.json`、`toc.txt`、`audit_*.txt`、`restore_report.json`、新增 `migration_rehearsal_report.json`、`migration_apply_report.json` 均已纳入 EFS 加密目录。
- **完整恢复受 `supabase_vault` 扩展限制的补充记录**：全库 `pg_restore` 到本地 PostgreSQL 17.12 会在 `CREATE EXTENSION supabase_vault WITH SCHEMA vault` 停止，因为该扩展是 Supabase 平台专有扩展、未随本机 PostgreSQL 17.12 发行版提供；这不是备份/项目数据损坏。完整 custom dump 仍包含全部 schema（666 TOC entries），可用于 Supabase 平台环境恢复；本地演练采用项目 schema scope（`public`、`fp_internal`、`supabase_migrations`、`auth`）恢复并验证 31 表数据指纹与 Auth 0 行一致。此限制已记录于 [ACCOUNT-API-DEV-SUPABASE-AUDIT-BACKUP-RESTORE-2026-12-29.md](ACCOUNT-API-DEV-SUPABASE-AUDIT-BACKUP-RESTORE-2026-12-29.md) 与本节。

---

## 4. 当前未变更的安全边界（等待下一阶段审批）

- **四个开关保持 `false`**（只读复核 Cloudflare `food-passport-preview` Preview，15 键未变）：`ACCOUNT_ENABLED=false`、`ACCOUNT_NATIVE_ENABLED=false`、`ACCOUNT_GOOGLE_ENABLED=false`、`ACCOUNT_AUTH_MAIL_HOOK_READY=false`。
- 仍缺 `ACCOUNT_RATE_SECRET`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、邀请闸门（`ACCOUNT_INVITE_DB_ENABLED=true` 或 `ACCOUNT_PILOT_EMAILS`）、`ACCOUNT_EMAIL_UI_ENABLED=false`。
- Cloudflare Access `/api/account/*` 精确主机例外**未配置**；精确分支主机匿名请求仍 302 到 Access。
- 旧 dev Auth 公开设置仍 `google=false`、`email=true`、`mailer_autoconfirm=false`（Hooks 仅函数已创建、**未启用**任何 Dashboard Hook/Google Provider）。
- 生产 `food-passport` 最新部署仍为 RC6.26 `1925cba4-f1ed-4e46-9fc2-aedc085cd1c5`（commit `db2f900...`），Production 17 键 / Preview 4 键未变；未修改生产数据库、配置、用户数据或印章发放规则。
- 未合并 `main`，未升级付费，未删除任何历史数据；Android 冻结候选基线 `318c2e4` 未改动，等待隔离后端验收后再协调双端联调。

---

## 5. 下一阶段配置方案与待批准事项

详细方案见 [ACCOUNT-API-STAGING-ENABLEMENT-PLAN.md](ACCOUNT-API-STAGING-ENABLEMENT-PLAN.md)（Google OAuth、Auth Hooks、Resend、邀请机制、Cloudflare Preview 变量补齐与 Access 例外、验证与回滚步骤）。需负责人下一步批准后才可执行：

1. 在旧 dev Supabase Dashboard 配置 Google Provider（Staging Web Client ID/Secret）、启用三个 Auth Hooks；
2. 仅在旧 dev 插入指定测试邀请邮箱（需负责人提供测试邮箱；不写入仓库/报告）；
3. 在 `food-passport-preview` Preview 补齐缺失变量（Service Role Key / Publishable Key / Rate Secret / 邀请开关 / `ACCOUNT_EMAIL_UI_ENABLED=false`）并翻开关；
4. 配置精确主机 `development-unified-account.food-passport-preview.pages.dev` 的 Access `/api/account/*` 公共路径例外；
5. 按计划验证 `status`、负向隔离、Google ID Token/Resend 测试发信；之后才安排真实测试账号双端联调（Android 候选基线 `318c2e4` 重新构建 Debug 包时传入 `culipassia.apiBaseUrl` 与 `culipassia.googleServerClientId`）。

如下一阶段出现任何数据差异、安全异常或迁移/配置失败，立即停止并报告，优先关闭开关/恢复 Access 并保留备份。
