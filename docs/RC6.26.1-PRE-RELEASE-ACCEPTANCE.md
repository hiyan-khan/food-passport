# RC6.26.1 收尾与发布前验收记录（Web First 阶段一）

日期：2026-12-31（日本时间；含真机验收整改及账户图标整改后的重新登记）
阶段：**Web First 阶段一（RC6.26.1 收尾及发布前验收）**；阶段二统一账户真实联调、阶段三 Web 美食旅行明信片均未启动。

> **发布阻断记录（2026-12-31 晚）**：负责人批准后执行了生产部署尝试（Deployment `09c5c583-bb73-4db6-9497-b0ccc50c1fc5`），上线后发现 Cloudflare Access 对内容寻址路径 `/app-a10691221ea0/*`、`/assets-a10691221ea0/*`、`/data-a10691221ea0/*`、`/manifest-a10691221ea0.webmanifest` 返回 302，正式站脚本/样式无法加载；已立即回滚至 `rc6.26-admin-v2.0.7` 内容（当前 canonical Deployment `18092c1c-044d-473e-b2ec-e1b3b2c4beef`）。**RC6.26.1 正式发布未完成、基线尚未冻结。** 完整证据、回滚与重试条件见 [RC6.26.1-RELEASE-BLOCKED-ROLLBACK.md](./RC6.26.1-RELEASE-BLOCKED-ROLLBACK.md)。
分支：`development/unified-account-api`（独立开发分支，未合并 `main`、未部署生产）。
状态：**已完成本轮整改（Web 全局菜单对齐 Android + 外观主题；账户界面旧 FP 占位图标替换为 Culipassia V1.0 官方独立图形 Logo），重新构建、回归、登记候选 ZIP 并更新自动预览；等待负责人验收新候选及完成外部发布门禁。正式发布未获批准、未执行。**

---

## 一、当前候选基线（账户图标整改后）

- 候选构建：**`ad515367bb90950d150b`**（内容命名空间 `a10691221ea0`）
- 代码/构建源提交：`d5f6fa7a3c90466fa568c1d92875b1dee1a96afe`
  - `3317e7a473dc9dff759c1964aa5874a90f1fdbcd`：全局菜单双行卡片对齐 Android、新增系统/浅色/深色外观主题、关于 Culipassia 迁入「我的」、移除全局菜单四项动作并复用业务页面入口
  - `3f1522bcc04f4f42fe2353e27d2b74279592f182`：将 `app/theme-boot.js` 纳入离线 Worker 预缓存并补充回归断言（修复 PWA 离线首屏主题脚本未预缓存问题）
  - `d5f6fa7a3c90466fa568c1d92875b1dee1a96afe`：账户认证主视觉与账户中心主视觉改用 Culipassia V1.0 官方独立图形 Logo，清理旧 FP 占位文案，补充浅色/深色/跟随系统主题与图标比例回归
- 候选 ZIP：`C:\Users\Administrator\Documents\ChatGPT\美食护照\culipassia-alpha01-rc6.26.1-unified-d5f6fa7.zip`
  - 大小：**106,742,241 字节**
  - SHA-256：**`85FF1404AAF5B608EDFC93C1AE6CBDEED373C42A7AE72855314BB49CA9D89618`**
  - 891 个文件；解压大小 113,367,648 字节
  - 逐文件清单：`release/rc6.26.1-unified-candidate-files.json`
- 候选登记：`release/rc6.26.1-unified-candidate.json`（状态 `candidate-verified-preview-deployed-not-production`）
- 关键哈希：
  - `offline-worker.js` / `offline-worker-ad515367bb90950d150b.js`：`CAF48F7C7E3CB3B5243E309D1C020579EE3CB3F4B54DD12C2C763646B7346974`
  - `_worker.js`：`8F15BE761D3441B0261DFEFE4EB713D8DC9251597031989FA87A6BF476F565C8`
  - `version.json`：`52A0F0818E9B1324DF50C286162E4D69B2B8B2FD01970FCF537C7E6F2F5CF82E`
- 数据版本：`tokyo-2026-12-27-rc6.25`；canonical 地理内容 `b5d7287952837eab`；版本化地理内容 `56fb495e47bfb9ec`；料理 `95d4d66bf85e87d7`；相机索引 `e35ccd0e69a74b94`；246 现役 + 2 归档国家；42 个料理节点（中国地方料理 17）；离线公共文件 425 个（含 `app-a10691221ea0/theme-boot.js`、`theme.css` 与官方独立图形 Logo 资源）。
- ZIP 独立校验：已解压至独立临时目录 `verified-candidate-d5f6fa7`，**891/891 文件存在、逐文件 SHA-256 与清单全部一致**，无缺失/多余/不匹配，无 `functions/`、`wrangler.toml`、`wrangler.jsonc`、`wrangler.json`。
- 历史旧候选（保留追溯，**不得用于本次发布**）：
  - `3f1522bcc04f4f42fe2353e27d2b74279592f182` / build `17157b84aed46a16f37a` / ZIP `culipassia-alpha01-rc6.26.1-unified-3f1522b.zip`（SHA-256 `DE79659430DB11DB76B6D2E572009EB85BF3B4A9F11918D7932E272CBAC1807A`）已由本次图标整改候选取代。
  - `9fc9e8f3a01027f3ee631a147ea70c0c9d827b1d` / build `bde05ae90d2829349538` / ZIP `culipassia-alpha01-rc6.26.1-unified-9fc9e8f.zip`（SHA-256 `9B7E2846FCCDB45C4A32E74088275B5091184FC60B79BE65713E37A5A9CB2D6A`）更早被取代；历史报告 `docs/RC6.26.1-FINAL-CLOSEOUT-REPORT.md` 保留并注明。

### 本轮整改内容

1. **全局菜单对齐 Android 版**：顶部保留 CULIPASSIA 小标、全局菜单标题、圆形关闭按钮与底部小字构建号；卡片改为深色圆角 + 细金边、双行“左侧标签 / 右侧描边下拉框”布局，适配三语、桌面、移动端与 320px 宽度。
2. **保留并新增设置**：界面语言（`zh-CN`/`en-US`/`ja-JP`）与外观主题（跟随系统/浅色/深色）；主题偏好持久化到 `food-passport-theme`（验收命名空间自动隔离），`<head>` 中先于应用样式加载 `app/theme-boot.js`，跟随系统 `prefers-color-scheme` 实时切换，更新 `html[data-theme]` 与 `meta[name="theme-color"]`，并切换静态及动态渲染的浅/深色品牌 Logo。
3. **移除全局菜单四项并复用已有入口**（功能与底层逻辑均保留）：
   - 饮食筛选 → 餐厅页高级筛选 `#directory-advanced` → `#diet-picker`
   - 使用当前位置 → 餐厅页高级筛选距离/定位入口（`#filter-distance`、`#location-retry` 与附近排序）
   - 重置地球仪 → 探索页保留并显示 `#world-view` 重置按钮（不再隐藏）
   - 关于 Culipassia → 「我的」页 `#mine-about`；匿名空状态推荐按钮与账户弹窗政策链接统一调用 `__FOOD_PASSPORT_OPEN_ABOUT`
4. **浅色主题覆盖**：覆盖探索页标题/背板/详情浮层、餐厅列表与筛选、我的/关于/账户弹窗、护照与菜单，修复浅色下地球仪标题重叠、详情透字与动态品牌锁图不可见等问题；无横向溢出。
5. **离线 PWA 兼容**：`theme-boot.js` 已进入离线 Worker 预缓存清单（425 个公共文件）；构建产物 `index.html` 中资源路径仍按内容命名空间重写。
6. **账户界面官方独立图形 Logo**：将登录/注册/邀请/验证等认证主视觉 `.account-auth-mark` 与账户中心确认/危险操作主视觉 `.account-mark` 的旧 `FP` 文字占位替换为正式资产 `assets/brand/v1.0/01_Standard_Logo/culipassia_icon_transparent.svg`（无品牌文字、不重绘、不拉伸；方形容器 + 等宽高 + `object-fit: contain`）。同步移除旅程印章 fallback 与账户/「我的」头像的 `FP` 回退文案；图标底板沿用 `html[data-theme]` 浅色/深色/跟随系统主题样式。内部兼容标识（存储键、`FP-*` UID、`fp_account` schema、旧域迁移逻辑）未修改。

---

## 二、本轮回归结果（当前构建 `ad515367bb90950d150b`）

| 项目 | 结果 |
| --- | --- |
| `npm.cmd test` | **367/367 通过**（新增 `tests/brand.test.mjs` 1 项：官方独立图形 Logo、无旧 FP 占位、方形容器与 `object-fit: contain` 断言；保留 `tests/theme.test.mjs` 3 项；补充 alpha/离线预缓存断言） |
| `npm.cmd run test:workers` | **6 文件 / 20 项通过** |
| `npm.cmd run test:built` | 构建成功；**4/4 通过**（构建号 `ad515367bb90950d150b`） |
| `npm.cmd run test:postgres` | **1/1 通过** |
| `npm.cmd run data:validate` | 通过（238 unique stable IDs / 238 records；246 active + 2 archived；42 local cuisine nodes） |
| `npm.cmd run data:build` | 通过（232 可搜索门店，1 条纪念条目） |
| `node tests/account-brand-ui.mjs` | **desktop（1366×900）+ android（Pixel 7）通过**：登录页认证主视觉与登录后账户危险操作主视觉均使用官方独立图形 Logo、无 FP 占位；浅色/深色/跟随系统切换时底板变化、资源不变、宽高相等且 `object-fit: contain` |
| `node tests/menu-theme-ui.mjs` | **desktop（1366×900）+ android（Pixel 7）通过**：双行菜单、四项旧 ID 不存在、系统/浅色/深色、刷新持久化、三语文案与选项、关于在「我的」、动态品牌锁图、无横向溢出 |
| `node tests/alpha-ui.mjs` | 通过（游客浏览、站内提示、登录页官方独立图标断言、护照/印章预览、三语、邀请提示、审核重试与草稿、390px） |
| `node tests/brand-ui.mjs` | 5 环境（chrome/android/firefox/webkit/ios）通过；另以旧统一候选 `final-candidate-extract` 为基线通过 PWA 升级（reopened/existing tab）/同意/缓存隔离/重载与冷启动对比 |
| `node tests/rc6261-upgrade-ui.mjs` | **6/6 通过**（Chromium + WebKit × 官方 RC6.23/RC6.25/RC6.26 旧包；版本化 Worker 自动修复、缓存隔离、数据保留、港澳台归属） |
| `node tests/exploration-ui.mjs` | **8 组通过**（desktop/android/firefox/webkit/iphone + denied/timeout/restricted） |
| `node tests/map-ownership-ui.mjs` | **5/5 通过**（桌面/移动 × 深浅色 + 中国 L4 地方料理） |
| `node tests/stamp-drawer-ui.mjs` / `tests/legacy-migration-ui.mjs` / `tests/admin-entry-browser.mjs` | 均通过（印章抽屉、旧域迁移、管理入口桌面/移动及 Worker 排除管理路由） |
| 管理后台 UI | 沿用上一轮既有 17 项回归（本轮未修改管理后台代码或资源，未重复执行） |
| 正式站只读 Playwright（历史 33/33） | 生产代码未变，仍为 `rc6.26-admin-v2.0.7`；本轮仅复核关键只读响应，未修改生产，不重复执行破坏性测试 |

> 说明：以上浏览器结果为 Playwright Chromium/WebKit/Firefox 引擎或设备模拟，**不等同真实 iPhone 真机验收**。视觉检查截图位于临时目录（未提交），不替代负责人真机确认。

---

## 三、自动预览与生产只读核对

### 1. 自动预览部署（Cloudflare Pages GitHub 集成）

- 项目：`food-passport-preview`（独立预览项目，与生产 `food-passport` 分离）；环境 `preview`；分支 `development/unified-account-api`。
- 本次代码提交 `d5f6fa7` 推送后自动部署：部署 ID **`c70d9620-847f-4617-9e27-27c24d1ddf06`**，创建时间 `2026-12-31T12:35:42Z`；queued / initialize / clone_repo / build / deploy 各阶段均 `success`。
- 地址：
  - 固定地址：`https://c70d9620.food-passport-preview.pages.dev/`
  - 分支别名：`https://development-unified-account.food-passport-preview.pages.dev/`
- 期望构建：`ad515367bb90950d150b`；源提交：`d5f6fa7a3c90466fa568c1d92875b1dee1a96afe`（由同一 `node scripts/build-restricted.mjs` 自动构建）。
- 访问保护：匿名访问分支别名 `/version.json` 与 `/offline-worker-ad515367bb90950d150b.js` 均为 **302 跳转 Cloudflare Access 登录页**，需负责人使用现有授权登录验收。
- 账户开关：只读 API 核对 `food-passport-preview` 的 Preview 环境变量，`ACCOUNT_ENABLED`、`ACCOUNT_NATIVE_ENABLED`、`ACCOUNT_GOOGLE_ENABLED`、`ACCOUNT_AUTH_MAIL_HOOK_READY` **仍全部为 `false`**；`ACCOUNT_TEST_MODE=true`、允许主机仅精确预览域名；阶段二未启动。
- 说明：这是分支自动预览，不是从候选 ZIP 手动部署；生产未动。后续仅文档提交会由 GitHub 集成自动更新分支别名到同构建内容的新部署（构建号仍应为 `ad515367bb90950d150b`，`version.json` 的 `sourceCommit` 随提交变化）；本记录对应代码提交 `d5f6fa7` 的部署 `c70d9620-847f-4617-9e27-27c24d1ddf06`。

### 2. 正式站只读状态（未修改生产）

| 只读项 | 当前结果 |
| --- | --- |
| `https://culipassia.com/version.json` | `200`，`Cache-Control: no-store`，`cf-cache-status: DYNAMIC`，`build = 46ed68eac36d587d7a5a`，`sourceCommit = 3fb92cd47dc2f8f55f5485658d19005f21f77f4a`（`rc6.26-admin-v2.0.7`，部署 `fed4586f-de75-4c63-a1c3-a9460223644e`，本轮复核未变） |
| `https://culipassia.com/offline-worker.js` | 本轮只读探测 `200`、`Cache-Control: no-cache`、`cf-cache-status: DYNAMIC`（此前一轮较早探测曾见 `max-age=14400`，随后已为 `no-cache`/`DYNAMIC`；发布前仍需复核） |
| `https://culipassia.com/offline-worker-ad515367bb90950d150b.js` | 本轮最新只读探测 `200`、`Content-Type: text/html`、`Cache-Control: private, max-age=0, must-revalidate`、`cf-cache-status: DYNAMIC`，正文为 SPA 回退 HTML（生产尚未部署候选，不是实际 Worker 字节；此前曾为 302，当前版本化路径已不再被 Access 直接拦截） |
| `https://culipassia.com/offline-worker-17157b84aed46a16f37a.js` / `offline-worker-bde05ae90d2829349538.js` | 同上，匿名返回 SPA 回退 HTML `200`，均非实际 Worker 字节；生产不包含这些候选构建文件 |
| `https://culipassia.com/api/account/status` | `200` JSON，仅旧字段（`available`、`captchaRequired`、`captchaSiteKey`、`passwordEnabled`、`googleEnabled`、`emailUiEnabled`），无 native 字段；生产未启用统一账户 API |
| `https://foodpassport.net/` | `301` → `https://culipassia.com/`；旧域 `/offline-worker.js` 为 `no-cache` / `DYNAMIC` |
| 生产页面/环境/数据库 | 未修改；仍为 `rc6.26-admin-v2.0.7` / build `46ed68eac36d587d7a5a` |

---

## 四、发布前验收门禁

| 门禁 | 当前状态 | 说明 / 需要谁 |
| --- | --- | --- |
| A. 代码候选与产物冻结 | **通过（已重登记）** | build `ad515367bb90950d150b`；891 文件；ZIP SHA-256 `85FF1404AAF5B608EDFC93C1AE6CBDEED373C42A7AE72855314BB49CA9D89618`；独立解压逐文件一致 |
| B. 本地自动回归 | **通过** | 367/367、Workers 6/20、built 4/4、PostgreSQL 1/1、数据校验/构建、账户图标、菜单主题、升级与浏览器/PWA 回归均通过（模拟引擎，不等同真 iPhone） |
| C. 自动预览可验收 | **通过（受 Access 保护）** | 部署 `c70d9620-847f-4617-9e27-27c24d1ddf06` 全阶段成功；Preview 四个 `ACCOUNT_*` 开关为 false；需负责人登录后验收 |
| D. `culipassia.com` Zone Cache Rule | **基础路径只读通过，版本化路径待部署后复核** | 当前 Token 只看到 `foodpassport.net`，无法读取/修改 `culipassia.com` zone；本轮只读探测 `/offline-worker.js` 为 `no-cache` / `DYNAMIC`、`/version.json` 为 `no-store` / `DYNAMIC`；版本化路径当前返回 SPA 回退 HTML，部署后必须核对实际 Worker 的 `no-cache`/`DYNAMIC` |
| E. `culipassia.com` Access 公开路径 | **最新只读探测不再 302，发布后复核实际 Worker** | 此前新版本化路径为 302；本轮匿名探测 `/offline-worker-*.js`（含 `ad515367bb90950d150b`）均返回 `200` SPA 回退 HTML，说明 Access 不再直接拦截这些路径。发布后需匿名验证 `offline-worker-ad515367bb90950d150b.js` 返回 `application/javascript` 且 `no-cache`/`DYNAMIC`，并确认前缀放行持续有效 |
| F. 真 iPhone 验收 | **待负责人** | 新候选全局菜单、外观主题、PWA 离线/更新及账户界面官方图标需在真实 iPhone Safari 复核；跨旧生产缓存升级受同源限制见下 |
| G. 合并 `main` / 生产登记 / 部署 | **未批准，未执行** | 需负责人明确批准；必须从新登记 ZIP 在独立临时目录 `--no-bundle` 部署 |

---

## 五、负责人集中操作清单（仅阶段一发布前）

### A. 预览验收（整改后新候选）

1. 使用已有 Access 授权打开 `https://development-unified-account.food-passport-preview.pages.dev/`（若后续文档提交触发自动部署，分支别名会指向同构建内容；登录后可查看 `/version.json`，构建号应为 **`ad515367bb90950d150b`**）。
2. 检查右上角全局菜单是否符合 Android 风格双行卡片：CULIPASSIA 小标、标题、关闭按钮、底部小字构建号；仅界面语言与外观主题两行；不再出现饮食筛选/使用当前位置/重置地球仪/关于 Culipassia。
3. 测试界面语言三语切换与外观主题「跟随系统 / 浅色 / 深色」：切换即时生效、刷新后保持、跟随系统时随设备深浅变化；检查探索、餐厅列表与详情、我的、关于、护照、账户弹窗在浅色下可读且无横向溢出；检查 `#mine-about` 与探索页重置地球仪按钮；确认旧四项功能可从对应业务入口找到。
4. 打开登录/账户界面，确认原先中央旧 FP 图标已替换为 **Culipassia V1.0 官方独立图形 Logo**（无品牌文字、不重绘、不拉伸，桌面与移动端比例正常）；切换浅色/深色/跟随系统主题时图标清晰可见，认证文案与登录流程未改变；同时检查账户中心「删除账户」确认页的同类图标与「我的」页头像。
5. 真实 iPhone Safari 检查普通/无痕/主屏幕 PWA：加载、菜单与主题、三语、官方账户图标、游客护照预览、离线重载与版本更新。现有自动化不等同真机。
6. 确认 Preview 四个 `ACCOUNT_*` 开关仍为 `false`、`/api/account/status` 因 Access 保护返回 302（阶段二账户联调未开始）。

### B. 复核 `culipassia.com` Zone Cache Rule（需有该 Zone 权限的账号）

当前本机 Token 的 `/zones` 仅能看到 `foodpassport.net`，看不到 `culipassia.com`；旧 Zone 规则保持原样（仅精确匹配 `/offline-worker.js` 与 `/version.json`）。本轮只读探测 `culipassia.com` 的 `/offline-worker.js` 为 `no-cache` / `DYNAMIC`、`/version.json` 为 `no-store` / `DYNAMIC`，基础路径符合要求。请在包含 `culipassia.com` 的 Cloudflare 账号/Zone 复核当前规则，确保覆盖版本化 Worker 且不要删除无关规则；若仍有漂移，使用下列规则新增或合并：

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

部署后复核：`/offline-worker.js` 与 `/offline-worker-ad515367bb90950d150b.js` 为 `application/javascript`、`no-cache` / `DYNAMIC`，`/version.json` 为 `no-store` / `DYNAMIC`。

### C. `culipassia.com` 版本化 Worker 公开路径（Access）

- 本轮最新只读探测显示 `/offline-worker-ad515367bb90950d150b.js`、`/offline-worker-17157b84aed46a16f37a.js`、`/offline-worker-bde05ae90d2829349538.js` 及不存在路径均不再 302，而是 `200` SPA 回退 HTML（`private, max-age=0, must-revalidate`），表明版本化前缀已不再被 Access 直接拦截；此前“仅放行旧精确路径”的阻塞已缓解。
- 仍需在正式部署后匿名核验 `https://culipassia.com/offline-worker-ad515367bb90950d150b.js` 必须返回实际 Worker 字节（`Content-Type: application/javascript`、`Cache-Control: no-cache`、`cf-cache-status: DYNAMIC`），而不是 SPA HTML；推荐保持前缀 `/offline-worker-*.js` 的公开策略，避免每次构建重复修改。
- 该路径仅包含公开静态 Worker 文件，不含用户数据；不要扩大修改 `/admin*`、`/api/admin/*`、`/api/internal/*`、`/api/account/*` 或其他受保护路径；不要对 `*.food-passport-preview.pages.dev` 通配加例外。

### D. 真机旧缓存升级限制说明

预览域名与生产 `culipassia.com` 不同源，无法在预览域名继承生产旧 RC6.26 Service Worker/Cache Storage。自动化证据为 `tests/rc6261-upgrade-ui.mjs` 6/6（官方 RC6.23/RC6.25/RC6.26 真实包字节与当前候选包在 Chromium/WebKit 同源升级通过）；真实 iPhone “已打开旧正式站后升级”的最终确认需在获批发布窗口或同源受控环境完成，并保留当前生产回滚基线（`rc6.26-admin-v2.0.7` / build `46ed68eac36d587d7a5a` / 部署 `fed4586f-de75-4c63-a1c3-a9460223644e`）。

### E. 发布审批（本轮不执行）

- 本轮不合并 `main`、不写入 `release/releases.json` 生产状态、不部署生产。
- 负责人完成 A–C 并批准发布后，才按 `docs/CLOUDFLARE-DEPLOYMENT.md` 通过 `scripts/deploy-cloudflare.mjs` 从新登记 ZIP（SHA-256 `85FF1404AAF5B608EDFC93C1AE6CBDEED373C42A7AE72855314BB49CA9D89618`）独立临时目录 `--no-bundle` 部署，并记录新 build/deployment 与回滚基线。

---

## 六、本阶段结论与边界

- 阶段一整改代码、回归、新候选 ZIP/文件清单/登记记录及预览环境更新均已完成；`culipassia.com` 基础 Worker/版本信息只读响应符合缓存要求，最新探测版本化路径已不再 302（返回 SPA 回退 HTML，实际 Worker 字节需部署后复核），真机验收与发布审批仍待负责人执行。
- 阶段二统一账户真实联调未启动：四个 `ACCOUNT_*` 开关保持 `false`，未修改隔离后端/生产数据库/真实用户数据；阶段三美食旅行明信片未开发；未修改 Android 仓库、管理后台或品牌资产。
- 等待负责人验收新预览并完成阶段一外部事项；收到阶段二授权后再继续。
