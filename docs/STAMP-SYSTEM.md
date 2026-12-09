# 印章与纪念章体系

日期：2026-12-09（日本时间）  
状态：**RC6.3 生产继续使用国家章；地方特色料理章暂停收藏入口；地理分区纪念章、大洲纪念章只建立独立接口，未设定发放门槛**。

## 1. 四类收藏对象

| 收藏对象 | 奖励类型 | 稳定 ID | 当前行为 |
| --- | --- | --- | --- |
| 国家及地区章 | `country` | `country:<ISO alpha-2>` | 首次体验符合奖励条件的国家料理后发放；继续正常发放 |
| 地方特色料理章 | `cuisine-region` | `cuisine-region:<cuisine-region-id>` | **暂停新发放和历史补发**；保留算法、已有印章、已盖位置 |
| 地理分区纪念章 | `geographic-region` | `geo-region:<stable-region-id>` | 独立 ID、素材和规则接口；未启用、未设门槛 |
| 大洲纪念章 | `continent-commemorative` | `continent-stamp:<continent-id>` | 与大洲护照册分离的独立收藏；未启用、未设门槛 |

南极洲纪念护照仍是隐藏的大洲护照册，不属于上述独立印章。

## 2. 地方特色料理章暂停规则

功能开关位于 `app/passport/config.json`：

```json
"awards": {
  "localCuisineStampsEnabled": false
}
```

关闭时：

- 暂停新的 `cuisine-region` 发放；
- 暂停历史打卡补发 `cuisine-region`；
- 印章收藏抽屉隐藏地方料理章的未盖、已盖和未获得入口；
- 护照页上已经盖入的 `cuisine-region` 印章继续渲染；
- 已获得的 `cuisine-region` 奖励、位置记录、料理分类、餐厅关联和探索统计都保留；
- 不删除、不改写旧用户数据。

打开时恢复原有算法：公开、已核实、单一料理分区且未标记 `unverified` 才发放。两种模式都有自动化测试。

## 3. 地理分区纪念章

独立模块：`app/passport/collections.mjs`  
稳定 ID：`geo-region:<stable-region-id>`  
素材：`assets/passports/commemorative/regions/<stable-region-id>.webp`

已登记负责人明确给出的示例和规划：

- 东亚、西欧、北非、加勒比海、南锥体；
- 南美：北部南美（哥伦比亚、委内瑞拉）、安第斯（厄瓜多尔、秘鲁、玻利维亚）、东部南美（巴西）、圭亚那地区（圭亚那、苏里南、法属圭亚那）、南锥体（阿根廷、智利、乌拉圭、巴拉圭）；
- 大洋洲：澳新、美拉尼西亚、密克罗尼西亚、波利尼西亚；
- 亚洲补充：高加索。

这些国家列表只是美术和收藏分类草稿，`approved: false`，不会进入餐厅解析、国家归属或地图。亚洲、非洲、欧洲、北美洲已完成的 25 枚中央图案仍需负责人给出最终分区 ID 后再登记。未登记的分区不得自行补名。

## 4. 大洲纪念章

独立模块：`app/passport/collections.mjs`  
稳定 ID：`continent-stamp:<continent-id>`  
素材：`assets/passports/commemorative/continents/<continent-id>.webp`

覆盖亚洲、欧洲、非洲、北美洲、南美洲、大洋洲六册。它和大洲护照册是两个不同的收藏对象，不复用护照册 ID，也不自动盖入护照内页。

## 5. 奖励规则接口

`evaluateCommemorativeAwards(state, { config, rules, now })` 接收负责人批准后提供的纯谓词：

- `rules.geographicRegion(state, stamp)`
- `rules.continent(state, stamp)`

没有注册规则时，即使功能开关打开也不会发章。当前配置：

```json
"geographicRegionCommemorativeStamps": false,
"continentCommemorativeStamps": false
```

不预设“集齐多少国家”“到访多少城市”等门槛；等负责人确认正式分区表、国家映射和发放条件后再接入。

## 6. 不得改变的内容

- 不修改现有餐厅分类、`country_id`、`cuisine_region_ids` 或地图。
- 不复用 `cuisine-region:` 作为地理分区纪念章 ID。
- 不把大洲纪念章并入大洲护照册。
- 不删除旧地方料理章、用户位置、照片或探索统计。
- 不用占位视觉声称正式美术已完成。
