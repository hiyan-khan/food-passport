# RC6.26.1 收尾与发布前验收记录（Web First 阶段一）

日期：2026-12-31（日本时间；含真机验收整改后的重新登记）
阶段：**Web First 阶段一（RC6.26.1 收尾及发布前验收）**；阶段二统一账户真实联调、阶段三 Web 美食旅行明信片均未启动。
分支：`development/unified-account-api`（独立开发分支，未合并 `main`、未部署生产）。
状态：**已完成负责人真机验收后的整改项（Web 全局菜单对齐 Android + 外观主题），重新构建、回归、登记候选 ZIP 并更新自动预览；等待负责人验收新候选及完成外部发布门禁。正式发布未获批准、未执行。**

---

## 一、当前候选基线（真机验收整改后）

- 候选构建：**`17157b84aed46a16f37a`**（内容命名空间 `4cda156ee71a`）
- 代码/构建源提交：`3f1522bcc04f4f42fe2353e27d2b74279592f182`
  - `3317e7a473dc9dff759c1964aa5874a90f1fdbcd`：全局菜单双行卡片对齐 Android、新增系统/浅色/深色外观主题、关于 Culipassia 迁入「我的」、移除全局菜单四项动作并复用业务页面入口
  - `3f1522bcc04f4f42fe2353e27d2b74279592f182`：将 `app/theme-boot.js` 纳入离线 Worker 预缓存并补充回归断言（修复 PWA 离线首屏主题脚本未预缓存问题）
- 候选 ZIP：`C:\Users\Administrator\Documents\ChatGPT\美食护照\culipassia-alpha01-rc6.26.1-unified-3f1522b.zip`
  - 大小：**106,741,999 字节**
  - SHA-256：**`DE79659430DB11DB76B6D2E572009EB85BF3B4A9F11918D7932E272CBAC1807A`**
  - 891 个文件；解压大小 113,366,683 字节
  - 逐文件清单：`release/rc6.26.1-unified-candidate-files.json`
- 候选登记：`release/rc6.26.1-unified-candidate.json`（状态 `candidate-verified-preview-deployed-not-production`）
- 关键哈希：
  - `offline-worker.js` / `offline-worker-17157b84aed46a16f37a.js`：`E27A99C04E8B4E8F11DF6E7BA82216400CE04B6F742675C0CADDD8F619D41C4B`
  - `_worker.js`：`A8DC41ED246EEB551D47A91B6033339B19D9C7104BCBFEA7AF3E1D96AB957711`
  - `version.json`：`197E219334C05465F8C90D19D736ECD510D138195FC11DA53F11DB9865DF1129`
- 数据版本：`tokyo-2026-12-27-rc6.25`；canonical 地理内容 `b5d7287952837eab`；版本化地理内容 `56fb495e47bfb9ec`；料理 `95d4d66bf85e87d7`；相机索引 `e35ccd0e69a74b94`；246 现役 + 2 归档国家；42 个料理节点（中国地方料理 17）；离线公共文件 425 个（含 `app-4cda156ee71a/theme-boot.js` 与 `theme.css`）。
- ZIP 独立校验：已解压至独立临时目录 `verified-candidate-3f1522b`，**891/891 文件存在、逐文件 SHA-256 与清单全部一致**，无缺失/多余/不匹配，无 `functions/`、`wrangler.toml`、`wrangler.jsonc`、`wrangler.json`。
- 历史旧候选（保留追溯，**不得用于本次发布**）：`9fc9e8f3a01027f3ee631a147ea70c0c9d827b1d` / build `bde05ae90d2829349538` / ZIP `culipassia-alpha01-rc6.26.1-unified-9fc9e8f.zip`（SHA-256 `9B7E2846FCCDB45C4A32E74088275B5091184FC60B79BE65713E37A5A9CB2D6A`）已由本次整改候选取代；其历史报告 `docs/RC6.26.1-FINAL-CLOSEOUT-REPORT.md` 保留并注明。

### 本次真机验收整改内容

1. **全局菜单对齐 Android 版**：顶部保留 CULIPASSIA 小标、全局菜单标题、圆形关闭按钮与底部小字构建号；卡片改为深色圆角 + 细金边、双行“左侧标签 / 右侧描边下拉框”布局，适配三语、桌面、移动端与 320px 宽度。
2. **保留并新增设置**：界面语言（`zh-CN`/`en-US`/`ja-JP`）与外观主题（跟随系统/浅色/深色）；主题偏好持久化到 `food-passport-theme`（验收命名空间自动隔离），`<head>` 中先于应用样式加载 `app/theme-boot.js`，跟随系统 `prefers-color-scheme` 实时切换，更新 `html[data-theme]` 与 `meta[name="theme-color"]`，并切换静态及动态渲染的浅/深色品牌 Logo。
3. **移除全局菜单四项并复用已有入口**（功能与底层逻辑均保留）：
   - 饮食筛选 → 餐厅页高级筛选 `#directory-advanced` → `#diet-picker`
   - 使用当前位置 → 餐厅页高级筛选距离/定位入口（`#filter-distance`、`#location-retry` 与附近排序）
   - 重置地球仪 → 探索页保留并显示 `#world-view` 重置按钮（不再隐藏）
   - 关于 Culipassia → 「我的」页 `#mine-about`；匿名空状态推荐按钮与账户弹窗政策链接统一调用 `__FOOD_PASSPORT_OPEN_ABOUT`
4. **浅色主题覆盖**：覆盖探索页标题/背板/详情浮层、餐厅列表与筛选、我的/关于/账户弹窗、护照与菜单，修复浅色下地球仪标题重叠、详情透字与动态品牌锁图不可见等问题；无横向溢出。
5. **离线 PWA 兼容**：`theme-boot.js` 已进入离线 Worker 预缓存清单（425 个公共文件）；构建产物 `index.html` 中资源路径仍按内容命名空间重写。

---

## 二、本轮回归结果（当前构建 `17157b84aed46a16f37a`）

| 项目 | 结果 |
| --- | --- |
| `npm.cmd test` | **366/366 通过**（新增 `tests/theme.test.mjs` 3 项：持久化、跟随系统、命名空间隔离；更新菜单结构与入口断言） |
| `npm.cmd run test:workers` | **6 文件 / 20 项通过** |
| `npm.cmd run test:built` | 构建成功；**4/4 通过**（构建号 `17157b84aed46a16f37a`） |
| `npm.cmd run test:postgres` | **1/1 通过** |
| `npm.cmd run data:validate` | 通过（238 unique stable IDs / 238 records；246 active + 2 archived；42 local cuisine nodes） |
| `npm.cmd run data:build` | 通过（232 可搜索门店，1 条纪念条目） |
| `node tests/menu-theme-ui.mjs` | **desktop（1366×900）+ android（Pixel 7）通过**：双行菜单、四项旧 ID 不存在、系统/浅色/深色、刷新持久化、三语文案与选项、关于在「我的」、动态品牌锁图、无横向溢出 |
| `node tests/alpha-ui.mjs` | 通过（游客浏览、站内提示、护照/印章预览、三语、邀请提示、审核重试与草稿、390px） |
| `node tests/brand-ui.mjs` | 5 环境（chrome/android/firefox/webkit/ios）+ 旧包自动修复 + PWA 升级/同意/缓存隔离/重载 + 冷启动对比通过 |
| `node tests/rc6261-upgrade-ui.mjs` | **6/6 通过**（Chromium + WebKit × 官方 RC6.23/RC6.25/RC6.26 旧包；版本化 Worker 自动修复、缓存隔离、数据保留、港澳台归属） |
| `node tests/exploration-ui.mjs` | **8 组通过**（desktop/android/firefox/webkit/iphone + denied/timeout/restricted） |
| `node tests/map-ownership-ui.mjs` | **5/5 通过**（桌面/移动 × 深浅色 + 中国 L4 地方料理） |
| `node tests/stamp-drawer-ui.mjs` / `tests/legacy-migration-ui.mjs` / `tests/admin-entry-browser.mjs` | 均通过（印章抽屉、旧域迁移、管理入口桌面/移动及 Worker 排除管理路由） |
| 管理后台 UI | 17 项既有回归通过（本轮未修改管理后台代码或资源） |
| 正式站只读 Playwright（历史 33/33） | 生产代码未变，仍为 `rc6.26-admin-v2.0.7`；本轮未修改生产，不重复执行破坏性测试 |

> 说明：以上浏览器结果为 Playwright Chromium/WebKit/Firefox 引擎或设备模拟，**不等同真实 iPhone 真机验收**。视觉检查截图位于临时目录（未提交），不替代负责人真机确认。

---

## 三、自动预览与生产只读核对

### 1. 自动预览部署（Cloudflare Pages GitHub 集成）

- 项目：`food-passport-preview`（独立预览项目，与生产 `food-passport` 分离）；环境 `preview`；分支 `development/unified-account-api`。
- 本次代码提交 `3f1522b` 推送后自动部署：部署 ID **`62111625-7467-4102-bf50-91e7c2c890ed`**，创建时间 `2026-12-31T11:11:17Z`；queued / initialize / clone_repo / build / deploy 各阶段均 `success`。
- 地址：
  - 固定地址：`https://62111625.food-passport-preview.pages.dev/`
  - 分支别名：`https://development-unified-account.food-passport-preview.pages.dev/`
- 期望构建：`17157b84aed46a16f37a`；源提交：`3f1522bcc04f4f42fe2353e27d2b74279592f182`（由同一 `node scripts/build-restricted.mjs` 自动构建）。
- 访问保护：匿名访问分支别名 `/version.json` 与 `/offline-worker-17157b84aed46a16f37a.js` 均为 **302 跳转 Cloudflare Access 登录页**，需负责人使用现有授权登录验收。
- 账户开关：只读 API 核对 `food-passport-preview` 的 Preview 环境变量，`ACCOUNT_ENABLED`、`ACCOUNT_NATIVE_ENABLED`、`ACCOUNT_GOOGLE_ENABLED`、`ACCOUNT_AUTH_MAIL_HOOK_READY` **仍全部为 `false`**；`ACCOUNT_TEST_MODE=true`、允许主机仅精确预览域名；阶段二未启动。
- 说明：这是分支自动预览，不是从候选 ZIP 手动部署；生产未动。后续仅文档提交会由 GitHub 集成自动更新分支别名到同构建内容的新部署（构建号仍应为 `17157b84aed46a16f37a`，`version.json` 的 `sourceCommit` 随提交变化）；本记录对应代码提交 `3f1522b` 的部署 `62111625-7467-4102-bf50-91e7c2c890ed`。

### 2. 正式站只读状态（未修改生产）

| 只读项 | 当前结果 |
| --- | --- |
| `https://culipassia.com/version.json` | `200`，`Cache-Control: no-store`，`cf-cache-status: DYNAMIC`，`build = 46ed68eac36d587d7a5a`，`sourceCommit = 3fb92cd47dc2f8f55f5485658d19005f21f77f4a`（`rc6.26-admin-v2.0.7`，部署 `fed4586f-de75-4c63-a1c3-a9460223644e`） |
| `https://culipassia.com/offline-worker.js` | 最终多次只读探测（含 `?probe=`）均为 `200`、`Cache-Control: no-cache`、`cf-cache-status: DYNAMIC`（本轮较早一次探测仍见 `max-age=14400`，随后已观察到规则生效；发布前需再核对） |
| `https://culipassia.com/offline-worker-bde05ae90d2829349538.js` | 负责人此前放行的旧精确路径，匿名 `200`（仅对应旧候选构建，不覆盖新构建） |
| `https://culipassia.com/offline-worker-17157b84aed46a16f37a.js` | **`302` → Cloudflare Access 登录页**（新构建路径尚未放行） |
| `https://culipassia.com/api/account/status` | 仅返回旧字段，无 native 字段；生产未启用统一账户 API |
| `https://foodpassport.net/` | `301` → `https://culipassia.com/`；旧域 `/offline-worker.js` 为 `no-cache` / `DYNAMIC` |
| 生产页面/环境/数据库 | 未修改；仍为 `rc6.26-admin-v2.0.7` / build `46ed68eac36d587d7a5a` |

---

## 四、发布前验收门禁

| 门禁 | 当前状态 | 说明 / 需要谁 |
| --- | --- | --- |
| A. 代码候选与产物冻结 | **通过（已重登记）** | build `17157b84aed46a16f37a`；891 文件；ZIP SHA-256 `DE79659430DB11DB76B6D2E572009EB85BF3B4A9F11918D7932E272CBAC1807A`；独立解压逐文件一致 |
| B. 本地自动回归 | **通过** | 366/366、Workers 6/20、built 4/4、PostgreSQL 1/1、数据校验/构建、菜单主题与浏览器/PWA 回归均通过（模拟引擎，不等同真 iPhone） |
| C. 自动预览可验收 | **通过（受 Access 保护）** | 部署 `62111625-7467-4102-bf50-91e7c2c890ed` 全阶段成功；Preview 四个 `ACCOUNT_*` 开关为 false；需负责人登录后验收 |
| D. `culipassia.com` Zone Cache Rule | **最终只读观察通过，发布前复核** | 当前 Token 只看到 `foodpassport.net`，无法读取/修改 `culipassia.com` zone；但最终多次匿名探测 `/offline-worker.js` 已为 `no-cache` / `DYNAMIC`、`/version.json` 已为 `no-store` / `DYNAMIC`，与此前一次 `max-age=14400` 不同；正式发布前及放行 Access 后需再次核对版本化 Worker 路径 |
| E. `culipassia.com` Access 公开路径 | **阻塞（负责人）** | 旧构建精确路径已放行，但新构建 `/offline-worker-17157b84aed46a16f37a.js` 仍 302；正式发布前需放行该文件或按前缀 `/offline-worker-*.js` 放行 |
| F. 真 iPhone 验收 | **待负责人** | 新候选全局菜单、外观主题、PWA 离线/更新需在真实 iPhone Safari 复核；跨旧生产缓存升级受同源限制见下 |
| G. 合并 `main` / 生产登记 / 部署 | **未批准，未执行** | 需负责人明确批准；必须从新登记 ZIP 在独立临时目录 `--no-bundle` 部署 |

---

## 五、负责人集中操作清单（仅阶段一发布前）

### A. 预览验收（整改后新候选）

1. 使用已有 Access 授权打开 `https://development-unified-account.food-passport-preview.pages.dev/`（若后续文档提交触发自动部署，分支别名会指向同构建内容；登录后可查看 `/version.json`，构建号应为 **`17157b84aed46a16f37a`**）。
2. 检查右上角全局菜单是否符合 Android 风格双行卡片：CULIPASSIA 小标、标题、关闭按钮、底部小字构建号；仅界面语言与外观主题两行；不再出现饮食筛选/使用当前位置/重置地球仪/关于 Culipassia。
3. 测试界面语言三语切换与外观主题「跟随系统 / 浅色 / 深色」：切换即时生效、刷新后保持、跟随系统时随设备深浅变化；检查探索、餐厅列表与详情、我的、关于、护照、账户弹窗在浅色下可读且无横向溢出；检查 `#mine-about` 与探索页重置地球仪按钮；确认旧四项功能可从对应业务入口找到。
4. 真实 iPhone Safari 检查普通/无痕/主屏幕 PWA：加载、菜单与主题、三语、游客护照预览、离线重载与版本更新。现有自动化不等同真机。
5. 确认 Preview 四个 `ACCOUNT_*` 开关仍为 `false`、`/api/account/status` 因 Access 保护返回 302（阶段二账户联调未开始）。

### B. 复核 `culipassia.com` Zone Cache Rule（需有该 Zone 权限的账号）

当前本机 Token 的 `/zones` 仅能看到 `foodpassport.net`，看不到 `culipassia.com`；旧 Zone 规则保持原样（仅精确匹配 `/offline-worker.js` 与 `/version.json`）。阶段一较早只读探测曾见生产 `/offline-worker.js` 返回 `max-age=14400` / `REVALIDATED`；最终多次只读探测已变为 `no-cache` / `DYNAMIC`，`/version.json` 为 `no-store` / `DYNAMIC`，疑似负责人已应用规则。请在包含 `culipassia.com` 的 Cloudflare 账号/Zone 复核当前规则，确保覆盖版本化 Worker 且不要删除无关规则；若仍有漂移，使用下列规则新增或合并：

```json
{
  "description": "Culipassia build metadata and versioned worker bypass",
  "enabled": true,
  "expression": "(http.request.uri.path eq \"/version.json\") or (http.request.uri.path eq \"/offline-worker.js\") or starts_with(http.request.uri.path, \"/offline-worker-\")",
  "action": "set_cache_settings",
  "action_parameters": {
    "cache": false,
    "browser_ttl": { "mode": "respect_origin" }
  }
}
```

生效后复核：`/offline-worker.js` 与 `/offline-worker-17157b84aed46a16f37a.js` 为 `no-cache` / `DYNAMIC`，`/version.json` 为 `no-store` / `DYNAMIC`。

### C. 放行 `culipassia.com` 版本化 Worker 公开路径（Access）

- 当前只有旧候选精确文件 `/offline-worker-bde05ae90d2829349538.js` 被放行；新候选需在 Access 中放行 `/offline-worker-17157b84aed46a16f37a.js`（推荐放行前缀 `/offline-worker-*.js` 以免每次构建重复修改）。
- 该路径仅包含公开静态 Worker 文件，不含用户数据；不要扩大修改 `/admin*`、`/api/admin/*`、`/api/internal/*`、`/api/account/*` 或其他受保护路径；不要对 `*.food-passport-preview.pages.dev` 通配加例外。
- 复核：放行后匿名访问 `https://culipassia.com/offline-worker-17157b84aed46a16f37a.js` 应不再 302（当前生产尚未部署该文件，预期为 404）；正式部署后才应变为 200 / `no-cache` / `DYNAMIC`。未完成前**不要部署候选**。

### D. 真机旧缓存升级限制说明

预览域名与生产 `culipassia.com` 不同源，无法在预览域名继承生产旧 RC6.26 Service Worker/Cache Storage。自动化证据为 `tests/rc6261-upgrade-ui.mjs` 6/6（官方 RC6.23/RC6.25/RC6.26 真实包字节与当前候选包在 Chromium/WebKit 同源升级通过）；真实 iPhone “已打开旧正式站后升级”的最终确认需在获批发布窗口或同源受控环境完成，并保留当前生产回滚基线（`rc6.26-admin-v2.0.7` / build `46ed68eac36d587d7a5a` / 部署 `fed4586f-de75-4c63-a1c3-a9460223644e`）。

### E. 发布审批（本轮不执行）

- 本轮不合并 `main`、不写入 `release/releases.json` 生产状态、不部署生产。
- 负责人完成 A–C 并批准发布后，才按 `docs/CLOUDFLARE-DEPLOYMENT.md` 通过 `scripts/deploy-cloudflare.mjs` 从新登记 ZIP（SHA-256 `DE79659430DB11DB76B6D2E572009EB85BF3B4A9F11918D7932E272CBAC1807A`）独立临时目录 `--no-bundle` 部署，并记录新 build/deployment 与回滚基线。

---

## 六、本阶段结论与边界

- 阶段一整改代码、回归、新候选 ZIP/文件清单/登记记录及预览环境更新均已完成；Zone Cache Rule 最终只读响应已符合要求（发布前及放行后复核），Access 新版本化 Worker 路径放行、真机验收与发布审批仍待负责人执行。
- 阶段二统一账户真实联调未启动：四个 `ACCOUNT_*` 开关保持 `false`，未修改隔离后端/生产数据库/真实用户数据；阶段三美食旅行明信片未开发；未修改 Android 仓库、管理后台或品牌资产。
- 等待负责人验收新预览并完成阶段一外部事项；收到阶段二授权后再继续。
