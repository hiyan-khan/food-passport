# Food Passport 餐厅资料标准 V1.0

版本日期：2026-12-11。适用：用户投稿、管理员录入、AI检索和既有目录补全。候选与公开目录分离；本版本不提供自动发布功能。

## 1. 身份与保护边界

一个稳定ID对应一个具体门店，不对应一个品牌。保留id、legacy_favorite_key、brand_id、brand_name、release_status、memorial、replaced_by、国家/料理映射及passport_award字段的原值和缺省状态。迁址、更名、闭店是原ID的审核事件，不能自动删店、重建ID或转移用户收藏和印章。品牌关系变化单独审，不用相似店名推断。

本轮只为verified和memorial记录建立候选；held记录不进入补全发布流程。纪念记录不能被营业状态推断自动复活。店铺营业状态、内容审核状态、发布状态互相独立。

## 2. 字段字典

候选结构为`{id, review_status:'pending_review', protected, fields, provenance, review}`。所有下列字段必须显式存在；无法核实用null，不能用空字符串、0、空数组或“营业中”兜底。原目录完整备份另存，不以null覆盖历史值。

|字段|类型及规则|
|---|---|
|name / name_original / branch_name|官方展示店名、日文店名、具体分店名。没有分店概念时null并注明不适用，不能编造本店字样|
|country_id / cuisine_area_id / cuisine_region_ids|沿用既有字典和映射；指料理归属，不是门店所在日本地址。修改须独立人工批准|
|venue_services|下表枚举数组，可多选，未知null|
|address|都道府县、市区町、街道门牌、建筑和楼层；不把总部地址当门店地址|
|coordinates|`{lat,lon,source,license,acquired_on}`，数值范围±90/±180；必须有可存储展示授权依据，不能从地图网页提取后假称自由数据|
|nearest_station|`{name,exit,walk_minutes}`；出口及分钟可分别null。来源给范围时使用`walk_minutes_range:[min,max]`，不得用距离猜分钟|
|representative_dishes|1–3项`{name,source,checked_on}`；须此分店现供，不把国家常见菜、品牌别店菜单或节庆过期菜当现供|
|lunch_min_jpy / lunch_max_jpy / dinner_min_jpy / dinner_max_jpy|非负整数，日元/人。官方平均单值可上下限相同；这是均值，不代表完整价格范围。单菜价、套餐起价、宴会价、外卖价不能冒充日常人均。含税/服务费/适用时段写入字段证据|
|hours / closed_days|保留工作日、周末、末单、跨午夜、季节及预约条件；常规与临时例外说明清楚|
|seat_count|非负整数；不能用最大宴会容量、单组预约上限或部分楼层席数代替总席数|
|operating_status|open / temporarily_closed / closed / relocated / null。需要近期且对应门店的公告或经营证据；网站可访问不等于营业确认|
|map_url|已核店名+地址生成Google Maps URL；可靠Place ID优先。无ID的链接是明确查询链接，不保证Google唯一定位|
|tabelog_url|具体门店规范URL，排除搜索页和菜单子页；仅URL校验不代表门店身份已核实|
|external_rating|null或`{provider:'tabelog',score,review_count,queried_on,permission_url,permission_scope}`；许可须明确涵盖store_and_display；不写入Food Passport用户评分字段|
|official_source / social_links|官网URL；官方社交数组`{platform,url}`；需店方相互链接或同址身份确认，域名过期/被重用时不继续采用|
|halal_status / vegetarian_status|null或带范围的店方声明。区分认证、自述、可选菜、预约改菜和不接受特殊要求；有素菜不代表全店素食，有清真菜不代表无酒精或已认证|
|brand_id / related_restaurant_ids|brand_id原样保护；关系数组只引用现有稳定ID，需同品牌/经营者证据；无证据为null，不新增餐厅|
|description_localized|`{'zh-CN':string,'en-US':string,'ja-JP':string}`。原创简述，三语事实一致；不复制广告/点评，不添加最好、正宗等无证据评价|

## 3. 场所功能

|枚举|含义和边界|
|---|---|
|restaurant|有证据的堂食餐厅，不是默认值|
|bar|酒吧，不能只因菜单售酒即采用|
|izakaya|居酒屋，有店方经营形式证据|
|cafe|咖啡馆；不能仅按名称含Cafe判断|
|dessert|甜品店，不因餐厅供应甜品就采用|
|bakery|面包店，不因供应面包就采用|
|buffet|自助餐经营，注明时段，不能把饮品畅饮等同自助餐|
|takeaway|外带专门店；堂食兼外带不是此外带专门标志|
|food_shop|食品零售商店或明确食品销售区|
|food_truck|该记录对应餐车，品牌有餐车不意味着实体分店是餐车|

兼容已有wineBar、shishaBar、regionalShop，不批量改写旧枚举。沿用现有展示图标路径和三语标签；场所标志不参与国家、料理、护照和印章归属。多选统计之和可以超过门店数。

## 4. 字段证据

每个字段都有`provenance[field]`：status（verified/unknown/protected_legacy）、sources（URL数组）、checked_on（YYYY-MM-DD）、confidence（high/medium/low/unknown）、reason和简短evidence。verified表示本轮读取到支持该字段的资料，不代表已人工批准。低置信或冲突值必须单独列审，不能直接发布。

优先店方具体分店网页、菜单和官方账号，再考虑所在设施官方门店页及明确许可的第三方。搜索摘要只作低置信线索，登录阻挡、空正文、旧菜单、同名不同址应保留null或提出待审候选。一次查询日期不是页面更新日期；过时迹象不能被新的checked_on掩盖。营业、时段、价格和饮食信息建议发布前30日内复核，身份地址建议90日内复核。

本轮未取得食べログ评分/评价数储存展示授权，因此一律null。平台可浏览、店家自称官方、搜索引擎能索引都不等于第三方再利用许可。[食べログ使用条款](https://tabelog.com/help/rules/)需在授权审核时核对，不自行推定获得许可。

Google链接遵循[Maps URLs文档](https://developers.google.com/maps/documentation/urls/get-started)，使用api=1及URL编码，不需要收费API；链接能力不授予地图坐标或其他平台数据的存储许可。

## 5. 审核与度量

原始简要核验笔记、来源、冲突和基线存于非公开`.private-catalog/restaurant-standard-v1/`，不收集整页受保护文本、评论或无授权图片。每20条一个进度文件，末批可少于20。它是可再生成的候选快照，不是第二个手工维护的权威审核库；批准字段交回现有审核库处理。

分别统计检索覆盖率、场所确认率、原始非空率、候选非空率、本轮有证据率；null和protected_legacy不计本轮有证据率。结构校验通过不等于所有字段完整或真实。提交必须附源目录SHA-256、ID集合、保护字段对比、暂缓/纪念状态及缺失清单。

现有用户收藏、打卡、护照和印章无需迁移；本阶段不读取或写入账户数据库，不改发布管线、不部署。
