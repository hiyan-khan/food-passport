# RC6.25 港澳台料理分类迁移交付报告（开发分支）

日期：2026-12-28
分支：`development/hk-mo-tw-l4-classification`
实现提交：`50edbd2adb4d680911946210820ec71f33f59f05`
基线/回滚点：`30be210f146335aa2ef5111405544b77b5ed519d`（`docs/rc6.25-release-record`，RC6.25 生产记录合并提交）
范围声明：本轮仅完成开发、自动化回归、构建与本地独立预览验收；**未部署生产、未修改数据库、未改真实用户数据、未进行 RC6.25 正式发布登记**。等待负责人验收后再决定是否进入正式发布流程。

## 1. 目标与产品决策落地

- 现役 L3 国家/地区产品分类由 248 调整为 246；香港（`hk`）与澳门（`mo`）从现役 `countries` 与 `geographicCountryMappings` 迁至独立归档字段 `archivedCountries`、`archivedGeographicCountryMappings`，原始对象与映射完整保留。
- 现役国家印章素材由 247 调整为 245（不变的是南极洲 `aq` 仍无国家章）；香港、澳门两枚旧印章按方案 A 归档到 `assets/passports/stamps/archive/countries/`，保留历史视觉、不再发放、不进入未获得目录。未发现也不存在第三枚旧印章，未删除其他素材。
- 中国新增 3 个 `countryId: "cn"` 的 L4 地方料理节点：`cn.hong-kong`、`cn.macao`、`cn.taiwan`。地方料理节点由 39 增至 42，中国节点由 14 增至 17。
- 台湾未新增独立 L3、未新增 `country:tw`、未制作 `tw.webp`；未来港澳台餐厅统一使用 `country_id: "cn"` 并关联对应 L4 节点。
- 本轮未改任何餐厅数据；未制作新 L4 印章；`app/passport/config.json` 中 `localCuisineStampsEnabled` 及三项纪念章开关保持 `false`。
- `manifestVersion` 仍保留 `2026-12-27-alpha-0.1-rc6.25-preview`（沿用 RC6.25 连续性约定），构建身份由内容哈希/构建号区分。

## 2. 实际数据数量

| 项目 | 变更前（RC6.25 基线） | 本分支 | 说明 |
| --- | ---: | ---: | --- |
| 地理现役国家/地区 `countries` | 248 | 246 | 移除 `hk`、`mo` |
| 归档国家 `archivedCountries` | 0 | 2 | `hk`、`mo`，字段原样保留 |
| 现役地理映射 `geographicCountryMappings` | 248 | 246 | 与现役国家一一对应 |
| 归档地理映射 `archivedGeographicCountryMappings` | 0 | 2 | 均保留 `regionIds: ["east-asia"]` |
| 文化分区 `culturalRegions` | 25 | 25 | 未改 |
| 地理探索分区 `geographicRegions` | 35 | 35 | 未改 |
| 现役 L3 国家印章素材 | 247 | 245 | 不含 `aq`；`hk`/`mo` 迁至归档目录 |
| 归档国家印章素材 | 0 | 2 | `hk.webp`、`mo.webp`，384×384 |
| L4 地方料理节点 `cuisineRegions` | 39 | 42 | 新增 3 个中国节点 |
| 中国 L4 节点 | 14 | 17 | 新增港澳台 3 节点 |
| `countryCuisines` 现役国家料理条目 | 43 | 43 | 未改；无 `hk`/`mo`/`tw` |
| 菜品字典 `dishes` | 4 | 4 | 未改 |
| `activeRestaurantCountryIds` | 45 | 45 | 未改，且不含 `hk`/`mo`/`tw` |
| 东京餐厅目录记录 | 238 | 238 | 未改；232 家可搜索门店 + 1 条纪念条目 + 5 条未公开/待处理记录 |
| 关联香港/澳门/台湾的餐厅记录 | 0 | 0 | 未改 |

版本标识：
- `data/global/geography.json`：`global-geography-2026-12-28-rc6.25-hk-mo-archive`
- `data/global/cuisines.json`：`global-cuisine-taxonomy-2026-12-28-rc6.25-hk-mo-tw-l4`
- `regionPolicy` 更新 `countryCatalogScope`，新增 `archivedCountryPolicy`、`archivedOn: "2026-12-28"`；`geographicRegions`、`culturalRegions`、`geographicRegionAliases`、地图资源 URL 与边界数据均未改。

新增中国 L4 节点（均 `reviewedOn: "2026-12-28"`）：

| 节点 ID | 中文/日文/英文料理名 | 地理名（中/日/英） | UNGEGN 代表城市锚点（WGS-84） | 官方来源 |
| --- | --- | --- | --- | --- |
| `cn.hong-kong` | 香港料理 / 香港料理 / Hong Kong Cuisine | 香港 / 香港 / Hong Kong | `{lat: 22.27, lon: 114.17}`，cityID 2089 | `https://www.discoverhongkong.com/eng/food-and-drink.html`（香港旅游发展局） |
| `cn.macao` | 澳门料理 / マカオ料理 / Macanese Cuisine | 澳门 / マカオ / Macao | `{lat: 22.2, lon: 113.55}`，cityID 2240 | `https://www.macaotourism.gov.mo/en/dining/taste-of-macao/local-food`（澳门旅游局） |
| `cn.taiwan` | 台湾料理 / 台湾料理 / Taiwanese Cuisine | 台湾 / 台湾 / Taiwan | `{lat: 25.08, lon: 121.52}`，cityID 2375 | `https://eng.taiwan.net.tw/m1.aspx?sNo=0002026`（台湾观光署） |

三个节点的 `mapAnchor` 均沿用现有规范：`type: "representative-city-center"`、`coordinateSystem: "WGS-84"`、`source: "https://ungegn.un.org/dashboard/cities/details?id=..."`，并附 `label` 与 `note`；均非东京店铺坐标。香港/澳门归档国家对象的原 `mapAnchor`（22.449,114.098 / 22.13,113.556）保持不动，用于归档国家元数据与历史锚点。

归档印章清单 `assets/passports/stamps/archive/countries/manifest.json`：

| ID | 奖项 ID | 三语历史名称（zh-CN / ja-JP / en-US） | 资源路径 | SHA-256 | 尺寸 |
| --- | --- | --- | --- | --- | --- |
| `hk` | `country:hk` | 中国香港特别行政区 / 中華人民共和国香港特別行政区 / Hong Kong SAR China | `assets/passports/stamps/archive/countries/hk.webp` | `b655ec6997dc7e78ba8907f4318c17c6828155c47d5dde0d295f0f1740209996` | 384×384 |
| `mo` | `country:mo` | 中国澳门特别行政区 / 中華人民共和国マカオ特別行政区 / Macao SAR China | `assets/passports/stamps/archive/countries/mo.webp` | `e7a20057d8562e31ec669cf5e357f17ee6bcd372f7417fd8a504ee405f79654b` | 384×384 |

两项清单字段均为 `historicalOnly: true`、`newIssuance: false`、`successorCuisineRegionId` 指向 `cn.hong-kong` / `cn.macao`、`reviewStatus: "archived-historical-preserved"`，并记录 `sha256`、`width`、`height`。

## 3. 变更文件清单（实现提交 `50edbd2`）

新增：
- `app/catalog/archive.mjs`：现役/归档国家与映射查询、归档 ID 与后继 L4 映射的唯一共享实现。
- `assets/passports/stamps/archive/countries/manifest.json`：归档国家印章清单（含哈希、尺寸、历史用途与后继节点）。
- `tests/archive-compatibility.test.mjs`：归档兼容、旧用户状态、未来 L4 目录校验等 8 项 Node 回归测试。
- `tests/archive-compatibility-ui.mjs`：本地独立预览验收脚本（桌面/移动、地图、三语、搜索/随机、归档印章、加载失败与缓存刷新）。

重命名（内容 100% 未改，非删除）：
- `assets/passports/stamps/countries/hk.webp` → `assets/passports/stamps/archive/countries/hk.webp`
- `assets/passports/stamps/countries/mo.webp` → `assets/passports/stamps/archive/countries/mo.webp`

修改：
- 数据：`data/global/geography.json`、`data/global/cuisines.json`
- 前端兼容：`app/boot.mjs`、`app/explore.mjs`、`app/shell.mjs`、`app/catalog/domain.mjs`、`app/catalog/validation.mjs`、`app/passport/artwork.mjs`、`app/passport/model.mjs`、`app/passport/collections.mjs`、`app/account/memorial-reconciliation.mjs`
- 校验/构建：`scripts/validate-data.mjs`、`scripts/generate-data.mjs`、`scripts/geography-report.mjs`
- 测试：`tests/country-stamp-artwork.test.mjs`、`tests/data.test.mjs`、`tests/final-qa.test.mjs`、`tests/geographic-directory.test.mjs`、`workers-tests/built-smoke.spec.mjs`

未修改（明确未纳入本轮）：`data/cities/**`（餐厅数据）、`data/manifest.json` 版本字符串、`app/passport/config.json`、`server/**`、`supabase/**`、`functions/**`、`package.json`/锁文件依赖、`release/**`。无新增依赖，`npm ls --depth=0` 完整通过（esbuild/playwright/vitest/wrangler 等均为原有依赖）。

## 4. 兼容性实现与验证结论

1. **归档数据与地图兼容**
   - `app/catalog/archive.mjs` 统一提供 `ARCHIVED_COUNTRY_IDS = ["hk","mo"]`、`allCountries`、`allGeographicCountryMappings` 等；现役目录/标签/搜索/目录只读现役 `countries`，归档对象不进入国家标签或未获得国家章目录。
   - 地图归属识别（`app/explore.mjs` 的 `updateGeography`/`countryAt`/`countryMetaForName`）使用现役+归档国家，因此 `HKG`/`MAC` 地图要素与历史徽章锚点仍能解析到归档元数据，不破坏地球仪渲染；不会出现 `hk`/`mo`/`tw` 国家标签或国家节点。
   - `explorationAnchorPoints` 使用现役+归档国家，历史 `country:hk`/`country:mo` 奖励在地球仪上的探索光点仍可定位。

2. **历史印章视觉、标题与归档路径**
   - `countryStampPath` 仅返回现役路径（`hk`/`mo`/`aq`/非法输入返回空）；`archivedCountryStampPath` 与 `countryStampArtworkPath` 负责归档历史渲染；`stampVisual` 已切换为 `countryStampArtworkPath`。
   - 历史标题继续通过 `localizedTaxonomyLabel(..., "country", ..., 归档国家对象)` 的 `Intl.DisplayNames`（`HK`/`MO`）解析，再按现有规则追加 `料理` / ` cuisine`，与迁移前表现一致；归档国家章不进入 `countryCuisines`。
   - 未获得国家章目录仍使用仅现役的 `countryStampPath`，预览验收中显示 245 枚候选且不出现归档章或繁体/英文归档标签；归档素材随构建复制并进入离线预缓存（`/^assets\/passports\/.+\.(?:png|svg|webp)$/`），离线渲染路径完整。
   - `scripts/validate-data.mjs` 与 `scripts/generate-data.mjs` 接入全局 taxonomy 校验与归档印章清单/文件哈希/尺寸校验，归档素材缺失、哈希或放置位置错误会阻断校验/构建。

3. **新发放阻断与未来 L4 数据兼容**
   - `awardCandidatesForRestaurant` 与 `enabledAwardCandidates` 双重过滤：不会新发放 `country:hk`、`country:mo`、`country:tw`；即使有人为合成记录也不产生归档国家章。
   - 未来餐厅 `country_id: "cn"` + `cuisine_region_ids: ["cn.hong-kong" | "cn.macao" | "cn.taiwan"]` 可通过目录校验并归入中国分组，`cuisine-region` 奖项仍受 `localCuisineStampsEnabled: false` 开关控制；当前配置下只发 `country:cn`，不会提前发放新 L4 印章。
   - `validateCityCatalog` 明确拒绝 `country_id` / `cuisine_country_ids` 为 `hk`、`mo`、`tw` 的记录，并拒绝 L4 与餐厅国家不匹配的组合；`validateGlobalTaxonomy` 校验 248 条 M49 名录完整性（246 现役 + 2 归档）、三语名称、UNGEGN 锚点、官方来源、映射与现役/归档不重叠。
   - `continentResolver`、`completePassportMigration` 使用现役+归档国家，旧奖励缺少 `continentId` 时可迁移回填 `asia`，且不会为旧访问行补发归档国家章。

4. **旧用户奖励、盖章位置、重印、备份、同步与纪念章重算**
   - `validateUserState` 无需变更即可接受历史 `country:hk`/`country:mo` 奖励与位置/重印字段；`reprintStamp` 保留 `reprintId`/`reprintedAt`。
   - `app/account/sync.mjs` 原有投影已保留奖励/位置/重印字段；`accountSnapshot` → `reconcileAccount` → `mergeGuestIntoAccount` → `replaceAccountWithGuest` → `syncAccount` 均在归档历史奖励、已盖章位置和重印记录下验证无损往返；未改云端快照 schema 或数据库。
   - `removeVisit` 使用现役+归档映射判断 `completeMemorialCatalog`，并将非本次删除来源的归档国家奖励视为历史记录保护，不被无关打卡删除误清除；纪念章重算可正常触发（`reconcileMemorialEligibility` 与 `commemorativeEligibility` 使用现役+归档映射），`east-asia` 等历史映射兼容。
   - `explorationSummary` 统计使用现役+归档国家元数据解析历史 `regionId`。

## 5. 验证结果（源提交 `50edbd2`）

| 项目 | 命令/方式 | 结果 |
| --- | --- | --- |
| Node.js 完整回归 | `npm test`（Node v26.15.1） | **313/313 通过**，0 失败、0 跳过（新增 8 项归档兼容测试） |
| 数据校验 | `npm run data:validate` | 通过：238 个唯一稳定 ID / 238 条记录；**246 现役国家（2 归档）**；42 个地方料理节点；归档印章哈希/尺寸校验通过 |
| 数据构建 | `npm run data:build` | 通过：232 家可搜索门店，1 条纪念条目（`tokyo-2026-12-27-rc6.25`）；构建标识 `839c7efd493ebfbf703b`，`dist/` 440 个文件；现役 245 枚、归档 2 枚 + manifest |
| workerd 真实运行时 | `pnpm run test:workers` | 4 个测试文件 / **13 项通过** |
| workerd 构建产物冒烟 | `pnpm run test:built` | 1 个测试文件 / **3 项通过**；构建标识 `a651c6717a071f40441b`，`dist/` 449 个文件（含 `_worker.js` 与 `admin/`）；`_worker.js` SHA-256 `93F73FA70158B1D3649A82B9D804A0EF47FED6EB9F97C154065F7AE9612AEDBC`；冒烟核对匿名管理路径 401、公开入口与状态接口、归档 WebP 以 `image/webp` 提供、离线 Worker 预缓存包含 `stamps/archive/countries/hk.webp`/`mo.webp` 且不包含旧现役路径、线上全局数据为 246+2 / 42 |
| 既有移动端账户护照 UI 流程 | `node tests/stamp-drawer-ui.mjs`（受限构建，Playwright Chromium） | 通过：已获得章全局显示、隐藏独立 pending 区、跨护照盖章与重印、账户同步；验证既有盖章/重印流程未回归 |
| 本地独立预览验收 | `node tests/archive-compatibility-ui.mjs`（acceptance 命名空间 `food-passport-acceptance-rc625-hkmotw-local`，`--offline` 构建，Playwright Chromium） | **3 项全部通过**：① 桌面 1366×900 ② 手机设备模拟 Pixel 7；两者均验证地图层级/滚轮缩放可逆、三语切换（zh-CN/ja-JP/en-US）、搜索过滤与随机详情一致、`Hong Kong` 搜索为空、历史归档章在护照页渲染（实际请求 `archive/countries/hk.webp`/`mo.webp` 均 200，无旧现役路径请求）、标题本地化、未获得国家章目录 245 枚且不含归档/台节点、归档 `country:mo` 自由盖章位置持久化与 `country:hk` 重印记录保留；③ 加载失败回退（manifest 503 时保留当前目录，重载从 `sessionStorage` 上次有效版本恢复）、manifest 刷新缓存更新与恢复 |
| 依赖检查 | `npm ls --depth=0` | 通过，无缺失/无用新增依赖；本轮未修改 `package.json`/锁文件 |
| 构建安全检查 | `dist` 冒烟/离线预缓存检查 | 现役国家章 245 个，归档目录 `hk.webp`、`manifest.json`、`mo.webp`；归档 `hk.webp` 哈希与源文件一致；`dist/data/manifest.json` 指向 `global/geography-068168c561e0099a.json`、`global/cuisines-b20a9cc013217273.json` |

未执行/不宣称通过的项目：
- 真实手机（iOS/Android 实体设备）未测试；以上浏览器测试均为 Playwright 桌面/设备模拟。
- 本仓库无 Android 工程，原生 Android 客户端未审计、未修改、未测试，**不得标记 Android 已验收**。
- `test:postgres`、`test:admin-ui`、`alpha-ui`、`brand-ui`、`exploration-ui` 等原发布/后台套件本轮未重跑（本轮未改 `server/`、`supabase/`、`functions/`、账户控制器或品牌资源；`test:workers` 与 `test:built` 覆盖 Worker 运行时与构建冒烟）。
- 未部署生产、未改 Cloudflare/Supabase 环境、未修改生产数据，未生成/登记正式发布包。

## 6. 遗留说明与后续数据工作

- 现有餐厅数据中关联 `hk`/`mo`/`tw` 的记录为 0，本轮按要求不改餐厅数据。
- 未来新增港澳台餐厅时，使用 `country_id: "cn"`，并设置 `cuisine_country_ids: ["cn"]` 与对应的单个 `cuisine_region_ids`（`cn.hong-kong` / `cn.macao` / `cn.taiwan`），通过 `npm run data:validate` / `data:build` 即可；不要填写 `country_id: "hk"`、`"mo"` 或 `"tw"`。
- 新 L4 节点本轮无餐厅关联，因此地球仪不会出现新的 local 标签；待有经审核餐厅记录并关联后再显示。
- 新 L4 地方料理印章、纪念章发放开关及 Android 客户端同步不在本轮开启范围。

## 7. Web / Android 数据同步方案与 Android 完整任务清单

本仓库没有 Android 工程文件；Culipassia 现有开发中的原生 Android 客户端位于其他仓库/由 Android 开发代理维护。本轮只能明确共享数据契约与同步方案，不能代替 Android 端实现或验收。

### 7.1 Web 与 Android 同步方案

1. **共享只读数据（发布侧同源）**：Android 与 Web 都从同一发布源读取 `data/manifest.json`，再按 manifest 中的内容哈希 URL 读取 `global/geography-<contentVersion>.json`、`global/cuisines-<contentVersion>.json` 与开放城市目录。manifest 使用 `no-cache` 刷新，哈希资源按不可变缓存；加载失败保留最近一次有效 release（与 Web `fetchJsonWithFallback`/`boot.mjs` 语义一致），不能静默回退到旧手工数据。
2. **Android 必须解析的新字段**：
   - `countries`：仅现役 246 国家/地区，用于国家/地区选择、目录、国家标签和新奖励；
   - `archivedCountries`：2 条 `hk`/`mo` 历史对象（含 `isoAlpha2Code`、`isoAlpha3Code`、`m49`、`mapAnchor`、`primaryRegionId`、`productContinent`），只用于历史奖励/展示/地图归属识别，不得进入现役国家选择、未获得国家章目录或新奖励逻辑；
   - `geographicCountryMappings`（246）+ `archivedGeographicCountryMappings`（2，`regionIds:["east-asia"]`）：纪念章/历史地图兼容需合并查询；
   - `cuisineRegions` 42 条，含 `cn.hong-kong`、`cn.macao`、`cn.taiwan` 三语 `geographyNames`/`culinaryNames`、`mapAnchor`、`sources`、`reviewedOn`；`countryCuisines` 不含 `hk`/`mo`/`tw`。
3. **账户状态同步契约**：Web 与 Android 共用同一账户后端与用户快照 schema v3（`passport`、`volumes`、`visits`、`awards`、`placements`、`favorites`、`visitTombstones`、`favoriteTombstones`、`memorialRevocations`、`settings`、`locale`），通过既有 `/api/account/state` 读取/写入（`expectedRevision` 乐观并发，冲突时重新读取并按 Web 的 `reconcileAccount`/合并规则处理）。Android 必须无损保留未知/归档奖励与位置字段（尤其 `country:hk`/`country:mo` 的 `status`、`placementId`、`sourceVisitId`、`placedAt`，以及 placement 的 `reprintId`、`reprintedAt`、`volumeId`、`pageIndex`、`x`/`y`）；不得因为本地目录没有归档国家而丢弃历史记录。
4. **冲突与删除语义对齐 Web**：
   - 归档 `country:hk`/`country:mo` 奖励不新发放，但已存在奖励跨设备同步、重印、备份恢复必须保留；
   - 访客合并/替换：远端普通 `country`/`cuisine-region` 奖励在源访问未被 tombstone 时保留；已重印位置（`reprintId`）冲突时以云端为准并报冲突，不覆盖已花费重印；
   - 删除访问（`visitTombstones`）与纪念章撤销（`memorialRevocations`）遵循现有 Web 规则；归档映射参与纪念章重算，但归档奖励不得阻断重算；
   - 本轮无数据库/快照 schema 变更，Android 无需做服务端数据迁移。
5. **离线缓存与素材**：Android 离线包/缓存需与 Web 一致包含归档素材路径（可放在 archive 目录/等价 CDN 路径）并排除旧现役 `hk`/`mo` 素材；归档图校验哈希；无 `tw.webp`；资产更新可按内容版本清理旧缓存但不得删除本地用户记录。

### 7.2 Android 开发任务清单（待 Android 侧执行与验收）

1. **基线核对与分支**：在 Android 仓库找到发布数据解析、地球仪/地图、护照/印章/奖励、账户同步、离线缓存模块；记录当前与 RC6.25 的兼容基线；不要在本 Web 仓库伪造 Android 完成记录。
2. **数据模型与同步层**：升级 geography/cuisines DTO 支持 `archivedCountries`、`archivedGeographicCountryMappings`；按 manifest 内容哈希缓存；实现加载失败 last-good fallback 与缓存版本淘汰；增加解析校验（246 现役 + 2 归档、42 节点、三节点三语字段/锚点/来源、无 `hk`/`mo`/`tw` 现役节点）；编写离线/弱网/版本更新测试。
3. **本地数据库/备份迁移**：保证旧用户 schema v3 数据不被清空；对 `awards`/`placements` 等表可存储任意 `subjectId` 与重印字段；备份导入导出往返保留 `country:hk`/`country:mo`；模拟旧版本升级到新版本再备份恢复。
4. **国家与目录逻辑**：现役国家/地区列表只读 `countries`（246），国家章候选目录 245（排除 `aq`），归档国家不进入国家选择、国家标签、搜索国家项、未获得国家章目录；验证输入校验拒绝 `country_id` 为 `hk`/`mo`/`tw` 的餐厅，允许 `country_id:"cn"` + 三个 L4 节点。
5. **印章素材与渲染**：将归档 `hk`/`mo` 素材迁移/映射到 archive 路径（哈希与清单一致），移除现役路径使用；历史奖励在护照页、抽屉、重印弹层、打印/导出场景均可加载归档图；不生成 `tw.webp`；离线渲染验证；未获得目录数量 245。
6. **历史标题与三语**：历史 `country:hk`/`country:mo` 标题使用系统/等价 `Intl.DisplayNames`（`HK`/`MO`）回退到归档国家对象，再按现有规则追加「料理」/` cuisine`（或经产品确认的 Android 等价文案，但需与 Web 历史表现对齐）；新增三节点的 `zh-CN`/`ja-JP`/`en-US` 地理名与料理名（Hong Kong Cuisine / Macanese Cuisine / Taiwanese Cuisine；香港料理 / マカオ料理 / 台湾料理）在目录、搜索、详情和未来护照中正确显示。
7. **奖励与洲归属**：`country` 奖励器增加归档/台湾阻断（`hk`/`mo`/`tw`），新餐厅仅按 `country_id:"cn"` 发 `country:cn`；`cuisine-region` 奖励继续受本地开关关闭（当前不发放 L4 章）；`continentResolver` 能解析归档国家到 `asia`，支持旧奖励补全 `continentId`；不得为历史访问行补发 `country:hk/mo`。
8. **纪念章与删除访问**：`commemorativeEligibility`、纪念章重算与 `removeVisit` 使用现役+归档映射；删除无关访问不清除归档历史奖励；保留 tombstone/`memorialRevocations` 语义；补充 Android 端纪念章重算回归测试（可参考 `tests/archive-compatibility.test.mjs`）。
9. **地球仪与地图**：地图 ownership 的 `HKG`/`MAC` 识别可查询归档国家元数据；历史探索光点使用归档锚点；但目录/标签/搜索/国家节点严禁出现 `hk`/`mo`/`tw`；验证缩放/层级可逆、三语与桌面/移动布局。
10. **账户同步与冲突**：接入同一 `/api/account/state` 契约或与 Web 共用同步库；实现 revision 冲突重试、访客/账户合并、访客替换保留远端历史奖励、重印冲突保护、tombstone/memorial revocation 同步；使用跨端快照夹具验证 Web 产生含 `country:hk`/`country:mo` + `reprintId` 的快照在 Android 读取、修改其他数据后写回仍保留原字段。
11. **离线缓存与发布更新**：验证离线打开/断网渲染归档章、缓存按内容版本更新、旧缓存清理不影响本地用户数据；检查 APK/资源包不含旧现役归档路径引用与 `tw.webp`。
12. **自动化与验收证据**：Android 单元/集成/UI 测试（三语、历史用户、未来 `cn.*` 餐厅、拒绝 `hk/mo/tw` 餐厅、地图、护照盖章/重印、备份、同步冲突、离线）；真机/模拟器测试；输出测试结果与构建源提交/版本号；在完成前状态保持「待同步/未验收」，不得引用本 Web 分支测试替代 Android 验收。
13. **文档与发布**：更新 Android 端数据契约、发行说明与回滚说明；与 Web 负责人确认灰度/开关（L4 章与纪念章仍关闭）；仅在 Android 验收通过且产品负责人批准后另行发布。

## 8. 回滚方案

### 8.1 开发分支回滚（当前无需生产操作）

- 本分支没有生产部署、数据库迁移或用户数据修改。回退本分支实现只需回滚提交 `50edbd2`（或后续文档提交），回到基线 `30be210f146335aa2ef5111405544b77b5ed519d`：
  - `git revert 50edbd2adb4d680911946210820ec71f33f59f05`（保留历史记录）；或经负责人确认后在独立分支重置到 `30be210`。
- 回滚后 `data/global/geography.json` 恢复 248 现役国家，`data/global/cuisines.json` 恢复 39 节点；`hk.webp`/`mo.webp` 从 `archive/countries/` 回到 `stamps/countries/`；归档清单移除。
- 用户状态 schema 未变（仍 v3），没有新增/修改持久化存储键或奖励 ID 规则；本分支产生的任何开发测试状态仅存在本地隔离索引库/临时浏览器环境。

### 8.2 RC6.25 生产回滚基线（仅记录，本轮未执行）

- RC6.25 源码发布基线：`99f3805429b74adabf897daa533772db331ed85c`（分支 `development/restaurant-exploration-rc6.25`，合并提交 `b16e6f6f02cbe1e3b3b6d88971d80f76deae3116`），记录提交 `30be210f146335aa2ef5111405544b77b5ed519d`（`docs/rc6.25-release-record`）。
- RC6.25 发布包：`rc6.25`，447 文件，构建 `3eac4deead7ae5df6c32`，ZIP SHA-256 `E069891BA6284E7B2B8C6C600868F7ACE37AE54791209916A8C809750CF49B7A`（`release/rc6.25-files.json`、`release/releases.json`）。
- RC6.25 生产部署：`f6bd7389-de0e-4697-9561-11c0e4652a75`；前一个成功部署：`affed55e-ce72-4606-a4cd-74663e900598`（RC6.24 构建 `cb3b3979a7c650646eb4`）。Cloudflare Pages 项目 `food-passport` / 域名 `foodpassport.net` / `culipassia.com`。
- 若未来候选版本获批准部署后需要回退：按 `docs/CLOUDFLARE-DEPLOYMENT.md` 与现有发布流程，由负责人批准后使用既有回滚部署或重新部署已登记 RC6.25 包；不得手动上传或绕过校验。本轮无数据库/云端数据变更，因此无需数据回填/反向迁移；归档/现役奖励 ID 均未改，旧版 RC6.25 仍能正常读取同一账号状态。

## 9. 验收状态

- [x] 开发分支实现与本地自动化/构建/独立预览测试完成（见第 5 节，源提交 `50edbd2`）
- [x] 交付清单、数量、兼容性、Android 任务与回滚基线记录完成
- [ ] 负责人验收本开发分支
- [ ] Android 原生客户端同步与验收（本仓库无 Android 工程，待 Android 侧执行第 7.2 节）
- [ ] 正式发布审批、ZIP 登记与生产部署（未在本轮授权范围）
