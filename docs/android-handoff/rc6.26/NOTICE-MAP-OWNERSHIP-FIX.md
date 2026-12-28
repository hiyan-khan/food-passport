# 给 Antigravity：RC6.26 地图归属整改最终规则通知

日期：2026-12-28
优先级：高（覆盖本交接包早期版本的旧地图归属表述）
适用：Android 当前开发分支及后续同步实现。

## 变更原因

负责人预览 RC6.26 候选时发现：选择/聚焦中国后，地图画布中中国大陆呈选中高亮色，而台湾仍呈独立未选中亮蓝色；香港/澳门也因旧映射使用归档国家/独立 rasterId，未与中国统一着色。经确认属于地球仪地图渲染层未同步产品分类规则，不是目录/护照数据问题。

## 最终规则（必须按此实现）

1. **统一产品国家归属**：原始地图 feature `CHN`（rasterId 196）、`TWN`（46）、`HKG`（198）、`MAC`（197）在产品地理探索体系中全部归属现役国家 `cn`。原始 Natural Earth 几何/海岸线/岛屿轮廓、`rasterId`、`country-ownership.png` 保持不变，不得删除多边形或修改海岸线。
2. **数据来源**：使用 geography 的 `mapOwnership.unifiedCountryId = "cn"` 与 `featureCountryOverrides = { HKG:"cn", MAC:"cn", TWN:"cn" }`；cameraIndex 每个 feature 现在带 `countryId`（上述四个均为 `"cn"`），同时保留原始 `iso3`、`owner`、`points`。构建后的 geography 为 `global/geography-b5d7287952837eab.json`，cameraIndex 为 `global/cameraIndex-e35ccd0e69a74b94.json`。
3. **着色**：
   - 像素模式：海洋 `rgb(6,30,56)`；未选中陆地 `rgb(82,192,235)`；选中/高亮 `rgb(102,163,171)`；光照 `0.66 + 0.34 * depth`；边界仍按原始 owner 差异绘制。
   - 矢量模式：未选中 `#52c0eb`，选中 `#66a3ab`；边界/岛屿完整。
   - 选中中国时高亮 owner 集合必须是 `{46,196,197,198}`（不得只取 `CHN` 的 196）；取消选中或高亮其他国家时四者都使用同一未选中色；dark/light 模式规则相同。画布固定产品色不随主题改变归类。
4. **点击拾取与聚焦**：
   - `countryAt(lat,lon)` 对台北/高雄/香港/澳门/北京/上海采样必须返回现役 `cn`；东京返回 `jp`；绝不能返回 `hk`/`mo`/`tw` 或归档国家。
   - 国家级视角单击相关区域（含台湾/港澳）进入中国 L3 节点（`country` 节点 `cn`），不得进入归档/不存在节点；单击等待/双击缩放兼容（Web 延迟 360ms 避开双击）。
   - 中国聚焦/覆盖率 bounds 合并四 feature（`projectedCountries`），不是只算 CHN。
   - 取消选中/返回 region/world 时恢复四区域同色；local→country 保持统一国家级高亮。
5. **标签、统计、探索进度**：地图标签只显示现役节点，无 `hk`/`mo`/`tw` 国家标签；目录/搜索/随机/探索摘要/餐厅数量统计统一按 `cn` 归并（未来港澳台餐厅为 `country_id:"cn"`）。
6. **中国 L4 地方料理**：`cn.hong-kong`、`cn.macao`、`cn.taiwan` 保留正确锚点（22.27,114.17 / 22.2,113.55 / 25.08,121.52），未来餐厅行存在时可在中国 local 层级聚焦/筛选/高亮，奖励光点使用对应 L4 锚点；零餐厅行不伪造显示（不修改东京餐厅数据）。
7. **历史兼容边界不变**：归档 `hk`/`mo` 仅用于历史护照印章/奖励/盖章位置/重印/备份同步/归档素材渲染；不得再用于地图产品归属、国家标签或新发放。保持 246 现役 L3、42 L4、245 现役国家章、2 归档章与 `localCuisineStampsEnabled=false`、纪念章开关关闭。
8. **旧交接包表述废弃**：此前 `ANDROID-DEV-TASKS.md` / `DATA-CONTRACT.md` 中“地图 ownership/feature 的 HKG/MAC 可解析到归档国家元数据用于历史锚点/识别”已按上述规则更新；请以本通知、`contract/MAP-OWNERSHIP.md` 与新的 `data/global/*` 为准，重新核对 Android 地图缓存内容版本与测试。

## 交付文件更新

- `data/manifest.json`：manifestVersion `2026-12-28-alpha-0.1-rc6.26-preview`，geography `global/geography-b5d7287952837eab.json`，cuisines `global/cuisines-95d4d66bf85e87d7.json`，cameraIndex `global/cameraIndex-e35ccd0e69a74b94.json`。
- `contract/MAP-OWNERSHIP.md`：完整渲染归属规范（含原始几何哈希、颜色、拾取、L4 规则、测试场景）。
- `README.md`、`contract/DATA-CONTRACT.md`、`ANDROID-DEV-TASKS.md`：已更新至新构建与最终规则。
- 校验和见 `SHA256SUMS.txt`（已按更新后文件重新生成）。

## Web 参考实现与测试向量

- 共享实现：`app/globe/ownership.mjs`、`app/globe/pixels.mjs`、`app/globe/camera.mjs`、`app/explore.mjs`、`scripts/generate-data.mjs`。
- Node 专项：`tests/map-ownership.test.mjs`（原始几何/PNG 哈希、PNG 采样 raw rasterId、归属解析、选中颜色、验证规则、未来 L4）。
- 浏览器专项：`tests/map-ownership-ui.mjs`（桌面/移动 × dark/light 的画布像素分类、取消选中、local 层级、单击台湾拾取进入 cn L3、无归档标签、未来 L4 标签/锚点/筛选/三语）。
- 请在 Android 端实现等价测试并提交独立验收证据；在此之前 Android 保持「待同步 / 未验收」。
