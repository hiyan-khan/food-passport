> 历史核查快照，仅供追溯。当前状态以 README、最新审核库及验收报告为准；不要使用此处旧数量作为现行发布数量。

# Food Passport 餐厅目录核查记录（Issue #2）

核查日期：2026-12-06  
数据料理核查快照：86 条记录；营业状态以后续专门报告为准。  
工作分支：`data/restaurants-150-first-stage`  
状态：分批进行中；本批数据仅在独立分支，不触发正式站点发布。

## 本批范围与结果

Issue #2 的 78 条候选线索中，本批完成了 27 家新增分店的现行资料核查并录入；其余 51 条仍是待查线索，未计入有效目录。没有将未核实线索伪装成已核实，也没有录入第三方平台评分或评价数。新增记录的未知价格均保留为 `null`。

另复核了现有记录 4 家：羊香味坊、Samarkand Terrace、チャイカ、スンガリー新宿三丁目店。目录现有 56 条加上 27 条新增，共 83 条；当时达到“店铺与菜系已核实”级别的有 31 条（27 条新增和 4 条既有记录复核）。在 2026-12-06 的后续复核中，再确认 6 家既有候选；追加秦唐記新川本店、銀座ハプスブルク・ファイルヒェン与ル・ブルターニュ 神楽坂店后，当时共 86 条，其中 40 家料理与店铺资料已核实、46 家料理资料仍待核查；该数字不是营业状态统计。后续营业状态及当前有效数量见 [营业状态核验报告](OPERATING_STATUS_REVIEW_2026-12-06.md)。V0.1 目录显示营业中总数及筛选结果数。

用户提供的 Google Maps 收藏清单现可匿名打开，清单显示 248 个地点。本项目只把清单作为发现来源，不批量复制评分、评论、照片或完整列表；每条正式记录仍须另有可查证来源。

## 2026-12-06 本轮追加

本轮在秦唐記之后新增核实 2 家：銀座ハプスブルク・ファイルヒェン与ル・ブルターニュ 神楽坂店。前者由店家官网确认奥地利料理、银座地址及营业安排，并由奥地利官方贸易机构餐厅名单交叉核实；后者由官网确认布列塔尼传统荞麦粉 galette、现行地址及营业安排，并由新宿区食品营业许可目录交叉核实。未录入评分、价格或未经核实的菜单/营业信息。当时数据库有 86 家，其中 40 家标为“店铺与菜系已核实”，46 家仍待逐条料理复核；此料理核查标签独立于营业状态。当前有效营业数量见 [营业状态核验报告](OPERATING_STATUS_REVIEW_2026-12-06.md)。新增记录和分类仅位于独立开发分支，未触及正式站点数据源。

为避免原有 6 家无国家坐标的记录在地球仪缩放到餐厅层级时消失，分类数据补充了有来源的首都/代表城市中心示意锚点；陕西地方菜使用西安示意锚点。每个锚点带有来源、坐标系和非门店坐标说明。东京餐厅地址字段保持为实际门店地址，示意锚点不会用于导航、距离排序或门店详情。

## 本批新增并核实

| 餐厅 | 东京区域 | 菜系归属 | 核查来源 |
| --- | --- | --- | --- |
| SAINUU冰煮羊炉 | 上野 | 中国／内蒙古 | [店铺资料](https://tabelog.com/tokyo/A1311/A131101/13314700/)；[上野在地介绍](https://shopblog.dmdepart.jp/ueno/uenogasuki/article/detail/?cd=001038)；[内蒙古地方史志资料](https://www.nmgdswx.org.cn/quqinggailan/neimengguyinxiang/minsufengqing/2026-01-09/432559.html) |
| 内蒙人家 | 西早稻田 | 中国／内蒙古 | [Time Out Tokyo](https://www.timeout.jp/tokyo/ja/レストラン/neymoninka)；[Yahoo 地图商户资料](https://map.yahoo.co.jp/v3/place/3FSfKKq8Qe2) |
| 全聚徳 丸ビル店 | 丸之内 | 中国／北京 | [店铺菜单与地址](https://www.zenshutoku.com/marunouchi)；[运营公司门店清单](https://www.zenshutoku.com/company) |
| 全聚徳 新宿店 | 新宿 | 中国／北京 | [店铺菜单与地址](https://www.zenshutoku.com/shinjuku)；[运营公司门店清单](https://www.zenshutoku.com/company) |
| 銀座ハプスブルク・ファイルヒェン | 银座 | 奥地利 | [店家官网及奥地利料理说明](https://ginza-habsburg.com/)；[官方地址与营业安排](https://ginza-habsburg.com/access)；[奥地利官方贸易机构餐厅名单](https://www.advantageaustria.org/jp/services/oesterreich-in-japan/Restaurants_Wine-Shop_List.pdf) |
| ル・ブルターニュ 神楽坂店 | 神乐坂 | 法国／布列塔尼 | [店铺官网、布列塔尼料理与营业安排](https://le-bretagne.com/creperie/kagurazaka/)；[公司与地方料理介绍](https://le-bretagne.com/company/)；[新宿区食品营业许可目录](https://www.city.shinjuku.lg.jp/content/000452833.pdf#page=97) |
| 民福・北京火考鴨店 銀座一丁目店 | 银座 | 中国／北京 | [店铺预约与营业资料](https://akr9336997773.owst.jp/)；[运营方近期公告](https://prtimes.jp/main/html/rd/p/000000011.000160014.html) |
| 撒椒小酒館 上野店 | 上野 | 中国／四川、湖南 | [店铺资料](https://tabelog.com/tokyo/A1311/A131101/13261239/)；[运营公司开店公告](https://sanseidou.co.jp/news/2465/) |
| 食彩雲南 過橋米線 湯島店 | 汤岛 | 中国／云南 | [店铺与营业资料](https://gateiyushima.owst.jp/)；[官方菜单](https://gateiyushima.owst.jp/lunches) |
| 山西亭 | 东新宿 | 中国／山西 | [店铺与营业资料](https://sanseitei-shinzyuku.owst.jp/)；[店铺资料页](https://tabelog.com/tokyo/A1304/A130401/13178762/) |
| 千里香 池袋店 | 池袋 | 中国／延边 | [店铺资料及延边菜单介绍](https://tabelog.com/tokyo/A1305/A130501/13114150/)；[店家菜单页](https://qlx.qb-ai.com/#menu) |
| 知音食堂 | 池袋 | 中国／四川 | [店铺官方页](https://chiinshokudo.foodre.jp/)；[店铺资料](https://tabelog.com/tokyo/A1305/A130501/13009855/) |
| 本格湖南料理 李厨 高田馬場店 | 高田马场 | 中国／湖南 | [运营方门店清单](https://kazumori.com/)；[店铺资料](https://tabelog.com/tokyo/A1305/A130503/13206124/) |
| 馬子禄 牛肉面 神保町店 | 神保町 | 中国／兰州 | [店家门店页](https://lanzhou-lamian.com/shop/)；[千代田区观光协会](https://visit-chiyoda.tokyo/app/spot/detail/775) |
| Gatemo Tabum | 代代木上原 | 不丹 | [店家英文官网](https://www.gatemotabum.com/en/)；[店家介绍](https://www.gatemotabum.com/about/) |
| SERENDIB | 藏前 | 斯里兰卡 | [店家官网](https://serendib.jp/)；[营业资料](https://tabelog.com/tokyo/A1311/A131103/13252301/) |
| BANDARA LANKA | 四谷三丁目 | 斯里兰卡 | [店家官网](https://www.bandaralanka.jp/)；[新宿区营业设施目录](https://www.city.shinjuku.lg.jp/content/000452833.pdf) |
| チベットレストラン＆カフェ タシデレ | 四谷 | 中国／西藏 | [店家官网与菜系、地址](https://tashidelek.jp/shop/)；[Tokyo Tokyo Delicious Museum](https://tokyotokyo-delicious-museum.jp/store/tashi-delek/) |
| フォンダ・デ・ラ・マドゥルガーダ | 原宿 | 墨西哥 | [店家官网](https://fonda-tokyo.com/)；[店家当前营业时间公告](https://fonda-tokyo.com/blog/post-14796/14796/) |
| アズ・フィノム | 北参道 | 匈牙利 | [店家预约与店铺资料](https://azfinom.foodre.jp/)；[店铺资料](https://www.hachipay.tokyo/) |
| ALLT GOTT | 吉祥寺 | 瑞典／北欧 | [店家官网](https://alltgott2002.com/information.html)；[Hot Pepper 店铺页](https://www.hotpepper.jp/strJ000246727/)；[多摩观光资料](https://at-tama.tokyo/lang_jp/tamagourmetclub/alltgott/) |
| BolBol restaurant | 高圆寺 | 伊朗／波斯 | [店家官网、地址及营业时间](https://bolbol.jp/) |
| トルカリ | 神保町 | 孟加拉国／孟加拉地区 | [店家官网](https://www.torkari.jp/)；[千代田区观光协会，列出家常菜类别](https://visit-chiyoda.tokyo/app/spot/detail/765) |
| 宮崎風土 くわんね | 新宿 | 日本／宫崎 | [运营公司店铺页](https://shop.ap-holdings.jp/detail/222/)；[店铺资料](https://tabelog.com/tokyo/A1304/A130401/13219087/) |
| 麹町なだ万 福岡別邸 | 麹町 | 日本／福冈 | [运营公司官方菜单、地址及营业时间](https://www.nadaman.co.jp/pages/restaurant_kojimachi)；[福冈县资料](https://www.pref.fukuoka.lg.jp/uploaded/life/772363_62506403_misc.pdf) |
| GRAND SAMARKAND | 根津 | 乌兹别克、俄罗斯 | [店铺官方预约页](https://grandsamarkand.owst.jp/)；[店家订位页](https://www.tablecheck.com/ja/grand-samarkand) |
| バイヨン | 神乐坂 | 柬埔寨 | [Hot Pepper 店铺页](https://www.hotpepper.jp/strJ001051822/)；[东京本地生活指南](https://www.enjoytokyo.jp/spot/l_20012090/)；[新宿区设施目录](https://www.city.shinjuku.lg.jp/content/000429850.pdf) |
| クロアチアレストラン Dobro | 神田淡路町 | 克罗地亚 | [店家迁址公告、现址及当前菜单](https://dobro.co.jp/) |
| ポンチキヤ Kikunodai | 柴崎（调布市） | 波兰甜点 | [调布伴手礼目录](https://omiyage.chofu.com/ponchiki/)；[调布育儿/店铺目录，注明店内用餐](https://cosite.jp/town/restaurant/caferest/paczki/chofu/36243)；[本地商户资料](https://chofu.com/paczki) |

## 既有记录复核及分类修正

- **羊香味坊**：店家资料与菜单将其描述为中国东北羊肉料理；另有资料具体说明齐齐哈尔菜系关联。按中国／东北与齐齐哈尔关联标记，不再笼统写作未细分中国菜。[店家官网](https://www.ajibo.jp/okachimachi.html) · [当前菜单介绍](https://tabelog.com/tokyo/A1311/A131101/13200566/dtlmenu/) · [羊肉行业专题](https://aussielamb.jp/topics/210406/)
- **Samarkand Terrace**：修正为店家官网现址，仍在高田马场，乌兹别克菜。[店家官网](https://samarkandterrace.jp/) · [营业资料](https://tabelog.com/tokyo/A1305/A130503/13264973/)
- **チャイカ**：复核为高田马场俄式料理；使用店家官网地址、菜单与营业时间。[店家官网](https://chaika.co.jp/about)
- **スンガリー 新宿三丁目店**：店家官网列出俄、乌克兰、格鲁吉亚料理，数据保留一个门店 ID，同时多重关联国家，不复制成三家餐厅。[新宿三丁目店官网](https://www.sungari.jp/sanchome) · [店铺总览](https://www.sungari.jp/)
- **Dobro**：Issue 线索的“京桥”旧地址已过期。店家公告说明 2026-11-01 起搬至神田淡路町；已用现址更新。
- **SELENDIB**：来源对应的店名拼写为 **SERENDIB**，按官网所用名称录入。
- **冰煮羊归属**：SAINUU 在一份日本介绍中被称为“蒙古传统火锅”；内蒙古地方史志资料将冰煮羊放在内蒙古饮食语境中。按产品要求记录为**中国／内蒙古**，并在记录中保留来源称谓差异，避免误发蒙古国印章。[日本在地介绍](https://shopblog.dmdepart.jp/ueno/uenogasuki/article/detail/?cd=001038) · [内蒙古地方史志资料](https://www.nmgdswx.org.cn/quqinggailan/neimengguyinxiang/minsufengqing/2026-01-09/432559.html)
- **蒙古国分类**：旧目录内 3 家蒙古国餐厅现在有独立 `country_id: mn`；内蒙古区域归属为 `country_id: cn` + `cn.inner-mongolia`。

## 数据与测试

- 本轮新增 27 家；新增候选与现有 56 家未发现同名且同区域的门店重复。
- 新增记录中无法核实项：0；Issue #2 剩余 46 条候选尚未逐家裁定，故不算作“无法核实”，也不计入 150 家目标。
- 新记录未保存平台评分、评价数或评论内容；价格未知时保留 `null`。
- 现有 56 条仍保留；代码没有增加护照功能，没有覆盖 UI 交互。数据库共 83 条、42 个国家菜系分组。
- 数据结构新增国家 ID、菜系区域 ID、门店稳定 ID、地址、来源列表及营业核查字段；内蒙古与蒙古国由测试明确区分。
- `node --test`：10 项通过，0 项失败。`data.js` 由 `restaurants.json` 重新生成并通过一致性测试。

## 尚未完成

本次只完成候选清单的一部分。距离第一阶段 150 家合规核查记录仍缺 113 家；下一批应继续逐家核实剩余 46 条 Issue #2 线索，并扩大东京 23 区和多摩地区的来源查找，再在正式站点或 UI 分支合并前由用户验收。


## 2026-12-06 后续复核

本次仅将有可靠当前门店与菜系资料的 6 条现有候选提升为已核查，没有虚增餐厅总数：

| 餐厅 | 核查依据 |
| --- | --- |
| Kuta Bali Cafe（八王子） | [店家门店信息](https://kutabalicafe.jp/info/)：地址、印度尼西亚料理及营业信息 |
| レストラン モロッコ | [千代田区观光协会](https://visit-chiyoda.tokyo/app/en/spot/detail/789)：地址、摩洛哥料理与营业信息 |
| Little Ethiopia | [店家联系页](https://little-ethiopia.net/contact/)：地址、营业时段；[官网](https://little-ethiopia.net/)：埃塞俄比亚料理 |
| サイゴンレストラン | [店家官网](https://saigon.tokyo/)；[门店详情](https://saigon-ikebukuro.owst.jp/)：池袋地址与越南料理 |
| クルン・サイアム 吉祥寺店 | [运营方门店页](https://www.sscy.co.jp/business_restaurant/krungsiam/)：地址、泰国料理及营业信息 |
| BARBACOA 新宿店 | [店家门店页](https://barbacoa.jp/pages/shinjuku)：现址、营业信息与巴西料理 |

当时数据库为 83 条记录，已核查数 37；之后新增秦唐記新川本店、銀座ハプスブルク・ファイルヒェン与ル・ブルターニュ 神楽坂店，当前汇总以本文开头“当前共 86 条”为准。

## 2026-12-06 分类定稿迁移（Issue #1 最新评论）

- 产品饮食文化树已扩展为 25 个固定一级区域：亚洲 6、欧洲 6、北美洲 3、南美洲 1、非洲 5、大洋洲 4。有效餐厅分类顺序始终按此树排序；无当前餐厅的区域保留在 taxonomy 中，前端不虚构可选餐厅。
- 全球目录已扩充为联合国 M49 当前表中的 248 个国家／地区项，含 M49 数值码、ISO 两字母／三字母码、区域／子区域及来源。25 个料理文化区全部有固定顺序和稳定 `primaryRegionId` 主路径；南极洲标记为不适用。
- 料理文化分类与统计地理归属分别存于 `primaryRegionId` / `productContinent` 和 `m49`。现有 45 个项目核定分类保留；其余 202 个地区的料理分类路径用 M49 作为待复核默认值并标记 `needs-cuisine-review`，不得当作经料理来源核实的菜系事实。
- 本批明确保留：奥地利、波兰、捷克、斯洛伐克→中欧；克罗地亚、希腊→巴尔干（保留南欧文化标签）；格鲁吉亚→高加索；伊朗的 M49 子区域是南亚、产品分类是中东；牙买加→加勒比；墨西哥→中美洲；摩洛哥→北非、埃塞俄比亚→东非、尼日利亚→西非。餐厅的多文化关联不复制门店记录或重复计数。
- 在本料理分类快照中，数据库为 86 家餐厅、43 个国家／菜系分组、40 家店铺与菜系资料已核查；营业状态见后续专门报告。东京页面按固定地理文化顺序显示当前有记录的 20 个一级分类；其余 5 区完整保留在 taxonomy 中，不产生空筛选项。地方菜系地图锚点缺失时，餐厅回退到其国家代表锚点，保证五级地球仪路径可达。
- `node --test`：当前 25 项通过，0 项失败；覆盖 25 区顺序、248 条 M49 对照、独立分类字段、南亚／中东与高加索等边界、当前城市动态目录及每家餐厅在地球仪层级的无遗漏访问。移动端静态 UI 与缩放／滑动逻辑已做回归检查；发布前仍需 GitHub Actions 再次通过。
