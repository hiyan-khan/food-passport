# 历史开发数据库 `food-passport-dev` 完整只读审计、加密备份与隔离恢复验证报告

日期：2026-12-29  
目标项目：`food-passport-dev` / ref `cvamoknezejnuqloxpat`（旧 dev，Free，Tokyo）  
关联分支：`development/unified-account-api`（已合并正式 RC6.26 基线 `46593f0` → `dd0f331`；独立分支，不合并 `main`、不部署生产）  
执行范围：仅对旧 dev 执行只读 SQL 与 `pg_dump` 备份；备份本机 DPAPI+EFS 加密；在本地隔离 PostgreSQL 17.12 实例恢复并比对数据。**未修改旧 dev、未执行账户迁移、未修改 Cloudflare/Google/Supabase/Resend 配置、未启用任何 `ACCOUNT_*` 开关、未触碰生产数据库、未合并 `main`、未启用付费服务。** 后续状态（2026-12-29）：负责人批准方案 A 后，已完成本地 16 迁移预演与旧 dev 加性账户迁移（原有 31 表数据指纹保持不变），详见 [ACCOUNT-API-ISOLATED-BACKEND-STAGING-REPORT-2026-12-29.md](ACCOUNT-API-ISOLATED-BACKEND-STAGING-REPORT-2026-12-29.md)；本报告保留为迁移前审计、加密备份与隔离恢复基线记录。**完整恢复受 `supabase_vault` 平台扩展限制的说明见下文第 3 节。**

> 本报告不包含数据库密码、连接串、Secret、Token、邮箱或个人数据；仅记录对象计数、哈希与验证结果。数据库连接凭据由负责人通过本机一次性 `127.0.0.1` 安全入口录入，DPAPI 加密保存于本机 `%USERPROFILE%\.food-passport\dev-db.credential.dpapi`，未写入仓库、日志或聊天。

---

## 1. 只读 SQL 完整审计（`public` / `fp_internal` / `auth` / 迁移历史）

执行文件：`docs/ACCOUNT-API-DEV-SUPABASE-READONLY.sql`（仅 SELECT / `query_to_xml(count(*))`），由本机 `psql 17.12` 连接旧 dev；原始输出保存在本机加密备份目录的 `audit_readonly.txt`、`audit_extra.txt`（不提交仓库）。

### 1.1 连接与 schema 基线

- 数据库 `postgres`，执行角色 `postgres`，PostgreSQL **17.12**，观测时间 `2026-12-28 17:25:38 UTC`。
- 业务 schema 仅 **`public`** 与 **`fp_internal`**：
  - `fp_account` schema：**不存在**（无任何残留表/函数/策略）；
  - `fp_alpha_review_requests`：**不存在**；
  - `public.fp_account_*` / `fp_alpha_*` 账户函数：**0 个**。
- 扩展：`pg_stat_statements`、`pgcrypto`、`uuid-ossp`、`supabase_vault`、`plpgsql`（Supabase 平台结构）。
- 表数量：**public 21 张 + fp_internal 10 张 = 31 张**，全部启用 RLS。旧私人/社区表与内部用户类表行数全部为 **0**。

### 1.2 旧 dev 数据事实（与 RC6.26 对账）

| 表 / 项目 | 行数 / 值 | 结论 |
| --- | ---: | --- |
| `public.fp_restaurants` | 156（150 published/confirmed_open + 1 memorial + 5 held：2 permanently_closed、2 relocated、1 unknown） | 与历史种子 156 一致；现行目录 238 条已包含全部稳定 ID |
| `public.fp_restaurant_countries` / `fp_restaurant_cuisines` | 166 / 54 | 与历史种子一致（含 held 关联） |
| `public.fp_cities` / `fp_continents` / `fp_regions` / `fp_countries` / `fp_cuisine_regions` / `fp_dishes` / `fp_brands` | 2 / 7 / 25 / 248 / 39 / 4 / 4 | 与历史迁移种子一致；RC6.26 现行目录为 246 现役 + 2 归档，旧 dev 为历史目录 |
| `public.fp_catalog_releases` | 1：`tokyo` / `tokyo-2026-12-07-content-r2` / SHA-256 `5c1898234feb645a1f1d23efbd87d2bfd26a922c7b29f97e2af71e020213ea95` / published `2026-12-07 17:02:03.057826+00` / package 82,145 bytes / 151 restaurants / 56 legacyFavorites | 发布包完整 |
| `public.fp_catalog_heads` | 1：`tokyo` / `tokyo-2026-12-07-content-r2` / updated `2026-12-07T17:02:03.057826+00` | 与发布包一致 |
| `fp_internal.catalog_imports` / `catalog_batches` / `catalog_import_rows` / `catalog_release_events` | 1 / 1 / 0 / 0 | 首次导入记录完整 |
| `fp_internal.restaurant_reviews` | **156** | 内部核验记录完整 |
| 旧私人表 `public.fp_profiles/fp_preferences/fp_passports/fp_visits/fp_volumes/fp_pages/fp_awards/fp_placements/fp_favorites` | 全部 **0** | 无历史私人数据 |
| `fp_internal.sync_operations/posts/comments/likes/reports` | 全部 **0** | 无内部社区/同步数据 |
| `auth.users` / `auth.identities` / `auth.sessions` / `auth.refresh_tokens` | **0 / 0 / 0 / 0** | Auth 无用户/会话 |
| `supabase_migrations.schema_migrations` | 9 行：7 个旧目录/内部迁移 + `20261208144617 account_pilot` + `20261208144929 rollback_misrouted_account_pilot` | 当前 16 个账户迁移未应用；误迁移已回滚且 schema/对象零残留，历史记录保留作审计追溯 |

### 1.3 函数、策略、触发器与权限

- 函数清单中无任何 `fp_account_*` / `fp_alpha_*` 函数；仅旧目录/内部 `catalog_*`、`rls_auto_enable()` 与平台函数。
- `public.rls_auto_enable()` 对 `anon`/`authenticated`/`service_role`/`supabase_auth_admin` EXECUTE 均为 `false`；`ensure_rls` 事件触发器仍为启用状态（`O`）并指向 `rls_auto_enable()`。
- 旧私人表对 `anon`/`authenticated` 的读/写权限均为 `false`；公开目录表按历史 RLS 向 anon/authenticated 只读（无写权限）。
- 公开 Auth 设置（旧 dev publishable key 只读查询）：`email=true`、`google=false`、`mailer_autoconfirm=false`、`disable_signup=false`。

**审计结论**：旧 dev 无 `fp_account` 残留、无账户函数/表/策略冲突，旧目录/发布/内部核验数据完整，旧私人数据与 Auth 用户均为 0；从 schema/数据角度具备方案 A 加性账户迁移条件（但仍需审批后才可执行迁移/Hooks/开关/Access）。

---

## 2. 加密备份

备份目录（本机，不在仓库内）：

`C:\Users\Administrator\.food-passport\backups\dev-cvamoknezejnuqloxpat-20261228-172537\`

| 文件 | 说明 |
| --- | --- |
| `dev-full.dump.dpapi` | 全库 `pg_dump --format=custom --compress=9 --no-owner --no-privileges --no-tablespaces`（全部 schema，含平台 schema；666 TOC entries）后用 Windows **DPAPI CurrentUser** 加密；加密后 801,574 字节，SHA-256 `554e6ac4d450de739a654e67d31875ea53593edd4b996fab41f863d92ba2bb23` |
| `dev-full.dump.sha256` | 明文 dump SHA-256 `79424b9a0764ff959c813a44a55d6fd8d8c6d94a57dd69b320a5976080e058cd`（明文 801,347 字节）与加密文件 SHA-256 |
| `toc.txt` | `pg_restore --list` 完整目录（666 TOC entries；包含全部 schema/表/数据/约束/策略） |
| `audit_readonly.txt` / `audit_extra.txt` | 只读 SQL 完整输出与 schema/扩展/迁移/计数摘要 |
| `metadata.json` / `restore_report.json` | 备份元数据与隔离恢复报告 |
| 目录属性 | 已执行 `cipher /e /s`，目录内全部文件为 **EFS Encrypted + Archive**；同时 dump 本体为 DPAPI 加密；明文 dump 已在校验后删除 |

- 备份前已通过 DPAPI 加解密往返校验：解密后 SHA-256 与明文一致；文件 ACL 限制为当前 Windows 用户。
- 备份与审计均只读访问旧 dev，未执行任何写入/DDL/DML；未上传任何外部位置。

---

## 3. 隔离恢复验证

使用本机 EnterpriseDB PostgreSQL 17.12 二进制在临时目录 `initdb` 启动独立本地实例（`127.0.0.1`，trust 认证，临时数据目录用后停止并删除；不连接任何云数据库）：

1. 解密 `dev-full.dump.dpapi`，校验解密 SHA-256 与登记值一致：**PASS**。
2. 整库恢复尝试：`pg_restore --no-owner --no-privileges --exit-on-error` 在 `CREATE EXTENSION supabase_vault WITH SCHEMA vault` 处停止（Supabase 平台扩展未随本机 PostgreSQL 17.12 分发；不是项目数据损坏）。**完整恢复受 `supabase_vault` 扩展限制已记录**；完整 dump（666 TOC entries）仍保留可用于 Supabase 平台环境恢复或后续拆分恢复。
3. 项目 schema 恢复：预创建 Supabase 常用角色与本地可用的 `pgcrypto`/`uuid-ossp`/`pg_stat_statements` 扩展，按 `--schema=public --schema=fp_internal --schema=supabase_migrations --schema=auth` 恢复成功。
4. 数据比对：**31 张 `public`/`fp_internal` 表**（`fp_account` 不存在）逐表比对行数 + 全行 MD5（按 `md5(row::text)` 排序聚合，UTC 时区，消除排序/时区差异）——**全部一致**。
5. Auth 表比对：`auth.users` / `auth.identities` / `auth.sessions` / `auth.refresh_tokens` 恢复前后均为 **0/0/0/0**——**一致**。
6. 结果文件：备份目录 `restore_report.json`（`status: ISOLATED_RESTORE_VERIFIED`、`tableFingerprintsMatch: true`、`authMatch: true`、`projectTables: 31`）。

**恢复结论**：备份可解密、可恢复，项目 31 张表的完整数据指纹与源库完全一致；唯一未在本地恢复的是 Supabase 平台专有扩展 `supabase_vault`（平台 schema），不影响项目数据；后续若需在 Supabase 平台内做全量恢复，可按平台支持的恢复流程另行审批。

---

## 4. 后续与审批边界

已完成（本轮）：旧 dev 只读 SQL 完整审计、全库 DPAPI+EFS 加密备份、本地隔离 PostgreSQL 17.12 恢复与 31 表/Auth 0 行精确比对；旧 dev 数据未被修改，旧 dev 当前仍无 `fp_account`、无账户迁移、无账户开关启用。

仍需负责人审批后才可执行（本轮均未执行）：
1. 旧 dev 上应用 16 个账户迁移（已确认无 `fp_account` 冲突；旧误迁移历史记录保留）；
2. 配置测试 Auth Hooks、Google Provider（测试 Supabase 配置）与测试邀请邮箱；
3. 补齐 `food-passport-preview` Preview 缺失变量（`ACCOUNT_RATE_SECRET`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、邀请闸门、`ACCOUNT_EMAIL_UI_ENABLED=false`）并将四个 `ACCOUNT_*` 开关在测试窗口启用；
4. Cloudflare Access 仅精确主机 `development-unified-account.food-passport-preview.pages.dev` 的 `/api/account/*` 公共路径例外；
5. 真实测试账号双端联调与真机验收（届时按隔离环境与测试邮箱执行）。

未触碰：生产 `food-passport` 项目/部署/环境变量、生产 Supabase 数据库/Auth/RLS、生产真实用户数据、Google 生产 OAuth、Resend 生产 Key、旧 dev 数据/配置、付费服务、`main` 分支。
