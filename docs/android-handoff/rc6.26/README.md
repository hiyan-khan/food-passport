# Culipassia Android 同步交接包 · Alpha 0.1 RC6.26 正式发布

面向 **Antigravity / Android 开发代理** 的统一交付清单。本目录是 Web 侧生成的只读交接快照；Android 源码不在此仓库，**Android 端尚未实现、尚未测试、不得标记为已验收**。

## 0. 交付标识与状态

| 项目 | 值 |
| --- | --- |
| Web 正式版本 | Alpha 0.1 RC6.26（港澳台 L4 料理分类整改 + 地球仪归属统一） |
| 状态 | **已正式发布生产**（2026-12-29；PR #25 合并、PR #26 登记并部署）；未修改生产数据库、真实用户数据或印章发放规则；网站手动深浅色切换登记为后续需求 |
| 构建源提交 | `db2f900d3c42dd75ddef4edb4bd8a5dbd4a1bec2`（分支 `development/hk-mo-tw-l4-classification`，地球仪归属整改后的最终构建源） |
| 已验收实现提交 | `50edbd2adb4d680911946210820ec71f33f59f05`、`b98ccf7992c44bcb80d887c6811ce2bbb3b76378`（负责人 2026-12-28 阶段验收通过；RC6.26 在此基础上整改地球仪渲染归属） |
| 候选准备提交 | `76e2015`（RC6.26 版本标识）、`3094259`（PWA 静态缓存预热队列修复）、`db2f900`（地球仪归属统一修复）；交接材料提交 `5cc530b` |
| 合并 / 登记 | PR #25 合并提交 `cb0f08614809b075af7b0d9b31f926be2a0e70aa`；PR #26 登记合并提交 `42388bde354c09346d9e82981983189044666c31` |
| 构建标识（受限构建） | `51c8e9ba56d68d28f851`，450 个文件；`_worker.js` SHA-256 `5B8D7702934011D22F98AD96FA70B8C0D673B17F0DC8F36AF3F3224ADADAEE7B` |
| manifestVersion | `2026-12-28-alpha-0.1-rc6.26-preview` |
| `data/manifest.json` SHA-256 | `698B2615310CEB68DA0CF1D322600EB380BC3F187AB93EFAC42538720C316ADC` |
| 生产工件清单 | `release/rc6.26-files.json`（450 项 SHA-256，文件 SHA-256 `F4DADFE0ADF19BA896EEE403AF9949428BBAB8F8A87E0CA791BBACB527A5D1C2`）；生产 ZIP SHA-256 `D44DB8030933A71325DE408553F2662EC0089DAC511F5D46821C4C77CC05F6FB` |
| 全球地理 contentVersion | `b5d7287952837eab`（`global/geography-b5d7287952837eab.json`，含 `mapOwnership`） |
| 全球料理 contentVersion | `95d4d66bf85e87d7`（`global/cuisines-95d4d66bf85e87d7.json`） |
| 相机索引 contentVersion | `e35ccd0e69a74b94`（`global/cameraIndex-e35ccd0e69a74b94.json`，每个 feature 含 `countryId`） |
| 城市目录内容版本 | `tokyo-2026-12-27-rc6.25`（餐厅数据未改） |
| 生产部署 | `1925cba4-f1ed-4e46-9fc2-aedc085cd1c5`（Cloudflare Pages 项目 `food-passport`，Production，阶段 `success`，2026-12-28T16:20:00Z）；生产域 `https://culipassia.com/`（旧域 `foodpassport.net` 页面 301） |
| 历史受控预览（已由生产取代） | 候选预览 `fada7a44-30de-4cbe-a704-2d20639c287e`（源 `db2f900`）；分支别名当前指向 `f59ebc8f-abb5-4c10-a7bf-a77e86e6eb14`（`5cc530b`，仅文档/交接材料更新）；项目 `food-passport-preview` 受 Cloudflare Access 保护 |
| 回滚基线 | RC6.25 部署 `f6bd7389-de0e-4697-9561-11c0e4652a75`（构建 `3eac4deead7ae5df6c32`），完整保留 |

> 生产域 `https://culipassia.com/` 是正式联调/发布目标；预览项目与 `*.pages.dev` 预览地址受现有 Cloudflare Access 保护，仅供受控开发预览，Android 不得把预览作为生产 API。Android 同步不得连接或写入真实生产测试账户/真实用户数据；原生 Unified Account API 未进入本次生产发布。
>
> **RC6.26 正式修订（地球仪归属整改）**：最终产品地图归属规则：原始 `HKG`（rasterId 198）、`MAC`（197）、`TWN`（46）与 `CHN`（196）统一解析为现役 `cn`，用于着色、高亮、点击拾取、标签、聚焦与统计；原始 Natural Earth 几何/海岸线/岛屿轮廓/ownership PNG 未修改（文件哈希保持原样）。详见 [`contract/MAP-OWNERSHIP.md`](contract/MAP-OWNERSHIP.md) 与 [`NOTICE-MAP-OWNERSHIP-FIX.md`](NOTICE-MAP-OWNERSHIP-FIX.md)。归档 `hk`/`mo` 只用于历史护照印章/奖励/重印兼容，不用于地图国家归属。

## 1. 交接包文件清单

所有文件相对本目录 `docs/android-handoff/rc6.26/`；全部文件 SHA-256 见 [`SHA256SUMS.txt`](SHA256SUMS.txt)（不包含它自身）。本目录由 Web 正式发布（同一已验收候选构建）的 LF 源构建产物复制生成，权威维护源仍为 Web 仓库 `data/`、`assets/`、`schema/`，不得在本目录手改数据。

### 1.1 正式发布数据与 manifest（`data/`）

| 文件 | 说明 |
| --- | --- |
| `data/manifest.json` | 构建后的正式 manifest；`global.geographyUrl` / `cuisinesUrl` 指向内容哈希文件；`global.geographyVersion = b5d7287952837eab`、`cuisinesVersion = 95d4d66bf85e87d7`；`cameraIndexUrl` 为相机索引；`cities[0].catalogUrl` 指向东京目录哈希文件 |
| `data/global/geography-b5d7287952837eab.json` | 现役 246 国家/地区 + 归档 2（`hk`、`mo`）、35 地理分区、25 文化分区、246 现役映射 + 2 归档映射、`mapOwnership`（HKG/MAC/TWN → cn）、区域政策 |
| `data/global/cuisines-95d4d66bf85e87d7.json` | 42 个 L4 料理节点（含中国 17 个，新增 `cn.hong-kong`、`cn.macao`、`cn.taiwan`）、`dishes` 4 项、`countryCuisines` 43 项 |
| `data/cities/tokyo/tokyo-2026-12-27-rc6.25.json` | 东京公开目录；238 条稳定记录（232 可搜索门店 + 1 纪念条目 + 5 未公开/待处理）；本轮未改任何餐厅记录 |
| `data/global/cameraIndex-e35ccd0e69a74b94.json` | 地图相机轮廓索引：每个 feature 保留原始 `iso3`/`owner`/`points`，新增产品归属 `countryId`（`TWN`/`CHN`/`MAC`/`HKG` 均为 `"cn"`） |
| `data/global/about-3705446cb860092e.json` | 关于页三语内容（未改） |

### 1.2 归档印章素材（`assets/passports/stamps/archive/countries/`）

| 文件 | 说明 |
| --- | --- |
| `hk.webp` | 香港历史国家印章，384×384，SHA-256 `b655ec6997dc7e78ba8907f4318c17c6828155c47d5dde0d295f0f1740209996`，仅历史渲染，不再发放 |
| `mo.webp` | 澳门历史国家印章，384×384，SHA-256 `e7a20057d8562e31ec669cf5e357f17ee6bcd372f7417fd8a504ee405f79654b`，仅历史渲染，不再发放 |
| `manifest.json` | 归档清单：`awardId`（`country:hk`/`country:mo`）、三语历史名称、后继节点（`cn.hong-kong`/`cn.macao`）、哈希、尺寸、`historicalOnly: true`、`newIssuance: false` |

注意：归档素材**不在**现役 `assets/passports/stamps/countries/` 目录；Android 不得把 `hk`/`mo` 放回现役国家章目录，不得生成 `tw.webp` 或 `country:tw`。

### 1.3 接口 / 数据契约（`contract/`）

| 文件 | 说明 |
| --- | --- |
| `contract/user-data-v0.3.schema.json` | 用户状态 / 账户快照 schema v3 的 JSON Schema（未改版） |
| `contract/DATA-CONTRACT.md` | manifest、地理、料理、地图归属、未来餐厅数据与校验规则 |
| `contract/MAP-OWNERSHIP.md` | 地图归属、着色、高亮、点击拾取、聚焦、L4 锚点与深浅色/三语规范 |
| `contract/ACCOUNT-SYNC-CONTRACT.md` | 账户快照 v3 字段投影、同步合并 / 冲突 / 重印 / 归档奖励保留语义、现有服务端 API 参考 |

### 1.4 开发任务文档

- [`ANDROID-DEV-TASKS.md`](ANDROID-DEV-TASKS.md)：Android 开发代理可执行任务清单、验收标准与报告要求。
- Web 侧正式发布报告：[`../../RC6.26-RELEASE-REPORT.md`](../../RC6.26-RELEASE-REPORT.md)（含最终回归、生产部署、上线核验、manifest 哈希与回滚）；候选历史记录：[`../../RC6.26-CANDIDATE-REPORT.md`](../../RC6.26-CANDIDATE-REPORT.md)。

## 2. 必须遵守的数据事实

| 项目 | RC6.25 基线 | RC6.26 正式 |
| --- | ---: | ---: |
| 现役国家/地区 `countries` | 248 | **246** |
| 归档国家 `archivedCountries` | 0 | **2**（`hk`、`mo`） |
| 现役地理映射 / 归档映射 | 248 / 0 | **246 / 2** |
| 现役国家印章 | 247 | **245**（`aq` 仍无章） |
| 归档国家印章 | 0 | **2**（`hk`、`mo`） |
| L4 地方料理节点 `cuisineRegions` | 39 | **42** |
| 中国 L4 节点 | 14 | **17** |
| 地理分区 / 文化分区 | 35 / 25 | 35 / 25（未改） |
| 餐厅记录 | 238 | 238（未改） |

新增中国 L4 节点（全部 `countryId: "cn"`、`reviewedOn: "2026-12-28"`）：

| 节点 ID | 中文 / 日文 / 英文料理名 | 地理名（中/日/英） | UNGEGN 锚点 | 官方来源 |
| --- | --- | --- | --- | --- |
| `cn.hong-kong` | 香港料理 / 香港料理 / Hong Kong Cuisine | 香港 / 香港 / Hong Kong | lat 22.27, lon 114.17（cityID 2089） | 香港旅游发展局 `https://www.discoverhongkong.com/eng/food-and-drink.html` |
| `cn.macao` | 澳门料理 / マカオ料理 / Macanese Cuisine | 澳门 / マカオ / Macao | lat 22.2, lon 113.55（cityID 2240） | 澳门旅游局 `https://www.macaotourism.gov.mo/en/dining/taste-of-macao/local-food` |
| `cn.taiwan` | 台湾料理 / 台湾料理 / Taiwanese Cuisine | 台湾 / 台湾 / Taiwan | lat 25.08, lon 121.52（cityID 2375） | 台湾观光署 `https://eng.taiwan.net.tw/m1.aspx?sNo=0002026` |

关键规则（详见 `contract/DATA-CONTRACT.md` 与 `contract/ACCOUNT-SYNC-CONTRACT.md`）：

1. **现役与地图归属**：`countries` / `geographicCountryMappings` 仅现役；`hk`/`mo` 只存在于 `archivedCountries` / `archivedGeographicCountryMappings`。现役目录、国家选择、标签、搜索、未获得国家章目录只使用现役集合。地图产品归属按 `mapOwnership` 将原始 `HKG`/`MAC`/`TWN` 与 `CHN` 统一解析为 `cn`（rasterId 198/197/46/196），原始 Natural Earth 几何、海岸线、岛屿轮廓、rasterId 与 ownership PNG 不改；选中中国时高亮 owner 集合为 `{46,196,197,198}`，取消选中四者同色，点击拾取/聚焦/统计/标签统一归中国。归档 `hk`/`mo` 不用于地图归属。
2. **历史兼容**：历史奖励 `country:hk` / `country:mo`、盖章位置、`placementId`、`sourceVisitId`、`reprintId` / `reprintedAt` 必须无损保留、显示与同步；标题使用系统区域名称（`Intl.DisplayNames` 等价，`HK`/`MO`）回退归档国家对象后按现有规则追加「料理」/` cuisine`；渲染使用归档路径。
3. **不发新章**：`country:hk`、`country:mo`、`country:tw` 永远不新发放；新 L4 地方料理印章仍受 `localCuisineStampsEnabled` 控制（当前 `false`）；三项纪念章开关也保持 `false`。
4. **未来餐厅**：港澳台餐厅统一 `country_id: "cn"`、`cuisine_country_ids: ["cn"]`、`cuisine_region_ids: ["cn.hong-kong" | "cn.macao" | "cn.taiwan"]`；拒绝 `country_id` / `cuisine_country_ids` 为 `hk`/`mo`/`tw` 以及 L4 与国家不匹配的数据。
5. **本地数据/接口不变更**：用户状态 schema 仍为 v3；`server/`、`supabase/`、`functions/`、`app/account/sync.mjs` 本轮未改；不得要求生产数据库迁移或修改真实用户数据。
6. **构建与缓存**：Android 读取 manifest 时使用 `no-cache`，哈希数据文件与哈希城市目录按内容版本不可变缓存；加载失败保留最近有效版本；离线缓存需包含归档 `hk.webp`/`mo.webp`，排除旧现役路径。

## 3. 验收与禁止事项（Android 侧）

- Android 必须完成 `ANDROID-DEV-TASKS.md` 中全部任务，产出独立测试结果、构建源提交、APK/版本与真机/模拟器证据后，才能申请 Android 验收。
- 不得连接或写入生产测试账号、真实用户数据；不得修改生产数据库、Supabase/Auth/RLS、Web 服务端或现有印章发放开关。
- 不得将本交接包中的合成测试样例当作真实用户数据；不得声称 Android 已验收或已上线。
- 如在 Android 端发现与 Web 契约不一致或需新增字段，先向 Web 负责人反馈并更新契约，不要自行分叉 ID 或同步语义。

## 4. 校验

在 Web 仓库根目录可复跑数据与兼容校验：

```sh
npm test
npm run data:validate
npm run data:build
pnpm run test:workers
pnpm run test:built
node tests/map-ownership-ui.mjs            # 需先构建本地 dist（地图着色/拾取/未来 L4 UI）
node tests/archive-compatibility-ui.mjs   # 需先按脚本注释构建 acceptance 预览
```

本交接包自身校验：`Get-FileHash` / `sha256sum -c SHA256SUMS.txt`（各行格式为 `<64位小写SHA-256>  <相对路径>`）。
