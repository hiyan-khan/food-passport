# RC6.25 餐厅探索数据契约

本轮只扩展城市 JSON；无数据库迁移、账户字段或同步协议变更。权威实现为 `app/catalog/attributes.mjs`，构建、城市加载及导入均执行相同校验。

## 饮食属性

`dietary_attributes` 是按以下键索引的对象：`halal_certified`、`halal_friendly`、`vegetarian_restaurant`、`vegan_restaurant`、`vegetarian_options`、`vegan_options`、`gluten_free_options`、`no_pork`、`alcohol_free`。

每个属性支持：

| 字段 | 含义 |
|---|---|
| status | `verified_yes` 已核实符合 / `verified_no` 已核实不符合 / `unknown` 未核实；缺项亦为未知 |
| sources | `[{name,url,type}]`；HTTPS，type 为 official/menu/official_social/certifier |
| checked_on | 真实存在的 YYYY-MM-DD 核验日期 |
| scope | whole_restaurant / menu_options / on_request |
| dish_ids | 对应本门店 verified_menu_items 的稳定菜品键；未列具体菜品时不能与做法建立可靠交集 |
| notes | zh-CN/en-US/ja-JP 补充说明，例如预约、特殊要求、适用时段 |
| cross_contact | 三语共用厨房、器具或交叉接触说明；缺省明确展示“未核实，请向店员确认” |
| certification | 清真认证额外要求 authority、reference，以及 certifier 类型来源；店方声明只用于清真友好 |

整店纯素/素食、清真认证、不提供猪肉、不售酒必须为 whole_restaurant。部分菜单的素食、纯素或无麸质选项绝不升级成整店保证。来源页有相关字样不是核验完成，必须核对具体分店、地址和明确说明。

各饮食属性按 AND 匹配，不自动加入同义替代；多个部分菜单要求必须在同一菜品上有交集。单个部分属性没有具体菜名时可单独筛选，但与做法组合时不猜测交集。所有未知和不符合均不能通过对应限制。

## 料理做法

`cooking_methods` 为证据数组，每项含 `method,status,sources,checked_on,dish_ids,notes`。method 首批为 grilled/fried/boiled/braised/stir_fried/steamed/stewed/raw/baked/cold_mixed/smoked/hot_pot。多个做法 OR；每项至少关联一个本店已核菜品。不从国籍、菜系或店名推断。

当前有些分类没有已核实餐厅仍显示可选，选择后展示空状态。不得为填满分类伪造数据。

## 价格与位置

`price_evidence` 包含上述证据字段及 `currency:JPY,min,max,period:lunch|dinner|all_day,notes`。价格排序按核实区间下限；预算按区间上限保守筛选。午餐套餐、晚餐参考均价、另计饮料/宴会等在详情说明。价格只是来源所述参考，不是账单承诺。历史 min/max 无专用证据时保留原始值但不参与筛选、排序或展示。未启用预算时仍可浏览。

位置继续使用 RC6.24 的三种经过地址比对的 coordinate_provenance；距离计算前再次校验有效来源、地址一致、日期与经纬度边界。无有效代表点时不进入距离排序/范围结果。地图与导航链接继续保留。精确用户位置只在内存，不存入 localStorage、IndexedDB 或账户；只持久化自动请求是否已尝试的布尔标记。

## 状态及兼容

定位仅更新位置，不选城市、不改推荐排序、不设置半径。Near You 没有默认距离上限。距离下拉是唯一半径来源；主动范围在收起的高级筛选旁仍有计数。主动切换地理分区、国家、城市或地球仪选区时清除空间限制，保留饮食、做法和预算。

旧账户 dietaryPreferences 保持原样；只读映射到新饮食条件，旧整店清真要求继续限制 whole_restaurant 并显示迁移说明。用户手动修改后不被账户刷新覆盖。新条件不加入云端同步；重新载入不会恢复距离锁定。高级筛选、地球仪、目录及随机候选共用 matchesExploration。

历史 rating/count/scoreSource/external_rating 字段保留兼容读取，不公开展示、不参与推荐排序，不抓取、同步或转换第三方评分。未来 Culipassia 自有评分需要独立方案；本轮评分按钮始终禁用。
