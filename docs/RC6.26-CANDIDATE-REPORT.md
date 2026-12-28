# Culipassia Alpha 0.1 RC6.26 候选发布验收报告（含地球仪归属整改 r2）

日期：2026-12-28
分支：`development/hk-mo-tw-l4-classification`
状态：**候选版本（地球仪归属整改后）已重新构建并部署受控预览；未部署生产、未修改生产数据库/真实用户数据、未变更印章发放开关。等待负责人重新验收与正式发布授权。**

> 2026-12-29 更新：本候选已获负责人验收并正式发布。生产部署 `1925cba4-f1ed-4e46-9fc2-aedc085cd1c5`，构建 `51c8e9ba56d68d28f851`；正式发布报告见 [RC6.26-RELEASE-REPORT.md](RC6.26-RELEASE-REPORT.md)。以下保留候选时点记录，其中“未部署生产/等待授权”等表述为当时状态。

## 一、范围、源码与分支核对

- 基线：最新 Web 稳定分支 `origin/main` = `30be210f146335aa2ef5111405544b77b5ed519d`（RC6.25 发布记录合并提交；`git fetch origin --prune` 后确认未前进）。
- 当前开发分支提交链：
  - `30be210`（`origin/main`）：RC6.25 稳定基线，保留不动；
  - `50edbd2adb4d680911946210820ec71f33f59f05`：港澳台 L4 分类整改实现（负责人已验收）；
  - `b98ccf7992c44bcb80d887c6811ce2bbb3b76378`：开发交付文档（负责人已验收）；
  - `76e2015ba58ccf60c7e8657f7bd3bdfe79edd009`：RC6.26 候选版本标识（manifestVersion / 全球数据 version 更新）；
  - `309425972dcb1e075089c55370df1a2534a1086b`：PWA 现有标签页升级静态缓存预热队列修复（第一版候选）；
  - `1a6365d61ee8cf82d3e4bf803483fb9c25306d57`：第一版候选报告/预览记录/截图/Android 交接包；
  - `db2f900d3c42dd75ddef4edb4bd8a5dbd4a1bec2`：**本次地球仪渲染归属整改与最终候选构建源提交**。
- **稳定分支与开发分支差异核对**：`git merge-base origin/main HEAD` 即 `30be210`，开发分支为其直接后继，无合并冲突；`git diff --name-status origin/main..HEAD` 仅包含本次港澳台分类整改、RC6.26 候选准备、PWA 缓存队列修复与地球仪归属修复相关文件；`data/cities/**`、`package.json`、`pnpm-lock.yaml`、`server/**`、`supabase/**`、`functions/**`、`app/account/sync.mjs`、`app/passport/config.json` 与 `assets/maps/**` 均无差异。未发现其他功能变更或数据冲突。
- 生产 RC6.25 历史基线未被覆盖：`release/releases.json`、`release/rc6.25-files.json`、`docs/RC6.25-*` 未修改；生产部署仍为 RC6.25。

## 二、分类方案与数据核对

| 项目 | RC6.25 基线 | RC6.26 候选 |
| --- | ---: | ---: |
| 现役国家/地区 `countries` | 248 | **246** |
| 归档国家 `archivedCountries` | 0 | **2**（`hk`、`mo`） |
| 现役地理映射 / 归档映射 | 248 / 0 | **246 / 2** |
| 文化分区 / 地理分区 | 25 / 35 | 25 / 35（未改） |
| 现役国家印章 | 247 | **245** |
| 归档国家印章 | 0 | **2**（384×384） |
| L4 地方料理节点 `cuisineRegions` | 39 | **42** |
| 中国 L4 节点 | 14 | **17** |
| `countryCuisines` / `dishes` | 43 / 4 | 43 / 4 |
| 东京目录记录（可搜索/纪念/未公开） | 238（232/1/5） | 238（232/1/5，未改） |

- `data/manifest.json`：`manifestVersion = 2026-12-28-alpha-0.1-rc6.26-preview`，城市目录 `dataVersion` 保持 `tokyo-2026-12-27-rc6.25`。
- `data/global/geography.json`：`version = global-geography-2026-12-28-rc6.26-hk-mo-tw-ownership`；`archivedCountries` 与 `archivedGeographicCountryMappings` 保留 RC6.25 原始字段；`regionPolicy` 说明 246 现役 + 2 归档与 `archivedOn: 2026-12-28`；新增 `mapOwnership`（`unifiedCountryId:"cn"`、`HKG/MAC/TWN → cn`、policy）。
- `data/global/cuisines.json`：`version = global-cuisine-taxonomy-2026-12-28-rc6.26-hk-mo-tw-l4`；新增 `cn.hong-kong`、`cn.macao`、`cn.taiwan` 三节点（三语名称、UNGEGN 代表城市锚点、官方来源、`reviewedOn: 2026-12-28`）；`dishes`、`countryCuisines` 未改。
- 构建后 manifest 指向 `global/geography-b5d7287952837eab.json`、`global/cuisines-95d4d66bf85e87d7.json`、`global/cameraIndex-e35ccd0e69a74b94.json`。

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
| 地图原始素材 | `assets/maps/ne-50m-admin0.geojson` 与 `assets/maps/country-ownership.png` 字节未改（详见第七节哈希） | 通过 |
| 相对基线素材差异 | `origin/main..HEAD -- assets` 仅 2 个 R100 重命名（`hk`/`mo` 从现役到 archive）与归档清单新增；其余正式素材零差异 | 通过 |

## 四、历史账户、snapshot v3、重印与盖章兼容性复核

- `schema/user-data-v0.3.schema.json`、`server/**`、`supabase/**`、`functions/**`、`app/account/sync.mjs` 与稳定基线零差异；用户状态 schema 仍为 v3，**无数据库迁移**。
- 使用合成 RC6.25 风格原始快照（`country:hk` 已盖章且带 `reprintId: "reprint-hk-1"`/`reprintedAt`，`country:mo` 已盖章；非真实用户数据）复核：
  - `validateUserState` valid；`accountSnapshot` 投影保留 `subjectId`、`reprintId`、`reprintedAt`；
  - `createBackupEnvelope`/`parseBackup` 往返有效且保留历史奖励与重印字段；
  - `reconcileAccount`、`mergeGuestIntoAccount`、`replaceAccountWithGuest` 均保留归档奖励/placement/reprintId；
  - `completePassportMigration` 可为缺少 `continentId` 的历史归档奖励补 `asia`，且不为旧访问行补发归档国家章。
- Node 专项 `tests/archive-compatibility.test.mjs` 8/8 通过；地球仪归属整改不改变归档国家章/历史奖励/快照 v3/同步/重印/纪念章兼容语义（仍由同套测试与浏览器归档验收覆盖）。
- 隔离 PostgreSQL 首次写入测试 1/1 通过；workerd 运行时 13/13、构建冒烟 3/3 通过。**未读取或修改任何真实账户/真实用户数据**。

## 五、最终构建与全量回归测试（整改后源码 `db2f900`）

构建源提交：`db2f900d3c42dd75ddef4edb4bd8a5dbd4a1bec2`（LF Git 源码在临时干净 worktree 重建）
候选受限构建：`51c8e9ba56d68d28f851`（`node scripts/build-restricted.mjs`，**450 文件**；`_worker.js` SHA-256 `5B8D7702934011D22F98AD96FA70B8C0D673B17F0DC8F36AF3F3224ADADAEE7B`；文件清单见 `release/rc6.26-candidate-files.json`）
标准 `data:build` 通过（`232 searchable stores, 1 memorial entries (tokyo-2026-12-27-rc6.25)`）。

| 项目 | 命令/方式 | 结果 |
| --- | --- | --- |
| Node.js 完整回归 | `npm test` | **317/317 通过**，0 失败、0 跳过（新增 4 项地图归属专项） |
| 地图归属 Node 专项 | `node --test tests/map-ownership.test.mjs` | **4/4 通过**（原始几何/PNG 哈希、PNG raw rasterId 采样、归属解析、颜色、校验、未来 L4） |
| 地图归属浏览器专项 | `node tests/map-ownership-ui.mjs` | **通过**：桌面 1366×900/Pixel 7 × dark/light 的选中/取消选中像素分类、local 层级、单击台湾拾取进入中国 L3、无归档标签、未来中国 L4 标签/锚点/聚焦/筛选/三语 |
| 数据校验 | `npm run data:validate` | 通过：238 unique stable IDs / 238 records；246 现役 + 2 归档；42 地方料理节点；`mapOwnership` 校验通过 |
| 数据构建 | `npm run data:build` | 通过；232 可搜索门店，1 条纪念条目，数据版本 `tokyo-2026-12-27-rc6.25`；cameraIndex 归属 `TWN`/`CHN`/`MAC`/`HKG` 均为 `cn` |
| 受限候选构建 | `node scripts/build-restricted.mjs` | 通过；构建 `51c8e9ba56d68d28f851`，450 文件（LF 源重建可复现） |
| workerd 真实运行时 | `pnpm run test:workers` | 4 文件 / **13 项通过** |
| workerd 构建产物冒烟 | `pnpm run test:built` | 1 文件 / **3 项通过** |
| 隔离 PostgreSQL | `pnpm run test:postgres` | **1/1 通过** |
| 管理后台浏览器 | `pnpm run test:admin-ui` | **17 项通过** |
| 探索 UI | `node tests/exploration-ui.mjs` | **8 组通过**（desktop/android/firefox/webkit/iphone + denied/timeout/restricted） |
| 品牌与 PWA | `node tests/brand-ui.mjs`（基线 `BRAND_BASELINE_DIST` 指向 RC6.25 LF 构建 `3eac...`） | 5 环境 + PWA 升级（重新打开、已有标签页）+ 等待 Worker/稍后/同意/多标签保护通过 |
| Edge 与游客 | `node tests/alpha-ui.mjs` | 通过 |
| 移动端账户护照 UI | `node tests/stamp-drawer-ui.mjs` | 通过 |
| 归档兼容预览 | `node tests/archive-compatibility-ui.mjs`（acceptance 命名空间 `food-passport-acceptance-rc626-ownership-local`，`--offline`） | **3 项通过**：桌面 1366×900、Pixel 7、加载失败回退与 manifest 缓存刷新 |
| 截图验收 | `node tests/rc626-screenshots.mjs` + `node tests/rc626-map-fix-screenshots.mjs` | 主集 52 张 + 归属整改前后对比 24 张 WebP 生成，脚本断言通过 |
| 依赖检查 | `npm ls --depth=0` | 通过；`package.json`/锁文件无变更 |
| 美术/地图/快照审计 | 脚本复核（见第三、四、七节） | 全部通过 |

说明：

- 以上浏览器测试均为 Playwright 桌面/设备模拟，**不是真实手机**；真实 iOS/Android 实体设备未测试。
- `tests/legacy-migration-ui.mjs` 在更早候选测试中被现有测试服务器对 Edge 产生的 `https://culipassia.com/cdn-cgi/rum` 请求误拦截（非产品页面流程/非必需套件），未列入通过清单；不影响本次产品回归结论。
- 未执行生产数据库、真实账户、真实 Google OAuth 写入或线上部署；所有测试使用本地构建与隔离/模拟环境。

## 六、第一版候选准备期间修复的 PWA 缓存回归

全量回归在 `brand-ui` 的“已有标签页升级”场景发现旧版本 `food-passport-public:` 缓存未被清理（2 个公共缓存而非 1 个）：旧页面 `controllerchange` 发出的旧 build 预热请求尚未结束时，重载后的新页面发出的新 build 预热请求被 `warming ??=` 忽略，导致旧缓存未被 `retireStaticCaches` 清除。已在 `scripts/offline-worker.js` 中队列化后续预热请求，同时让 `tests/brand-ui.mjs` 等待新缓存预热与旧公共缓存退休完成再断言。该修复仅影响 PWA 静态缓存清理队列，不改变用户数据、分类数据、奖励规则或发放开关；源提交 `3094259`。

## 七、地球仪渲染归属整改（负责人预览退回修复）

第一版 RC6.26 预览（源 `3094259`，构建 `a226739035610f80fbfc`，部署 `eedcf67d-335d-4b90-93ea-778f256d7565`）经负责人人工预览发现：**选中/聚焦中国后中国大陆呈灰蓝色高亮，但台湾仍呈独立亮蓝色**，香港/澳门也未按统一国家归属着色。人工验收暂不通过；已按以下方案整改并重新交付。

### 根因

- 原始 Natural Earth 地图为四个独立 feature：`TWN` rasterId `46`、`CHN` rasterId `196`、`MAC` rasterId `197`、`HKG` rasterId `198`。
- 旧版 `cameraOwners` 直接用 `iso3 → countries` 查国家：`TWN` 无对应现役国家返回 `undefined`，`HKG`/`MAC` 解析到归档国家，`CHN` 解析到 `cn`；`highlightedCountry()` 返回 `CHN` 且像素渲染只把 `CHN` 的 rasterId `196` 放进 `selected`，因此只有中国大陆进入高亮色，台湾保持亮蓝、港澳按归档/未知处理。
- 矢量模式高亮也按 `feature.properties.iso3 === selectedIso` 只选 `CHN`；聚焦覆盖率只取 `CHN` 单一 feature；点击拾取无法将港澳台解析到 `cn`。

### 修复内容（源提交 `db2f900`）

- 新增 `app/globe/ownership.mjs`：共享产品地图归属解析（overrides 优先于 raw ISO3，只映射到现役国家）；`buildMapOwnershipIndex` 生成 `owner ↔ product country`、`ownersByCountry`、`featuresByCountry`；`selectedOwnersForCountry("cn") = [46,196,197,198]`。
- `data/global/geography.json` 新增 `mapOwnership`（`unifiedCountryId:"cn"`、`featureCountryOverrides:{HKG:"cn",MAC:"cn",TWN:"cn"}`、policy）；`validateGlobalTaxonomy` 强制校验，禁止指向归档/台湾目标；`generate-data.mjs` 校验 override feature 存在并在 cameraIndex 每项输出 `countryId`（原始 `iso3`/`owner`/`points` 保留）。
- `app/globe/pixels.mjs` 抽出共享 `globeOwnerColor`/颜色常量（海洋 `[6,30,56]`、未选中 `[82,192,235]`、高亮 `[102,163,171]`），保持 `selected.has(owner)` 与光照规则；`draw()` 传入中国全部四个 owner。
- `app/explore.mjs`：`updateGeography` 使用产品归属索引；`countryAt` 对台北/高雄/香港/澳门/北京/上海均返回 `cn`；`highlightedCountry` 返回产品 countryId；像素高亮集合为中国全部四个 owner；矢量模式填充与高亮边界使用同一产品归属；中国聚焦/覆盖率使用 `projectedCountries` 合并四 feature bounds；国家级视角新增单击拾取（360ms 避开双击缩放），点击相关区域进入中国 L3 节点；`globeDiagnostics` 增加 `highlighted`/`selectedOwners`/`canvas` 供验证；新增 `window.foodPassportExplore.pickCountryAt(lat,lon)`。
- `app/globe/camera.mjs` 新增 `projectedCountries`；`app/catalog/domain.mjs` 既有 L4 锚点/探索光点逻辑保持（`cn.hong-kong`/`cn.macao`/`cn.taiwan` 锚点与地方料理光点可用）。
- **未改动原始地理与素材**：`assets/maps/ne-50m-admin0.geojson` SHA-256 `6438fcde55ec409c5dbc81f20ba7a168d9a5b654897a908aacfd5297d095bcb2`、`assets/maps/country-ownership.png` SHA-256 `3dc272f53ca95c3ea7f38f378b74873702919d5536d25fd722bf06276c6a6239` 与 RC6.25 基线字节一致；四 feature 多边形数/外环点（TWN 2/68、CHN 13/2662、HKG 3/39、MAC 1/9）未改；未删除多边形或修改海岸线。
- 保留 246 现役 L3、42 L4、245 现役国家章、2 归档印章及历史印章/快照 v3 兼容机制。

### 专项验证

- `tests/map-ownership.test.mjs`（4/4）：原始几何/PNG 哈希与多边形数量；PNG 解码采样 raw rasterId（台北/高雄 46、香港 198、澳门 197、北京/上海/海南 196、东京 136）经归属索引解析（港澳台→`cn`、东京→`jp`，永不返回 `hk`/`mo`/`tw`）；`globeOwnerColor` 选中/未选中四者一致；`validateGlobalTaxonomy` 强制 `mapOwnership`；未来中国 L4 合成餐厅的独立锚点/本地筛选/探索摘要 1 个中国。
- `tests/map-ownership-ui.mjs`（通过）：桌面 1366×900 与 Pixel 7 × dark/light；选中中国时大陆与台湾画布像素均分类为 highlight、取消选中（返回 region）两者均恢复 land、local 层级仍统一高亮；单击台湾拾取进入中国 L3（`filter.id="cn"`、标题「中餐」）；无 hk/mo/tw 标签；路由注入未来 `cn.hong-kong`/`cn.macao`/`cn.taiwan` 餐厅行后 local 标签/快捷键存在、锚点坐标精确、聚焦台湾中心约 25.08/121.52、筛选/三语标题正确、返回上一级保持统一高亮。
- 完整回归恢复/通过（见第五节）；原归档/印章/账户/三语/深浅色/移动端验证继续通过。
- 规范文档：`docs/MAP-OWNERSHIP.md`（完整归属/着色/拾取/聚焦/L4/历史边界/Android 要求）。

## 八、受控预览部署（整改后）

- 项目：`food-passport-preview`（Cloudflare Pages 独立预览项目；与生产项目 `food-passport` 分离）。
- 环境：`preview`；分支：`development/hk-mo-tw-l4-classification`；源提交：`db2f900d3c42dd75ddef4edb4bd8a5dbd4a1bec2`。
- 部署 ID：`fada7a44-30de-4cbe-a704-2d20639c287e`；创建时间 `2026-12-28T12:29:30Z`；阶段 `deploy` / `success`；GitHub 分支推送触发项目既定构建命令 `node scripts/build-restricted.mjs`。
- 实际可访问预览地址（受控，需既有 Cloudflare Access 授权登录）：
  - 固定部署地址：`https://fada7a44.food-passport-preview.pages.dev/`
  - 分支别名：`https://development-hk-mo-tw-l4-clas.food-passport-preview.pages.dev/`
- HTTP 核验（未携带 Access 会话）：固定地址与分支别名均返回 `302` 到 `https://tight-poetry-e14f.cloudflareaccess.com/cdn-cgi/access/login/...`；因 Access 保护，命令行无法匿名读取预览 `/version.json`。本地 LF 源提交 `db2f900` 的受限构建复现为 `51c8e9ba56d68d28f851`，与预览构建使用相同命令与源。
- 第一版预览 `eedcf67d-335d-4b90-93ea-778f256d7565`（源 `3094259`、构建 `a226...`）已被本次整改取代（保留为历史对比部署，不再用于验收）。
- 生产未改动核验：Cloudflare API 确认项目 `food-passport` 当前 production deployment 仍为 `f6bd7389-de0e-4697-9561-11c0e4652a75`（分支 `main`、源 `99f3805`）；`https://culipassia.com/version.json` 仍返回 build `3eac4deead7ae5df6c32`、manifestVersion `2026-12-27-alpha-0.1-rc6.25-preview`；根路径响应头 `X-Food-Passport-Build: 3eac4deead7ae5df6c32`。未改 Cloudflare 环境变量、Access、DNS、域名绑定、Supabase、数据库或真实用户数据。

## 九、截图材料

路径：`docs/previews/rc6.26/`（主集 52 张约 4.5 MB，整改后已用构建 `51c8e9ba56d68d28f851` 重新生成）+ `docs/previews/rc6.26/map-fix/`（整改前后对比 24 张约 2.1 MB；说明见该目录 `README.md`；全分辨率 PNG 原图保存在仓库外 `..\rc626-candidate\screenshots-png\`）。

| 类别 | 文件模式 | 数量 |
| --- | --- | ---: |
| 地球仪世界视角：桌面/移动 × 三语 × 深浅色 | `explore-globe-{desktop,mobile}-{zh-CN,en-US,ja-JP}-{dark,light}.webp` | 12 |
| 地球仪层级：桌面/移动 × world/region/country/local | `globe-levels-{desktop,mobile}-{01-world,02-region,03-country,04-local}.webp` | 8 |
| 餐厅目录与高级筛选：桌面/移动 × 三语 × 深浅色 | `directory-filters-{desktop,mobile}-{zh-CN,en-US,ja-JP}-{dark,light}.webp` | 12 |
| 筛选生效示例 | `directory-filter-active-{desktop,mobile}-{dark,light}.webp` | 4 |
| 护照历史归档章对比（RC6.25 前 vs RC6.26 后） | `passport-stamps-{desktop,mobile}-{dark,light}-{RC6.25-before,RC6.26-after}.webp` | 8 |
| 已获得章抽屉对比 | `passport-drawer-placed-{desktop,mobile}-{RC6.25-before,RC6.26-after}.webp` | 4 |
| 未获得国家章目录对比（247 → 245） | `passport-unearned-{desktop,mobile}-{RC6.25-before,RC6.26-after}.webp` | 4 |
| **地球仪归属整改前后对比** | `map-fix/map-fix-{before,after}-{desktop,mobile}-{dark,light}-{01-world,02-east-asia,03-china-local}.webp` | **24** |

- 整改前对比截图使用被退回候选构建 `a226739035610f80fbfc`；整改后使用当前候选 `51c8e9ba56d68d28f851`；对比场景覆盖 world、东亚/中国选中视角、中国 local 视角（聚焦湖南使台湾入镜），桌面/移动 × dark/light。
- 截图使用本地构建与合成 mock 账户快照（历史 `country:hk` 已盖章重印、`country:mo` 已盖章）；不含个人信息，未连接真实账户。

## 十、Android 统一交付清单（已更新整改规则）

供 Antigravity 使用的统一交接包在 **`docs/android-handoff/rc6.26/`**：

- `README.md`：统一交付清单、新构建/源提交/预览/数据版本（整改后）、文件清单与规则。
- `data/`：整改后正式构建数据与 manifest（`manifest.json`、`global/geography-b5d7287952837eab.json`、`global/cuisines-95d4d66bf85e87d7.json`、`global/cameraIndex-e35ccd0e69a74b94.json`、`cities/tokyo/tokyo-2026-12-27-rc6.25.json` 等）。
- `assets/passports/stamps/archive/countries/`：`hk.webp`、`mo.webp`、`manifest.json`（未改）。
- `contract/`：`user-data-v0.3.schema.json`、`DATA-CONTRACT.md`、`ACCOUNT-SYNC-CONTRACT.md`、**新增 `MAP-OWNERSHIP.md`**。
- **新增 `NOTICE-MAP-OWNERSHIP-FIX.md`**：给 Antigravity 的最终修复规则通知（覆盖旧交接包中 HKG/MAC 地图归属归档元数据的旧表述）。
- `ANDROID-DEV-TASKS.md`：已更新地图归属/着色/点击拾取/未来 L4/验证条目（13 项任务）。
- `SHA256SUMS.txt`：交接包 16 个文件校验和（已按整改后文件重新生成并校验通过）。

Android 侧尚未实现、未测试、未验收；不得标记为已验收。Android 开发代理需按新通知与 `contract/MAP-OWNERSHIP.md` 同步最终修复规则并独立验收。

## 十一、RC6.26 候选发布记录与完整回滚方案

- 候选记录：`release/rc6.26-candidate.json`（`revision: "r2-globe-ownership-fix"`；源提交 `db2f900`；构建 `51c8e9ba56d68d28f851`；预览部署 `fada7a44-30de-4cbe-a704-2d20639c287e`；`production.deployed = false`；记录被退回候选 `3094259`/`a226`/`eedcf67d` 作为 `previousCandidate`；未写入 `release/releases.json` 的生产发布登记，避免被 `deploy-cloudflare.mjs` 误当已登记生产包部署）。
- 候选文件清单：`release/rc6.26-candidate-files.json`（整改后 **450** 个文件的 SHA-256，与受限构建 `51c8...` 逐文件一致）。
- **预览/候选回滚**：候选未触及生产。如需撤销预览，只需停止使用/在 Cloudflare 预览项目删除该预览部署；本地代码回退到 RC6.25 基线 `30be210` 或按顺序 revert `db2f900`、`1a6365d`、`3094259`、`76e2015`、`b98ccf7`、`50edbd2`。回退时 `assets/maps/**` 未在本轮改动，无需恢复；现役 `hk`/`mo` 素材移回由 git revert R100 恢复。
- **未来正式发布后的应用回滚目标**：RC6.25 生产部署 `f6bd7389-de0e-4697-9561-11c0e4652a75`（源 `99f3805`、构建 `3eac4deead7ae5df6c32`、447 文件、ZIP SHA-256 `E069891BA6284E7B2B8C6C600868F7ACE37AE54791209916A8C809750CF49B7A`），前一个 RC6.24 部署 `affed55e-ce72-4606-a4cd-74663e900598`（构建 `cb3b3979a7c650646eb4`）仍在 Cloudflare 记录中。
  - 仅在负责人另行批准正式发布并发生异常后使用：`node scripts/deploy-cloudflare.mjs verify rc6.25` 后 `node scripts/deploy-cloudflare.mjs rollback rc6.25 --yes`（或 Cloudflare Pages Dashboard 回滚到 `f6bd7389-de0e-4697-9561-11c0e4652a75`）。
  - 数据库/用户数据：RC6.26 无 schema、Auth、RLS、云端环境变量或数据库迁移；回滚只需切换静态站点部署，不清理或降级用户数据。用户状态 v3 与历史 `country:hk`/`country:mo` 奖励、位置、重印记录在 RC6.25 与 RC6.26 均兼容；地图归属修复只影响地球仪渲染/拾取，不改变用户数据。
  - 预览项目 `food-passport-preview` 与生产项目 `food-passport` 独立；预览回滚不影响生产域名 `culipassia.com` / `foodpassport.net`。
- **本轮未做**：未部署生产、未登记生产 ZIP、未执行 `deploy-cloudflare.mjs deploy`、未修改 `release/releases.json` 的 RC6.25/RC6.26 生产条目、未触碰生产数据库/真实用户数据/印章开关。

## 十二、验收结论与待办

- 已完成：负责人退回的地球仪渲染归属问题已修复；原始地理/素材保留；全部正式美术与归档素材复核；历史账户/快照 v3/重印/盖章复核；整改后最终构建与全量回归；受控预览重新部署；整改前后对比与主集截图；候选记录/回滚方案/Android 交接包与 Antigravity 规则通知更新。
- 尚未完成/需负责人处理：负责人访问新的受控预览（Cloudflare Access 登录）重新进行人工验收；真实 iOS/Android 真机验证；Android 客户端同步与独立验收（Antigravity / Android 侧）；正式发布审批、生产 ZIP 登记与部署（未获授权，本轮不执行）。
- 候选发布记录与预览部署完成后停止，不进行任何生产部署。
