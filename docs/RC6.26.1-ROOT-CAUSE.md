# RC6.26.1 根因与修复报告：旧 Service Worker 缓存混用

日期：2026-12-29
分支：`fix/rc6.26.1-globe-ownership`（从 RC6.26 正式发布基线 `46593f0` 建立，未混入 `development/unified-account-api`）
修复提交：`4841c0f`
候选构建：`f9a9045153f50b16539c`（LF 源码受限构建，内容命名空间 `84e165e28b54`）

## 一、现象与复现

负责人实测：电脑 Edge 正式站和 Android 原生 App 正常，iPhone Safari 普通模式仍出现旧界面/旧地图（界面仍为「中国大陆」、台湾颜色与大陆不一致），同一设备 Safari 无痕模式正常。无痕模式不继承旧 Service Worker/Cache Storage，因此问题指向**旧 PWA 控制页与旧缓存字节**，而非地图素材或当前 RC6.26 地图算法。

用正式发布的 RC6.25（构建 `3eac4deead7ae5df6c32`）与 RC6.26（构建 `51c8e9ba56d68d28f851`）解压包逐字节核对，并在本地静态服务中切换两套真实包，复现结果一致（Chromium 与 Playwright WebKit）：

1. 旧 RC6.25/RC6.26 Service Worker 的 `PUBLIC_FILES` 只包含 canonical 路径（`app/`、`data/`、`assets/passports/`、`assets/maps/`、`assets/brand/` 等），安装/预热后 Cache Storage 中有 420（RC6.25）或 422（RC6.26）个旧资源。
2. 部署新 HTML 后，旧 Worker 对导航请求采取 network-first，因此浏览器拿到**新的 `index.html`**（`meta[name=food-passport-build]` 已是新构建）。
3. 新 HTML 请求的新构建模块、数据路径未带内容命名空间，且大部分是相对/无查询参数 URL；旧 Worker 白名单命中这些 canonical URL（例如 `/app/boot.mjs`、`/app/explore.mjs`、`/data/manifest.json`、`/data/global/geography-*.json`），直接从旧 Cache Storage 返回旧 RC6.25 字节。
4. 结果：页面外壳/部分带 `?v=` 的入口是新构建，实际执行的 `explore.mjs`、`shell.mjs`、数据与 geography 仍是旧构建，导致国家/料理元数据、地图归属和高亮逻辑混用。旧页面 `update`/`focus` 轮询即使发现新构建，旧 Worker 仍继续向新 HTML 提供旧模块，形成持续错误。

修复前复现直接证据（官方包真实字节）：

- 新 HTML `meta` build 为新构建，但 `window.__FOOD_TAXONOMY` 仍为 RC6.25 结构（`countries=248`、无 `mapOwnership`、存在 `hk`/`mo` 国家）；新 `pickCountryAt` 与统一归属不可用。
- 旧 Worker 缓存预热数量：RC6.25 = 420，RC6.26 = 422；在旧包基础上请求新 canonical 模块由旧缓存直接返回，而版本化路径不在旧 Worker 白名单，会直接放行到网络。

生产侧原始核对（本轮未改生产）：`https://culipassia.com/version.json` 仍是 RC6.26 构建 `51c8e9ba56d68d28f851`；`/offline-worker.js` 仍为旧实际返回 `Cache-Control: max-age=14400`、`cf-cache-status: REVALIDATED`（与 2026-12-09 Cache Rule 记录不一致，疑似 zone 规则漂移）；`/version.json` 为 `no-store`。

## 二、为什么 Edge/Android 正常而 iPhone Safari 异常

- 不同客户端持有的旧 Service Worker/旧 Cache Storage 生命周期不同；iPhone Safari 普通模式的旧 PWA 被旧 Worker 持续控制并复用旧缓存，而无痕模式没有旧 Worker/Cache。
- 修复前旧 Worker 白名单只认 canonical 路径，没有版本隔离，任何仍被旧 Worker 控制且拿到新 HTML 的客户端都可能混用；只是 Safari 的缓存/升级节奏使负责人先在此场景看到。
- 因此不能靠“重新部署新版本”或“让用户清缓存/重装”解决；必须让**新 HTML 只请求旧 Worker 白名单之外的版本化 URL**，并让新页面自动注册/切换到新构建版本化 Worker，同时保留本地用户数据。

## 三、修复设计

### 1. 构建期内容寻址命名空间（`scripts/generate-data.mjs`）

- canonical 数据生成完成后，把 `app/`、`data/`、`assets/`、`manifest.webmanifest`、入口/迁移 HTML 等实际字节计算 SHA-256 内容命名空间 `ns`（12 位十六进制；不含 build、Worker、server runtime），本次候选 `ns = 84e165e28b54`。
- 生成完整副本：`app-<ns>/`、`data-<ns>/`、`assets-<ns>/`、`manifest-<ns>.webmanifest`；canonical 副本保留用于旧页面兼容与现有节点测试，但新 `index.html` 只引用版本化路径，且不加 `?v=`。
- 版本化 app 只做定向路径改写：`boot.mjs`、`explore.mjs` 的 `../data/manifest.json` 与 fallback 地图路径；`brand.mjs`、`passport/artwork.mjs`、`shell.mjs` 的 `mark.svg`；`legacy-migration.mjs` 的 `/data/` 引用。`app/catalog/validation.mjs` 的 license/归档章精确校验值不改。
- 版本化 geography 的 `ownershipResourceUrl`/`boundaryResourceUrl` 指向 `../../assets-<ns>/maps/...`，重算 `contentVersion`（本次 `c3dd6e37cf82c042`），同步 `data-<ns>/manifest.json` 的 `geographyUrl/geographyVersion`，删除 `data-<ns>` 中旧 geography 文件；canonical `data/` 保持原路径和 `b5d7287952837eab`。
- 隐私/条款/迁移页面和 `manifest-<ns>.webmanifest` 的图标也全部改指版本化路径；版本化 PWA manifest 仍保持 `id/start_url/scope = "./"`。
- 构建输出 `/offline-worker-${build}.js` 与同内容 `/offline-worker.js`。版本化 Worker 的 `PUBLIC_FILES` 只列版本化路径（以及 `favicon.ico`、`manifest-<ns>.webmanifest`），本次 422 项、canonical 项为 0，避免同时预缓存约 60MB 的 canonical 与版本化资源。
- `version.json`/`build` 指纹排除 Worker 文件自身与 `version.json`，但包含版本化副本；`_headers` 增加 `/*.html`、`/manifest-*.webmanifest`、`/offline-worker-*.js` 的 `no-store`/`no-cache` 规则。

### 2. 版本化 Worker 缓存隔离（`scripts/offline-worker.js`）

- 当前文档（`pageBuild === BUILD`）：只用当前缓存读写版本化白名单；canonical/其它非本构建路径直接放行网络，不写入当前缓存。
- 其它构建文档（`pageBuild !== BUILD`，例如升级期间被新 Worker 接管的旧标签页）：只查询旧缓存名 `prefix + pageBuild` 命中则返回，否则 passthrough/网络；绝不把 canonical/旧字节写入当前 Worker 缓存。
- `FOOD_PASSPORT_WARM_STATIC` 仅接受与 `BUILD` 一致（或测试兼容的未带 build）的请求；不匹配不预热。预热优先级识别版本化 `manifest/品牌 -> app/data/maps -> 护照素材`。
- 旧缓存仅在无窗口或当前版本单窗口预热时退休；多标签页仍持有旧页面时保留其旧缓存，避免破坏旧标签页。
- 激活时 `clients.claim()` 并通知 `FOOD_PASSPORT_UPDATED`；保留既有 `SKIP_WAITING` 多标签页确认/保护逻辑。

### 3. PWA 自动升级状态机（`app/pwa-update.mjs`）

- 当前页面构建的 Worker URL 是 `/offline-worker-<currentBuild>.js`；`start()` 复用任何已存在的版本化 active/waiting/installing registration（避免覆盖更新的待生效构建），否则注册当前版本化 Worker。
- `inspect()`/`check()` 通过 `version.json`（`no-store`）与 Worker 回复的 `FOOD_PASSPORT_BUILD` 区分：
  - **旧 controller 修复**：等待中的版本化 Worker 的 build 等于当前页面 build，且 controller 不是当前版本化 Worker（旧 `/offline-worker.js` 或旧构建）→ 自动发送 `SKIP_WAITING`、不显示横幅、不强制刷新已加载的新页面。
  - **真正新版本**：等待中的版本化 Worker build 与当前页面不同 → 显示更新横幅；按 `version.json` 的线上 build 注册对应 `/offline-worker-<新build>.js`，不覆盖已有版本化 pending Worker。
  - **controller 已是线上新版本**：线上 build 等于版本化 controller build 且不同于当前旧页面 build → 显示重载提示，点击后重载到新版本。
  - **忽略 legacy `/offline-worker.js` waiting Worker** 作为可更新目标；只把版本化 Worker 视为升级目标。
- 只在 controller 回复的 build 等于 `currentBuild` 时发送 `WARM_STATIC`；`controllerchange` 后重新发送 `FOOD_PASSPORT_PAGE_BUILD`、检查并在匹配时预热，不自动 reload 修复中的当前页面。
- 保留既有 busy/offline/later/多标签页确认与 `FOOD_PASSPORT_PEER` 协议；用户 IndexedDB/localStorage/登录 cookie 未被任何清理逻辑触碰。

### 4. HTTP 头与发布检查

- `server/restricted-pages.mjs`：`/version.json` 为 `no-store`；`/offline-worker.js` 与 `/offline-worker-*.js` 均按 update metadata 处理（`no-cache`，不加 `Vary: Authorization`），其余 HTML `no-store`、`.mjs/.css/.webmanifest` `no-cache`。
- `scripts/release-version-check.mjs` 新增抓取并比对 `/offline-worker-<build>.js`，要求与 `/offline-worker.js` 字节一致、构建号一致。

## 四、专项回归（真实旧包 + 老缓存升级）

新增 `tests/rc6261-upgrade-ui.mjs`：使用官方 RC6.23 / RC6.25 / RC6.26 解压包作为旧站、候选 `dist` 作为新站，Chromium 与 Playwright WebKit（Safari 引擎）各跑一遍：

- 旧包完全预热（实际 404 / 420 / 422 个旧缓存条目），同时模拟已打开的旧页面先发现部署并注册 legacy canonical waiting Worker 的真实竞态；
- 切到候选后 reload：新页面 meta build 与 manifest 均为新构建，无旧数据混用；自动切换到 `/offline-worker-<build>.js`；不显示更新横幅、不产生额外 reload；
- 新页面请求的 app/data/assets 全部为版本化路径，无 canonical 路径混入；
- 旧缓存被退休，仅保留当前版本化缓存；无关缓存与本地 IndexedDB 护照/打卡/收藏、localStorage、会话 cookie 保留；
- 升级后真实验证地图贴图/拾取/高亮/缩放/详情：`pickCountryAt` 台北/高雄/香港/澳门/北京→`cn`、东京→`jp`；选中中国时大陆与台湾画布像素同为 highlight，取消选择同为 land；地方层级与缩放可逆；中国详情标题和标签正确（无 hk/mo/tw 标签）；
- 结果：Chromium × {RC6.23, RC6.25, RC6.26} 与 WebKit × {RC6.23, RC6.25, RC6.26} **6/6 通过**。

其余相关回归（本轮最终 LF 构建 `f9a9045153f50b16539c`）：

- `tests/final-qa.test.mjs`：新增版本化 Worker 隔离单测（旧页面不污染新缓存、当前页面不拦截 canonical、错误 build 不预热、版本化预热顺序）；Node 全量 `318/318` 通过。
- `tests/brand-ui.mjs`（基线旧 RC6.26）：5 种浏览器/设备视觉用例、legacy auto-repair、versioned → 下一版本 fixture 的等待 Worker/稍后/英文日文/账户弹窗保护/多标签页确认/旧标签页缓存隔离/controller 已新版本重载提示、本地数据保留全部通过。
- `workers-tests/built-smoke.spec.mjs`：3/3 通过；验证版本化 HTML、manifest、脚本、Worker 列表无 canonical、版本化 Worker 同内容、版本化 geography 版本；`/version.json` 与版本化 Worker 缓存头正确。
- `tests/map-ownership-ui.mjs`、`tests/archive-compatibility-ui.mjs`、`tests/exploration-ui.mjs`、`tests/alpha-ui.mjs`、`tests/legacy-migration-ui.mjs`、`tests/stamp-drawer-ui.mjs` 全部通过。

## 五、边界与未完成项

- 本轮复现与回归基于官方旧包字节 + 本地站点 + Chromium/WebKit 设备模拟；**真实 iPhone 真机未实测**，需负责人用受控预览在真实 iPhone Safari 普通模式/无痕模式及主屏幕 PWA 上验收。
- 未修改地图素材、地图算法（仅暴露 `window.foodPassportExplore.globeDiagnostics` 供测试读取）、Android 客户端、账户配置、数据库、印章规则或 `main`。
- 未部署生产；正式发布前仍需负责人批准，并请负责人在 Cloudflare 后台处理两项既有/新增缓存配置：
  1. 生产实测 `/offline-worker.js` 仍为 `max-age=14400`、`REVALIDATED`（与 `docs/CLOUDFLARE-CACHE-RULE.md` 记录的 2026-12-09 规则不一致），需修复 zone cache rule；
  2. 新版本化路径 `/offline-worker-*.js` 建议纳入同一 metadata bypass 规则（表达式从精确 `/offline-worker.js` 扩展为 `/offline-worker-` 前缀 + `/version.json`）；现有 token 无 Zone 权限，未越权修改。版本化 Worker 文件名随构建唯一，不会把旧字节混淆进新 HTML，但发布卫生与可观测性仍应补规则。
