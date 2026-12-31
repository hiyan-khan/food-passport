# RC6.26.1 正式发布阻断与回滚记录

日期：2026-12-31（日本时间）
状态：**本记录保留为首次发布阻断与回滚的历史事故记录。后续负责人补齐两域 Access 后，已通过全量门禁并使用同一登记 ZIP 正式发布成功（最终部署 `adf1d052-4dd9-4b76-9cd4-382df23af78a`），完整结果见 [RC6.26.1 正式发布报告](./RC6.26.1-RELEASE-REPORT.md)。**

负责人已确认最新候选的账户 Logo 整改通过并批准发布。开发方按已登记候选执行了生产部署预检与发布；上线后立即发现 Cloudflare Access 阻断新版本化静态资源，导致正式站脚本/CSS/数据无法加载，已按批准指令回滚到 `rc6.26-admin-v2.0.7` 内容。

## 一、已执行动作

- 候选构建：`ad515367bb90950d150b`（命名空间 `a10691221ea0`，891 文件，113,367,648 字节）
- 构建源提交：`d5f6fa7a3c90466fa568c1d92875b1dee1a96afe`
- 候选 ZIP：`../culipassia-alpha01-rc6.26.1-unified-d5f6fa7.zip`，SHA-256 `85FF1404AAF5B608EDFC93C1AE6CBDEED373C42A7AE72855314BB49CA9D89618`
- GitHub PR：
  - PR #28 合并候选分支到 `main`：合并提交 `b65ca4d3b37f977c7f80b84e716adfea83c8ac0a`，CI/Cloudflare Pages 检查成功
  - PR #29 登记生产包：合并提交 `0930e89f6ddd823b5d558328600f8254f86e0e00`；登记清单 `release/rc6.26.1-unified-files.json` 与 `release/releases.json` 条目 `rc6.26.1-unified`
- 部署前校验：`deploy-cloudflare.mjs verify rc6.26.1-unified` 与 `verify rc6.26-admin-v2.0.7` 均通过；ZIP SHA-256、891 文件、源码 blob 与禁止路径检查通过。
- 生产部署尝试：`node scripts/deploy-cloudflare.mjs deploy rc6.26.1-unified --yes` 得到 Deployment **`09c5c583-bb73-4db6-9497-b0ccc50c1fc5`**（固定 URL `https://09c5c583.food-passport-dyk.pages.dev/`）；部署脚本的基础匿名检查通过。
- 立即执行回滚：`node scripts/deploy-cloudflare.mjs rollback rc6.26-admin-v2.0.7 --yes`，得到 Deployment **`18092c1c-044d-473e-b2ec-e1b3b2c4beef`**（固定 URL `https://18092c1c.food-passport-dyk.pages.dev/`）。Cloudflare API 确认其为当前 canonical production deployment，别名 `https://culipassia.com`、`https://foodpassport.net`；原部署 `fed4586f-de75-4c63-a1c3-a9460223644e` 仍保留且 `success`。

## 二、阻断问题（已复现）

部署后 `https://culipassia.com/` 返回的 RC6.26.1 HTML 正常，引用内容寻址静态路径 `./app-a10691221ea0/...`、`./assets-a10691221ea0/...`、`./data-a10691221ea0/...`、`./manifest-a10691221ea0.webmanifest`。但 Cloudflare Access 只放行旧 canonical 路径，所有新版本化静态路径被拦截为 302 登录页：

```text
GET https://culipassia.com/version.json
200  build = ad515367bb90950d150b, sourceCommit = d5f6fa7...
GET https://culipassia.com/offline-worker-ad515367bb90950d150b.js
200  application/javascript  Cache-Control: no-cache  cf-cache-status: DYNAMIC
     SHA-256 = CAF48F7C7E3CB3B5243E309D1C020579EE3CB3F4B54DD12C2C763646B7346974（真实 JS，与根 offline-worker.js 一致）
GET https://culipassia.com/app-a10691221ea0/theme-boot.js
302  Location: Cloudflare Access 登录页
GET https://culipassia.com/assets-a10691221ea0/brand/v1.0/01_Standard_Logo/culipassia_icon_transparent.svg
302  Location: Cloudflare Access 登录页
GET https://culipassia.com/data-a10691221ea0/manifest.json
302  Location: Cloudflare Access 登录页
GET https://culipassia.com/manifest-a10691221ea0.webmanifest
302  Location: Cloudflare Access 登录页
```

对照旧 canonical 路径 `https://culipassia.com/app/theme-boot.js`、`/assets/brand/v1.0/...`、`/manifest.webmanifest` 在回滚前后均为 200。桌面 Chromium 访问正式站等待 `appReady` 45 秒超时；发布后自动验收脚本 `rc6261-postflight.mjs` 18 项中 15 项通过、3 项失败（新静态资源哈希因 302 失败、浏览器应用加载超时、旧域版本化 Worker 为 302）。

另外，旧域 `https://foodpassport.net/version.json` 与 `/offline-worker.js` 已指向 RC6.26.1，但旧域 `/offline-worker-ad515367bb90950d150b.js` 返回 **302 Access 登录页**（143 字节 HTML），说明版本化 Worker 的公开路径也未在旧域放行。

发布前后 Cloudflare 项目配置（Production/Preview 环境变量键名/类型/存在性、域名、生产分支）逐项比较一致；未修改任何环境变量、密码、Access 规则、DNS、数据库、Auth 或用户数据。发布尝试版的 `/api/account/status` 保留旧字段并显示 `nativeBearerEnabled:false`、`nativeGoogleIdTokenEnabled:false`，原生入口 503 fail-closed，未启用统一账户真实联调。

## 三、回滚后生产核验

- `https://culipassia.com/version.json`：`build = 46ed68eac36d587d7a5a`、`sourceCommit = 3fb92cd47dc2f8f55f5485658d19005f21f77f4a`（`rc6.26-admin-v2.0.7`），`no-store` / `DYNAMIC`。
- `https://culipassia.com/api/account/status`：`200`，仅旧字段，无 `nativeBearerEnabled` / `nativeGoogleIdTokenEnabled`。
- `https://culipassia.com/app/theme-boot.js`、`/assets/brand/v1.0/...`、`/manifest.webmanifest`：`200`。
- 桌面 Chromium 回滚后冒烟：应用 `appReady=true`，build meta 为 `46ed68eac36d587d7a5a`，无 pageerror，无横向溢出。
- 回滚部署 `18092c1c-044d-473e-b2ec-e1b3b2c4beef` 为 `success`；原 `fed4586f-de75-4c63-a1c3-a9460223644e` 与旧候选部署仍保留。

## 四、重试发布前需负责人完成的外部配置

当前 `C:\Users\Administrator\.food-passport\cloudflare.env` 的 Token 对 `access/apps` 返回空列表，`/zones` 仅能看到 `foodpassport.net`，`access/organizations` 返回 403，无法读取或修改 `culipassia.com` 的 Access 应用。需负责人在同时覆盖 `culipassia.com` 与 `foodpassport.net` 的 Cloudflare Access 应用中，为公开静态资源增加精确/受限的公开路径例外（保留 `/admin*`、`/api/admin/*`、`/api/internal/*`、`/api/account/*` 等受保护路径不变）：

- 新版本化应用/静态/数据与清单路径，例如：
  - `/app-a10691221ea0/*`（或约束为仅公开静态前缀 `/app-*/*` 并验证不覆盖受保护前缀）
  - `/assets-a10691221ea0/*`
  - `/data-a10691221ea0/*`
  - `/manifest-a10691221ea0.webmanifest`
- 两域均保持版本化 Worker 公开：`/offline-worker-*.js`（至少 `/offline-worker-ad515367bb90950d150b.js`），确保旧域不再 302。
- 不将 `/api/account/*`、`/admin*`、`/api/admin/*`、`/api/internal/*`、`/api/diagnostic/*` 或其他受保护路径加入公开例外；不要修改管理员密码、隐藏后台入口或环境变量。

完成后可用只读 `curl`/`fetch` 验证 `https://culipassia.com/app-a10691221ea0/theme-boot.js`、`https://culipassia.com/assets-a10691221ea0/brand/v1.0/01_Standard_Logo/culipassia_icon_transparent.svg`、`https://foodpassport.net/offline-worker-ad515367bb90950d150b.js` 均为 200 且不再跳转 Access，再通知开发方用同一已登记 ZIP（SHA-256 `85FF1404AAF5B608EDFC93C1AE6CBDEED373C42A7AE72855314BB49CA9D89618`）重新部署；**不得重新生成未登记构建**。

## 五、负责人修复两域 Access 后的第二轮全量核查（2026-12-31，仍未部署）

负责人通知已完成两个正式域名的版本化静态资源 Access 配置后，使用全量公开资源脚本遍历候选包 891 个文件中的 **882 个公开路径**（排除 `admin/**`、`_worker.js`、`_headers`、`.nojekyll`），在两个域名共探测 **1774 次**：

- `https://culipassia.com`：**仅根 `/favicon.ico` 仍为既有 Access 302**（历史已知例外，页面使用版本化品牌图标，离线 Worker 容错），其余 881 个公开路径（含 `/app-a10691221ea0/*`、`/assets-a10691221ea0/*`、`/data-a10691221ea0/*`、`/manifest-a10691221ea0.webmanifest`、`/offline-worker-ad515367bb90950d150b.js`）均已不再返回 Access 登录跳转。
- `https://foodpassport.net`：**仍有 437 个版本化公开路径（另加既有 `/favicon.ico`）返回 302 Access 登录页**，包括：
  - `/app-a10691221ea0/*`（含旧域游客迁移页依赖的 `/app-a10691221ea0/legacy-migration.mjs`）
  - `/assets-a10691221ea0/*`
  - `/data-a10691221ea0/*`
  - `/manifest-a10691221ea0.webmanifest`
  - `/offline-worker-ad515367bb90950d150b.js`
- 旧域 `https://foodpassport.net/legacy-migration` 当前仍返回旧版 HTML（引用 `/app/legacy-migration.mjs`）；候选包中的 `legacy-migration.html` 引用 `/app-a10691221ea0/legacy-migration.mjs`，若在旧域未放行版本化路径时部署，会直接打断旧域游客数据导出页与旧域 PWA 升级，因此本轮**停止在部署前，未再次上传候选包，生产保持回滚后的 `rc6.26-admin-v2.0.7` 内容**。
- 全量日志：`rc6261-release-20261231/access-audit-before-deploy.log`。

已新增长期发布门禁：`scripts/release-access-audit.mjs`、`scripts/deploy-cloudflare.mjs access-audit <release-id>`，并让 `deploy` / dry-run 在上传前自动遍历清单全部公开资源、对两域名执行 Access 检查；失败即阻断部署。详细说明见 `docs/CLOUDFLARE-DEPLOYMENT.md`。

**仍需负责人补齐 `foodpassport.net` 的以下 Access 公开路径（与 `culipassia.com` 相同规则）**：`/app-a10691221ea0/*`、`/assets-a10691221ea0/*`、`/data-a10691221ea0/*`、`/manifest-a10691221ea0.webmanifest`、`/offline-worker-*.js`（含 `/offline-worker-ad515367bb90950d150b.js`）。修复后先运行 `node scripts/deploy-cloudflare.mjs access-audit rc6.26.1-unified`，两域均无阻断后再用同一 ZIP/SHA-256 部署。

## 六、证据文件

- `C:\Users\Administrator\Documents\ChatGPT\美食护照\rc6261-release-20261231\cloudflare-before.json`
- `C:\Users\Administrator\Documents\ChatGPT\美食护照\rc6261-release-20261231\cloudflare-after.json`
- `C:\Users\Administrator\Documents\ChatGPT\美食护照\rc6261-release-20261231\cloudflare-rollback.json`
- `C:\Users\Administrator\Documents\ChatGPT\美食护照\rc6261-release-20261231\production-deploy.log`
- `C:\Users\Administrator\Documents\ChatGPT\美食护照\rc6261-release-20261231\production-rollback.log`
- `C:\Users\Administrator\Documents\ChatGPT\美食护照\rc6261-release-20261231\postflight.log`
- `C:\Users\Administrator\Documents\ChatGPT\美食护照\rc6261-release-20261231\postflight-summary.json`

未执行：RC6.26.1 生产冻结/发布记录完成、真实 iPhone 验收、统一账户真实联调、美食旅行明信片 V1.0 开发（发布门禁未通过，待 RC6.26.1 正式发布完成后再启动独立分支）。
