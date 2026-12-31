# RC6.26.1 正式发布与验收报告

日期：2026-12-31（日本时间）
状态：**正式发布成功，已归档冻结。** 生产部署 `adf1d052-4dd9-4b76-9cd4-382df23af78a`，构建 `ad515367bb90950d150b`，源提交 `d5f6fa7a3c90466fa568c1d92875b1dee1a96afe`。本次仅发布已登记 ZIP，无重新构建、无数据库或环境变量变更。

## 一、范围与发布来源

- 负责人已确认最新候选账户 Logo 整改通过并批准正式发布。
- 候选构建：`ad515367bb90950d150b`（命名空间 `a10691221ea0`，891 文件，113,367,648 字节）
- 构建源提交：`d5f6fa7a3c90466fa568c1d92875b1dee1a96afe`
- 候选 ZIP：`..\culipassia-alpha01-rc6.26.1-unified-d5f6fa7.zip`（106,742,241 字节）
  - SHA-256：`85FF1404AAF5B608EDFC93C1AE6CBDEED373C42A7AE72855314BB49CA9D89618`
  - 逐文件清单：`release/rc6.26.1-unified-files.json`（891 项）
  - 关键哈希：`offline-worker*.js` `CAF48F7C7E3CB3B5243E309D1C020579EE3CB3F4B54DD12C2C763646B7346974`；`_worker.js` `8F15BE761D3441B0261DFEFE4EB713D8DC9251597031989FA87A6BF476F565C8`；`version.json` `52A0F0818E9B1324DF50C286162E4D69B2B8B2FD01970FCF537C7E6F2F5CF82E`
- 发布内容：统一账户 API 代码（生产开关关闭）、RC6.26.1 PWA 版本化资源/缓存隔离与升级修复、全局菜单对齐 Android 与系统/浅色/深色外观主题、账户界面 Culipassia V1.0 官方独立图形 Logo、旧 FP 占位清理。
- GitHub 集成：
  - PR #28 合并候选到 `main`：`b65ca4d3b37f977c7f80b84e716adfea83c8ac0a`（CI/Cloudflare Pages 成功）
  - PR #29 登记生产包：`0930e89f6ddd823b5d558328600f8254f86e0e00`
  - PR #30 记录首次阻断与回滚：`f3c94572d96589c2a5312a6d355ef9ac8dff27f2`
  - PR #31 纳入 Access 发布前门禁：`029d873fb5565f086d8894fd17bdbd8da3ff7176`

## 二、首次尝试阻断、回滚与永久门禁

首次部署尝试 `09c5c583-bb73-4db6-9497-b0ccc50c1fc5` 上线后，Cloudflare Access 拦截内容寻址静态路径 `/app-a10691221ea0/*`、`/assets-a10691221ea0/*`、`/data-a10691221ea0/*`、`/manifest-a10691221ea0.webmanifest`，正式站脚本/样式无法加载；已立即回滚至 `rc6.26-admin-v2.0.7` 内容（`18092c1c-044d-473e-b2ec-e1b3b2c4beef`）。完整事故记录见 `docs/RC6.26.1-RELEASE-BLOCKED-ROLLBACK.md`。

随后新增长期发布门禁：

- `scripts/release-access-audit.mjs`：遍历已登记 release 清单全部公开资源（排除 `admin/**`、`_worker.js`、`_headers`、`.nojekyll`），默认同时探测 `culipassia.com` 与 `foodpassport.net`；Access 302/401/403、网络错误或 5xx 即失败。
- `scripts/deploy-cloudflare.mjs`：新增 `access-audit <release-id>`，并让 `deploy`（含 dry-run）上传前自动执行该审计；`rollback` 不受阻断。
- `tests/release-access-audit.test.mjs` 与 `docs/CLOUDFLARE-DEPLOYMENT.md` 已同步。
- 负责人补齐两域 Access 后，正式部署前全量门禁通过：**882 个公开文件路径 × 2 个域名全部通过**（主域根 `/favicon.ico` 为既有 Access 302 例外，不在页面引用中；旧域全部版本化路径、`/legacy-migration` 依赖模块与版本化 Worker 均已放行）。

## 三、最终生产部署

- 执行命令：`node scripts/deploy-cloudflare.mjs deploy rc6.26.1-unified --yes`
  - ZIP SHA-256、891 文件、源码 blob、禁止路径均通过
  - 自动 Access 门禁通过
  - Wrangler 4.172.0 从独立临时解压目录 `--no-bundle` 部署：889 已存在、0 新上传
- 最终生产部署：**`adf1d052-4dd9-4b76-9cd4-382df23af78a`**（`2026-12-31T13:23:30.144455Z`，`success`）
  - 固定 URL：`https://adf1d052.food-passport-dyk.pages.dev/`
  - canonical 别名：`https://culipassia.com`、`https://foodpassport.net`
- 回滚基线保留：`rc6.26-admin-v2.0.7` 的 `18092c1c-044d-473e-b2ec-e1b3b2c4beef` 与 `fed4586f-de75-4c63-a1c3-a9460223644e` 均仍存在且 `success`。
- Cloudflare Production/Preview 项目配置、域名、生产分支与部署前逐项一致；未修改环境变量、管理员密码、Access 规则、DNS、数据库、Auth 或真实用户数据。

## 四、上线后验收结果

### 1. 实际资源内容、MIME、Service Worker 与缓存

- `https://culipassia.com/version.json`：`200`，`no-store`/`DYNAMIC`，`build=ad515367bb90950d150b`，`sourceCommit=d5f6fa7a3c90466fa568c1d92875b1dee1a96afe`。
- 版本化 Worker `https://culipassia.com/offline-worker-ad515367bb90950d150b.js` 与根 `/offline-worker.js`：
  - `200 application/javascript`，`Cache-Control: no-cache`，`cf-cache-status: DYNAMIC`
  - 真实 JS（35172 字节，非 SPA HTML），SHA-256 `CAF48F...6974` 与清单一致；两文件字节一致。
- 旧域 `foodpassport.net`：`/version.json` 与 `/offline-worker.js`、版本化 Worker 均与新版本一致（版本化 Worker 为真实 JS 且字节匹配），根路径 `301` 到 `culipassia.com`。
- **全量公开资源遍历**（882 个公开文件 × 2 域）：
  - 主域：881 个路径 `200`；其中 880 个字节与清单完全一致；`privacy` HTML 为既有 Cloudflare Email Protection 重写邮件链接（内容结构核验正常）；根 `/favicon.ico` 保持既有 Access 302 例外。
  - 旧域：879 个公开资源 `200` 且逐文件 SHA-256 完全一致（含 `/legacy-migration` 所引用的 `/app-a10691221ea0/legacy-migration.mjs`、`/offline-worker-ad515367bb90950d150b.js` 等）；根 `/`、`/privacy`、`/terms` 按既有规则 `301` 到主域。
  - 全量日志/结果：`rc6261-release-20261231/full-resource-check-retry.log`、`full-resource-check.json`。
- 关键静态资源 MIME 均正确（CSS/JS/MJS/JSON/webmanifest/SVG/PNG/WebP/ICO/GeoJSON/XML/TXT）。

### 2. 发布后浏览器与 PWA 冒烟（39/39 通过）

- 桌面 Chromium 1366×900：
  - 应用加载、build meta、地球仪渲染、无横向溢出、无 pageerror/失败请求（在线阶段）。
  - 地图归属：`pickCountryAt` 台北/高雄/香港/澳门/北京→`cn`、东京→`jp`；中国选中 owners `[46,196,197,198]`；中国地方层级保留统一高亮与 `cn.*` 快捷入口，无 `hk/mo/tw` 归档标签。
  - 餐厅目录：232 家；搜索、预算筛选、随机打开详情正常。
  - 账户入口：游客登录提示含 Google 登录与官方独立图形 Logo（版本化 SVG、1024 自然尺寸、60×60 方形、`object-fit:contain`、无 FP 文本）；原生统一账户入口保持关闭。
  - 护照：游客预览 6 大洲封面与 7 枚样式预览章。
  - 三语与菜单：中/日/英切换及翻译正常；全局菜单仅界面语言与外观主题两行；浅色/深色/跟随系统、meta theme-color、刷新持久化正常。
  - 隐藏后台入口：前 9 次点击不出现，第 10 次打开密码登录对话框（未提交密码）。
  - PWA：`/offline-worker-ad515367bb90950d150b.js` 激活并控制页面；缓存仅版本化命名空间，含 `theme-boot.js` 与官方 Logo；断网重载仍加载新构建。
- 移动 WebKit（iPhone 13 模拟，非真机）：日语切换、无横向溢出、暗色主题、官方图标登录提示、游客护照预览、Service Worker 激活及无未捕获错误。
- 旧版本 PWA 升级：
  - 真实旧生产包 `rc6.26-admin-v2.0.7`（build `46ed68...`）→ 本次发布包（`ad515367...`）legacy auto-repair 升级（重新打开/已有标签页）2/2 通过，缓存隔离与本地数据保留。
  - 更新同意/多标签页/缓存隔离/日语英语按钮/本地数据保留用例通过。
  - 另保留候选阶段 `tests/rc6261-upgrade-ui.mjs` 6/6（Chromium + WebKit × 官方 RC6.23/RC6.25/RC6.26 旧包）通过结果。
- 管理/账户边界：
  - `/api/account/status` 保留旧字段并新增 `nativeBearerEnabled:false`、`nativeGoogleIdTokenEnabled:false`；原生 `google-id-token`/`token-refresh` 返回 503 fail-closed。
  - 匿名 `/api/account/session` 为未登录；`/api/account/state` 401；未启用统一账户真实联调。
  - `/admin/` 200 登录页保持；`/api/admin/reviews`、`/api/admin/account-directory`、`/api/diagnostic/status`、`/favicon.ico` 仍 302 Access；Cloudflare 环境键名/类型/存在性与部署前一致。
- 证据：
  - `rc6261-release-20261231/postflight-final.log`、`postflight-summary.json`
  - `rc6261-release-20261231/access-audit-final-preflight.log`
  - `rc6261-release-20261231/full-resource-check.log`（首次部署传播窗口）与 `full-resource-check-retry.log`（传播后全部通过）
  - `rc6261-release-20261231/pwa-upgrade-legacy-to-release.log`、`pwa-upgrade-consent.log`
  - `rc6261-release-20261231/cloudflare-before.json`（首次尝试前）、`cloudflare-after-final.json`、`cloudflare-rollback.json`
  - `rc6261-release-20261231/production-deploy-final.log`

## 五、回滚方案

- 回滚目标：`rc6.26-admin-v2.0.7`（构建 `46ed68eac36d587d7a5a`，ZIP `..\culipassia-admin-v2.0.7-3fb92cd.zip`，SHA-256 `8B78E02D653CC0FCB5967483096F980B0170613393367E40FB56662E4215529B`）。
- 已保留部署：`18092c1c-044d-473e-b2ec-e1b3b2c4beef`（回滚同内容部署）与 `fed4586f-de75-4c63-a1c3-a9460223644e`（原生产部署）。
- 方式一：`node scripts/deploy-cloudflare.mjs verify rc6.26-admin-v2.0.7` 后执行 `node scripts/deploy-cloudflare.mjs rollback rc6.26-admin-v2.0.7 --yes`；方式二：Cloudflare Pages 控制台回滚到上述部署。
- 仅静态站点回滚；无数据库/schema/Auth/环境变量/用户数据变更。旧奖励、位置、重印记录与本地数据保持兼容。

## 六、归档冻结与边界说明

- `release/releases.json` 的 `rc6.26.1-unified` 已登记为 `production`，包含最终部署 `adf1d052...`、回滚/首次尝试历史、构建与候选清单。
- 归档标签：`culipassia-rc6.26.1-prod-20261231`（指向正式发布记录合并后的 `main` 提交）。
- 未执行/未声明：真实 iPhone 物理机验收、真实 Google 登录/Resend 发信/真实账户写入联调、统一账户原生接口启用、付费 API 调用、Android/iOS 改动。根 `/favicon.ico` 为既有 Access 保护例外，页面使用版本化品牌 favicon；`privacy` 仍为审核草案并保留 Cloudflare Email Protection 重写行为。
- 美食旅行明信片 V1.0 在本次冻结后另建独立分支 `development/food-travel-postcards-v1` 开发，不混入 RC6.26.1 发布包。
