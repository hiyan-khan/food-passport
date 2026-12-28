# RC6.26 候选版本截图验收集

生成脚本：`tests/rc626-screenshots.mjs`
生成日期：2026-12-28（地球仪归属整改后重新生成）
格式：WebP（质量 0.92，由 Playwright 全分辨率 PNG 截图转换；PNG 原图保存在仓库外 `..\rc626-candidate\screenshots-png\`）
数量：主集 52 张约 4.5 MB + `map-fix/` 整改前后对比 24 张约 2.1 MB（WebP）。

## 构建与数据来源

- 当前候选 RC6.26（整改后）：LF 源提交 `db2f900d3c42dd75ddef4edb4bd8a5dbd4a1bec2`，受限构建 `51c8e9ba56d68d28f851`（450 文件，含 `mapOwnership` 与 `cameraIndex` `countryId`）。
- 整改前候选（用于对比）：源提交 `3094259`，受限构建 `a226739035610f80fbfc`（449 文件；已被 2026-12-28 负责人预览验收退回，原因：中国高亮时台湾仍独立亮蓝）。
- 对比基线 RC6.25：源提交 `30be210f146335aa2ef5111405544b77b5ed519d` / 发布源 `99f3805`，LF 重建构建 `3eac4deead7ae5df6c32`（与 RC6.25 生产构建一致）。
- 所有截图均为本地构建 + Playwright（Chromium 桌面 1366×900；Pixel 7 移动设备模拟，412×915）生成，不使用真实用户数据，不连接生产账户。护照截图使用脚本内置的**合成测试快照**（仅本机 mock API 提供），包含历史 `country:hk`（已盖章并重印，`reprintId: "reprint-hk-1"`）与 `country:mo`（已盖章）记录。
- 字体/浏览器均为本机 Playwright Chromium 环境；与受控预览环境同一份构建源码，预览站点本身受 Cloudflare Access 保护。

## 地球仪归属整改前后对比（`map-fix/`，24 张）

生成脚本：`tests/rc626-map-fix-screenshots.mjs`

文件名模式：`map-fix-{before,after}-{desktop,mobile}-{dark,light}-{01-world,02-east-asia,03-china-local}.webp`

- `before-*`：整改前候选构建 `a226739035610f80fbfc`；`after-*`：整改后候选构建 `51c8e9ba56d68d28f851`。
- `01-world`：世界视角未选中状态（四区域同色）。
- `02-east-asia`：选择东亚/中国国家视角（选中中国）：整改前中国大陆灰蓝高亮而台湾独立亮蓝；整改后中国大陆、台湾、香港、澳门统一高亮（`selectedOwners [46,196,197,198]`）。
- `03-china-local`：进入中国 local 地方料理层级（聚焦湖南以便台湾入镜）：整改前台湾仍亮蓝；整改后台湾与大陆、港澳统一高亮；无 hk/mo/tw 国家标签。
- 颜色规则与完整说明见 `docs/MAP-OWNERSHIP.md`；像素级分类、取消选中、点击拾取与未来 L4 由 `tests/map-ownership-ui.mjs` 自动断言。

## 文件索引

### 1. 地球仪与世界视角：桌面/移动 × 三语 × 深浅色（12 张）

`explore-globe-{desktop,mobile}-{zh-CN,en-US,ja-JP}-{dark,light}.webp`

代表性截图：`explore-globe-desktop-zh-CN-dark.webp`、`explore-globe-mobile-en-US-light.webp`

覆盖：世界视角地球仪、顶部品牌/语言菜单、三语标题与控件、深浅色模式、桌面/移动布局；无横向溢出。

### 2. 地球仪层级：世界 → 区域 → 国家 → 地方（8 张）

`globe-levels-{desktop,mobile}-{01-world,02-region,03-country,04-local}.webp`

- `01-world`：世界视角。
- `02-region`：点击亚洲大陆后的 region 层级与地区快捷入口。
- `03-country`：选择东亚后的 country 层级。
- `04-local`：进入中国地方料理 local 层级（以实际目录中有关联餐厅的中国 L4 节点为例，如 `cn.shaanxi` / 其他现有节点；新增 `cn.hong-kong`/`cn.macao`/`cn.taiwan` 暂无餐厅行，按设计不显示 local 标签）。

### 3. 餐厅目录与筛选：桌面/移动 × 三语 × 深浅色（12 张）

`directory-filters-{desktop,mobile}-{zh-CN,en-US,ja-JP}-{dark,light}.webp`

覆盖：餐厅搜索、四项排序（推荐/在你附近/评分禁用/价格）、高级筛选展开（饮食、料理做法、人均上限、距离）、三语标签、深浅色、232 家目录一致性。

### 4. 筛选生效示例（4 张）

`directory-filter-active-{desktop,mobile}-{dark,light}.webp`

覆盖：启用已核实的纯素选项筛选后的过滤结果与筛选状态（仅本地内存状态，不写生产数据）。

### 5. 护照历史归档印章对比（RC6.25 基线 vs RC6.26 候选，16 张）

统一测试快照：亚洲护照，`country:hk` 与 `country:mo` 均已放置在第 2 页；`country:hk` 带重印记录（`reprintId: "reprint-hk-1"`、`reprintedAt: "2025-02-04T00:00:00.000Z"`）。

- 护照第 2 页历史印章渲染（8 张）：
  `passport-stamps-{desktop,mobile}-{dark,light}-RC6.25-before.webp`
  `passport-stamps-{desktop,mobile}-{dark,light}-RC6.26-after.webp`
  - RC6.25 使用现役路径 `./assets/passports/stamps/countries/hk.webp` / `mo.webp`；
  - RC6.26 使用归档路径 `./assets/passports/stamps/archive/countries/hk.webp` / `mo.webp`；
  - 视觉、标题、位置与重印记录保持一致。
- 已获得章抽屉（4 张）：
  `passport-drawer-placed-{desktop,mobile}-RC6.25-before.webp`
  `passport-drawer-placed-{desktop,mobile}-RC6.26-after.webp`
- 未获得国家章目录对比（4 张）：
  `passport-unearned-{desktop,mobile}-RC6.25-before.webp`（247 枚，含 `hk`/`mo`）
  `passport-unearned-{desktop,mobile}-RC6.26-after.webp`（245 枚，无 `hk`/`mo`/`tw`）

### 6. 快速预览嵌入

以下相对路径图片可直接在支持 Markdown 图片的查看器中打开：

- [世界地球仪 · 桌面中文深色](explore-globe-desktop-zh-CN-dark.webp)
- [世界地球仪 · 移动英文浅色](explore-globe-mobile-en-US-light.webp)
- [地球仪地方层级 · 桌面](globe-levels-desktop-04-local.webp)
- [目录与筛选 · 桌面中文深色](directory-filters-desktop-zh-CN-dark.webp)
- [历史归档印章 · RC6.25 对比前](passport-stamps-desktop-dark-RC6.25-before.webp)
- [历史归档印章 · RC6.26 对比后](passport-stamps-desktop-dark-RC6.26-after.webp)
- [未获得国家章目录 · RC6.25 前（247）](passport-unearned-desktop-RC6.25-before.webp)
- [未获得国家章目录 · RC6.26 后（245）](passport-unearned-desktop-RC6.26-after.webp)

## 复核说明

- 图中不含真实邮箱、账号、定位或用户数据；账户截图使用合成 mock 状态。
- 真实手机（iOS/Android 实体设备）未测试；此目录为 Chromium 桌面与 Pixel 7 设备模拟截图。
- Android 原生客户端未实现/未验收，本目录仅覆盖 Web 候选。
