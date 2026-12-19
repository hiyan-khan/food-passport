# 全球35分区与正式地区章开发交付

2026-12-13。开发分支：`codex/geography-35-formal-stamps`。基于 RC6.19.1 `67d565e` 的后续记录提交 `2b36a95`；两者之间没有账户业务源码变化。本分支未部署、未合并 main、未执行生产数据库迁移。

## 已实现

- 新增独立 `geographicRegions` 目录：35个稳定英文 ID、三语名称、固定地理锚点；与旧 `culturalRegions`、国家、地方料理、M49 数据分层。
- 旧25分区与248个国家对象相对 `67d565e` 深度相等。地图边界与 ownership 资源未改。旧中文分区 ID 可继续通过查询兼容映射访问；拆分旧区域查询按稳定门店 ID 合并去重。
- 地图区域标签不再受餐厅数量过滤。零餐厅标签低亮显示；六洲面板提供完整分区按钮；零餐厅面板提供推荐入口，沿用已有反馈通道。保留背面隐藏、视口裁切、标签碰撞检测与原像素地球。
- 固定区域锚点不再使用餐厅或国家质心，也不把国家 ownership 的散布陆地点作为地区标签候选，避免标签跨区域漂移。
- 地图、餐厅地区筛选及地区章目录共享35分区定义。餐厅筛选保留「地区待确认」，国家及大洲仍可找到这些餐厅。
- 35枚审核素材完整登记、复制正式 WebP、核对签署 SHA-256，接入收藏抽屉、待盖预览、护照页和重印。渲染用原始透明图案的 mask 应用护照墨色，不重新绘制图案，不加入磨损。
- 欢迎章沿用 `journey:begins` 接入审核原图的透明衍生版，替换 FP/文字占位；首次领取、既有奖励和历史盖章共用一个渲染入口，无奖励或位置迁移。
- 按12月13日最新要求，所有印章均无应用额外边框、描边、内阴影或主题形状外框，包括国家章、旧地方料理章、地区章和欢迎章。审核原图中的原有线条保持不变。
- `geographicRegionCommemorativeStamps` 仍为 `false`，`approved` 仍表示未批准发放规则。正式素材审核状态独立为 `final-signoff`。未删除国家章与旧地方料理章。

## 对应交付文件

1. [原25分区→35分区映射](legacy-mapping.md)
2. [248个国家/属地映射表](country-mapping.tsv)；[跨洲及美国内部映射策略](mappings.json)
3. [35枚素材三语清单](assets.md)；[素材 Manifest](../../assets/passports/commemorative/manifest.json)
4. [截图索引](screenshots.md)：地区章与正式欢迎章预览、实际盖章、收藏目录
5. [六洲探索截图](screenshots.md)，另含北亚零餐厅面板
6. [计数验证报告](counts.md)；[逐区门店 ID 明细](counts.json)
7. [兼容测试](../../tests/geographic-directory.test.mjs)，覆盖欢迎章历史、地区章同步/备份/盖章及重复发放
8. [浏览器验收结果](browser-results.json)
9. 下文发放规则建议
10. 下文未解决事项及 [待审核映射表](mapping-review.tsv)

## 验证结果与范围

- 完整 Node 回归：209/209 通过。`node --test` 等价于仓库 `npm test` 脚本；本终端未提供 npm 命令。
- 首次同步墓碑的独立本地 PostgreSQL 回归命令通过（`node --test tests/first-write-postgres.mjs`）；原修复文件未修改。
- 地理与收藏专项：40/40 通过。
- 数据校验：238条稳定 ID 记录；232个可检索门店、1条纪念记录。公开门店中220个已有地区归属、12个保留地区待确认。各层独立去重，融合料理允许出现在多个相关地区，不能将地区计数相加当作总店数。
- Cloudflare Workers：6/6 通过；真实构建 `dist/_worker.js` 冒烟：2/2 通过。构建冒烟包含匿名保护和关键账户路径，未访问生产服务。
- 桌面 Edge：通过。移动 WebKit（iPhone 13 视口）：通过。两者验证六洲列表、零餐厅/推荐、35图案、自由盖章、重印、正式欢迎章、首次领取以及历史欢迎章时间与位置不变；无捕获的页面脚本错误。
- **真实 iPhone Safari：未实机验收。** 移动 WebKit 是模拟测试，不替代实机触摸、Safari 生命周期、离线及低内存验收。
- 浏览器测试使用 localhost、独立临时档案、测试发章；相机定位 hook 仅由测试 HTTP fixture 注入，没有写入源码或部署构建。
- 沙盒内 Edge 启动及内置 PostgreSQL 启动受限；改用经自动审批允许的沙盒外本地测试后通过。未通过修改账户或数据库业务代码规避测试。

## 欢迎印章正式素材

用户补充提供 `C:/Users/Administrator/Downloads/Food-Passport-Journey-Begins-Final-v1.0.png`，确认于2026-12-10通过审核。原文件完整归档在 [originals](originals/Food-Passport-Journey-Begins-Final-v1.0.png)，来源与输出 SHA-256 记录在 [欢迎章 Manifest](../../assets/passports/stamps/journey-begins-manifest.json)。素材已齐，无需再寻找 NAS 副本。

源图为1254×1254 RGB白底PNG，没有透明通道。`register-welcome-stamp.mjs` 通过确定性的白底反混合输出同尺寸RGBA：红色印迹保留源图色调和抗锯齿，白色/中性纸底变透明；不缩放、不重绘、不增加边框、不生成磨损。输出中1,141,207像素完全透明，431,309像素为印迹，无不透明白底像素。没有调用生成式美术工具。

欢迎章保持源图红色，用透明 PNG 直接显示；地区章用签署黑墨 WebP 蒙版显示。两类资源只影响渲染；`journey:begins` 发放逻辑、奖励时间、存储位置和重印次数规则未改变。

## 同步与 DeepSeek 交接

账户、邀请管理、数据库迁移文件、首次同步墓碑修复均未修改。现有 JSON schema 已含 `geographic-region` / `continent-commemorative`；`accountSnapshot` 投影保留现有奖励字段，合并和备份测试接受地区章。

RC6.19.1 `fp_account_write` 对非 country / cuisine-region 奖励维持不可意外丢失保护。源码没有要求新增地区奖励类型白名单迁移，因此本轮不提交或执行生产迁移。已有 SQL 行为的静态检查与本地回归不等于生产库现状核验；正式开启奖励前需由 DeepSeek 在其受控开发数据库执行一次地区章写入、两设备合并、删除访问后的保留、首次墓碑同步及备份恢复检查。

若未来发放规则需要服务端授权，应单独提交 DeepSeek 维护的迁移/接口方案：版本化合法 `geo-region:` ID 与规则版本；校验奖励资格；按稳定 ID 幂等写入；保留现有墓碑与旧奖励语义；在开发库验证再走独立生产审批。不要在客户端设规则后直接开放生产奖励。

## 发放规则建议（未批准、未启用）

1. 首次完成该地理分区内一个已核实且可打卡门店的有效访问，可获得该区纪念章；不是访问地图标签即可领取。
2. 以餐厅经过审核的地理来源字段为依据。美国三个分区和北亚必须有明确归属证据；未分区美国料理不触发任一美国子区奖励。
3. 采用 `geo-region:<stable-id>` 幂等奖励。重复访问只增加访问历史。历史回填需先审核归属并单独批准，记录规则版本及来源访问。
4. 融合料理是否可以一次获得多个地区章需产品决策；建议初期仅依据经过核实的主归属，避免批量误领。
5. 最后一条支撑访问被撤销后是否撤销地区纪念章尚需批准。当前云端对纪念章有保留保护，不应擅自复用普通国家章撤销机制。

## 待决事项

- 欢迎章与35枚地区章素材已齐。原始欢迎图的去白底衍生版可在截图中复核；原图永久保留供追溯。
- 187条继承自旧目录的国家/属地分类处于待审核状态；完整列在 mapping-review.tsv。它们保留既有关系，不被本轮自动标记为已审核。
- 跨洲土耳其、哈萨克斯坦等及远洋属地沿用旧关系并待复核；俄罗斯支持东欧/北亚探索，但没有新建政治边界或拆分国家 ID。南美未在用户明确名单中的属地保留待确认。
- 美国三分区没有擅自建立逐州分界；阿拉斯加、夏威夷、美国中部、跨区餐厅等必须补充审核标准。北亚亦没有推断俄罗斯餐厅的新归属。
- 新增 `geographic_region_ids` 是显式归属接口：构建和运行时校验合法地区 ID；内容侧还需保证证据与审核流程。本轮没有将现有美国门店自动填充到子区。
- 正式奖励政策、历史回填和撤销策略未批准；生产保持关闭。
- 尚无真实 iPhone Safari 实机验收及新增地区章的受控开发云库端到端验收。没有正式部署。

## 复现

`node scripts/register-geographic-stamps.mjs [签署素材包路径]` 核对并登记素材；`node scripts/geography-report.mjs` 生成表格。

`node --test`；`node scripts/validate-data.mjs`；`node scripts/generate-data.mjs`；`node node_modules/vitest/vitest.mjs run --config vitest.workers.config.mjs`；`node scripts/build-restricted.mjs`；`node node_modules/vitest/vitest.mjs run --config vitest.built.config.mjs`。

浏览器测试依赖本机已安装的 Playwright、Edge 和 WebKit。测试前重新运行普通 `generate-data.mjs`；然后设置本机 Playwright 浏览器目录并运行 `node scripts/geography-browser-check.mjs`。不要同时重建测试 HTTP 服务正在读取的 dist。
