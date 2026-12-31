# 历史开发数据库 `food-passport-dev` 只读核查与隔离联调复用方案

日期：2026-12-29（后续更新：分支已合并正式 RC6.26 `46593f0` → `dd0f331`；Android 精确单主机加固完成；Preview 基础变量已由负责人配置但四个开关保持 false；旧 dev 完整只读 SQL/加密备份/隔离恢复待安全入口凭据）
目标项目：`food-passport-dev` / ref `cvamoknezejnuqloxpat`（`https://cvamoknezejnuqloxpat.supabase.co`，Tokyo，Free）
关联分支：`development/unified-account-api`（独立分支，不合并 `main`、不部署生产）
状态：**已完成本机与 Cloudflare/旧 dev 公开 Data API 的只读核查，并形成待批准方案；未修改、未删除旧数据库，未触碰生产数据库/生产 Cloudflare/Google/Resend，未执行任何付费升级。**
> 后续状态（2026-12-29）：生产已正式发布 RC6.26（部署 `1925cba4-f1ed-4e46-9fc2-aedc085cd1c5`，build `51c8e9ba56d68d28f851`）。**已完成迁移前完整只读 SQL 审计（`fp_account` 不存在、无账户函数残留、旧私人表与 Auth 均 0、31 表/迁移历史核对）、全库 DPAPI+EFS 加密备份与本地 PostgreSQL 17.12 隔离恢复（31 表指纹精确一致）**，详见 [ACCOUNT-API-DEV-SUPABASE-AUDIT-BACKUP-RESTORE-2026-12-29.md](ACCOUNT-API-DEV-SUPABASE-AUDIT-BACKUP-RESTORE-2026-12-29.md)。**随后负责人批准方案 A：已完成本地恢复库 16 迁移预演（冲突 0、权限/RLS/16 项行为/回滚通过）与旧 dev 16 个加性迁移（原有 31 表指纹不变、新 7 表 + `fp_alpha_review_requests`/34 函数/权限核对通过）**，详见 [ACCOUNT-API-ISOLATED-BACKEND-STAGING-REPORT-2026-12-29.md](ACCOUNT-API-ISOLATED-BACKEND-STAGING-REPORT-2026-12-29.md)；所有账户开关仍 false、未配置 Hooks/Google Provider/Access 例外。Android 已收紧为精确单主机 `development-unified-account.food-passport-preview.pages.dev`（见下文 5.3 的后续更新说明）。Preview 配置核对见 [ACCOUNT-API-STAGING-CONFIG-CHECK-2026-12-29.md](ACCOUNT-API-STAGING-CONFIG-CHECK-2026-12-29.md)。

> 本文中的“已确认”均来自只读文件/Git/Cloudflare API/旧 dev REST GET；旧 dev 的私有 `fp_internal`、`fp_account` 残留、认证用户/Hook 与迁移历史需要负责人执行只读 SQL 后确认，已单独列为待办。**本文不是执行记录，方案获批前不执行任何写操作。**

---

## 1. 结论摘要

| 事项 | 只读核查结论 | 证据/边界 |
| --- | --- | --- |
| 旧 dev 当前状态 | **项目可访问、正在服务**；Data API 读取正常；公开迁移 001/002/003/005 的数据与结构可见 | 只读 REST GET，使用 `food-passport-preview` Preview 环境里历史遗留的 `FOOD_PASSPORT_DEV_PUBLISHABLE_KEY`（仅 publishable/anon 权限，不打印密钥值）；该 key 已确认只对应旧 dev |
| 公开表数量 | **21 张 public 表**：001/002 的 19 张 + 005 的 2 张发布工作流表 | 与负责人 Dashboard 观察一致；005 的 `fp_catalog_releases`/`fp_catalog_heads` 各有 1 行，发布头为 `tokyo-2026-12-07-content-r2` |
| 旧 156 条数据完整性 | **全部 156 个稳定 ID 均存在于现行东京目录（238 条）**；旧 151 条公开/纪念记录中 149 条逐字段一致，2 条为后续已核验的合法更新；另有 82 条新增已核验门店 | 本地只读比对旧 `00300` 快照 SQL 与 `data/cities/tokyo/restaurants.json`；旧 dev 151 条公开目录包与 56 个 legacyFavorites 均可见 |
| 现行 16 个账户迁移是否已应用 | **未应用**：`public.fp_alpha_review_requests` 不存在（404），公开 RPC `fp_account_read` 不存在（404 PGRST202） | REST 只读探测；`fp_account` schema 是否残留、迁移历史是否有误执行记录、Auth Hooks 状态不能用 anon 角色读取，见待办 SQL |
| 误执行账户迁移回滚残余 | **不能仅凭公开 REST 判定已完全清理**；需只读 SQL 检查 `pg_namespace`/`pg_proc`/`pg_policies`/`schema_migrations` | 历史上 2026-12-08 曾误应用 `20261208002000_account_pilot.sql` 并经 `rollback_misrouted_account_pilot` 回滚；本机无该回滚名称源码记录，不能假设零残留 |
| 现行代码/脚本/CI 对旧 dev 的依赖 | **活动代码、脚本、CI 均无直接引用**；仅 Cloudflare Preview 遗留变量和文档保护性提及 | 全仓/脚本/工作流只读扫描；旧 dev 的 publishable key 仍留在 `food-passport-preview` 两个非账户环境变量中，当前分支源码不读取该变量 |
| 零费用复用可行性 | **可行，推荐方案 A：备份验证后复用旧 dev 作为隔离测试后端**；方案 B：备份验证后暂停旧 dev，在同一 Free 组织新建第 2 个 active 测试项目 | 生产 + 旧 dev 已占满 Free 的 2 个 active 名额；不升级 Pro、不新建付费 Branching、不删除旧 dev。方案 A 不需要新建项目，$0 |
| 是否已修改旧 dev/生产 | **否**；本轮仅只读核查与文档落地 | 未执行 DDL/DML、未删除/暂停项目、未改环境变量、未改 Access/Google/Resend |

**推荐路径**：负责人先在旧 dev 执行 [只读 SQL](ACCOUNT-API-DEV-SUPABASE-READONLY.sql) 并完成加密备份与恢复验证；确认无异常残留后，批准方案 A 的加性账户迁移、Auth/Google/Cloudflare Preview 配置；若发现无法安全处理的残留或坚持全新 schema，则改用方案 B（备份后暂停旧 dev，新建 Free 测试项目）。所有写入/配置变更均需另行批准。

---

## 2. 任务 1：依赖核查（代码、CI、Cloudflare、本机）

### 2.1 本仓库活动源码、脚本与 CI

- 对 `app/`、`server/`、`scripts/`、`workers/`、`functions/`、`admin/`、`.github/` 等全部活动路径检索 `cvamoknezejnuqloxpat`、`food-passport-dev`、`FOOD_PASSPORT_DEV_PUBLISHABLE_KEY`、`food-passport-acceptance-cloud-dev`：**活动代码与脚本零命中**。
- 仅以下文档/历史存在保护性提及：`docs/ALPHA01-ACCEPTANCE-REPORT.md:42`、`docs/RESTRICTED-RELEASE.md:13`、`docs/ALPHA01-READONLY-AUDIT.sql:2`；均明确禁止连接旧 `food-passport-dev`。
- `.github/workflows/test.yml`：只运行 `npm test`、`npm run test:postgres`、`data:validate`、`data:build` 和 artifact 上传，**无任何 Supabase 项目/密钥依赖**。
- 维护脚本逐个核对：
  - `scripts/remote-preflight.mjs`：默认项目 ref 为生产 `ntlovpzuiurbhfnxgbql`，读取本机 `~/.food-passport/supabase.env`；本机该文件仅生产 ref/连接串（不打印），无旧 dev 连接。
  - `scripts/account-db-verify.mjs`：仅启动本地 PGlite 内存数据库，不连接远端。
  - `scripts/live-db-integration.mjs`：使用本机 `SUPABASE_DB_URL`（当前仅生产）并在事务中 `rollback`；不连接旧 dev，且本机无 `SUPABASE_ACCESS_TOKEN`、无 `supabase` CLI。
  - `scripts/apply-supabase-auth-policy.mjs`：需要 `SUPABASE_ACCESS_TOKEN` + `SUPABASE_PROJECT_REF`，本机均未设置，无法执行。
  - `scripts/supabase-credential-intake.mjs`：硬编码生产 ref `ntlovpzuiurbhfnxgbql`，不涉及旧 dev。
  - `server/account.mjs`、`server/invites.mjs`、`server/alpha-review.mjs`、`server/alpha-admin-directory.mjs`：非测试模式的 Supabase 主机硬编码/限定为生产主机；测试模式另有 fail-closed 校验（见第 5 节）。
- 旧 catalog 迁移只存在于历史提交/独立分支：`food-passport-backend` 的 `migration/food-passport-cloud-backend`（`53f0805`、`8fc9081`、`b1db3b1`）和本仓库历史 `b1fd254`；**不属于当前活动发布代码**。
- 历史 `b1db3b1` 曾使用 `FOOD_PASSPORT_BUILD_CLOUD_PREVIEW=1` + `FOOD_PASSPORT_DEV_PUBLISHABLE_KEY` 读取云端目录；当前分支已无 `app/catalog/cloud.mjs` 等 cloud preview 引用（全仓源码检索该变量零命中）。

### 2.2 Cloudflare 全量部署只读扫描

只读调用 Cloudflare Pages API，不输出 Secret，只统计部署级 `env_vars` 的 `SUPABASE_URL` 主机名与 `ACCOUNT_ENABLED`（扫描日期 2026-12-29）：

| 项目 | 部署总数 | 环境/主机分布 | 是否引用旧 dev |
| --- | --- | --- | --- |
| `food-passport` | 39 | 全部 `production`：35 个生产 Supabase 主机 + `ACCOUNT_ENABLED=true`；1 个生产主机 + `ACCOUNT_ENABLED=false`；3 个无 Supabase URL/未设 `ACCOUNT_ENABLED`。`preview=0` | **否**（无 `cvamoknezejnuqloxpat`） |
| `food-passport-preview` | 167 | 164 个 `preview` 无 Supabase 变量；3 个 `production` 无 Supabase 变量；最近部署也没有 | **部署 env 无 Supabase 变量，均 `none`** |

`food-passport-preview` 项目当前 **Production/Preview 环境**均只有两个历史非账户变量（plain text）：

- `FOOD_PASSPORT_BUILD_CLOUD_PREVIEW`（值长度为 1，当前分支源码不读取）
- `FOOD_PASSPORT_DEV_PUBLISHABLE_KEY`（`sb_publishable_...`，长度 46；**只读验证它可访问旧 dev 的公开目录**，且旧 dev 的 `fp_profiles` 等私人表以 anon 访问返回 `42501 permission denied`）

风险与边界：

1. 该 key 是 **publishable/anon 公开级别**，不是 Service Role/Secret；旧 dev 的 21 张 public 表中只有公开目录表授予 anon SELECT，9 张旧账户/私人表拒绝 anon，`fp_internal` 不通过 Data API 暴露。因此它**不能**读取旧 dev 的私人数据或写入账户/目录。
2. 当前活动代码不读取该变量；但它是旧 dev 的历史遗留关联，建议在负责人批准的配置窗口内清理/显式迁移，不要让它继续作为隐式依赖存在。
3. 未发现 Cloudflare 生产环境/部署指向旧 dev；生产项目 `food-passport` Production 环境、部署 `f6bd7389-de0e-4697-9561-11c0e4652a75`、RC6.26 预览均未改动。

### 2.3 本机凭据与备份

- `C:\Users\Administrator\.food-passport` 只存在生产 `supabase.env`（ref `ntlovpzuiurbhfnxgbql`，不打印）、Cloudflare 只读凭据、生产时期备份（`20261209-*`、`culipassia-*` 等）；**未发现任何旧 dev 备份、连接串或 dump**。
- 本机无 `SUPABASE_ACCESS_TOKEN`、无 `SUPABASE_*` 相关环境变量（仅有生产 env 文件），无法自行调用 Supabase Management API；不能自行读取旧 dev 私有 schema/Auth 用户，也无法执行备份。
- 唯一可用于旧 dev 只读访问的是上述遗留 publishable key；本轮只用它做了公开 Data API GET，没有用它做任何写操作。

---

## 3. 任务 2：旧 dev 156 条数据完整性核对

### 3.1 旧 dev 实际可读数据（只读 REST GET）

使用遗留 publishable key 对 `https://cvamoknezejnuqloxpat.supabase.co/rest/v1/` 做只读查询（不修改）：

| 表/资源 | anon 可见结果 | 说明 |
| --- | --- | --- |
| `fp_cities` | 2 行：`tokyo` = `open` / `tokyo-2026-12-07-content-r2`；`osaka` = `unavailable` | 与旧迁移种子一致 |
| `fp_continents` / `fp_regions` / `fp_countries` / `fp_cuisine_regions` / `fp_dishes` / `fp_brands` | 7 / 25 / 248 / 39 / 4 / 4 行 | 与旧 `00300` 种子逐项数量一致 |
| `fp_restaurants`（RLS 过滤后） | 151 行 = 150 `published` + 1 `memorial`；`held` 为 0 行（被 RLS 隐藏） | 旧种子共 156 行（151 公开/纪念 + 5 held） |
| `fp_restaurant_countries`（RLS 过滤后） | 161 行（旧种子全量 166 行 − 5 条 held 关联） | 与 RLS 规则一致 |
| `fp_restaurant_cuisines` | 54 行 | 与旧种子一致 |
| `fp_catalog_releases` | 1 行：`tokyo` / `tokyo-2026-12-07-content-r2` / SHA-256 `5c1898234feb645a1f1d23efbd87d2bfd26a922c7b29f97e2af71e020213ea95`；包内 151 条记录、56 个 `legacyFavorites` | 证明 005 发布工作流已执行并生成首版发布 |
| `fp_catalog_heads` | 1 行：`tokyo` / `tokyo-2026-12-07-content-r2` / `updated_at=2026-12-07T17:02:03.057826+00:00` | 与 `b1fd254` 提交时间（2026-12-08 02:02 JST）前后吻合 |
| 旧账户/私人 9 张 public 表 | `fp_profiles`、`fp_preferences`、`fp_passports`、`fp_visits`、`fp_volumes`、`fp_pages`、`fp_awards`、`fp_placements`、`fp_favorites` 均为 **401 `42501 permission denied for table`** | anon 无读权限，RLS/GRANT 边界符合旧迁移 002 |
| `fp_alpha_review_requests` | 404 `PGRST205`（表不存在） | 现行账户迁移未应用 |
| 公开 RPC `fp_account_read` | 404 `PGRST202`（无该无参函数） | 与“现行 16 个迁移未应用”一致；但不能证明 `fp_account` schema 无残留 |
| Auth 设置（公开 `/auth/v1/settings`） | `email=true`、`google=false`、`disable_signup=false`、`mailer_autoconfirm=false`，其他第三方 Provider 禁用 | 旧 dev 当前未配置 Google Provider；后续必须启用三个 Auth Hook 再开放账户联调 |

> 注：旧 dev 报告 Authentication 0 用户、`fp_internal` 私有 review 156 条、内部表数量等无法通过 anon REST 读取；见第 6 节只读 SQL 与负责人 Dashboard 核对项。

### 3.2 与现行东京目录（238 条）逐条比对

比较对象：`food-passport-backend` 分支 `migration/food-passport-cloud-backend` 的 `20261208000300_food_passport_catalog_snapshot.sql` 种子 SQL（旧 dev 数据来源）与当前仓库 `data/cities/tokyo/restaurants.json`（`dataVersion=tokyo-2026-12-27-rc6.25`，`publishedRecordCount=238`）。

| 指标 | 结果 |
| --- | --- |
| 旧 dev 稳定 ID 总数 | 156 个唯一 ID（`156/156` 全部存在于现行目录，缺失 **0**） |
| 现行目录总数 | 238 条 = 232 `verified/confirmed_open` + 1 `memorial`（Smachnogo Tokyo）+ 5 `held`；旧 156 条全部保留 |
| 新增门店 | 82 条，全部为 `verified`（238 − 156）；无旧 ID 删除或改名 |
| 旧 151 条 catalog 公开记录字段比对（按旧种子的所有已有字段） | 149 条完全一致；2 条为后续已核验更新：<br>1) `tokyo-samarkand-terrace-9ad8-7530-9a6c-573a`：`verified_menu_items` 追加 5 项（2026-12-27 核验的 `samarkand.vegetarian-plov`、`samarkand.lamb-shashlik`、`samarkand.lamb-manti`、`samarkand.beef-samsa`、`samarkand.fried-lagman`）；<br>2) `tokyo-tn-fc51f29ef9dad58c`（ラ・メゾン・ド・クスクス）：地址由 `東京都港区芝公園2-10-4` 补全为 `東京都港区芝公園2-10-4 1F` |
| 旧 5 条 held + 1 条 memorial 状态 | 现行目录中全部仍为 held/memorial，状态与旧种子一致（2 迁址 held、2 永久歇业 held、1 unknown held、Smachnogo 为 memorial） |
| legacyFavorites 映射 | 旧种子 56 个键，现行目录按 `legacy_favorite_key` 生成 56 个键；**键与稳定 ID 映射完全一致** |
| 旧内部核验记录 | 旧种子 `fp_internal.restaurant_reviews` 156 条；旧 dev 实际行数需只读 SQL 确认（预期 156） |

**结论**：旧 dev 的 156 条历史目录数据已经完整进入现行东京目录，且现行目录是后续权威维护源（旧数据无“孤本”风险）；旧 dev 仍保留历史发布包与内部核验记录，具有审计/恢复价值。**不删除旧 dev 的理由是保留历史状态与可追溯性，而不是现行站点缺少数据。**

---

## 4. 任务 3：历史 schema、回滚残余与现行 16 个迁移的兼容性

### 4.1 旧 dev schema 来源与表数量

从历史 `food-passport-backend` 可复核旧迁移集合：

| 历史迁移 | 创建对象（public / fp_internal） | 累计表数 |
| --- | --- | --- |
| `20261208000100_food_passport_catalog.sql` | public 10 张（`fp_cities`、`fp_continents`、`fp_regions`、`fp_countries`、`fp_cuisine_regions`、`fp_dishes`、`fp_brands`、`fp_restaurants`、`fp_restaurant_countries`、`fp_restaurant_cuisines`）+ fp_internal 2 张（`restaurant_reviews`、`catalog_imports`） | 12（10 public + 2 internal） |
| `20261208000200_food_passport_private_and_community.sql` | public 9 张（`fp_profiles`、`fp_preferences`、`fp_passports`、`fp_visits`、`fp_volumes`、`fp_pages`、`fp_awards`、`fp_placements`、`fp_favorites`）+ fp_internal 5 张（`sync_operations`、`posts`、`comments`、`likes`、`reports`） | 26（19 public + 7 internal） |
| `20261208000300_food_passport_catalog_snapshot.sql`（独立分支） | 不建表，只写入 156 条种子（151 公开/纪念 + 5 held）、156 条内部 review、248 国家等 | 26 |
| `20261208000400_restrict_rls_event_handler.sql`（独立分支） | 不建表；收回 `public.rls_auto_enable()` 对 public/anon/authenticated 的 EXECUTE，保留 `ensure_rls` 事件触发器 | 26 |
| `20261208000500_catalog_release_workflow.sql`（`b1fd254`） | public 2 张（`fp_catalog_releases`、`fp_catalog_heads`）+ fp_internal 3 张（`catalog_batches`、`catalog_import_rows`、`catalog_release_events`）+ 7 个 `fp_internal.catalog_*` 函数 | 31（21 public + 10 internal） |

- 负责人此前记录的“26 张表”与 **001 + 002 的 19 public + 7 fp_internal 完全吻合**。
- 只读 REST 已确认旧 dev 有 **21 张 public 表**（多出的 2 张正是 005 的 `fp_catalog_releases`/`fp_catalog_heads`），且发布头/发布包/种子行均存在，005 为单事务迁移，可推断 `fp_internal` 应有 10 张内部表和 7 个 `catalog_*` 函数（合计 31 张表）；内部表/函数精确清单与 ACL 需用只读 SQL 核对。
- 004 是否完整生效（`rls_auto_enable` 函数 ACL 与 `ensure_rls` 触发器状态）同样需只读 SQL 确认。

### 4.2 2026-12-08 误执行账户迁移与回滚残余（关键未知项）

`20261208002000_account_pilot.sql` 的内容是**加性**的：

- 创建 schema `fp_account`（若不存在）；
- 创建 `fp_account.profiles`、`fp_account.attempts` 两张表并启用 RLS；
- 创建 4 个 `public.fp_account_*` 函数：`fp_account_take_limit(text[], integer, integer)`、`fp_account_read()`、`fp_account_nickname(text)`、`fp_account_write(bigint, jsonb)`；
- 不触碰旧 `public.fp_*` 目录/账户/社区表，也不触碰 `fp_internal`。

已确认的当前事实：

- 旧 dev 的 `public.fp_alpha_review_requests` 不存在，公开 RPC `fp_account_read()` 不存在；说明 **现行 16 个账户迁移未应用**。
- `public.fp_profiles` 等旧表仍然存在且 anon 被拒绝；旧目录数据完整可见。
- 但 anon REST 无法区分以下三种情况：
  1. `fp_account` schema/表/函数已被 `rollback_misrouted_account_pilot` 完全清理；
  2. schema 还在但函数被删/无权限，或残留部分表/策略；
  3. `supabase_migrations.schema_migrations` 仍保留误执行版本和回滚记录（或本次部署不使用该历史表）。

**风险**：如果 `fp_account` schema 仍在，直接按现行迁移第 1 个文件执行 `create schema fp_account` 会报错；如果残留 `fp_account_*` 函数或策略，可能出现版本/权限混合。**因此必须先执行只读 SQL 核对，再决定“复用旧 dev”还是“暂停旧 dev + 新建 Free 测试项目”。**

### 4.3 与现行 16 个账户迁移的兼容性评估

现行 16 个迁移（`supabase/migrations/20261208002000_account_pilot.sql` 至 `20261221000000_cross_passport_reprint.sql`）的对象范围：

- `fp_account` schema 内 7 张表：`attempts`、`invite_audit`、`invite_outbox`、`invite_requests`、`invited_emails`、`profiles`、`uid_registry`；
- `public.fp_alpha_review_requests` 1 张表（`20261220001000`）；
- `public.fp_account_*` / `public.fp_alpha_*` 函数（含 Hook 函数 `fp_account_deny_direct_auth_email`、`fp_account_allow_invited_user`、`fp_account_require_invited_token` 等）。

兼容性核查结果（静态扫描 16 个迁移文件 + 与旧 schema 命名对照）：

- **零命名冲突**：旧 dev 的 21 张 public 表没有 `fp_alpha_review_requests`；旧 dev 无 `fp_account_*`/`fp_alpha_*` 函数；`fp_account` schema 与旧 `fp_internal`、旧 `public.fp_profiles` 分离。
- **零依赖旧表**：现行 16 个迁移不含对旧 `public.fp_profiles`、`fp_preferences`、`fp_passports`、`fp_visits`、`fp_volumes`、`fp_pages`、`fp_awards`、`fp_placements`、`fp_favorites`、`fp_restaurants`、`fp_catalog_*`、`fp_internal` 或 `public.rls_auto_enable()` 的任何引用（自动扫描 0 命中）。
- **数据/权限兼容**：旧 `fp_profiles` 等表只被旧目录 schema 使用，现行 BFF/账户 RPC 只读写 `fp_account.*`、`auth.*` 和新 `fp_alpha_review_requests`；旧表保留不会影响新账户路径。
- **事件触发器**：旧 `ensure_rls` 事件触发器可能在创建新表时自动启用 RLS；新迁移本身也显式 `enable row level security`，不冲突；需确认 004 的 ACL 收紧未被破坏。
- **唯一阻塞点**：`fp_account` 残留对象与迁移历史不匹配。若只读 SQL 确认 `fp_account` 不存在且无同名 `fp_account_*` 函数，则 16 个迁移可作为干净加性迁移按顺序应用；若有残留，需在**备份验证并获批**后仅清理残留空对象（不碰旧目录数据），或改用方案 B。

---

## 5. 任务 4：保留旧数据并改造为 Web/Android 隔离联调环境的可行性

### 5.1 方案对比（均 $0，不升级付费）

| 方案 | 操作 | 优点 | 代价/风险 | 结论 |
| --- | --- | --- | --- | --- |
| **A. 复用旧 dev（推荐）** | 只读核查 → 加密备份+恢复演练 → 清理/规避误迁移残留 → 在旧 dev 顺序应用 16 个现行账户迁移 → 配置 Auth/Hooks/Google/Cloudflare Preview | 不新建项目、不改 ref、不占新 active 名额；旧 dev 现有 publishable key 已验证可用；旧目录/发布/内部核验数据原位保留；最快 | 旧 dev 项目名仍为 `food-passport-dev`（可按批准改名）；旧表与新 `fp_account` 并存需文档标注；必须先确认/处理 `fp_account` 残留；旧 dev 若闲置会被 Free 自动暂停 | **推荐**，前提是只读 SQL 无不可处理残留且负责人批准 |
| **B. 备份后暂停旧 dev + 新建 Free 测试项目** | 先备份旧 dev（并验证恢复）→ Dashboard 暂停旧 dev（保留数据，不占 active 名额）→ 同 Free 组织新建 `culipassia-account-staging`（第 2 个 active） | 新项目 schema/history 完全干净，无旧表混淆；旧 dev 数据已备份且可随时 Restore，仍不删除；$0 | 需创建新项目/新 key、重做 Google 回调 URI（新 ref）、多一步配置；暂停的旧 dev 不能同时查询；须确保不点升级/付费 | **可行备选**；若残留复杂或负责人偏好干净测试库则采用 |
| **C. 维持旧 dev 不动并另建新测试项目** | 不暂停/不复用旧 dev，直接新建 | 无 | Free 组织已有 2 个 active（生产 + 旧 dev），不能建第 3 个 active；除非升级付费（禁止）或另建组织（不推荐） | **不可行（当前免费名额已满）** |
| **D. 删除旧 dev 释放名额** | 删除旧项目再新建 | — | 丢失历史发布包/内部核验/迁移历史，未经批准不得删除；且无必要 | **不采用，禁止执行** |

官方条款参考：Supabase 定价页/FAQ 当前明确 Free 为 **$0/月、2 个 active 项目**，可暂停项目，暂停项目数量不限且不占 active 名额；Free 项目连续 7 天无活动会自动暂停；不含付费 PITR/Database Branching 等。以上为负责人 Dashboard 观察（当前生产 + 旧 dev 两个 active）与官方说明结合；最终以 Dashboard 显示 Plan=Free 为准，**任何提示升级的按钮都不点**。

### 5.2 方案 A 的隔离与安全边界

- **项目级隔离**：测试后端是旧 dev（`cvamoknezejnuqloxpat.supabase.co`），不是生产 `ntlovpzuiurbhfnxgbql.supabase.co`；测试账号/数据只写旧 dev。
- **测试模式 fail-closed**：Cloudflare `food-passport-preview` Preview 配置 `ACCOUNT_TEST_MODE=true`、`SUPABASE_URL=https://cvamoknezejnuqloxpat.supabase.co`、`ACCOUNT_TEST_SUPABASE_URL=https://cvamoknezejnuqloxpat.supabase.co`（主机精确一致，非生产主机，满足 `server/account.mjs` 测试模式校验）。若填成生产主机或两者不一致，账户接口自动 503/`available:false`。
- **主机白名单**：`ACCOUNT_TEST_ALLOWED_HOSTS=development-unified-account.food-passport-preview.pages.dev`（精确 hostname，不支持通配）；`food-passport-preview` 共享 Preview 环境的其他分支/部署 hash 域名（含 RC6.26 预览 `f59ebc8f...`）不匹配，账户 API 保持关闭。
- **Access 第二道边界**：只对精确分支域名的 `/api/account/*` 设置 Public path override；`/`、`/admin*`、`/api/admin/*` 等其他路径仍受 Access/Basic Auth 保护（按现有教程第 5.2 节，本轮未执行）。
- **Android Debug**：最终联调 APK 构建时必须显式设置精确属性 `culipassia.apiBaseUrl=https://development-unified-account.food-passport-preview.pages.dev`；未设置/非法时为 `API_BASE_URL=""`（默认拒绝账户网络，不回退生产）；Release 固定 `https://culipassia.com`。
- **旧目录数据边界**：旧 dev 的 21 张 public 表中公开目录数据继续按旧 RLS 向 anon 提供只读；旧 9 张账户/私人表仍拒绝 anon（已验证 401）。新账户数据只进入 `fp_account` 及 `public.fp_alpha_review_requests`，两者均不在旧的 `fp_internal`/旧私人表内。**不要**将旧 `public.fp_profiles` 当作账户表使用；它们只是历史目录 schema 的空表（前提是 SQL 确认 0 行）。
- **旧 publishable key**：`FOOD_PASSPORT_DEV_PUBLISHABLE_KEY` 当前值已验证属于旧 dev；方案 A 可将其明确配置为新的 `SUPABASE_PUBLISHABLE_KEY`（或从旧 dev Dashboard 重新复制），作为公开 key 使用；Service Role/Secret key 仅由负责人从旧 dev Dashboard 复制到 Cloudflare Secret，不入仓库/APK/聊天。`FOOD_PASSPORT_BUILD_CLOUD_PREVIEW`/遗留变量当前代码不读取，建议在获批配置窗口评估移除，避免继续保留隐式旧 dev 关联。

### 5.3 Android 最新候选核对（2026-12-29 后续已收紧为精确单主机）

- 历史核查基线：`b3b6518` 时 Debug 白名单为后缀匹配；**后续 Antigravity 已在独立开发分支完成精确单主机收紧**：Debug 未配置/非法/旧属性名/拼写错误 → `API_BASE_URL=""`；仅允许 `https://development-unified-account.food-passport-preview.pages.dev`；拒绝 apex `food-passport-preview.pages.dev`、其他分支/子域、其他路径/参数、非 443 端口；`https://...:443/` 规范化为无端口；禁止 `culipassia.com`、`foodpassport.net`、`food-passport-dyk.pages.dev`；Release 固定 `https://culipassia.com`。服务端 `ACCOUNT_TEST_ALLOWED_HOSTS` 同样只含该精确主机，形成双层 fail-closed。
- 详见 [ACCOUNT-API-ANDROID-ALIGNMENT.md](ACCOUNT-API-ANDROID-ALIGNMENT.md) 第 3 节与 Android 端测试结果；不再存在“客户端后缀白名单与精确主机名差异”的待确认项。

---

## 6. 任务 5：备份、恢复、迁移与验收方案

### 6.1 步骤 0：负责人执行只读 SQL（不修改旧 dev）

1. 登录 Supabase Dashboard，确认项目为 `food-passport-dev`、ref `cvamoknezejnuqloxpat`、Plan 为 **Free**。
2. 打开 SQL Editor，完整执行 [ACCOUNT-API-DEV-SUPABASE-READONLY.sql](ACCOUNT-API-DEV-SUPABASE-READONLY.sql)（仅 SELECT；`query_to_xml` 仅执行 `count(*)`），保存结果（不要包含任何密钥）。
3. 另在 Dashboard 只读记录（不要复制 Secret）：Authentication → Users 数量（预期 0）、Providers（当前 email 启用/google 禁用）、Hooks（当前状态）、Sessions/Token 配置。
4. **判定门槛**：
   - 确认 `fp_account` schema 是否存在、是否有残留表/函数/策略；`supabase_migrations.schema_migrations` 是否记录 `20261208002000` 或 `rollback_misrouted_account_pilot`；
   - 确认旧 `public.fp_profiles`/`fp_visits` 等旧私人表与 `fp_internal` 中用户类表均为 0 行（`restaurant_reviews` 应为 156 行、`catalog_imports` 1 行）；
   - 确认 `auth.users`/`identities`/`sessions`/`refresh_tokens` 均为 0（若与负责人所说的 0 用户不符，立即停下并报告，不执行后续任何变更）；
   - 若 `fp_account` 残留非空/无法解释，或 Auth 已有真实用户/未知 Hook，**停止方案 A**，改走方案 B 或先单独处理。

### 6.2 步骤 1：加密备份与隔离恢复演练（必须先于任何写入）

- Free 计划无可靠的自动 PITR；本机 `C:\Users\Administrator\.food-passport\backups` 目前无旧 dev 备份，故必须由负责人手动备份。
- 使用本机已有 EnterpriseDB PostgreSQL 17.12 客户端（`C:\Users\Administrator\.food-passport\tools\pgsql\pgsql\bin\pg_dump.exe` / `pg_restore.exe` / `psql.exe`，已在生产备份中校验签名/哈希），连接旧 dev 的 **session/direct 连接串**（从旧 dev Dashboard Connection String 获取，密码仅由负责人在终端输入，不写入文件/仓库/聊天）。示例（占位符不包含真实密码）：
  ```powershell
  $dir = "C:\Users\Administrator\.food-passport\backups\dev-cvamoknezejnuqloxpat-$(Get-Date -Format yyyyMMdd-HHmmss)"
  New-Item -ItemType Directory -Force $dir | Out-Null
  & "C:\Users\Administrator\.food-passport\tools\pgsql\pgsql\bin\pg_dump.exe" `
    --format=custom --verbose --file="$dir\dev-full.dump" `
    --dbname="postgresql://postgres.cvamoknezejnuqloxpat@<OLD_DEV_DB_HOST>:5432/postgres" --password
  & "C:\Users\Administrator\.food-passport\tools\pgsql\pgsql\bin\pg_restore.exe" --list "$dir\dev-full.dump" > "$dir\toc.txt"
  Get-FileHash "$dir\dev-full.dump" -Algorithm SHA256 | Format-List | Out-File "$dir\sha256.txt"
  ```
- 同时保存：上述只读 SQL 输出、`toc.txt`、`sha256.txt`、Dashboard 只读截图/记录；备份目录保持 Windows EFS 加密，不放入仓库/不提交 Git/不上传公开位置。
- **恢复演练**：按已有生产备份演练流程（`docs/SUPABASE-BACKUP-RESTORE.md`、`scripts/backup-restore-drill.mjs` 的同类做法），在本地隔离临时 PostgreSQL 17.12 实例中恢复 `public`、`fp_internal`（以及如有则 `fp_account`）结构和数据，核对：
  - public 21 张表；`fp_restaurants` 156 行（151 catalog + 5 held 无 catalog 或按实际）；`restaurant_reviews` 156；`catalog_imports` 1；`fp_catalog_heads` 1（`tokyo-2026-12-07-content-r2`）；
  - 旧 248 国家等计数、56 legacyFavorites、release SHA 与源库一致；
  - 恢复后隔离实例的 `fp_profiles` 等旧用户表为 0 行、Auth 用户为 0；
  - 记录演练通过结果后再进入步骤 2。未通过恢复验证不得修改旧 dev。

### 6.3 步骤 2：方案 A 的加性改造（获批后执行）

1. **处理误迁移残留（仅当步骤 0 发现）**：在备份已验证、负责人批准后，仅对确认属于误执行 `20261208002000` 的空 `fp_account` schema/对象执行清理（记录操作前后对象清单）；不触碰 `public.fp_*` 目录/旧表、`fp_internal`；若对象不空/来源不明，停止并转方案 B。不要执行旧仓库的 `supabase/rollback/initial_migrations.sql`（那是删除旧 catalog 全部表的脚本，旧 dev 的 `catalog_imports` 版本符合其条件，**会误删旧数据，禁止在复用的旧 dev 使用**）。
2. **按顺序应用现行 16 个账户迁移**：以 `development/unified-account-api` 固定提交（本文件所在分支 commit `c8a992a` 对应的 `supabase/migrations/` 16 个文件，按文件名升序）通过 Dashboard SQL Editor 逐文件执行（每文件自带 `begin; ... commit;`），记录每个文件名与执行结果；不要使用 `supabase db push` 盲目重放/覆盖历史。若步骤 0 发现旧 `supabase_migrations` 表，只记录、不手工修改其历史；后续如需 CLI，由负责人另行核对。
3. **迁移后结构验证**：按 `docs/ACCOUNT-API-REAL-INTEGRATION-SETUP.md` §3.2 验证：
   - `fp_account` 7 张表（`attempts`、`invite_audit`、`invite_outbox`、`invite_requests`、`invited_emails`、`profiles`、`uid_registry`）全部 `relrowsecurity=true`；
   - `public.fp_alpha_review_requests` 存在且仅 service_role 可读写；
   - 账户/Hook 函数清单（`fp_account_take_limit`、`fp_account_read`、`fp_account_write`、`fp_account_nickname`、`fp_account_is_invited`、`fp_account_invite_check`、`fp_account_require_invited_token`、`fp_account_allow_invited_user`、`fp_account_deny_direct_auth_email` 等）存在且 `anon`/`authenticated` 权限符合迁移；
   - 旧 21 张 public 表/发布包/156 数据未变，旧 `fp_profiles` 仍 0 行。
4. **Auth 配置**：按教程 §3.3–3.6：
   - 插入 2 个负责人可控测试邮箱到 `fp_account.invited_emails`（不要用真实用户邮箱）；
   - Dashboard Authentication → Hooks 启用 **Custom Access Token Hook** `public.fp_account_require_invited_token`、**Before User Created Hook** `public.fp_account_allow_invited_user`、**Send Email Hook** `public.fp_account_deny_direct_auth_email`；
   - Google Provider：使用新建的 Staging Web Client ID/Secret（本教程 §2.3），回调 URI 必须是 `https://cvamoknezejnuqloxpat.supabase.co/auth/v1/callback`（不是生产回调）；不要复用生产 Web Client；
   - URL Configuration：Site URL `https://development-unified-account.food-passport-preview.pages.dev`；Redirect URLs 仅加该精确域名的 `/api/account/oauth-callback*`；
   - 保持当前 Email Provider 可用但由 Send Email Hook 拦截直接 Auth 发信；确认 `disable_signup=false` 不再构成开放注册风险（Before User Created Hook 已启用并验证非受邀被拒）；建议 JWT expiry 900s、Refresh token rotation 开启（按教程 §3.6）。
5. **Cloudflare Preview 配置（仅 `food-passport-preview` 的 Preview 环境，绝不改 Production/`food-passport`）**：按教程 §5.1 填入测试值，关键连接值必须为：
   - `ACCOUNT_TEST_MODE=true`
   - `SUPABASE_URL=https://cvamoknezejnuqloxpat.supabase.co`
   - `ACCOUNT_TEST_SUPABASE_URL=https://cvamoknezejnuqloxpat.supabase.co`
   - `ACCOUNT_TEST_ALLOWED_HOSTS=development-unified-account.food-passport-preview.pages.dev`
   - `SUPABASE_PUBLISHABLE_KEY` = 旧 dev Dashboard 的 publishable key（即现有遗留 `FOOD_PASSPORT_DEV_PUBLISHABLE_KEY` 对应的 key；两者都是公开级别）
   - `SUPABASE_SERVICE_ROLE_KEY`（Secret）= 仅旧 dev 的 service_role/Secret key，由负责人从旧 dev Dashboard 复制，**不得复用生产 Key**
   - `RESEND_API_KEY`（Secret）= 新建独立 Sending access 测试 Key；`ACCOUNT_RATE_SECRET` = 新生成测试专用随机串；其余 `ACCOUNT_*` 见教程表
   - 已有 `FOOD_PASSPORT_BUILD_CLOUD_PREVIEW`/`FOOD_PASSPORT_DEV_PUBLISHABLE_KEY`：当前分支代码不读取；在负责人批准的配置窗口可选择保留或移除（如移除需重新部署并复核 RC6.26 预览，不影响生产）
   - 按教程 §5.2 仅在精确分支域名创建/使用 Access 应用并添加 `/api/account/*` Public path override；不得在通配 `*.food-passport-preview.pages.dev` 应用上直接加例外。
6. **Android Debug 联调包**：由 Antigravity 按教程 §6 构建，`culipassia.apiBaseUrl=https://development-unified-account.food-passport-preview.pages.dev`、Staging Web Client ID；先确认 `BuildConfig.API_BASE_URL` 为该精确字符串、`GOOGLE_SERVER_CLIENT_ID` 为 Staging Web Client ID，再开始真机验证（`aud`/`azp`/`nonce` 核对见教程 §6 第 3 步；`azp` 不得放宽）。

### 6.4 验收清单（全部满足才进入真机/联调）

| 类别 | 验收项 | 预期 |
| --- | --- | --- |
| 只读前置 | 步骤 0 SQL 结果归档 | `fp_account` 状态明确；旧私人表 0；`auth.users` 0；`restaurant_reviews` 156；`catalog_imports` 1 |
| 备份 | 加密 dump + SHA-256 + `pg_restore --list` + 本地隔离恢复演练 | 全部通过，指纹/行数/发布包与源库一致，才允许写入 |
| 数据保留 | 迁移后旧 dev 公开目录 | public 21 表/旧目录发布仍可读；公开包 151、`legacyFavorites` 56、旧 5 held/1 memorial 保持；旧 `fp_profiles` 仍 0 |
| 新账户 schema | 7 张 fp_account 表 + RLS、review 表、函数/权限 | 与生产同架构；anon/authenticated 不能越权；`rls_auto_enable`/`ensure_rls` 正常 |
| Auth 边界 | 3 个 Hooks、Google Staging、URL、Sessions、受邀名单 | 非受邀不能创建/获得 token；直接 Auth 发信被拒；测试邀请在旧 dev 数据库内 |
| Cloudflare 隔离 | 精确 host `/api/account/status` | 返回 200、`available:true`、`nativeBearerEnabled:true`、`nativeGoogleIdTokenEnabled:true`；`SUPABASE_URL`/`ACCOUNT_TEST_SUPABASE_URL` 均为旧 dev host |
| 负向隔离 | 其他预览 host（含 RC6.26 `f59ebc8f...`）与生产 | 其他预览 host status `available:false` / 账户接口 503 / 仍 Access 302；生产 `culipassia.com` version `3eac4deead7ae5df6c32` 与旧 RC6.25 status 未变 |
| Access | 精确域名 `/`、`/admin*`、`/api/admin/*` 仍 302/401 | 只有 `/api/account/*` 通过；路径穿越不绕过 |
| 生产保护 | 生产 Supabase/Cloudflare/Google/Resend 零改动 | 生产用户/Auth 设置无测试写入；新测试账号只出现在旧 dev |
| 费用 | Dashboard 项目 Plan | 旧 dev 为 Free；未启用 Pro/Branching/PITR；无支付方式变更 |
| Android（如适用） | 最终 Debug APK 配置 | 仅用精确测试主机参数；`aud`/`azp`/`nonce` 真机核对通过；客户端后缀白名单是否需再收紧按负责人决定 |

### 6.5 回滚与数据恢复边界

1. **改造前任何失败**：无数据变更，丢弃/保留备份即可；旧 dev 保持只读原状。
2. **仅账户 schema/配置失败**：
   - 先在 `food-passport-preview` Preview 设 `ACCOUNT_ENABLED=false`（或删除测试 `ACCOUNT_*`/`SUPABASE_*`/`ACCOUNT_TEST_*`）并 Retry deployment，账户接口全部 503/不可用；
   - 撤销精确 hostname 的 Access `/api/account/*` override，恢复 302；
   - 撤销 Resend 测试 Key，删除 Staging Web/Android Debug OAuth Client（生产 Client 未动）；Android 移除本地 Gradle 属性/重建；
   - 旧 dev 中新增的 `fp_account` 账户表为空/只含测试账号时可不做 drop（避免无谓破坏）；若必须恢复旧 dev 到改造前快照，使用步骤 1 已验证备份在**负责人批准的维护窗口**恢复到旧 dev/新项目，并记录数据影响；**不要**在复用旧 dev 上运行 `supabase/rollback/initial_migrations.sql`（会删除旧目录表）。
3. **联调结束**：撤销测试 Resend Key、删除/停用精确 Access override、移除 Cloudflare 测试变量并重试部署；旧 dev 可保持原状或按负责人决定暂停/保留；测试账号与其数据只存在于旧 dev（按测试清理流程处理），生产零影响。
4. **生产/RC6.26 回滚基线**：本轮从未改动生产；当前生产已正式发布 RC6.26 部署 `1925cba4-f1ed-4e46-9fc2-aedc085cd1c5`（build `51c8e9ba56d68d28f851`），RC6.25 部署 `f6bd7389-de0e-4697-9561-11c0e4652a75`（build `3eac4deead7ae5df6c32`）完整保留为回滚基线。

---

## 7. 任务 6：零额外费用与风险控制

- **费用**：方案 A 完全复用现有旧 dev Free 项目，不新建项目/不增加 active 数，不启用 Pro（$25/月起）、Database Branching、PITR、自定义域名或额外 Resend/Google/Cloudflare 付费功能，**$0/月**。方案 B 在 Free 组织暂停旧 dev 后新建第 2 个 active Free 项目，同样 **$0/月**；官方说明暂停项目不占 active 名额（仍以 Dashboard 实际为准，不点升级）。
- **用量**：旧 dev 初始约 11 MB（历史文档），新增账户表/快照/限流记录预计远小于 10 MB；Free 每项目 500 MB 数据库、50,000 MAU、5 GB egress/文件 1 GB 等额度充足。联调期间保持少量测试账号；长期闲置会被自动暂停，使用前 Dashboard Restore 即可（不收费）。
- **风险控制表**：

| 风险 | 控制 |
| --- | --- |
| 误执行账户迁移残留导致 `create schema fp_account` 失败 | 先执行只读 SQL 确认 schema/函数/策略/迁移历史；有残留则仅在备份验证后清理确认空对象，否则方案 B |
| 旧表与新账户表混淆 | BFF/迁移只使用 `fp_account` 与新 `fp_alpha_review_requests`；在计划与文档中标注旧 `public.fp_profiles` 等为历史表；SQL 确认旧用户表 0 行 |
| 意外把测试流量写生产 | `ACCOUNT_TEST_MODE=true` reject 生产 host；`ACCOUNT_TEST_SUPABASE_URL` 与 `SUPABASE_URL` 精确一致旧 dev；精确 `ACCOUNT_TEST_ALLOWED_HOSTS`；生产 Cloudflare/Google/Resend 不改 |
| 旧 dev service role/secret 泄露 | 只由负责人放入 Cloudflare Secret；不写入 Git/APK/聊天/截图/文档；日志不打印值；测试完成撤销测试 Key |
| 旧 dev 的遗留 publishable key 仍留在 Preview 环境 | 公开级别、旧 dev 私有表 401；作为遗留关联在获批窗口清理；`SUPABASE_PUBLISHABLE_KEY` 仅使用 public/anon key |
| Free 项目自动暂停或 Unhealthy | 联调前 Dashboard 确认状态并 Restore；备份与恢复演练通过；如项目不可用时改用方案 B（暂停+新 Free 项目） |
| 旧 dev Auth 当前开放注册 | 启用 Before User Created / Custom Access Token / Send Email 三个 Hooks 并验证非受邀拒绝后，才允许 Preview 账户开启 |
| 备份不可用/恢复失败 | 先做 `pg_dump` + SHA-256 + `pg_restore --list` + 本地隔离恢复验证；未通过不写入；备份外置 EFS，不进 Git |
| Android 客户端与服务端主机白名单一致性 | **已统一**：Android Debug 与服务端 `ACCOUNT_TEST_ALLOWED_HOSTS` 均只允许精确主机 `development-unified-account.food-passport-preview.pages.dev`（无通配/apex/其他分支子域） |
| 旧 dev 误运行旧回滚脚本 | 明确禁止运行 `supabase/rollback/initial_migrations.sql`（会删除旧 catalog 数据）；统一用备份恢复/前滚方案 |

---

## 8. 本轮已执行 / 未执行与待批准清单

**已执行（全部只读，除新增文档文件）**：

- 本地仓库/历史提交/脚本/CI/工作流只读扫描；旧种子的本地解析与 238 条现行目录完整性比对；
- 旧 dev 历史迁移源码核对（`food-passport-backend` 分支 `migration/food-passport-cloud-backend`，`b1fd254`）；
- Cloudflare Pages API 只读全量部署与环境变量键/主机统计（未改任何 Cloudflare 资源）；
- 旧 dev 公开 Data API 只读 GET（使用遗留 publishable key；仅公开表/Auth settings；未调用写 RPC、未读取私人表、未输出密钥）；
- 新增本文件与 [只读 SQL](ACCOUNT-API-DEV-SUPABASE-READONLY.sql)；对 `docs/ACCOUNT-API-REAL-INTEGRATION-SETUP.md` 做最小指引更新（禁止升级/删除旧 dev、指向本方案）；
- 只读 SQL 已在本地 PGlite 临时内存库上按历史迁移 001/002/005 重建的结构执行验证通过（无远端连接、无写入旧 dev）；`git diff --check` 通过。本轮无代码/迁移变更，不重跑账户回归基线（仍为 `npm test` 328/328、`test:workers` 17/17、`test:built` 3/3、`test:postgres` 1/1）。

**未执行**：

- 未修改任何代码/测试/迁移/Android/Cloudflare/Supabase/Google/Resend；未执行生产部署、未合并 `main`、未触碰 RC6.26 候选；未对旧 dev 执行任何 DDL/DML、删除、暂停、备份下载或配置变更。

**待负责人确认/批准（按顺序）**：

1. 在旧 dev SQL Editor 执行 [ACCOUNT-API-DEV-SUPABASE-READONLY.sql](ACCOUNT-API-DEV-SUPABASE-READONLY.sql)，提供结果摘要（特别是 `fp_account` 残留、旧私人表行数、`auth.users` 数量、迁移历史、Dashboard Hooks/Users/Plan）。
2. 确认选择 **方案 A（复用旧 dev，推荐）** 还是 **方案 B（备份验证后暂停旧 dev + 新建 Free 测试项目）**；确认不删除旧 dev、不升级付费。
3. 批准并完成旧 dev 加密备份 + 本地隔离恢复演练（提供备份 SHA/演练结论，不含密钥）。
4. 批准后按教程执行：必要时清理确认空的误迁移残留 → 应用 16 个账户迁移 → 配置 3 个 Auth Hooks/Test 邀请 → Google Staging Web/Android Debug Client → 测试 Resend Sending Key → Cloudflare `food-passport-preview` Preview 测试变量（含精确 `ACCOUNT_TEST_ALLOWED_HOSTS`）→ 精确 hostname Access `/api/account/*` override。
5. ~~确认是否要求 Android 将 Debug 白名单从后缀收紧为精确单主机~~ **已完成**：Android Debug 现仅允许精确主机 `development-unified-account.food-passport-preview.pages.dev`。
6. 之后由 Antigravity 构建精确测试地址的 Debug APK，按教程 §6 与负责人逐步开展真机联调；联调完成撤销测试 Key/override/variables。当前 2026-12-29 后续已完成：合并 RC6.26、Android 精确主机、Preview 基础变量核对与 `staging.culipassia.com` 发信域代码支持；待旧 dev 安全凭据 → 只读 SQL/加密备份/隔离恢复 → 审批迁移/开关/Access。

---

## 9. 关联文档

- [统一账户 API 真实隔离联调配置教程（第四版）](ACCOUNT-API-REAL-INTEGRATION-SETUP.md)
- [统一账户 API 隔离联调前核查报告（8 项）](ACCOUNT-API-ISOLATION-REVIEW.md)
- [统一账户 API 隔离安全整改报告（2026-12-29）](ACCOUNT-API-REMEDIATION-REPORT-2026-12-29.md)
- [统一账户 API 与 Android 对齐契约](ACCOUNT-API-ANDROID-ALIGNMENT.md)
- [历史 dev 只读核查 SQL](ACCOUNT-API-DEV-SUPABASE-READONLY.sql)
- 历史旧目录迁移参考（独立仓库分支，不作为活动代码）：`food-passport-backend` → `migration/food-passport-cloud-backend`（`docs/CLOUD-BACKEND-MIGRATION.md`、`supabase/rollback/initial_migrations.sql`）
