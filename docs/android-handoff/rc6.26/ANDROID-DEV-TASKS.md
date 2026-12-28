# Culipassia Android 同步开发任务清单（RC6.26 正式发布）

交接对象：Antigravity / 原生 Android 客户端开发代理
交接版本：Alpha 0.1 RC6.26（Web 构建源提交 `db2f900d3c42dd75ddef4edb4bd8a5dbd4a1bec2`，构建 `51c8e9ba56d68d28f851`，450 文件；正式生产部署 `1925cba4-f1ed-4e46-9fc2-aedc085cd1c5`）
状态：**Web 已正式发布（2026-12-29）；待 Android 侧执行，Android 未审计、未修改、未测试、未验收**。

本清单基于 Web 仓库 `development/hk-mo-tw-l4-classification` 的已验收实现（`50edbd2`、`b98ccf7`）及 RC6.26 候选准备/正式发布提交（`76e2015`、`3094259`、`db2f900`、`5cc530b`）；正式发布记录见 [`../../RC6.26-RELEASE-REPORT.md`](../../RC6.26-RELEASE-REPORT.md)。Android 仓库不在本仓库内，以下任务由 Android 代理在其仓库完成并提交独立证据。先读本目录 [`README.md`](README.md)、[`contract/DATA-CONTRACT.md`](contract/DATA-CONTRACT.md)、[`contract/ACCOUNT-SYNC-CONTRACT.md`](contract/ACCOUNT-SYNC-CONTRACT.md)。

## 0. 非协商边界

- 不连接或修改生产数据库、Supabase/Auth/RLS、Cloudflare 配置或真实用户数据；仅使用隔离测试环境/合成数据。
- 不修改现有印章发放开关：`localCuisineStampsEnabled=false`、三项纪念章发放开关保持关闭；不新发放 `country:hk`/`country:mo`/`country:tw`，不制作 `tw.webp`，不新增 `country:tw`。
- 保留历史 `country:hk`/`country:mo` 奖励、盖章位置、重印字段和账户快照 v3 字段；不得清空/重建本地已有用户表或丢失历史记录。
- 不改 Web 服务端用于 Android 的私有旁路；如原生认证/传输需要调整，先提出架构评审并获得负责人批准。
- 未完成本清单和独立验收前，不写「Android 已通过/已验收/已上线」。

## 1. 基线与仓库审计

- [ ] 在 Android 仓库记录当前基线版本/提交、现有数据同步、地球仪/地图、护照/印章/奖励、账户/备份、离线缓存模块位置。
- [ ] 核对当前客户端与 Web RC6.25 的差异和既有本地数据结构；保留回滚分支/tag。
- [ ] 确认 Android 不依赖 Web 仓库 `docs/`、测试或 Vite/Node 构建产物路径；只消费本交接包的数据契约与素材路径。
- [ ] **地球仪归属整改同步（2026-12-28 新规则）**：按 `contract/MAP-OWNERSHIP.md` 与 `NOTICE-MAP-OWNERSHIP-FIX.md` 更新地图渲染，不得沿用旧交接包“HKG/MAC 映射归档元数据”的规则；原始几何/ownership PNG 不改。

**完成标准**：提交基线审计记录与改动计划，无任何生产配置改动。

## 2. 发布数据与 manifest 同步层

- [ ] 支持 manifest 字段：`manifestVersion`、`taxonomyVersion`、`dataVersion`、`global.geographyUrl`/`geographyVersion`、`global.cuisinesUrl`/`cuisinesVersion`、`global.cameraIndexUrl`/`cameraIndexVersion`、`cities[].catalogUrl`/`dataVersion`/`status`/`names`。
- [ ] 支持 `geography.mapOwnership`（`unifiedCountryId:"cn"`、`featureCountryOverrides:{HKG:"cn",MAC:"cn",TWN:"cn"}`）与 cameraIndex 每个 feature 的 `countryId`；原始 `iso3`/`owner` 保留但不得直接作为产品地图归属。
- [ ] manifest `no-cache` 拉取；哈希 global/cuisines/city 文件按 contentVersion 不可变缓存；原子替换 release，避免混用版本。
- [ ] 网络/解析失败时保留上次有效 release；不静默回退到手工旧分类数据；记录缓存更新与失败回退测试。
- [ ] 数据 DTO 支持：
  - `countries` 246（现役）；
  - `archivedCountries` 2（`hk`/`mo` 原始字段：`id,name,isoAlpha2Code,isoAlpha3Code,m49Code,m49,mapAnchor,primaryRegionId,regionId,productContinent,aliases` 等）；
  - `geographicCountryMappings` 246 + `archivedGeographicCountryMappings` 2（含 `regionIds:["east-asia"]`）；
  - `cuisineRegions` 42（含 `cn.hong-kong`、`cn.macao`、`cn.taiwan` 的三语 `geographyNames`/`culinaryNames`、`mapAnchor`、`sources`、`reviewedOn`、`aliases`、`culinaryIntro`）；
  - `countryCuisines` 43、`dishes` 4 保持兼容。
- [ ] 解析/校验：拒绝把 `hk`/`mo`/`tw` 当作现役国家或 L4 `countryId`；拒绝重复/缺失 ISO/M49/id；缺失 `archivedCountries` 时可按空处理以兼容旧缓存，但不得把归档国回填进现役。

**完成标准**：新增 DTO 解析/缓存单元测试；用交接包 `data/` 实际文件解析通过；模拟 manifest 503、旧缓存恢复、内容版本更新均通过。

## 3. 本地持久化、迁移与备份

- [ ] 审计本地数据库/偏好存储中的 volume、visit、award、placement、favorite、tombstone、memorialRevocation、locale 字段。
- [ ] 确保 schema 仍为 v3 兼容（不要求删库/重建）；升级时保留既有记录；`awards.subjectId` 不限制为现役国家列表。
- [ ] 确保 `placements` 可持久化 `reprintId`、`reprintedAt`（成对、长度/日期校验一致）。
- [ ] 导出/导入备份与 Web 的 `createBackupEnvelope`/`parseBackup` 字段兼容（`format: "food-passport-user-backup"`、`schemaVersion: 3`、`data`；不导出/上传个人照片/定位到云端）。
- [ ] 用合成 RC6.25 风格旧快照验证：`country:hk`、`country:mo`、`placements` 重印字段、`visitTombstones` 往返无损。
- [ ] 验证旧版本 → 新版本升级安装不会清空已有数据。

**完成标准**：数据库/备份往返测试与升级测试通过；证明无数据丢失、无字段丢弃。

## 4. 现役目录、国家与未来 L4 业务规则

- [ ] 国家列表、国家标签、国家筛选、未获得国家章目录只读取现役 246 国家（国家章候选 245，不含 `aq`、`hk`、`mo`、`tw`）。
- [ ] 归档 `hk`/`mo` 不进入现役国家选择器、搜索国家项、目录国家筛选、未获得国家章目录。
- [ ] 支持未来餐厅数据：`country_id: "cn"`、`cuisine_country_ids: ["cn"]`、单个 `cuisine_region_ids` 为 `cn.hong-kong` / `cn.macao` / `cn.taiwan`；目录分组归到中国 `cn`，L4 节点按三语名称展示/搜索。
- [ ] 校验拒绝：`country_id` 或 `cuisine_country_ids` 含 `hk`/`mo`/`tw`；L4 国家关联不匹配；旧目录/旧手工副本。
- [ ] 目录、搜索、随机、筛选、详情与地图范围保持一致；`Hong Kong`/`Macao`/台湾不会因归档数据被当作独立现役国家项检索出来（除真实餐厅名/菜品名匹配外）。

**完成标准**：单元测试覆盖现役/归档/未来 L4/非法数据拒绝，与 Web `validateCityCatalog` 语义一致。

## 5. 印章素材、路径与三语标题

- [ ] 将 `assets/passports/stamps/archive/countries/hk.webp`、`mo.webp` 与 `manifest.json` 按交接包纳入 Android 资源/离线缓存（或等价 CDN 内容哈希地址）；校验 SHA-256 与 384×384 尺寸；不得放入现役国家章目录。
- [ ] 现役国家章目录 245 枚且无 `hk.webp`/`mo.webp`/`tw.webp`；无 `tw` 任何印章资源。
- [ ] 实现路径解析：现役 `stamps/countries/<id>.webp`（仅非 `aq`、非归档）；归档 `stamps/archive/countries/<id>.webp`（仅 `hk`/`mo`）；历史渲染先现役后归档；未获得/新发放只取现役。
- [ ] 历史 `country:hk`/`country:mo` 标题：按归档国家对象的 `isoAlpha2Code`（`HK`/`MO`）用 Android 等价系统区域名称（如 `Locale`/`Region` 显示名，Web 使用 `Intl.DisplayNames`）回退，再追加「料理」/` cuisine`，保持与迁移前 Web 表现一致；无 `countryCuisines` 归档条目。
- [ ] 三语验证 `zh-CN`、`ja-JP`、`en-US`：归档历史标题、目录/未来 L4 名称、错误回退文案。
- [ ] 护照页、抽屉、打印/导出等历史渲染场景加载归档图；离线断网可渲染。

**完成标准**：三语与离线/断网测试通过；归档图加载正常；现役目录数量 245；不生成 `tw.webp`。

## 6. 奖励引擎、洲归属与纪念章重算

- [ ] `awardCandidates` / `enabledAwardCandidates`：对 `country:hk`/`country:mo`/`country:tw` 永不下发新奖励；未来 `country_id:"cn"` + L4 餐厅按现有逻辑产生 `country:cn`，L4 `cuisine-region` 仍受 `localCuisineStampsEnabled=false` 阻断。
- [ ] `continentResolver` 可解析归档国家（`hk`/`mo` → `asia`）及未来 L4 所属 `cn` → `asia`；旧奖励缺 `continentId` 时迁移补全为 `asia`。
- [ ] `completePassportMigration` 等旧数据迁移不得为历史访问行补发 `country:hk`/`country:mo`/`country:tw`；已存在历史奖励保留。
- [ ] `removeVisit`：使用现役+归档映射判断完整目录；归档历史奖励不被无关访问删除误清除，仅当其 `sourceVisitId` 为被删访问时按规则撤销；tombstone 正确写入。
- [ ] 纪念章资格/重算读取现役+归档映射；归档映射 `east-asia` 参与历史重算；归档奖励不得触发提前返回阻断重算；`visitTombstones`/`memorialRevocations` 语义保留；当前发行开关仍为关闭。
- [ ] 探索摘要/统计正确处理历史归档奖励与 `regionId` 元数据。

**完成标准**：Android 单元测试覆盖：归档新发放阻断、旧奖励迁移、放置/重印、删除访问重算、纪念章不阻断；与 Web 合成向量结果一致。

## 7. 地球仪、地图与探索显示（含 2026-12-28 归属整改）

- [ ] **产品归属统一**：原始 `CHN`（rasterId 196）、`TWN`（46）、`HKG`（198）、`MAC`（197）全部解析为现役 `cn`；不得把 `HKG`/`MAC` 映射归档元数据作为地图产品归属；不得产生 `hk`/`mo`/`tw` 地图国家标签或节点。
- [ ] **保留原始地理**：不修改/删除 `ne-50m-admin0.geojson` 多边形或 `country-ownership.png`；几何哈希保持 `6438fcde...` / `3dc272f5...`；台湾/香港/澳门岛屿与海岸轮廓完整。
- [ ] **统一着色**：像素模式海洋 `rgb(6,30,56)`、未选中陆地 `rgb(82,192,235)`、选中 `rgb(102,163,171)`（光照 `0.66+0.34*depth`）；矢量模式未选中 `#52c0eb`、选中 `#66a3ab`；选中中国时高亮 owner 集合必须为 `{46,196,197,198}`；取消选中四者同色；深浅色模式使用同一归属规则。
- [ ] **高亮/聚焦/点击拾取**：`countryAt(lat,lon)` 对台北/高雄/香港/澳门/北京/上海采样返回 `cn` active（非归档）；国家级视角点击相关区域（含台湾/港澳）进入中国 L3 节点（单击与双击缩放不冲突）；中国聚焦/覆盖率 bounds 合并 CHN/TWN/HKG/MAC 四 feature；返回上一级 local→country 保持统一高亮，region/world 取消高亮恢复同色。
- [ ] **标签/统计/探索进度**：地图标签仅现役节点，无 hk/mo/tw；中国/东亚/亚洲陆地采样与目录、搜索、随机、探索摘要/餐厅计数统一按 `cn` 归并。
- [ ] **中国 L4 地方料理**：`cn.hong-kong`、`cn.macao`、`cn.taiwan` 保留锚点（22.27,114.17 / 22.2,113.55 / 25.08,121.52）；未来餐厅行存在时在 local 层显示独立标签、可聚焦/筛选，地方料理奖励光点用对应锚点；零餐厅行不伪造 local 标签。
- [ ] 地球仪层级（world/region/country/local）与缩放可逆；三语、深浅色、桌面/移动布局；不改变 Web 已验收视觉基线（除修复归属着色）。
- [ ] 历史 `country:hk`/`country:mo` 印章/奖励/重印/账户同步兼容不受地图归属统一影响（归档仅用于护照历史，不用于地图）。

**完成标准**：Android 端新增地图归属/着色/点击拾取专项自动化测试并全部通过（对照 `tests/map-ownership.test.mjs`、`tests/map-ownership-ui.mjs` 场景）；模拟器/真机/截图验证选中/未选中/深浅色/点击拾取/未来 L4 锚点/三语，无归档标签、无 `tw` 节点，原始几何哈希未变。

## 8. 账户同步、冲突与多设备

- [ ] 核对 Android 现有账户同步实现（如与 Web 共用后端 API 或原生桥接），按 `contract/ACCOUNT-SYNC-CONTRACT.md` 对齐快照 v3 字段白名单、`expectedRevision` 乐观并发、冲突重读重放。
- [ ] 读取/写入含历史 `country:hk`/`country:mo` 奖励和 `reprintId`/`reprintedAt` 的快照时不得丢失/降级/拒绝；不得修改服务端数据库 schema。
- [ ] 实现/验证三方合并（基线/本地/远端）、访客合并冲突、访客替换保留远端历史普通奖励、tombstone 传播、纪念章撤销不复活。
- [ ] 跨端测试向量：由 Web 合成快照（含归档奖励/重印）导入 Android，修改无关字段后写回，服务端/另一端仍收到完整历史字段；反向亦然。使用隔离环境/模拟 API，不写真实用户数据。
- [ ] 同步失败/离线/冲突提示用户可理解，不静默丢数据。

**完成标准**：Android 同步集成测试通过；跨端字段比对零差异（只比较合成数据）。

## 9. 离线缓存与发布更新

- [ ] 离线缓存清单包含哈希 global/cuisines/city 文件、归档印章 `hk.webp`/`mo.webp`、归档清单（如使用）；不包含旧现役 `stamps/countries/hk.webp`/`mo.webp`、`tw.webp`、任何 `api/private/backups/staging` 路径。
- [ ] 缓存按内容版本淘汰旧版本；升级不清除本地用户记录（护照/访问/奖励/位置/重印/收藏/设置）。
- [ ] 断网时已有页面及历史归档章仍可用；恢复联网后 manifest 更新可刷新。
- [ ] Android 如实现 PWA 类似更新流程，验证单/多标签语义（如适用）与本地数据保留。

**完成标准**：离线/升级/缓存清单测试通过并提交证据。

## 10. UI/可访问性与三语验收

- [ ] 桌面/平板/手机布局无横向溢出；深浅色或主题样式一致；地球仪/列表/筛选/搜索/随机/护照抽屉/盖章/重印/归档历史章显示正常。
- [ ] 三语（`zh-CN`、`ja-JP`、`en-US`）文案、日期、数字格式、区域名称回退一致。
- [ ] 可访问性：按钮标签/焦点顺序/读屏名称；历史归档章标题可读。
- [ ] 截图对比（Android 端独立生成，不替代 Web 截图）：三语×深浅色、桌面/移动、地球仪层级、筛选、护照历史归档章。

**完成标准**：截图与 UI 自动化/人工检查记录提交；无页面错误/无 404。

## 11. 自动化与真机/模拟器验收证据

- [ ] 单元/集成测试：数据解析校验、缓存/失败回退、本地迁移/备份、奖励阻断/历史奖励、访问删除/纪念章重算、同步合并/冲突/重印、UI 三语/主题。
- [ ] 模拟器测试 + 真机测试（如客户要求）并记录设备型号/系统/版本/构建源提交/APK 版本。
- [ ] 回归既有 Android 功能：登录/会话、目录、搜索/筛选/随机、地球仪、护照、收藏、打卡、备份、设置；无回归。
- [ ] 完成新增专项：地图归属（HKG/MAC/TWN→cn）、像素/矢量着色、选中/取消选中、深浅色、点击拾取进入中国 L3、局部 L4 锚点聚焦/筛选/高亮、标签与探索统计；并核对 `contract/MAP-OWNERSHIP.md` 全部条款。
- [ ] 测试不连接生产数据库/真实账户；使用隔离后端/合成数据。

**完成标准**：输出独立 Android 验收报告（版本、提交、测试命令、结果、截图、已知问题）；在报告中明确与 Web RC6.26 的同步点。

## 12. 文档与发布协作

- [ ] 更新 Android 端数据契约/同步说明/变更日志/回滚说明；记录本交接包版本与校验和。
- [ ] 向 Web 负责人报告 Android 实现状态、差异、风险与所需后端配合；不要自行修改 Web 生产配置。
- [ ] 仅在全部 Android 验收通过且负责人批准后另行安排 Android 发布；在此之前状态保持「待同步 / 未验收」。
- [ ] 若 Web 版本继续更新（新 manifest/资源哈希），Android 按新交接包重新核对，不硬编码本快照的哈希作为唯一允许值（可作为校验/回退参考）。

## 13. 最终交付报告（Android 侧必须包含）

1. Android 仓库基线与实现提交/版本号；
2. 实际修改文件清单与依赖变化（不应新增未评审依赖）；
3. 与交接包数据/manifest/归档素材/契约的逐项核对结果（含 SHA-256）；
4. 自动化测试、模拟器/真机结果（按第 2–11 节分项）；
5. 三语/深浅色/地球仪/筛选/护照历史章截图（Android 独立截图）；
6. 兼容性结论：旧用户数据升级、`country:hk`/`country:mo` 历史奖励/重印/备份、同步合并；
7. 未执行项/已知问题/回滚方案；
8. 明确声明「Android 验收状态」，不得引用 Web 的测试结果代替 Android 验收。
