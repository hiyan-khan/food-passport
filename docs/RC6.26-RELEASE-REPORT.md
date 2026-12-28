# RC6.26 正式发布验收报告

日期：2026-12-29（北京时间；生产部署时间 `2026-12-28T16:20:00Z`，即北京时间 2026-12-29 00:20 / 日本时间 01:20）。负责人已人工验收 RC6.26 R2 候选构建 `51c8e9ba56d68d28f851` 并正式批准发布。本报告记录源码、最终回归、生产包、部署、上线后验证、兼容性、Android 同步交接、遗留事项与 RC6.25 回滚方案。

## 一、范围与源码

- **发布基准**：已验收候选构建 `51c8e9ba56d68d28f851`，构建源提交 `db2f900d3c42dd75ddef4edb4bd8a5dbd4a1bec2`（分支 `development/hk-mo-tw-l4-classification`，基于 RC6.25 稳定基线 `30be210f146335aa2ef5111405544b77b5ed519d`）。
- **交接资料提交**：`5cc530bfadf2d4371aeb5b4355c854a36e7766cd`（候选报告、截图/整改对比、Android 交接包）；与 `db2f900` 的差异仅在 `docs/`、`tests/`、`release/`，不含构建输入。
- **PR [#25](https://github.com/hiyan-khan/food-passport/pull/25)**：合并候选分支到 `main`；Push CI（run `52296244006`）、PR CI（run `52334719594`）与 Cloudflare Pages 检查均成功；合并提交 `cb0f08614809b075af7b0d9b31f926be2a0e70aa`。
- **PR [#26](https://github.com/hiyan-khan/food-passport/pull/26)**：登记生产包；提交 `5b0b91f31091c9d735167eabc770aa6b43f5aa69`（`release/rc6.26-files.json` 450 项 SHA-256、`release/releases.json` 的 `rc6.26` 条目）；合并提交 `42388bde354c09346d9e82981983189044666c31`。部署前 `origin/main` 即此提交。
- **范围**：港澳台 L4 料理分类整改（246 现役 + 2 归档国家/地区、42 个 L4 节点、中国 17 个 L4）、地球仪渲染/拾取/聚焦统一归属（HKG/MAC/TWN/CHN → `cn`）、PWA 现有标签页升级静态缓存预热队列修复。
- **明确未混入/未改动**：`development/unified-account-api` 分支未合并、不是 `main` 祖先；`server/account.mjs`、`app/account/controller.mjs`、`app/account/sync.mjs`、`app/passport/config.json`、`supabase/**`、`functions/**` 与 RC6.25 基线零差异；未启用原生账户接口，未修改生产数据库、真实用户数据、Auth/RLS、环境变量或印章发放规则。未新增功能或修改已验收产品设计。

## 二、发布前最终回归与构建复现

在 `db2f900` 的干净 LF worktree（`C:\Users\Administrator\AppData\Local\Temp\opencode\rc626-ownership-lf`）重新执行：

| 项目 | 命令/方式 | 结果 |
| --- | --- | --- |
| Node.js 完整回归 | `npm test` | **317/317 通过**，0 失败、0 跳过 |
| 数据校验 | `npm run data:validate` | 通过：238 unique stable IDs / 238 records；246 现役 + 2 归档国家/地区；42 个 L4 节点 |
| 数据构建 | `npm run data:build` | 通过：232 可搜索门店、1 条纪念条目、数据版本 `tokyo-2026-12-27-rc6.25` |
| 受限候选构建 | `node scripts/build-restricted.mjs` | 通过：构建 `51c8e9ba56d68d28f851`，**450 文件**，`_worker.js` SHA-256 `5B8D7702934011D22F98AD96FA70B8C0D673B17F0DC8F36AF3F3224ADADAEE7B` |
| workerd 真实运行时 | `pnpm run test:workers` | 4 文件 / **13 项通过** |
| workerd 构建产物冒烟 | `pnpm run test:built` | 1 文件 / **3 项通过** |
| 隔离 PostgreSQL | `pnpm run test:postgres` | **1/1 通过** |
| 管理后台浏览器 | `pnpm run test:admin-ui` | **17 项通过** |
| 地图归属浏览器专项 | `node tests/map-ownership-ui.mjs` | 桌面/Pixel 7 × 深浅色 + 未来中国 L4 全通过 |
| 探索 UI | `node tests/exploration-ui.mjs` | **8 组通过**（desktop/android/firefox/webkit/iphone + denied/timeout/restricted） |
| 品牌与 PWA | `node tests/brand-ui.mjs`（`BRAND_BASELINE_DIST` 指向 RC6.25 LF 构建） | 通过；首次运行 FireFox `image.decode()` 时序偶发失败（已登记已知问题），原命令重跑通过；5 环境、RC6.25→RC6.26 PWA 升级（重新打开/已有标签页）、安装性与本地数据保留通过 |
| Edge 与游客 | `node tests/alpha-ui.mjs` | 通过 |
| 移动端账户护照 UI | `node tests/stamp-drawer-ui.mjs` | 通过 |
| 归档兼容预览 | `node scripts/generate-data.mjs --acceptance food-passport-acceptance-rc626-ownership-local --offline` + `node tests/archive-compatibility-ui.mjs` | **3 项通过**（桌面、Pixel 7、加载失败回退/缓存更新） |

- 回归日志保存在仓库外 `..\rc626-release-20261229\logs\`；失败一次与重跑日志均保留（`brand-ui.log`、`brand-ui-rerun.log`）。
- **构建复现**：从 `db2f900` LF 源码重建的 450 个文件与 `release/rc6.26-candidate-files.json` 键集合/逐文件 SHA-256 **0 差异**；无 `functions/`、`wrangler.toml`、`wrangler.jsonc`、`wrangler.json`。
- 浏览器测试均为 Playwright 桌面与设备模拟，不等同真实手机；`tests/legacy-migration-ui.mjs` 仍因既有测试服务器对 Edge 的 `cdn-cgi/rum` 请求拦截未列入通过清单，不影响本次产品发布。

### 版本号与 manifest 哈希

| 项目 | 值 |
| --- | --- |
| 构建标识 `build` | `51c8e9ba56d68d28f851` |
| `manifestVersion` | `2026-12-28-alpha-0.1-rc6.26-preview` |
| 城市目录 | `tokyo-2026-12-27-rc6.25`（238 条源记录；构建公开 232 可搜索 + 1 纪念条目） |
| 地理 / 料理 / 相机内容版本 | `global-geography-2026-12-28-rc6.26-hk-mo-tw-ownership` / `b5d7287952837eab`；`global-cuisine-taxonomy-2026-12-28-rc6.26-hk-mo-tw-l4` / `95d4d66bf85e87d7`；相机索引 `e35ccd0e69a74b94` |
| `data/manifest.json` SHA-256 | `698B2615310CEB68DA0CF1D322600EB380BC3F187AB93EFAC42538720C316ADC` |
| `manifest.webmanifest` SHA-256 | `57A029BA09C2F1C899BA82A4AA2DA6ADD0B3082736546B94A351520DE0BE0D97` |
| `release/rc6.26-files.json` SHA-256 | `F4DADFE0ADF19BA896EEE403AF9949428BBAB8F8A87E0CA791BBACB527A5D1C2` |
| `_worker.js` SHA-256 | `5B8D7702934011D22F98AD96FA70B8C0D673B17F0DC8F36AF3F3224ADADAEE7B` |
| 生产 ZIP SHA-256 | `D44DB8030933A71325DE408553F2662EC0089DAC511F5D46821C4C77CC05F6FB` |

> 与 RC6.25 一致，为保持已人工验收的产物的构建标识不变，`manifestVersion` 保留候选字符串 `2026-12-28-alpha-0.1-rc6.26-preview`；正式发布状态由本报告、`CHANGELOG.md`、`docs/FEATURE-STATUS.md`、`docs/PRODUCT-ROADMAP.md` 与 `release/releases.json` 登记。

## 三、生产产物与部署

- 生产 ZIP：仓库外 `..\culipassia-alpha01-rc6.26-db2f900.zip`，**53,300,440 字节**，450 条正斜杠路径（无目录前缀），含 `_worker.js`、`index.html` 等全部静态产物；不含 `functions/` 或 Wrangler 配置。
- ZIP SHA-256：`D44DB8030933A71325DE408553F2662EC0089DAC511F5D46821C4C77CC05F6FB`；逐文件 SHA-256 见 `release/rc6.26-files.json`（450 项，与候选清单一致）。
- 校验与部署：`node scripts/deploy-cloudflare.mjs verify rc6.26` 通过；dry-run 计划通过；实际执行 `node scripts/deploy-cloudflare.mjs deploy rc6.26 --yes`，校验 ZIP、450 文件、19 个源码 blob、关键源码与禁止路径，使用 Wrangler 4.172.0 `--no-bundle` 从独立临时解压目录部署。
- 上传统计：21 个新文件、427 个已存在文件（共 448 个静态上传项 + `_headers`/Worker 流程）。
- 生产部署：**`1925cba4-f1ed-4e46-9fc2-aedc085cd1c5`**，固定 URL `https://1925cba4.food-passport-dyk.pages.dev/`；创建时间 `2026-12-28T16:20:00.65159Z`，阶段 `success`，Cloudflare API 确认其为项目 `food-passport` 的 canonical production deployment，别名 `https://culipassia.com`、`https://foodpassport.net`。
- 部署前生产：RC6.25 部署 `f6bd7389-de0e-4697-9561-11c0e4652a75`（源码 `99f3805429b7`、构建 `3eac4deead7ae5df6c32`）；Cloudflare API 确认该部署仍存在且 `success`，RC6.24 部署 `affed55e-ce72-4606-a4cd-74663e900598` 也仍保留。
- 生产配置：域名仍为 `food-passport-dyk.pages.dev`、`culipassia.com`、`foodpassport.net`，Production 分支仍为 `main`；Production 17 项环境变量键名/类型/配置状态与发布前逐项一致，Preview 4 项键名/类型与发布前一致（仅比较键名/类型/配置布尔值，未记录或输出密钥值）；未改 Cloudflare Access、DNS、Supabase、Resend、Auth 或数据库。

## 四、上线后验证

结构化结果、截图与日志保存在仓库外 `..\rc626-release-20261229\`（`production-postflight.log`、`production/results.json`、`production/screenshots/`、`cloudflare-before.json`、`cloudflare-after.json`、`production-postflight-extra.json`）。最终 postflight `ok: true`；首次部署传播窗口内两次资源哈希检查命中旧边缘缓存（已保留 `production-postflight-attempt1.log`、`attempt2.log`），传播完成后逐项复核全部通过。

### 1. 版本、入口、静态资源与 manifest

- `https://culipassia.com/version.json` 与 `https://foodpassport.net/version.json`：200，`build` 与 `x-food-passport-build` 均为 `51c8e9ba56d68d28f851`，`manifestVersion` 为 `2026-12-28-alpha-0.1-rc6.26-preview`，`cache-control: no-store`，`x-robots-tag` 含 `noindex`。
- 主域名 `/`：200，HTML `food-passport-build` meta 与响应头一致，`no-store`、`noindex` 生效。
- 公开资源 73 项（`assets/brand/` 17 个品牌文件、`app/`、`data/`、根入口/PWA/版本/法律/清单等）逐一 GET：全部 200，SHA-256 与 `release/rc6.26-files.json` 一致，0 失败。
- 根 `/favicon.ico` 仍受既有 Cloudflare Access 302 保护（发布前既有配置，未改）；页面实际引用的品牌图标路径 200 且字节一致。
- `/privacy` 200（披露文案与 RC6.25 一致，含首访定位说明；Cloudflare Email Protection 重写邮件字节属既有行为）；`/terms` 200 且哈希匹配；`robots.txt` `Disallow: /`；`sitemap.xml` 三项正常；隐私政策草案仍未生效。

### 2. 域名、PWA、Access 与账户边界

- 旧域 `/`、`/privacy`、`/terms` 均 `301` 到 `https://culipassia.com` 对应路径；旧域 `/version.json` 与 `/api/account/*` 返回同一 RC6.26 部署（与发布前行为一致）；未改跳转规则。
- 管理/诊断/内部路径（`/admin/`、`/admin/index.html`、`/admin/admin.mjs`、`/api/diagnostic/status`、`/api/admin/reviews`、`/api/admin/account-directory`、`/brand-preview/`、`/_worker.js`）与固定部署/项目别名根路径均维持 Access 302 保护；共 10 项访问检查通过。
- PWA：Service Worker 已激活并控制页面；本地 fixture 刷新/离线期间保留；缓存数量 1；RC6.25→RC6.26 升级（重新打开、已有标签页）在 `brand-ui` 通过；未做真实手机生产 PWA 升级。
- **账户只读核验**：`/api/account/status` 200 返回与 RC6.25 完全一致的旧字段 `{"available":true,"captchaRequired":false,"captchaSiteKey":"","passwordEnabled":true,"googleEnabled":true,"emailUiEnabled":false}`（无 `nativeBearerEnabled`/`nativeGoogleIdTokenEnabled` 字段）；匿名 `/api/account/session` 返回 `{"authenticated":false}`；匿名 `/api/account/state` 401 `authentication_required`；匿名 `/api/account/review` 405 `invalid_action`；`POST /api/account/google-id-token` 返回 405 `invalid_action`（原生接口未启用）；`_worker.js` 不含 `ACCOUNT_TEST_MODE`、`ACCOUNT_TEST_ALLOWED_HOSTS`、`nativeBearerEnabled`、`nativeGoogleIdTokenEnabled`、`google-id-token`、`token-refresh` 标记。未写入/读取真实用户账户数据。

### 3. 生产浏览器验收（游客、只读/内存模拟）

- 桌面 Chromium 141（1366×900，light/dark）与 WebKit 26（iPhone 13，light/dark）四组：应用就绪、build meta 为 `51c8e9ba56d68d28f851`、正式 Logo 解码、地球仪画布渲染、无横向溢出、目录显示 232 家、自动定位仅调用 1 次、游客“我的”页登录/注册弹窗含 Google 按钮与隐私/条款链接、无 `pageerror`。
- **地球仪归属**：四组均确认 taxonomy `countries=246`、`archivedCountries=2`（`hk`、`mo`）、`mapOwnership.featureCountryOverrides={HKG:"cn",MAC:"cn",TWN:"cn"}`；无 `hk`/`mo`/`tw` 归档标签；`pickCountryAt` 对台北、高雄、香港、澳门、北京均返回 `cn`，东京返回 `jp`。
- **探索回归**：232 家；附近模式 197 家、首项 `tokyo-fr-2fe6bdb277089cfd`；1km 内 6 家；vegan 7 家；vegan+steamed 1 家；vegan+steamed/fried 2 家；预算 1 家；搜索 `Samarkand` 2 家；严格空态/随机饮食/附近→详情→返回/三语标签/坐标不持久化通过；denied/timeout/restricted 三类定位失败不阻塞且刷新不重复自动请求。
- 截图保存在 `..\rc626-release-20261229\production\screenshots\`（桌面/iPhone 地球仪与游客账户、三语深浅色探索、PWA 离线页）。

## 五、兼容性与数据边界

- 源目录 238 条记录稳定 ID 无增删；`legacyFavorites` 56 项映射零差异；受保护字段（ID、名称、地址、坐标、营业/发布/纪念状态、国家、料理地区、legacy key）零差异；`data/cities/**` 与 RC6.25 零差异；`server/**`、`supabase/**`、`functions/**`、`app/account/sync.mjs`、`app/passport/config.json` 零差异（详见 `..\rc626-release-20261229\preflight-compat.json`）。
- 国家/地区：246 现役 + 2 归档（`hk`、`mo`）；国家章：245 现役 + 2 归档历史章；L4：42（中国 17 个，新增 `cn.hong-kong`、`cn.macao`、`cn.taiwan`）；品牌 V1.0 17 文件零改；护照素材 359→360（`hk`/`mo` 从现役目录移动至 `archive/countries/`，并新增 `archive/countries/manifest.json`，其余零改）。
- 未改变：用户状态 schema v3、旧奖励/重印/盖章字段与同步契约、账户数据库 schema、邀请/权限/发信机制、印章发放规则（`localCuisineStampsEnabled` 与纪念章开关保持 `false`）；RC6.26 无数据库迁移、无 Cloudflare 环境变量变更、无真实用户数据修改。
- 本次未执行：真实 Google OAuth 重新登录、邀请注册、真实账户写入/跨设备同步/删除、真实 iPhone/Android 真机与真机 PWA 升级；这些能力依据未改动的服务端/数据库源码、本地/workerd/PostgreSQL 回归、候选与生产只读接口核验，不宣称已在生产完成真实写入或真机验证。

## 六、Android 同步交接资料

正式交接包位于 `docs/android-handoff/rc6.26/`（更新自候选交接包）：

- `README.md`：更新为**正式生产状态**（Alpha 0.1 RC6.26，构建 `51c8e9ba56d68d28f851`，生产部署 `1925cba4-f1ed-4e46-9fc2-aedc085cd1c5`，生产域 `https://culipassia.com/`），修正 `global.geographyVersion` 旧值（统一为 `b5d7287952837eab`），补充正式发布报告与 manifest/文件哈希。
- `data/`：正式构建数据与 manifest（`data/manifest.json` 哈希 `698B2615310CEB68DA0CF1D322600EB380BC3F187AB93EFAC42538720C316ADC`；地理 `b5d7287952837eab`、料理 `95d4d66bf85e87d7`、相机索引 `e35ccd0e69a74b94`、东京目录 `tokyo-2026-12-27-rc6.25`）。
- `assets/passports/stamps/archive/countries/`：`hk.webp`、`mo.webp`、`manifest.json`；`contract/`：`user-data-v0.3.schema.json`、`DATA-CONTRACT.md`、`ACCOUNT-SYNC-CONTRACT.md`、`MAP-OWNERSHIP.md`；`NOTICE-MAP-OWNERSHIP-FIX.md`、`ANDROID-DEV-TASKS.md`。
- `SHA256SUMS.txt`：已按正式交接包重新生成并校验全部 16 个文件。
- Android 侧尚未实现、未测试、未验收；不得将交接包或 Web 生产验收视为 Android 验收。Android 不得连接预览测试 API 或写入生产测试账户；生产 API 域为 `https://culipassia.com`，原生账户接口未启用。

## 七、回滚方案（保留 RC6.25 完整能力）

- **回滚目标**：RC6.25 生产部署 `f6bd7389-de0e-4697-9561-11c0e4652a75`（源码 `99f3805429b74adabf897daa533772db331ed85c`、构建 `3eac4deead7ae5df6c32`、447 文件、ZIP `..\culipassia-alpha01-rc6.25-99f3805.zip`、SHA-256 `E069891BA6284E7B2B8C6C600868F7ACE37AE54791209916A8C809750CF49B7A`）。
- Cloudflare API 本次已确认该部署仍存在且 `success`；`release/releases.json` 中 `rc6.25` 条目、`release/rc6.25-files.json` 与仓库外 ZIP 均保留未改。
- 方式一：`node scripts/deploy-cloudflare.mjs verify rc6.25` 后执行 `node scripts/deploy-cloudflare.mjs rollback rc6.25 --yes`（仍校验 ZIP/清单并从独立临时目录用 `--no-bundle` 部署同一生产包）；方式二：Cloudflare Pages 控制台将 Production 回滚到 `f6bd7389-de0e-4697-9561-11c0e4652a75`。更早 RC6.24 部署 `affed55e-ce72-4606-a4cd-74663e900598` 也仍保留。
- RC6.26 仅变更静态站点；无数据库/schema/Auth/RLS/环境变量/真实用户数据/印章规则变更。回滚只需切换静态部署，不清理、不降级用户数据；旧奖励 `country:hk`/`country:mo`、位置、重印记录在 RC6.25/RC6.26 均兼容。回滚后按既有 PWA 更新流程验证版本切换与本地数据保留。

## 八、已知遗留与后续需求

- **后续需求（不阻塞本次发布）**：网站手动深浅色模式切换已登记为后续需求，本次未实现、未加入发布包；当前仍按系统/浏览器 `prefers-color-scheme` 响应深浅色。
- 隐私政策仍为审核草案未生效；运营主体/地址、生效日期、保留期限、跨境安排待法务确认；`docs/legal/PRIVACY-POLICY-DRAFT.md` 仍为 RC6.22 文本，正式生效前需更新，本报告不宣称已生效。
- 232 家公开门店中仍有待逐项内容核验/缺可靠坐标项；价格与饮食/料理做法证据覆盖有限；Culipassia 自有评分系统未开放，“评分”排序禁用；第三方评分抓取/同步/转换已取消。
- `brand-ui` 偶发图片解码时序问题仍为已知测试稳定性事项（本次首次失败、同命令重跑通过，未改产品源码）。
- 真实 Android/iOS 真机、真机 PWA 升级、真实 Google 登录与授权测试账户写入/同步链路未在本轮执行；Android 客户端与 Web 的完整同步联调仍由 Antigravity/负责人按交接包独立推进。
- 既有 `/favicon.ico`、`/brand-preview/` 受 Access 规则与旧域仅页面路径 301 范围未改。

## 九、证据索引

- 仓库内：`docs/RC6.26-CANDIDATE-REPORT.md`（候选验收记录，保留历史状态）、`docs/MAP-OWNERSHIP.md`、`docs/android-handoff/rc6.26/`、`release/rc6.26-files.json`、`release/releases.json`、`release/rc6.25-files.json`、`CHANGELOG.md`、`docs/FEATURE-STATUS.md`、`docs/DEVELOPMENT-BACKLOG.md`、`docs/PRODUCT-ROADMAP.md`。
- 仓库外 `..\rc626-release-20261229\`：`logs\`（最终回归日志）、`preflight-compat.json`、`source-blobs.json`、`production-zip.json`、`cloudflare-before.json`、`cloudflare-after.json`、`github-pr-candidate.json`、`github-pr-merge.json`、`github-registration-pr.json`、`github-registration-merge.json`、`predeploy-verify.log`、`predeploy-dryrun.log`、`production-deploy.log`、`production-postflight.log`、`production/results.json`、`production-postflight-extra.json`、`production/screenshots\`。
- 仓库外 `..\culipassia-alpha01-rc6.26-db2f900.zip`：本次生产包；`..\culipassia-alpha01-rc6.25-99f3805.zip`：回滚基线包。
