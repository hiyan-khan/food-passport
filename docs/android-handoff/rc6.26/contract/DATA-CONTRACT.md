# RC6.26 全球数据契约（Android 同步参考）

权威实现：Web 仓库 `app/catalog/archive.mjs`、`app/catalog/validation.mjs`、`app/catalog/queries.mjs`、`app/catalog/domain.mjs`、`app/explore.mjs`、`app/passport/artwork.mjs`。本文件为 RC6.26 正式发布同步说明；构建后的实际数据在 `../data/`。

## 1. manifest 与加载

- 入口：`data/manifest.json`。必读字段：
  - `manifestVersion`：本正式发布版本 `2026-12-28-alpha-0.1-rc6.26-preview`；
  - `taxonomyVersion`：`3`；
  - `dataVersion`：`tokyo-2026-12-27-rc6.25`；
  - `global.geographyUrl` / `global.geographyVersion`：内容哈希文件与版本；
  - `global.cuisinesUrl` / `global.cuisinesVersion`：内容哈希文件与版本；
  - `global.cameraIndexUrl` / `global.cameraIndexVersion`：地图相机轮廓索引；每个 feature 为 `{iso3, owner, countryId, points}`，其中 `iso3`/`owner` 为原始 Natural Earth 标识，`countryId` 为产品归属（`TWN`/`CHN`/`MAC`/`HKG` 均为 `"cn"`）；
  - `cities[]`：`id`、三语 `names`、`status`（`open` / `unavailable`）、`dataVersion`、`catalogUrl`（开放城市为哈希目录路径）。
- 加载语义与 Web 对齐：manifest 每次 `no-cache` 获取；内容哈希的 global/city JSON 校验 `contentVersion` 后按内容版本缓存；网络失败时使用内存/最近一次有效 release 回退，但不得静默改用手工旧数据。Android 应原子替换整个 release 快照（manifest + geography + cuisines + city），避免混用不同版本文件。

## 2. geography（全球地理与探索分类）

顶层字段：

| 字段 | RC6.26 值/说明 |
| --- | --- |
| `version` | `global-geography-2026-12-28-rc6.26-hk-mo-tw-ownership` |
| `countries[]` | **246** 个现役 UN M49 国家/地区；每项含 `id`、`name`、`isoAlpha2Code`、`isoAlpha3Code`、`m49Code`、`m49`、`classificationStatus`、`mappingBasis`、`aliases`、`continent`、`regionId`、`primaryRegionId`、`productContinent`、`culturalTags`、可选 `mapAnchor` |
| `archivedCountries[]` | **2** 个历史对象：`hk`、`mo`，字段与 RC6.25 原始对象逐字段一致（`name` 为 `China, Hong Kong Special Administrative Region` / `China, Macao Special Administrative Region`，ISO2/ISO3 为 `HK`/`HKG`、`MO`/`MAC`，M49 为 `344`/`446`，`mapAnchor` 为 `{lat:22.449,lon:114.098}` / `{lat:22.13,lon:113.556}`，`regionId`/`primaryRegionId` 为 `"东亚"`，`productContinent` 为 `"亚洲"`） |
| `geographicCountryMappings[]` | **246** 个现役映射；每项 `countryId`、`regionIds[]`、`restaurantRegionIds[]`、`status`、`reviewRequired`；`regionIds`/`restaurantRegionIds` 只能引用 `geographicRegions[].id` |
| `archivedGeographicCountryMappings[]` | **2** 个归档映射（`hk`、`mo`，均 `regionIds:["east-asia"]`、`restaurantRegionIds:["east-asia"]`、`status:"geographic-review-approved"`、`reviewRequired:false`） |
| `geographicRegions[]` | 35 个稳定探索分区（未改） |
| `geographicRegionAliases` | 旧中文区 → 稳定 id 映射（未改） |
| `culturalRegions[]` | 25 个文化导航分区（未改） |
| `continentIds` / `continentNames` | 大洲 id/三语名（未改） |
| `regionPolicy` | 含 `activeRestaurantCountryIds`（45，不含 `hk`/`mo`/`tw`）、`countryCatalogScope`、`archivedCountryPolicy`、`archivedOn: "2026-12-28"` 等 |
| `boundaryResourceUrl` / `ownershipResourceUrl` | 地图边界与归属图资源（原始文件未改；哈希见 `MAP-OWNERSHIP.md`） |
| `mapOwnership` | `{ unifiedCountryId: "cn", featureCountryOverrides: { HKG:"cn", MAC:"cn", TWN:"cn" }, policy: "..." }`；产品地图归属覆盖映射，详见 `MAP-OWNERSHIP.md` |

关键不变量：

- `countries` + `archivedCountries` 合计保留 248 条原 M49 名录；id / M49 / ISO2 / ISO3 在合集内均唯一。
- `hk`、`mo` 不得出现在 `countries` 或 `geographicCountryMappings`；`tw` 不得作为单独国家对象出现（`countries`/`archivedCountries` 均没有 `tw`；`countryCuisines` 也没有 `hk`/`mo`/`tw`）。
- 归档国家只用于历史奖励/护照/展示/地图归属与纪念章兼容查询，不得进入国家选择器、国家标签、搜索国家项、目录国家筛选、未获得国家章目录或新奖励逻辑。
- 地图产品归属：原始 feature `HKG`（rasterId 198）、`MAC`（197）、`TWN`（46）、`CHN`（196）经 `mapOwnership.featureCountryOverrides`/`isoAlpha3Code` 统一解析为现役 `cn` 对象，用于着色、高亮、点击拾取、标签、聚焦和统计；原始几何/海岸线/岛屿轮廓/`rasterId`/ownership PNG 不改，也不得删除多边形。选中中国时高亮 owner 集合为 `{46,196,197,198}`；取消选中及未选中状态四者同色；永不生成 `hk`/`mo`/`tw` 地图国家标签或节点。归档 `hk`/`mo` 只用于历史护照/印章兼容（见根目录 `docs/MAP-OWNERSHIP.md` 与本目录 `MAP-OWNERSHIP.md`）。

## 3. cuisines（料理分类、菜品与地方料理）

顶层字段：

| 字段 | RC6.26 值/说明 |
| --- | --- |
| `version` | `global-cuisine-taxonomy-2026-12-28-rc6.26-hk-mo-tw-l4` |
| `cuisineRegions[]` | **42** 个 L4 节点；每项 `id`、`countryId`、`name`、可选 `culinaryName`/`culinaryIntro`/`aliases`/`sources`/`reviewedOn`、`mapAnchor`、`geographyName`、`geographyNames`（zh-CN/ja-JP/en-US）、`culinaryNames`（zh-CN/ja-JP/en-US）。`id` 必须以 `${countryId}.` 开头，`countryId` 必须是现役国家 |
| `dishes[]` | 4 项菜品字典（未改） |
| `countryCuisines{}` | 43 个现役国家料理条目（未改）；不得增加 `hk`/`mo`/`tw` |

新增中国 L4 节点：

| 节点 | `countryId` | `geographyNames` | `culinaryNames` | `culinaryName`（zh-CN）/ `name` | 锚点（`mapAnchor`） | 官方来源 |
| --- | --- | --- | --- | --- | --- | --- |
| `cn.hong-kong` | `cn` | 香港 / 香港 / Hong Kong | 香港料理 / 香港料理 / Hong Kong Cuisine | 香港料理 / 香港料理 | lat 22.27, lon 114.17，`type:"representative-city-center"`，`coordinateSystem:"WGS-84"`，`source:"https://ungegn.un.org/dashboard/cities/details?id=2089"` | 香港旅游发展局 `https://www.discoverhongkong.com/eng/food-and-drink.html` |
| `cn.macao` | `cn` | 澳门 / マカオ / Macao | 澳门料理 / マカオ料理 / Macanese Cuisine | 澳门料理 / 澳门料理 | lat 22.2, lon 113.55，cityID 2240 | 澳门旅游局 `https://www.macaotourism.gov.mo/en/dining/taste-of-macao/local-food` |
| `cn.taiwan` | `cn` | 台湾 / 台湾 / Taiwan | 台湾料理 / 台湾料理 / Taiwanese Cuisine | 台湾料理 / 台湾料理 | lat 25.08, lon 121.52，cityID 2375 | 台湾观光署 `https://eng.taiwan.net.tw/m1.aspx?sNo=0002026` |

三个节点均 `reviewedOn: "2026-12-28"`，带三语 `aliases`、官方 `sources` 与说明 `mapAnchor.note`/`label`。节点不得以 `hk`/`mo`/`tw` 作为 `countryId`，也不得存在顶层 `hk.*`/`mo.*`/`tw.*` 料理节点。当前无餐厅关联这些节点，因此地图/目录不显示其 local 标签是预期行为。

## 4. 餐厅数据与未来录入规则

- 本轮未修改任何 `data/cities/**/restaurants.json`；当前关联 `hk`/`mo`/`tw` 的餐厅记录仍为 0。
- 未来港澳台餐厅记录要求：
  - `country_id: "cn"`（不得为 `hk`/`mo`/`tw`）；
  - `cuisine_country_ids: ["cn"]`（如提供）；
  - `cuisine_region_ids` 为单个对应节点：`cn.hong-kong` / `cn.macao` / `cn.taiwan`；
  - 该 L4 节点的 `countryId` 必须与餐厅国家关联集合匹配；
  - 其他公开证据字段遵循现有 `validateCityCatalog` 规则。
- 校验拒绝：`country_id`/`cuisine_country_ids` 含 `hk`、`mo`、`tw`；未知 L4；L4 的 `countryId` 不在餐厅关联国家集合内；归档/台湾节点作为现役 L4 或国家料理条目。
- 餐厅数据版本保持 `tokyo-2026-12-27-rc6.25`（本轮未改目录内容）；Android 不应因 manifestVersion 变化而误判餐厅目录内容变更。

## 5. 国家章与归档素材

- 现役国家章目录：`countries` 中除 `aq` 外的 245 个 `id`，对应 `assets/passports/stamps/countries/<id>.webp`；不含 `hk`/`mo`/`tw`，无 `tw.webp`。
- 归档目录：`assets/passports/stamps/archive/countries/hk.webp`、`mo.webp`、`manifest.json`；清单字段含 `historicalOnly: true`、`newIssuance: false`、`successorCuisineRegionId`、`sha256`、`width`/`height`（384×384）。
- 现役/归档路径解析：
  - 现役：`./assets/passports/stamps/countries/<id>.webp`（仅非 `aq`、非归档、两位小写字母 id）；
  - 归档：`./assets/passports/stamps/archive/countries/<id>.webp`（仅 `hk`/`mo`）；
  - 历史渲染按先现役后归档解析；未获得目录/新发放只取现役。
- 历史标题：`country:hk`/`country:mo` 无 `countryCuisines` 条目，按归档国家对象的 `isoAlpha2Code` 使用系统区域名回退（zh-CN/ja-JP/en-US 以系统 `Intl.DisplayNames` 结果为准），再追加「料理」/` cuisine`；Android 应使用等价本地化区域名称回退并保持三语一致。

## 6. 与 Android 地图/筛选的边界

- 目录/搜索/随机/地图标签/国家筛选只基于现役 `countries` 与 `cuisineRegions` 中有关联餐厅的行；归档国家不影响这些入口。
- 历史探索光点/历史地图归属可读取归档锚点；未来 L4 节点只有在餐厅记录使用并有餐厅行后才进入 local 节点/标签。
- 任何未知数据不得回退到旧的 248/247/39 手工副本；校验失败应报错或保持上次有效 release。
