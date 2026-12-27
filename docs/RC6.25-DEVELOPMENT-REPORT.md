# Culipassia Alpha 0.1 RC6.25 开发报告

> **发布后注（2026-12-28）**：本报告保留 RC6.25 开发交付时的原始视角；其中“未创建 PR”“未部署预览/生产”“尚不具备发布条件”等表述描述的是开发交付当时状态。后续负责人已完成独立预览人工验收并授权正式发布：PR #22 合并代码（`b16e6f6f02cbe1e3b3b6d88971d80f76deae3116`）、PR #23 登记生产包（`701e589dfb4475f52423cb84510e757763226a2d`），生产部署 `f6bd7389-de0e-4697-9561-11c0e4652a75`（构建 `3eac4deead7ae5df6c32`）。最终发布状态、上线后验证、未执行的真实账户/真机项、遗留事项与回滚方案以 [RC6.25 发布报告](RC6.25-LOCAL-RELEASE.md)、`CHANGELOG.md`、`docs/FEATURE-STATUS.md` 与 `release/releases.json` 为准；隐私政策草案仍未生效。

报告日期：2026-12-28（数据核验日期：2026-12-27 UTC）  
状态：**开发候选，已通过本地自动化回归；未合并 main、未部署生产、未部署非生产预览、未完成负责人真机验收。**  
开发分支：`development/restaurant-exploration-rc6.25`  
开发基准：`2e372de06bc739cd49c5ccba75c6a7c487271844`（接管时的 `origin/main`，RC6.24 发布记录提交）  
当前生产：Alpha 0.1 RC6.24（Cloudflare Pages `food-passport`，构建 `cb3b3979a7c650646eb4`），本轮未改动。  
数据版本：`tokyo-2026-12-27-rc6.25`；构建标识：`2026-12-27-alpha-0.1-rc6.25-preview`。

本报告逐项对应原开发任务“十八、最终交付报告”的 17 项要求，并严格区分：已实现、已自动化验证、未完成真机验收、数据覆盖不足、已知问题及后续计划。文中的浏览器测试均为 Playwright 桌面/移动设备模拟，不等同于真实 iPhone 或 Android 手机测试；HTTP 200 也不等于内容核验通过。

## 一、结论摘要

- **已实现**：删除独立“附近美食”按钮与旧地方料理/已核菜品筛选入口；四项排序（推荐/在你附近/评分禁用/价格）；四项高级筛选（饮食/做法/人均上限/距离）；定位、排序、半径解耦；首访非阻塞自动定位；饮食属性与料理做法证据模型；统一筛选入口 `matchesExploration`；地图/地球仪/目录/随机/搜索联动；三语与深浅色。
- **已自动化验证**：Node 303 项、Workers 运行时 13 项、构建产物冒烟 3 项、隔离 PostgreSQL 1 项、管理后台浏览器 17 项、探索 UI 8 组（5 环境 + 拒绝/超时/受限）、品牌与 PWA 升级检查全部通过。最终日志保存在仓库外目录（见第十一项）。
- **未完成真机验收**：真实 iPhone Safari、真实 Android 手机、真机 PWA 安装/升级、Google 登录、邀请注册、账户删除、收藏/打卡/护照/印章/同步全链路均未由负责人在真机验收；本轮仅完成模拟与本地自动化回归。
- **数据覆盖不足**：232 家公开门店中仅 16 家完成有记录的定向内容审阅，216 家待独立数据任务逐项核验；35 家缺可靠位置；仅 2 家有专用价格证据；0 家核实清真认证；无整店素食/纯素餐厅被核实。
- **GitHub**：本地提交完成后推送开发分支；当前环境无 `gh` CLI，**PR 未创建**，未用其他方式绕过。未触发生产部署。
- **正式发布条件**：**尚不具备**。需完成真机验收、负责人审阅、剩余数据核验及 PR 流程后另行批准部署（见第十七项）。

## 二、17 项交付要求逐项报告

### 1. 实际开发基准版本

- 开发分支从 `2e372de06bc739cd49c5ccba75c6a7c487271844` 建立（接管时与 `origin/main` 一致）；工作树原有未提交的 RC6.25 开发修改全部保留，接管前已在仓库外创建可恢复备份并校验 39 个 payload 文件、0 个 SHA-256 失配。
- 实际生产为 RC6.24（构建 `cb3b3979a7c650646eb4`，Cloudflare 部署 `affed55e-ce72-4606-a4cd-74663e900598`），未与 RC6.25 混合发布。
- 工作基线：Windows，Node v24.22.1，npm 11.6.0，pnpm 11.25.0；回归测试不连接生产数据库。

### 2. 附近餐厅 Bug 的真实根因

旧实现中“附近餐厅/距离最近”入口在定位成功后同时写入**排序状态**和**5 公里距离筛选状态**。用户从附近模式切回“推荐”或“价格”时只修改排序，未清除 `directoryDistance=5`，导致 5 公里作为不可见的隐藏条件继续过滤目录；切换地理分区、国家、城市或地球仪时也未清除该限制。此外新的附近模式与旧定位状态耦合，权限/失败处理会连带影响排序。

专项检查了“在你附近 → 进入餐厅详情 → 返回”流程：未发现独立于旧 5 公里筛选问题的另一处异常；现在该流程由自动化测试覆盖（打开详情、显示距离事实、关闭后清空 hash、仍保持“在你附近”、数量与首卡 ID 不变）。

### 3. 修复方案及状态管理机制

- `userLocation`（仅内存坐标）、`sort`（排序）、`directoryDistance`（唯一半径来源）、地理导航范围、搜索状态彼此独立。
- 定位成功只更新位置与距离可用性：**不自动切换排序、不设置半径、不切换城市、不限制目录**。
- “在你附近”只按已核实坐标计算近似直线距离并由近到远排序，默认无半径上限；无可靠坐标的门店不参与距离计算、不伪造距离。距离说明显示有坐标覆盖数（当前公开 197/232）。
- 距离半径仅在用户主动选择距离下拉时设置，收起高级筛选后仍通过筛选计数显示启用状态；切回推荐/价格不产生半径，主动设置的半径保留且可见。
- 切换区域/国家 chip、地理层级、地球仪选区或城市时调用统一清理逻辑：清除距离与空间状态，若当前为“在你附近”则回到“推荐”，保留饮食、做法与预算。
- 定位丢失/失败/拒绝时清除位置与距离，若当前为附近则回到推荐；定位请求不阻塞首屏。
- 目录、地球仪、地理分区、搜索、随机“今天吃什么”共用 `app/catalog/discovery.mjs` 的 `matchesExploration` 与 `app/catalog/attributes.mjs` 证据规则；饮食/做法/预算/距离类别间为 AND，多个做法为 OR，饮食为严格 AND（符合才返回，未知/不符合失败关闭），部分菜单饮食与做法必须在同一已核菜品上建立交集。
- 无匹配结果保持空状态，不自动放宽饮食限制，不推荐未核实门店。

### 4. 自动定位权限实现方式

实现文件：`app/catalog/location.mjs`、`app/explore.mjs`、`app/catalog/exploration-copy.mjs`。

- 首次访问在页面初始化后以 `setTimeout(..., 0)` 发起非阻塞自动定位请求，游客与登录用户一致；已授权用户自动取得当前位置，默认排序保持“推荐”。
- 使用 `navigator.permissions.query({name:"geolocation"})`（不支持时容错）与 `navigator.geolocation.getCurrentPosition`，参数 `enableHighAccuracy:false`、`maximumAge:60000`、`timeout:8000`。
- 本地仅在 `localStorage` 保存布尔标记 `culipassia-location-auto-requested=1` 用于避免重复自动请求；精确坐标只存在页面内存，不写 localStorage/IndexedDB、不上传服务器、不写 Supabase/账户资料、不发给第三方分析、不做持续后台定位。
- 拒绝（PERMISSION_DENIED）、超时（TIMEOUT）、不可用、浏览器限制自动请求或存储不可用时均不阻塞浏览；拒绝/受限后不重复自动弹窗，可从距离下拉、`#location-retry` 或全局菜单主动重试；并发请求合并为一个。
- 三语提示与全局菜单兜底文案已更新为“位置仅用于本机距离计算，不保存或上传”；关于页隐私说明已同步更新为三语的首访自动定位、内存计算与不持久化说明。
- 说明：`docs/legal/PRIVACY-POLICY-DRAFT.md` 仍为 RC6.22 未生效审核草案，其中“仅在用户点击后申请定位”的旧措辞未由工程单方面改写，已列为负责人/法务复核项（见第十六项）。

### 5. 餐厅页面修改前后截图

共生成 45 张仓库外截图（不纳入提交），目录：

`C:\Users\Administrator\Documents\ChatGPT\美食护照\rc625-final-20261228\screenshots\`

- 修改前（RC6.24 发布产物，10 张）：`before-{desktop,android,firefox,webkit,iphone}-filters.png` 与 `before-*-collapsed.png`。
- 修改后（RC6.25 构建产物，35 张）：`after-{desktop,android,firefox,webkit,iphone}-{zh-CN,en-US,ja-JP}-{light,dark}.png`（30 张）与 `after-*-collapsed.png`（5 张）。
- 品牌/PWA 额外截图 15 张位于 `screenshots\brand\`。

页面自上而下为：标题 → 搜索框与“今天吃什么？” → 高级筛选 → 横向地理分区 → 排序栏与排序说明 → 餐厅列表 → 原有底部导航；未新增独立浏览入口，未做全站 UI 重构。移动端、桌面端及深浅色一致性由截图与自动化测试覆盖，但截图人工视觉验收仍待负责人完成。

### 6. 高级筛选最终布局

沿用两列两行及展开/收起机制，仅保留四项：

| 饮食筛选 | 料理做法 |
|---|---|
| 人均上限 | 距离 |

- **饮食筛选**：9 项多选（清真认证/清真友好/素食餐厅/纯素餐厅/提供素食选项/提供纯素选项/无麸质选项/不提供猪肉/不供应酒精），支持逐项取消与“清除选择”。
- **料理做法**：12 项多选（烤/炸/煮/烧/炒/蒸/炖/生食/烘焙/凉拌/烟熏/火锅），支持全部做法及“清除选择”。
- **人均上限**：沿用不限预算、¥2,000/3,000/5,000/10,000；仅使用有来源与核验日期的 `price_evidence` 区间上限匹配，未知价格不匹配预算但仍可正常浏览。
- **距离**：不限距离、1/3/5/10/20 公里，仅在用户主动选择时生效；近似直线距离，非步行/乘车距离。
- 提供“重置筛选”与“重新获取位置”；折叠时摘要旁 `#filter-status` 显示生效条件数量；保留旧地方料理、已核菜品字段、详情展示与搜索能力，仅删除对应筛选入口；搜索框下方独立“附近美食”按钮已删除。

### 7. 饮食属性数据结构

权威实现：`app/catalog/attributes.mjs`（构建、加载、导入共用），契约说明见 `docs/RC6.25-DATA-SCHEMA.md`。

- 顶级键 `dietary_attributes`，按 9 个属性键索引；每项包含：
  - `status`：`verified_yes` / `verified_no` / `unknown`（缺项亦为未知）；
  - `sources`：`[{name,url,type}]`，HTTPS，`type` 为 `official`/`menu`/`official_social`/`certifier`；
  - `checked_on`：真实存在的 `YYYY-MM-DD` 核验日期；
  - `scope`：`whole_restaurant` / `menu_options` / `on_request`；
  - `dish_ids`（可选）：必须对应当前门店 `verified_menu_items` 中的稳定菜品键；
  - `notes`（三语补充说明）、`cross_contact`（三语共用厨房/器具/交叉接触提示，缺省显示“未核实，请向店员确认”）；
  - `certification`（仅清真认证要求）：`authority`、`reference` 及 `certifier` 类型来源，缺一不可。
- 整店级属性（清真认证、素食餐厅、纯素餐厅、不提供猪肉、不供应酒精）必须 `whole_restaurant`；部分菜单选项不得升级成整店保证。不提供猪肉/不供应酒精不推导清真；菜系/国别/菜名/店方声明不推导认证；店方声明仅可支持清真友好。
- 匹配：多个饮食条件严格 AND；部分菜单条件与做法组合时要求**同一道已核菜品**同时满足所有选中部分饮食条件和至少一个选中做法；未知/不符合/无有效证据一律不匹配。
- 详情页展示已核实标签、来源、核验日期、适用范围、说明与交叉接触提示；部分选项明确标为“提供相关选项”。旧账户 `dietaryPreferences` 只读映射，旧整店清真偏好不扩大到部分菜单记录。

### 8. 料理做法数据结构

- 顶级键 `cooking_methods` 为数组，每项包含 `method`（12 个键之一）、`status`、`checked_on`、`sources`、`dish_ids`（非空，且每个 ID 必须关联本店有来源和日期的 `verified_menu_items`）；一店可有多条。
- 独立于国家、地区、菜系与护照/印章地理分类；仅按已核代表菜品建立关联，不按菜系批量推断，无法确认保持未知。
- 选择多个做法时 OR 匹配；与饮食条件组合时按第 7 项交集规则验证。

### 9. 餐厅资料核验报告

独立报告：`docs/RC6.25-RESTAURANT-AUDIT.md`；逐店清单：`docs/data/RC6.25-RESTAURANT-AUDIT.csv`（238 行数据 + 表头）；来源检查：`docs/data/RC6.25-SOURCE-CHECKS.json`。核验日期 2026-12-27 UTC。

**数量口径（全量结构与逐项内容核验严格区分）**

- 全部目录：238 条稳定门店记录；公开可浏览 232 家；其余 6 条为非公开/纪念/待核（2 迁址、3 永久歇业、1 状态未知；构建输出含 1 条纪念记录，不进入随机/打卡/营业统计）。
- 稳定 ID、原有分店/品牌关系、地理及授章归类未变；受保护字段逐条比较 0 差异；56 个旧收藏键保留。
- 全量 238 条完成结构、未知值、价格/位置覆盖清点；**仅 16 条完成有记录的定向内容审阅**（15 家有饮食属性数据、9 家有做法数据、2 家有专用价格证据、16 家至少一项新字段）；**216 家仍为待内容审阅**，是后续独立数据任务，未宣称全量核验完成。
- 公开门店可靠位置：197 家有通过 provenance 校验的代表点，35 家缺失；价格：2 家有专用 `price_evidence`；公开门店 29 家仍有历史 `min/max`，其中 28 家无本轮专用价格证据，历史值保留但不用于预算/价格排序；历史评分 8 条保留但不用。
- 来源：148 个去重来源，143 个 HTTP 200，5 个失败（hotpepper 邮箱跳转 TypeError、newzea-platform TypeError、noborikaiseki 404、blauerengel 403、rikyu-gyutan 超时）；完整清单见核验报告与 JSON。HTTP 200 仅代表可访问，不代表内容符合。

**公开门店饮食属性覆盖（已核实符合 / 已核实不符合 / 其余未知）**

| 属性 | 符合 | 不符合 | 未知 |
|---|---:|---:|---:|
| halal_certified | 0 | 0 | 232 |
| halal_friendly | 7 | 0 | 225 |
| vegetarian_restaurant | 0 | 0 | 232 |
| vegan_restaurant | 0 | 0 | 232 |
| vegetarian_options | 7 | 0 | 225 |
| vegan_options | 7 | 0 | 225 |
| gluten_free_options | 2 | 0 | 230 |
| no_pork | 2 | 2 | 228 |
| alcohol_free | 1 | 4 | 227 |

**公开门店料理做法覆盖（一店可多类）**

 grilled 4、fried 5、boiled 2、braised 0、stir_fried 4、steamed 4、stewed 2、raw 1、baked 3、cold_mixed 1、smoked 0、hot_pot 0。

**争议与待负责人复核**：Ta-im 历史官网指向丸之内分店，仅给可确认分店赋值；Malaychan 官网证书未独立核实，仅赋清真友好/无猪肉/素食套餐；Nefertiti、Samarkand、Nirvanam、Mehman、YurTuz 店方声明不等同认证且 YurTuz 售酒；Los Barbados 无麸质仅限 fonio 主食替换；Jame Jam/DevilCraft 分店适用范围未确认保持未知；仅有单点/起价来源不拼凑人均。详见核验报告。

### 10. 第三方评分移除情况

- 排序栏四项固定为“推荐｜在你附近｜评分｜价格”（英/日对应本地化），已删除“最新”；“评分”按钮始终置灰禁用并附说明，不可点击。
- 已取消食べログ评分抓取、Google Maps 或其他第三方评分同步/API 接入/转换计划；排序可用性中 `rating` 恒为 `false`，推荐排序不使用任何第三方评分。
- 历史 `rating`/`count`/`scoreSource`/`external_rating` 字段只读兼容保留，不在界面展示、不参与排序、不抓取/同步/转换；未来 Culipassia 自有评分体系独立设计（本轮不建后端、不改数据库）。
- 保留地图地址、Google Maps 导航、官网、最近车站、已核实位置；食べログ普通外链可保留为普通外链，不展示或转换其评分。
- 路线图、状态文档与 CHANGELOG 均已记录取消第三方评分计划。

### 11. 完整自动化测试结果

最终代码与构建产物按指定顺序执行，日志位于仓库外：

`C:\Users\Administrator\Documents\ChatGPT\美食护照\rc625-final-20261228\`

| 顺序 | 命令 | 结果 | 日志 |
|---:|---|---|---|
| 1 | `npm test` | 303 tests / 303 pass / 0 fail（约 15.2s） | `01-npm-test.log` |
| 2 | `npm run data:validate` | 通过：238 unique stable IDs / 238 records；manifest 248 countries / 39 local cuisine nodes | `02-data-validate.log` |
| 3 | `npm run data:build` | 通过：232 searchable stores，1 memorial entry，`tokyo-2026-12-27-rc6.25` | `03-data-build.log` |
| 4 | `pnpm run test:workers` | Workerd 真实运行时：4 test files / 13 tests pass | `04-test-workers.log` |
| 5 | `pnpm run test:built` | 构建产物冒烟：1 file / 3 tests pass | `05-test-built.log` |
| 6 | `pnpm run test:postgres` | 隔离 PostgreSQL 首写测试：1 pass / 0 fail | `06-test-postgres.log` |
| 7 | `pnpm run test:admin-ui` | 17 browser checks passed（Basic Auth、审核、账户只读目录、餐厅审计、语言解析、批量添加/CSV、重复邀请、邮件重发、撤销禁用、队列、审计、导出、桌面与 iPhone 布局无脚本错误） | `07-test-admin-ui.log` |
| 8 | `node tests/exploration-ui.mjs` | 8 组全 PASS：desktop/android/firefox/webkit/iphone 五环境（排序、严格组合筛选、地理重置、附近→详情→返回保持排序与数量、随机、三语、深浅色、不持久化坐标）+ 定位 denied/timeout/restricted（正常浏览、无隐藏半径、不重复自动请求）；生成 45 张截图 | `08-exploration-ui.log` |
| 9 | `node tests/brand-ui.mjs`（`BRAND_BASELINE_DIST` 指向 RC6.24 发布产物） | 5 环境品牌/PWA 检查 PASS；RC6.24 `cb3b3979a7c650646eb4` → RC6.25 `3eac4deead7ae5df6c32` 的 PWA 升级（重新打开、已有标签页）PASS，覆盖可安装性、缓存图标、本地数据保留、等待中 worker、更新提示、稍后/日英文案、账户对话框保护、单标签同意、对等与本地数据保留 | `09-brand-ui.log` |

补充说明：

- Node 专项 `tests/exploration-rc625.test.mjs` 覆盖独立饮食 AND、未知/无来源失败关闭、做法 OR 与同菜品交集、预算以核实上限匹配且未知价格可浏览但不匹配、定位不限制推荐且附近无隐式半径、组合与随机不放宽饮食限制、schema 拒绝非法日期/键/伪造菜品关联、旧整店清真偏好不扩大到部分菜单、首访只请求一次/并发合并/仅存布尔标记、已授权加载获取/拒绝不重复弹窗、自动请求被阻止或存储不可用时手动重试可用、三语标签与排序名齐全。
- `tests/explore.test.mjs` 中旧放宽断言已恢复严格精确集合：plov 门店 6 道已核菜品 ID、`verifiedDishOptions` 精确 35 个已核候选 ID（含仅关闭门店菜品排除检查）。
- 所有浏览器测试使用 Playwright 设备与语言模拟（Chromium/Firefox/WebKit，桌面/Android/iPhone 配置），**不是真机测试**。
- 管理后台 UI 测试会重新生成受版本控制的 `docs/screenshots/rc6.20/mobile-add.png`；本轮运行后已将该测试副作用文件恢复至 HEAD（修改版本备份在外部 `test-side-effect-mobile-add.png`），未混入提交。
- 未连接或修改生产数据库、生产 Cloudflare 配置、DNS、权限或密钥。

### 12. 尚未完成的人工验收项目

- 真实 iPhone Safari（含定位首次自动请求/拒绝/重试、附近排序、详情返回、PWA 添加到主屏）。
- 真实 Android 手机（Chrome 定位、PWA 安装/更新、开发预览验收）。
- 真机 PWA 从 RC6.24 到 RC6.25 升级、本地 IndexedDB/localStorage 数据保留与更新提示操作。
- Google 登录、邀请注册、账户删除、游客数据合并/同步、收藏/打卡/护照/印章全链路真机验收（本轮仅既有 Node/PG/管理后台和浏览器模拟回归，无生产账户操作，也未新做 RC6.25 的手工全链路账户验收）。
- 三语与深浅色截图人工视觉验收；手机与桌面地球仪/筛选布局目视确认。
- 隐私草案与法律文本复核；负责人对数据核验争议项的确认。
- PR 审阅与合入批准；任何预览/生产部署审批。

### 13. GitHub 分支及 PR 链接

- 本地开发分支：`development/restaurant-exploration-rc6.25`。
- 提交：本报告所在提交（基于 `2e372de06bc739cd49c5ccba75c6a7c487271844`）；提交 SHA 与推送结果以最终交付消息为准。
- **PR：未创建**。当前环境没有可用的 `gh` CLI，且按交付边界未用未授权方式绕过；推送仅在确认不会触发生产部署时尝试。若远程推送成功，PR 仍需在 GitHub 上审阅创建（或安装授权 `gh` 后执行），本轮不创建也会如实报告。
- 部署核查：生产项目 `food-passport` 为 Direct Upload、production branch `main`、无 GitHub source，开发分支推送不会触发生产部署；独立 `food-passport-preview` 为另一个 GitHub 关联预览项目，本轮未部署或修改它。

### 14. 非生产预览地址

**无。** 按本轮最终交付边界，不创建、不部署非生产预览（原开发提示词曾授权非生产预览，但后续明确要求本轮不创建预览，若需预览须另行授权）。因此没有预览 URL；所有页面验证均在本地临时静态服务 + Playwright 模拟完成。

### 15. 已更新的项目开发路线图

- `docs/PRODUCT-ROADMAP.md`：核查并去重已有能力与 GitHub Issues，整理六个阶段（餐厅数据系统、城市目录扩展、自有评分系统、品牌及体验完善、A 测准备、B 测及后续）；明确永久取消第三方评分抓取/同步/转换，自有评分规则待负责人确认；动态 Logo 保持独立开发，不混入本轮；链接至本报告与核验报告。
- `docs/DEVELOPMENT-BACKLOG.md`、`docs/FEATURE-STATUS.md`、`CHANGELOG.md`：同步 RC6.25 状态、范围边界与报告链接；本轮明确不部署生产、不创建非生产预览。
- 修复四处文档断链：`CHANGELOG.md`、`docs/PRODUCT-ROADMAP.md`、`docs/DEVELOPMENT-BACKLOG.md`、`docs/FEATURE-STATUS.md` 对 `docs/RC6.25-DEVELOPMENT-REPORT.md` 的引用现已指向本文件。

### 16. 已知问题及发布风险

**已知问题 / 风险**

1. **数据覆盖低**：仅 16/232 公开门店完成定向内容审阅，216 家待核；35 家缺可靠位置；2 家价格证据；无核实清真认证、无整店素食/纯素；严格筛选可能经常出现空状态（设计如此，不自动放宽）。
2. **历史草案与现行隐私说明不一致**：`docs/legal/PRIVACY-POLICY-DRAFT.md` 仍是 RC6.22 未生效草案，写有“仅在主动点击后申请定位”等旧表述；应用内关于页三语隐私说明已更新，但法律草案需负责人/法务确认后更新，发布前不可忽略。
3. **真机风险**：iOS Safari 对自动定位和 `permissions.query` 的行为只能在模拟中部分覆盖；真机首访弹窗时机、权限持久化和 PWA 升级需实测。
4. **数据争议**：5 个来源失败、部分门店历史官网指向他店、认证与分店范围不确定，均保持未知/待负责人复核，未编造。
5. **测试副作用**：`pnpm run test:admin-ui` 会重写受控截图 `docs/screenshots/rc6.20/mobile-add.png`；每次跑测试后需恢复，避免无关二进制差异混入提交。
6. **遗留独立脚本**：`tests/alpha-ui.mjs` 仍引用已移除的旧 `#global-halal` 元素，不在本轮指定套件中且未纳入 `npm test`；若以后运行该脚本需按新筛选体系更新，不应把它算作本轮回归通过项。
7. **PR 未创建**：环境缺少 `gh`；推送凭据与远程写权限待验证，PR 及代码审阅流程未完成。
8. **本地 `main` 引用滞后**：本地 `main` 位于 `0f23493`，`origin/main` 为 `2e372de`；本轮未改动 main，后续整理需注意同步。
9. **预览未部署**：没有可供负责人直接点击的在线 RC6.25 预览地址，只能通过本地构建产物或后续经批准部署预览验收。

### 17. 是否具备正式发布条件

**否，尚不具备正式发布条件。** 自动化回归全绿说明 RC6.25 达到“开发候选可审阅/可送验”状态，但以下发布门槛尚未满足：

- 负责人真机验收（真实 iPhone/Android、PWA 升级、账户与个人数据链路）未完成；
- 216 家公开门店内容未逐项核验，35 家缺位置、价格与饮食证据覆盖很低；
- 隐私政策草案仍为旧表述，需负责人/法务确认；
- PR 尚未创建、代码尚未经负责人审阅合入；
- 任何预览/生产部署均未获本轮执行授权，生产仍为 RC6.24。

## 三、状态分类汇总

### 已实现

四项排序与禁用评分、四项高级筛选、多选/清除/重置/折叠计数、严格证据数据模型与校验、统一筛选入口、定位状态解耦、首访非阻塞自动定位与仅内存坐标、附近→详情→返回、三语/深浅色、路线图与核验报告、专项测试与浏览器回归。

### 已验证（本地自动化，非真机）

上述九组命令全部通过（Node、Workers、构建产物、隔离 PostgreSQL、管理后台浏览器、探索 UI 五环境 + 三类定位失败、品牌与 PWA 升级）；`data:validate`/`data:build` 通过；238 条稳定 ID 与受保护字段 0 差异。

### 未完成真机验收

iPhone Safari、Android 真机、真机 PWA 安装/升级、Google 登录/邀请注册/账户删除/同步/收藏/打卡/护照/印章全链路、截图人工视觉验收、法律文本复核、PR 审阅。

### 数据覆盖不足

16/232 定向内容审阅；216 待核；197/232 有可靠位置（35 缺）；2 家有价格证据；饮食：清真认证 0、清真友好 7、无猪肉 2、无酒精 1、素食/纯素选项各 7、无麸质选项 2；做法覆盖 0–5 家/项；5 个来源不可达；争议记录见核验报告。未核实值全部保持未知。

### 后续计划

按 `docs/PRODUCT-ROADMAP.md` 六阶段登记执行：先完成剩余 216 家逐项核验与缺位置/价格补全（独立数据任务）、真机与账户全链路验收、隐私/条款确认；再推进城市扩展、自有评分系统（另行确认）、品牌体验及 A/B 测准备。不将路线登记视为本轮开发授权。

## 四、相关文件

- 数据契约：`docs/RC6.25-DATA-SCHEMA.md`
- 数据核验报告：`docs/RC6.25-RESTAURANT-AUDIT.md`
- 逐店 CSV：`docs/data/RC6.25-RESTAURANT-AUDIT.csv`
- 来源可达性：`docs/data/RC6.25-SOURCE-CHECKS.json`
- 核心逻辑：`app/catalog/attributes.mjs`、`app/catalog/discovery.mjs`、`app/catalog/location.mjs`、`app/catalog/exploration-copy.mjs`、`app/catalog/queries.mjs`、`app/explore.mjs`
- 专项测试：`tests/exploration-rc625.test.mjs`、`tests/exploration-ui.mjs`、`tests/fixtures/exploration.mjs`
- 数据核验工具：`scripts/audit-exploration.mjs`
