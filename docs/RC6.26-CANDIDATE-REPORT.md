# Culipassia Alpha 0.1 RC6.26 候选发布验收报告

日期：2026-12-28
分支：`development/hk-mo-tw-l4-classification`
状态：**候选版本已构建并部署到受控预览环境；未部署生产、未修改生产数据库/真实用户数据、未变更印章发放开关。等待负责人验收与正式发布授权。**

## 一、范围、源码与分支核对

- 基线：最新 Web 稳定分支 `origin/main` = `30be210f146335aa2ef5111405544b77b5ed519d`（RC6.25 发布记录合并提交；`git fetch origin --prune` 后确认未前进）。
- 当前开发分支提交链：
  - `30be210`（`origin/main`）：RC6.25 稳定基线，保留不动；
  - `50edbd2adb4d680911946210820ec71f33f59f05`：港澳台 L4 分类整改实现（负责人已验收）；
  - `b98ccf7`：开发交付文档（负责人已验收）；
  - `76e2015ba58ccf60c7e8657f7bd3bdfe79edd009`：RC6.26 候选版本标识（manifestVersion / 全球数据 version 更新）；
  - `309425972dcb1e075089c55370df1a2534a1086b`：最终候选构建源提交（修复 PWA 现有标签页升级时静态缓存预热队列竞态；见第六节）。
- **稳定分支与开发分支差异核对**：`git merge-base origin/main HEAD` 即 `30be210`，开发分支为其直接后继，无合并冲突；`git diff --name-status origin/main..HEAD` 仅包含本次港澳台分类整改、RC6.26 候选准备与 PWA 缓存队列修复相关文件（见候选记录与交付清单）；`data/cities/**`、`package.json`、`pnpm-lock.yaml`、`server/**`、`supabase/**`、`functions/**`、`app/account/sync.mjs`、`app/passport/config.json` 均无差异。未发现其他功能变更或数据冲突。
- 生产 RC6.25 历史基线未被覆盖：`release/releases.json`、`release/rc6.25-files.json`、`docs/RC6.25-*` 未修改；生产部署仍为 RC6.25。

## 二、分类方案与数据核对

| 项目 | RC6.25 基线 | RC6.26 候选 |
| --- | ---: | ---: |
| 现役国家/地区 `countries` | 248 | **246** |
| 归档国家 `archivedCountries` | 0 | **2**（`hk`、`mo`） |
| 现役地理映射 / 归档映射 | 248 / 0 | **246 / 2** |
| 文化分区 / 地理分区 | 25 / 35 | 25 / 35 |
| 现役国家印章 | 247 | **245** |
| 归档国家印章 | 0 | **2**（384×384） |
| L4 地方料理节点 `cuisineRegions` | 39 | **42** |
| 中国 L4 节点 | 14 | **17** |
| `countryCuisines` / `dishes` | 43 / 4 | 43 / 4 |
| 东京目录记录（可搜索/纪念/未公开） | 238（232/1/5） | 238（232/1/5，未改） |

- `data/manifest.json`：`manifestVersion = 2026-12-28-alpha-0.1-rc6.26-preview`，城市目录 `dataVersion` 保持 `tokyo-2026-12-27-rc6.25`。
- `data/global/geography.json`：`version = global-geography-2026-12-28-rc6.26-hk-mo-archive`；`archivedCountries` 与 `archivedGeographicCountryMappings` 保留 RC6.25 原始字段；`regionPolicy` 说明 246 现役 + 2 归档与 `archivedOn: 2026-12-28`。
- `data/global/cuisines.json`：`version = global-cuisine-taxonomy-2026-12-28-rc6.26-hk-mo-tw-l4`；新增 `cn.hong-kong`、`cn.macao`、`cn.taiwan` 三节点（三语名称、UNGEGN 代表城市锚点、官方来源、`reviewedOn: 2026-12-28`）；`dishes`、`countryCuisines` 未改。
- 构建后 manifest 指向 `global/geography-8a4d2698a5617f8d.json` 与 `global/cuisines-95d4d66bf85e87d7.json`。

## 三、正式美术素材与归档印章完整性复核

复核脚本输出：全部通过（`ok: true`, 0 errors）。

| 类别 | 数量/检查 | 结果 |
| --- | --- | --- |
| 品牌 V1.0 官方清单 | 清单 170 条；仓库内 `assets/brand/v1.0/` 17 个文件 + `docs/brand/v1.0/` 8 个文件（共 25 个，排除 SHA 清单自身）逐项 SHA-256 | 全部匹配 |
| 护照美术 `artwork-manifest.json` | 63 项（7 大洲徽章/56 页水印）SHA-256 与字节数 | 全部匹配 |
| 地区纪念章 `commemorative/manifest.json` | 35 枚 WebP SHA-256 | 全部匹配 |
| 史诗/传说纪念章 `epic-legendary-manifest.json` | 7 项 PNG/WebP（含世界金色变体 2 文件）SHA-256 | 全部匹配 |
| 旅程开始章 | 母版归档原图 + 显示 PNG SHA-256、尺寸 1254×1254 | 匹配 |
| 现役国家章 | 245 个 WebP 与 `countries` 除 `aq` 外完全一致；无 `hk`/`mo`/`tw.webp` | 通过 |
| 归档国家章 | `archive/countries/hk.webp`、`mo.webp`、`manifest.json`；哈希与尺寸 384×384 与清单及 RC6.25 原始文件字节一致 | 通过 |
| 相对基线素材差异 | `origin/main..HEAD -- assets` 仅 2 个 R100 重命名（`hk`/`mo` 从现役到 archive）与归档清单新增；其余正式素材零差异 | 通过 |

## 四、历史账户、snapshot v3、重印与盖章兼容性复核

- `schema/user-data-v0.3.schema.json`、`server/**`、`supabase/**`、`functions/**`、`app/account/sync.mjs` 与稳定基线零差异；用户状态 schema 仍为 v3，**无数据库迁移**。
- 使用合成 RC6.25 风格原始快照（`country:hk` 已盖章且带 `reprintId: "reprint-hk-1"`/`reprintedAt`，`country:mo` 已盖章；非真实用户数据）复核：
  - `validateUserState` valid；`accountSnapshot` 投影保留 `subjectId`、`reprintId`、`reprintedAt`；
  - `createBackupEnvelope`/`parseBackup` 往返有效且保留历史奖励与重印字段；
  - `reconcileAccount`、`mergeGuestIntoAccount`、`replaceAccountWithGuest` 均保留归档奖励/placement/reprintId；
  - `completePassportMigration` 可为缺少 `continentId` 的历史归档奖励补 `asia`，且不为旧访问行补发归档国家章。
- Node 专项 `tests/archive-compatibility.test.mjs` 8/8 通过：归档目录隔离/标题、归档锚点/素材路径、新发放阻断（`hk`/`mo`/`tw`）、旧奖励放置/重印/备份/同步/替换/迁移、访问删除与纪念章重算不被归档旧章阻断、未来 `cn.*` L4 目录校验通过及 `hk`/`mo`/`tw` 国家被拒、归档清单篡改拒绝。
- 隔离 PostgreSQL 首次写入测试 1/1 通过；workerd 运行时 13/13、构建冒烟 3/3 通过。**未读取或修改任何真实账户/真实用户数据**。

## 五、最终构建与全量回归测试

构建源提交：`309425972dcb1e075089c55370df1a2534a1086b`（LF Git 源码在临时干净 worktree 重建，无工作区污染）
候选受限构建：`a226739035610f80fbfc`（`node scripts/build-restricted.mjs`，449 文件；`_worker.js` SHA-256 `9BDCCF0B985A4B0F1D18D1C4A4D094ED6F5F719E8536C9454246DBF42250F27B`；文件清单见 `release/rc6.26-candidate-files.json`）
预览构建命令与本地受限构建相同；标准 `data:build` 通过（`232 searchable stores, 1 memorial entries (tokyo-2026-12-27-rc6.25)`）。

| 项目 | 命令/方式 | 结果 |
| --- | --- | --- |
| Node.js 完整回归 | `npm test` | **313/313 通过**，0 失败、0 跳过 |
| 数据校验 | `npm run data:validate` | 通过：238 unique stable IDs / 238 records；246 现役 + 2 归档；42 地方料理节点 |
| 数据构建 | `npm run data:build` | 通过；232 可搜索门店，1 条纪念条目，数据版本 `tokyo-2026-12-27-rc6.25` |
| 受限候选构建 | `node scripts/build-restricted.mjs` | 通过；构建 `a226739035610f80fbfc`，449 文件（LF 源重建可复现） |
| workerd 真实运行时 | `pnpm run test:workers` | 4 文件 / **13 项通过** |
| workerd 构建产物冒烟 | `pnpm run test:built` | 1 文件 / **3 项通过**（含归档 WebP 服务、离线预缓存清单、246+2/42 数据） |
| 隔离 PostgreSQL | `pnpm run test:postgres` | **1/1 通过** |
| 管理后台浏览器 | `pnpm run test:admin-ui` | **17 项通过** |
| 探索 UI | `node tests/exploration-ui.mjs` | **8 组通过**（desktop/android/firefox/webkit/iphone + denied/timeout/restricted） |
| 品牌与 PWA | `node tests/brand-ui.mjs`（基线 `BRAND_BASELINE_DIST` 指向 RC6.25 LF 构建 `3eac...`） | 5 环境通过；PWA 升级（重新打开、已有标签页）、安装性、缓存图标与本地数据保留、等待 Worker/稍后/同意/多标签保护均通过 |
| Edge 与游客 | `node tests/alpha-ui.mjs` | 通过（游客提示、三语内存偏好、邀请限制、审核草稿、390px 布局） |
| 移动端账户护照 UI | `node tests/stamp-drawer-ui.mjs` | 通过（跨护照盖章、重印、账户同步） |
| 归档兼容预览 | `node tests/archive-compatibility-ui.mjs`（acceptance 命名空间 `food-passport-acceptance-rc626-hkmotw-local`，`--offline`，Playwright Chromium） | **3 项通过**：桌面 1366×900、Pixel 7、加载失败回退与 manifest 缓存刷新 |
| 截图验收 | `node tests/rc626-screenshots.mjs` | 52 张 WebP 截图生成并通过脚本内断言（见 `docs/previews/rc6.26/README.md`） |
| 依赖检查 | `npm ls --depth=0` | 通过；`package.json`/锁文件无变更 |
| 美术/快照专项审计 | 脚本复核（见第三、四节） | 全部通过 |

说明：

- 以上浏览器测试均为 Playwright 桌面/设备模拟，**不是真实手机**；真实 iOS/Android 实体设备未测试。
- `tests/legacy-migration-ui.mjs` 本轮尝试运行时被现有测试服务器对 Edge 产生的 `https://culipassia.com/cdn-cgi/rum` 请求误拦截导致读取缺失本地文件（非产品页面流程/非 RC6.25 最终回归套件的必需项），未列入通过清单；不影响本次产品回归结论。
- 未执行生产数据库、真实账户、真实 Google OAuth 写入或线上部署；本轮所有测试使用本地构建与隔离/模拟环境。

## 六、候选准备期间修复的回归问题

全量回归在 `brand-ui` 的“已有标签页升级”场景发现旧版本 `food-passport-public:` 缓存未被清理（2 个公共缓存而非 1 个）：旧页面 `controllerchange` 发出的旧 build 预热请求尚未结束时，重载后的新页面发出的新 build 预热请求被 `warming ??=` 忽略，导致旧缓存未被 `retireStaticCaches` 清除。已在 `scripts/offline-worker.js` 中队列化后续预热请求（保留最新请求并在当前预热完成后执行退休/预热），同时让 `tests/brand-ui.mjs` 等待新缓存预热与旧公共缓存退休完成再断言。该修复仅影响 PWA 静态缓存清理队列，不改变用户数据、分类数据、奖励规则或发放开关；包含该修复的源提交为 `3094259`，候选构建 `a226...`。

## 七、受控预览部署

- 项目：`food-passport-preview`（Cloudflare Pages 独立预览项目；与生产项目 `food-passport` 分离，生产项目仍为 Direct Upload）。
- 环境：`preview`；分支：`development/hk-mo-tw-l4-classification`；源提交：`309425972dcb1e075089c55370df1a2534a1086b`。
- 部署 ID：`eedcf67d-335d-4b90-93ea-778f256d7565`；创建时间 `2026-12-28T12:06:03Z`；阶段 `deploy` / `success`；GitHub 分支推送触发项目既定构建命令 `node scripts/build-restricted.mjs`。
- 实际可访问预览地址（受控，需既有 Cloudflare Access 授权登录）：
  - 固定部署地址：`https://eedcf67d.food-passport-preview.pages.dev/`
  - 分支别名：`https://development-hk-mo-tw-l4-clas.food-passport-preview.pages.dev/`
- HTTP 核验（未携带 Access 会话）：固定地址与分支别名均返回 `302` 到 `https://tight-poetry-e14f.cloudflareaccess.com/cdn-cgi/access/login/...`，证明预览已上线且固有 Access 保护正常；因 Access 保护，命令行无法匿名读取预览 `/version.json`。本地 LF 源提交 `3094259` 的受限构建复现为 `a226739035610f80fbfc`，与预览构建使用相同命令与源。
- 生产未改动核验：Cloudflare API 确认项目 `food-passport` 当前 production deployment 仍为 `f6bd7389-de0e-4697-9561-11c0e4652a75`（分支 `main`、源 `99f3805`）；`https://culipassia.com/version.json` 仍返回 build `3eac4deead7ae5df6c32`、manifestVersion `2026-12-27-alpha-0.1-rc6.25-preview`；根路径响应头 `X-Food-Passport-Build: 3eac4deead7ae5df6c32`。未改 Cloudflare 环境变量、Access、DNS、域名绑定、Supabase、数据库或真实用户数据。

## 八、截图材料

路径：`docs/previews/rc6.26/`（52 张 WebP，约 4.5 MB；说明与索引见该目录 `README.md`；全分辨率 PNG 原图保存在仓库外 `..\rc626-candidate\screenshots-png\`）。

| 类别 | 文件模式 | 数量 |
| --- | --- | ---: |
| 地球仪世界视角：桌面/移动 × 三语 × 深浅色 | `explore-globe-{desktop,mobile}-{zh-CN,en-US,ja-JP}-{dark,light}.webp` | 12 |
| 地球仪层级：桌面/移动 × world/region/country/local | `globe-levels-{desktop,mobile}-{01-world,02-region,03-country,04-local}.webp` | 8 |
| 餐厅目录与高级筛选：桌面/移动 × 三语 × 深浅色 | `directory-filters-{desktop,mobile}-{zh-CN,en-US,ja-JP}-{dark,light}.webp` | 12 |
| 筛选生效示例 | `directory-filter-active-{desktop,mobile}-{dark,light}.webp` | 4 |
| 护照历史归档章对比（RC6.25 前 vs RC6.26 后） | `passport-stamps-{desktop,mobile}-{dark,light}-{RC6.25-before,RC6.26-after}.webp` | 8 |
| 已获得章抽屉对比 | `passport-drawer-placed-{desktop,mobile}-{RC6.25-before,RC6.26-after}.webp` | 4 |
| 未获得国家章目录对比（247 → 245） | `passport-unearned-{desktop,mobile}-{RC6.25-before,RC6.26-after}.webp` | 4 |

截图使用本地构建与合成 mock 账户快照：历史 `country:hk`/`country:mo` 已盖章并含重印记录；RC6.25 基线构建 `3eac4deead7ae5df6c32`、RC6.26 候选构建 `a226739035610f80fbfc`。截图不含个人信息，未连接真实账户。

## 九、Android 统一交付清单

供 Antigravity 使用的统一交接包在 **`docs/android-handoff/rc6.26/`**：

- `README.md`：统一交付清单、版本/构建/预览标识、数据事实、文件清单与规则。
- `data/`：构建后的正式数据与 manifest（`manifest.json`、`global/geography-8a4d2698a5617f8d.json`、`global/cuisines-95d4d66bf85e87d7.json`、`cities/tokyo/tokyo-2026-12-27-rc6.25.json` 等）。
- `assets/passports/stamps/archive/countries/`：`hk.webp`、`mo.webp`、`manifest.json`。
- `contract/`：`user-data-v0.3.schema.json`、`DATA-CONTRACT.md`、`ACCOUNT-SYNC-CONTRACT.md`。
- `ANDROID-DEV-TASKS.md`：Android 开发代理完整 13 项任务清单与验收标准。
- `SHA256SUMS.txt`：交接包文件校验和（不包含自身）。

Android 侧尚未实现、未测试、未验收；不得标记为已验收。

## 十、RC6.26 候选发布记录与完整回滚方案

- 候选记录：`release/rc6.26-candidate.json`（状态 `candidate-preview`；`production.deployed = false`；源提交 `3094259`；构建 `a226739035610f80fbfc`；预览部署 `eedcf67d-335d-4b90-93ea-778f256d7565`；未写入 `release/releases.json` 的生产发布登记，避免被 `deploy-cloudflare.mjs` 误当已登记生产包部署）。
- 候选文件清单：`release/rc6.26-candidate-files.json`（449 个文件的 SHA-256，与受限构建逐文件一致）。
- **预览/候选回滚**：候选未触及生产。如需撤销预览，只需停止使用/在 Cloudflare 预览项目删除该预览部署；本地代码回退到 RC6.25 基线 `30be210` 或按顺序 revert `3094259`、`76e2015`、`b98ccf7`、`50edbd2`。恢复现役 `hk`/`mo` 素材需将归档目录文件移回 `assets/passports/stamps/countries/`（git revert 会完整恢复 R100 重命名）。
- **未来正式发布后的应用回滚目标**：RC6.25 生产部署 `f6bd7389-de0e-4697-9561-11c0e4652a75`（源 `99f3805`、构建 `3eac4deead7ae5df6c32`、447 文件、ZIP SHA-256 `E069891BA6284E7B2B8C6C600868F7ACE37AE54791209916A8C809750CF49B7A`），前一个 RC6.24 部署 `affed55e-ce72-4606-a4cd-74663e900598`（构建 `cb3b3979a7c650646eb4`）仍在 Cloudflare 记录中。
  - 当前实际生效命令（仅在负责人另行批准正式发布并发生异常后使用）：`node scripts/deploy-cloudflare.mjs verify rc6.25` 后 `node scripts/deploy-cloudflare.mjs rollback rc6.25 --yes`（或 Cloudflare Pages Dashboard 回滚到 `f6bd7389-de0e-4697-9561-11c0e4652a75`）。
  - 数据库/用户数据：RC6.26 无 schema、Auth、RLS、云端环境变量或数据库迁移；回滚只需切换静态站点部署，不清理或降级用户数据。用户状态 v3 与历史 `country:hk`/`country:mo` 奖励、位置、重印记录在 RC6.25 与 RC6.26 均兼容。
  - 预览项目 `food-passport-preview` 与生产项目 `food-passport` 独立；预览回滚不影响生产域名 `culipassia.com` / `foodpassport.net`。
- **本轮未做**：未部署生产、未登记生产 ZIP、未执行 `deploy-cloudflare.mjs deploy`、未修改 `release/releases.json` 的 RC6.25/RC6.26 生产条目、未触碰生产数据库/真实用户数据/印章开关。

## 十一、验收结论与待办

- 已完成：分支/稳定分支冲突核对、全部正式美术与归档素材复核、历史账户/快照 v3/重印/盖章复核、最终构建与全量回归、受控预览部署与可访问地址、桌面/移动三语/深浅色/地球仪层级/筛选/护照印章对比截图、RC6.26 候选记录与回滚方案、Android 统一交接包。
- 尚未完成/需负责人处理：负责人访问受控预览（Cloudflare Access 登录）进行人工验收；真实 iOS/Android 真机验证；Android 客户端同步与独立验收（Antigravity / Android 侧）；正式发布审批、生产 ZIP 登记与部署（未获授权，本轮不执行）。
- 候选发布记录与预览部署完成后停止，不进行任何生产部署。
