# Culipassia 地图归属与渲染规则（RC6.26 整改）

日期：2026-12-28
适用范围：Web 地球仪（像素/矢量）、Android 同步渲染、未来 iOS 共用规则。

## 1. 产品归属规则

在产品地理探索体系中，**中国大陆、香港、澳门、台湾统一归属于现役国家节点 `cn`（ISO3 `CHN`）**，用于：

- 地球仪国家级着色（选中/高亮/未选中）与深浅色模式；
- 国家高亮、地图点击拾取、地图标签与探索进度/餐厅数量统计；
- 国家级视角点击相关地理区域后进入中国 L3 节点；
- 未来港澳台餐厅使用 `country_id: "cn"` 与对应中国 L4 料理节点。

底层 Natural Earth 原始几何、海岸线、岛屿轮廓、`rasterId` 与 ownership PNG 均**保持不变**，不通过删除多边形或改动海岸线解决：

| 原始 feature ISO3 | 原始 rasterId | 原始几何（未改） | 产品归属 countryId |
| --- | ---: | --- | --- |
| `CHN` | 196 | MultiPolygon 13 个多边形 / 2662 个外环点 | `cn` |
| `TWN` | 46 | MultiPolygon 2 个多边形 / 68 个外环点 | `cn` |
| `HKG` | 198 | MultiPolygon 3 个多边形 / 39 个外环点 | `cn` |
| `MAC` | 197 | Polygon 1 个多边形 / 9 个外环点 | `cn` |

原始素材基线校验：

- `assets/maps/ne-50m-admin0.geojson` SHA-256：`6438fcde55ec409c5dbc81f20ba7a168d9a5b654897a908aacfd5297d095bcb2`
- `assets/maps/country-ownership.png` SHA-256：`3dc272f53ca95c3ea7f38f378b74873702919d5536d25fd722bf06276c6a6239`（2880×1440 RGB，红通道为 rasterId，0 为海洋）
- 这些文件的 bytes、feature 顺序、`iso3`、`rasterId` 与几何均不改；其余约 238 个 feature 的产品归属保持原规则。

## 2. 地理数据映射

`data/global/geography.json` 顶层新增 `mapOwnership`：

```json
"mapOwnership": {
  "unifiedCountryId": "cn",
  "featureCountryOverrides": {
    "HKG": "cn",
    "MAC": "cn",
    "TWN": "cn"
  },
  "policy": "Product geographic exploration ownership applied over raw Natural Earth features. HKG, MAC and TWN share product country cn for map ownership, selection highlight, click picking, labels and exploration counts. Raw geometry, coastlines, rasterId values and country-ownership.png remain unchanged."
}
```

`data/global/geography.json` 版本：`global-geography-2026-12-28-rc6.26-hk-mo-tw-ownership`。

解析规则（共享实现 `app/globe/ownership.mjs`）：

1. 读取 feature 原始 `iso3`（或 cameraIndex 的 `iso3`），若存在于 `mapOwnership.featureCountryOverrides`，目标 `countryId` 必须指向现役国家（`HKG`/`MAC`/`TWN` → `cn`）；禁止指向归档 `hk`/`mo` 或 `tw`。
2. 否则按 `isoAlpha3Code` 在现役 `countries` 中匹配 `countryId`（如 `JPN` → `jp`）。
3. 原始 `rasterId`（cameraIndex 的 `owner`）只作为 ownership PNG 红通道与边界轮廓索引，不再直接决定产品国家；`countryAt(lat,lon)` 返回产品现役国家对象。
4. 未匹配的原始 feature（`SOL`/`KOS`/`CYN`/`KAS`）解析为 `null`，不新建国家或标签。

构建产物 `cameraIndex-<contentVersion>.json` 中每个 feature 新增显式 `countryId`：

```json
{ "iso3": "TWN", "owner": 46, "countryId": "cn", "points": [...] }
```

原始 `iso3`、`owner`、`points` 字段保留。校验/构建（`validateGlobalTaxonomy`、`generate-data.mjs`）要求 `mapOwnership` 存在且覆盖 `HKG`/`MAC`/`TWN → cn`，并核对 override 对应的 Natural Earth feature 实际存在。

## 3. 着色与高亮规则

像素地球仪（`app/globe/pixels.mjs`，默认）共享颜色：

- 海洋：`rgb(6, 30, 56)`
- 未选中陆地：`rgb(82, 192, 235)`（`#52c0eb`）
- 选中/高亮陆地：`rgb(102, 163, 171)`（`#66a3ab`）
- 像素光照：`light = 0.66 + 0.34 * depth`，颜色乘以 `light`
- 边界轮廓：海洋边缘/相邻原始 owner 差异仍按原始 `owner` 绘制（`world ? [55,128,164] : [48,111,142]`），保留岛屿/海岸/区域边界。

当高亮国家为 `cn` 时，选中 owner 集合必须同时包含 **`46, 196, 197, 198`**（TWN/CHN/MAC/HKG），因此中国大陆、台湾、香港、澳门使用完全相同的选中颜色；取消选中或高亮其他国家时，四者都使用相同的未选中陆地颜色。选中集合来自 `buildMapOwnershipIndex(...).ownersForCountry("cn")`，不得只取 `CHN` 的 rasterId。

矢量样式（`?globeStyle=vector`）使用同一产品归属解析：未选中陆地 `#52c0eb`，选中 `#66a3ab`；选中中国时 CHN/HKG/MAC/TWN 四个 feature 的填充和高亮边界同步；其余原始边界与海岸线照常绘制。

深浅色模式：画布本身使用上述固定产品色（不随 `prefers-color-scheme` 改用另一套归属色）；两种模式下 CSS 画布叠层不改变归属结果，自动化测试在 dark/light 两种 `colorScheme` 下均验证选中与取消选中的像素分类一致。

## 4. 点击、聚焦与层级

- **点击拾取**：`countryAt(lat,lon)` 用 ownership PNG 红通道的原始 rasterId 经 `buildMapOwnershipIndex` 解析现役国家；台北/高雄/香港/澳门/北京/上海采样均解析为 `cn`，东京为 `jp`；永不返回 `hk`/`mo`/`tw` 或归档国家节点。
- **国家级视角点击**：在 `country` 层级（`camera.level === "country"`）单击画布上的中国大陆、香港、澳门或台湾区域，延迟（360ms，避开双击缩放）后拾取到 `cn`，调用 `selectGroup` 进入中国 L3 节点（`country:cn` 对应的 `country` 节点）；不会进入已归档 `hk`/`mo` 或不存在的 `tw` 节点。单击双击检测保持原双击缩放行为。
- **聚焦范围**：中国国家聚焦/覆盖率计算使用 `featuresForCountry("cn")` 合并 CHN/TWN/HKG/MAC 四个 feature 的 projected bounds（`projectedCountries`），不再只取 CHN 单一多边形；`countryFit` 的 `owns` 判定对台湾/香港/澳门锚点同样返回 `cn`。
- **标签与统计**：地图标签只遍历 `explorationCatalog` 的现役 `countries`/`region`/`local` 节点；没有 `hk`/`mo`/`tw` 国家标签。`visibleLandAnchors` 的中国/东亚/亚洲采样包含四区域陆地像素；目录、搜索、随机、探索摘要与餐厅计数均按现役 `country_id: "cn"` 归并（未来港澳台餐厅也是 `cn`）。
- **中国地方料理 L4**：`cn.hong-kong`、`cn.macao`、`cn.taiwan` 保留各自锚点（22.27,114.17 / 22.2,113.55 / 25.08,121.52）。当未来餐厅记录使用 `country_id: "cn"` 且关联对应 L4 时，进入中国 local 层级可显示独立 L4 标签、在面板中聚焦/筛选并保留地方料理奖励的光点高亮（`explorationAnchorPoints` 使用 L4 `mapAnchor`）；尚无餐厅行时沿用现有规则不显示零覆盖 local 标签，不修改餐厅数据。
- **返回上一级**：从 local 返回 country 时仍保持中国统一国家级高亮集合；继续返回 region/world 时取消高亮，四个区域同时恢复未选中陆地色。

## 5. 历史印章与归档边界

地图产品归属统一为 `cn` **不影响**护照历史兼容：

- `archivedCountries` 仍保留 `hk`/`mo` 原始对象与 `archivedGeographicCountryMappings`；
- 历史 `country:hk`/`country:mo` 奖励、盖章位置、重印字段、备份/同步与归档印章路径仍按 RC6.25/RC6.26 既有兼容规则处理；
- 归档国家印章只用于历史渲染，不进入现役地图国家标签/选择/未获得目录，也不新发放 `country:hk`/`country:mo`/`country:tw`。

## 6. 自动化验证

- Node 专项 `tests/map-ownership.test.mjs`：原始几何/ownership PNG 哈希与多边形数量未变；PNG 解码采样 raw rasterId（台北 46、香港 198、澳门 197、北京/上海/海南 196、东京 136）；映射均解析 `cn`/`jp`；`selectedOwnersForCountry("cn")` = `[46,196,197,198]`；`globeOwnerColor` 选中/未选中统一；`validateGlobalTaxonomy` 强制 `mapOwnership`；未来中国 L4 合成餐厅的独立锚点、本地筛选与探索摘要 1 个中国。
- 浏览器专项 `tests/map-ownership-ui.mjs`：桌面 1366×900 与 Pixel 7 设备模拟 × dark/light，验证选中中国时大陆/台湾画布像素均为 highlight、取消选中均恢复 land、local 层级仍统一高亮、单击台湾拾取进入中国 L3（标题「中餐」，`filter` 为 `cn`/`country`）、无 hk/mo/tw 标签；并通过路由注入合成未来餐厅验证 `cn.hong-kong`/`cn.macao`/`cn.taiwan` 独立 local 标签/锚点聚焦/筛选与三语标题。
- 既有 `tests/explore.test.mjs`、`tests/archive-compatibility.test.mjs`、`tests/archive-compatibility-ui.mjs` 与完整回归见 [RC6.26 正式发布报告](../../../RC6.26-RELEASE-REPORT.md) 与候选报告。

## 7. Android 同步要求

Android 客户端必须按同一规则实现，不得仅修改截图颜色：

1. 读取 geography `mapOwnership.featureCountryOverrides`（或等价服务端配置）及 cameraIndex `countryId`；不要把 `HKG`/`MAC` 映射到归档元数据作为地图归属。
2. 使用原始 ownership/geometry 作为轮廓来源；产品国家解析使用 present active countries / override；raw rasterId 46/197/198/196 的拾取与着色全部归 `cn`。
3. 选中中国时高亮 owner 集合必须为 `{46,196,197,198}`，未选中同色；像素/矢量/深浅色规则与第 3 节一致；保留边界/岛屿轮廓。
4. 国家级点击拾取、聚焦范围（合并四区域 bounds）、取消选中恢复、地方料理 L4 锚点/高亮/筛选与标签规则与第 4 节一致。
5. 历史 `country:hk`/`country:mo` 印章与快照 v3 兼容边界不变；不得新增独立 hk/mo/tw 地图国家节点或新发放奖励。
6. Android 端完成独立自动化与真机/模拟器验收前，仍不得标记 Android 已验收。
