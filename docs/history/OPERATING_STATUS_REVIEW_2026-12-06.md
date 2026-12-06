> 历史核查快照，仅供追溯。当前状态以 README、最新审核库及验收报告为准；不要使用此处旧数量作为现行发布数量。

# 营业状态核验报告 · 2026-12-06

依据 GitHub Issue #2 最新核验规范。营业状态与料理核验分开。完整记录保留在 `restaurants.json`；用户端地球仪、餐厅列表、随机推荐、筛选结果及有效数量只取 `confirmed_open`。

## 结果

- 底账共 91 条记录。
- 确认仍营业 85 家，为当前有效餐厅数量。
- 永久歇业 2 家；迁址旧址 2 条。
- 营业状态不明 2 家，已从用户端排除。
- 暂时歇业 0 家。

86 条原记录中，过去的“店铺与菜系已核实”标签并不等于营业状态证据。本次为每条记录分别写入状态、核验日期、来源、依据、复查日期及历史。来源不足的候选保留 `unknown`，不计入 150 家目标。

## 明确状态变更

- **&BEEF 新宿：永久歇业。** 运营方公告该店于 2023-12-31 闭店，食べログ也标记歇业。原记录保留并从公开入口排除。
  - [运营方闭店公告](https://www.dynacjapan.com/brands/and-beef/shops/shinjuku/news/)
  - [食べログ闭店页](https://tabelog.com/tokyo/A1304/A130401/13274434/)

- **マユール 立川：永久歇业。** 食べログ明确记载于 2023-03-31 闭店，另有当地报道交叉确认。
  - [食べログ闭店页](https://tabelog.com/tokyo/A1329/A132901/13010199/)
  - [立川当地报道](https://tachikawa-akishima.goguynet.jp/2023/03/29/mayur-2/)

- **ALDO：** 旧表参道记录标为迁址，新增当前南青山店（東京都港区南青山3-3-23 Sta-Bld B1F）。
  - [品牌迁址信息](https://aldoperu.com/info/2020-07)
  - [南青山订位页](https://aldo-minamiaoyama.owst.jp/)

- **月の砂漠：** 旧池袋西口记录标为迁址，新增上池袋2-15-15 2F 门店。
  - [旧址食べログ迁移标记](https://tabelog.com/tokyo/A1305/A130501/13216754/)
  - [现址食べログ](https://tabelog.com/tokyo/A1322/A132201/13103574/)
  - [现址 Yahoo! 地图](https://map.yahoo.co.jp/v3/place/SyBY9m3dcAE)


- **シルクロード・タリムウイグルレストラン（西新宿）：确认营业，新增有效门店。** 官网列出西新宿3-15-8；Hot Pepper同址页面于2026-09更新菜单并开放预约；食べログ同址页面记录2026年6、9、10月近期访店。菜系归属中国新疆维吾尔料理，原产地示意锚点采用乌鲁木齐代表城市坐标，不作为东京门店坐标。
  - [运营方官网](https://www.oasis-tarim.com/)
  - [食べログ现行门店页](https://tabelog.com/tokyo/A1318/A131807/13110569/)
  - [Hot Pepper菜单与预约页](https://www.hotpepper.jp/strJ000839180/)

- **Jame Jam（阿佐谷）：确认营业，新增有效门店。** 运营方官网与食べログ、Hot Pepper 及东京都健康UPlus 的现行资料均列阿佐谷南2-20-7；官网提供营业时间与预约入口，东京都页面也列同址与营业时间。归为伊朗波斯料理；评分与价格缺失，保持空值。
  - [运营方官网及菜单](https://jamejam.jp/)
  - [食べログ](https://tabelog.com/tokyo/A1319/A131905/13052230/)
  - [Hot Pepper](https://www.hotpepper.jp/strJ000678148/)
  - [东京都健康UPlus](https://kenkou-uplus.metro.tokyo.lg.jp/shspot/detail/sh954.html)

- **SHANDIZ（新桥）：降为状态不明并从公开入口排除。** 现有记录只有食べログ单一来源，未找到足以确认具体分店仍营业的运营方来源或第二个近期状态来源；保留原始记录与历史，待补证后复核。
  - [现有食べログ来源](https://tabelog.com/tokyo/A1314/A131401/13279358/)

## 待进一步确认

- TGI FRIDAYS 新宿東口店（美国，新宿）：现官网列出的是新宿歌舞伎町店；原始记录仅写“新宿东口店”且无原址/来源，无法确认是同一分店或迁址，故暂列 unknown 并排除。
  - [核验来源](https://www.tgifridays.co.jp/find-us/shinjuku/)

TGI FRIDAYS 当前官网列有新宿歌舞伎町店，但现有记录名称为“新宿东口店”，未找到足以确认二者为同一分店或已迁址的证据，因此不公开显示。[官网现行新宿门店信息](https://www.tgifridays.co.jp/find-us/shinjuku/)

## 复查流程

- 每月运行 `npm run status:review-queue` 查看已到期项目。
- 运行 `npm run status:review-queue -- --all-unresolved` 查看全部非营业及不明记录；可用 `--as-of=YYYY-MM-DD` 指定队列日期。
- 优先查运营方门店/闭店页，再用 Google Maps、食べログ、Hot Pepper、预约状态等交叉核对。将来源、日期、证据摘要追加进 `operating_status_history`。
- 确认营业记录 90 天后复查；状态不明或暂时歇业 30 天后复查；歇业/迁址记录至少每年复查。
- 修改后执行 `node scripts/generate-data.mjs` 与 `node --test`。

## 尚未完成项

当前有 2 家记录因具体分店或近期营业证据不足而不公开。150 家目标按确认营业的具体分店计数；当前目录为 85 家，仍差 65 家，后续需继续核实并扩充。
