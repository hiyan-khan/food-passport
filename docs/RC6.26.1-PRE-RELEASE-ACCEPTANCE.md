# RC6.26.1 收尾与发布前验收记录（Web First 阶段一）

日期：2026-12-31（日本时间）
阶段：**Web First 阶段一（RC6.26.1 收尾及发布前验收）**；阶段二统一账户真实联调、阶段三 Web 美食旅行明信片均未启动。
分支：`development/unified-account-api`（阶段一开始时远端 tip `3053c78fc80958b78229b1eaf8ab349683e8d756`；本阶段文档提交紧随其后，最新 tip 以 `origin/development/unified-account-api` 为准；独立开发分支，未合并 `main`、未部署生产）。
状态：**本阶段可在本地完成的收尾、回归复核、预览核对与外部修复准备已完成；正式发布仍受负责人侧 Cloudflare 配置、真机验收及发布审批门禁约束，等待负责人验收。**

---

## 一、保留的候选基线

- 候选构建：**`bde05ae90d2829349538`**（内容命名空间 `c79a119302a0`）
- 代码/构建基线提交：`9fc9e8f3a01027f3ee631a147ea70c0c9d827b1d`
- 阶段一开始时分支 tip：`3053c78fc80958b78229b1eaf8ab349683e8d756`（本阶段仅文档提交紧随其后）
- 候选 ZIP：`C:\Users\Administrator\Documents\ChatGPT\美食护照\culipassia-alpha01-rc6.26.1-unified-9fc9e8f.zip`
  - 大小：106,732,300 字节
  - SHA-256：**`9B7E2846FCCDB45C4A32E74088275B5091184FC60B79BE65713E37A5A9CB2D6A`**（本次复核未变）
  - 887 个文件；逐文件清单 `release/rc6.26.1-unified-candidate-files.json`
- 候选登记：`release/rc6.26.1-unified-candidate.json`
- 完整收尾报告：`docs/RC6.26.1-FINAL-CLOSEOUT-REPORT.md`
- 已保留：旧热修复候选 `fix/rc6.26.1-globe-ownership`（`f128216`、构建 `f9a9045153f50b16539c`、旧 ZIP 与预览记录）未被修改或覆盖。

### 构建一致性复核（HEAD `3053c78`）

- 在干净 LF 工作树对 `3053c78` 重新执行 `node scripts/build-restricted.mjs`：构建号仍为 **`bde05ae90d2829349538`**，`sourceCommit = 3053c78fc80958b78229b1eaf8ab349683e8d756`。
- 与候选清单逐文件比对：**887/887 文件存在且哈希一致，唯一差异为 `version.json` 中的 `sourceCommit` 字段**（候选 ZIP 为 `9fc9e8f`，重建为 `3053c78`；文档提交不改变构建内容哈希）。因此候选 ZIP 仍可作为本次发布登记与部署来源。

---

## 二、本轮复核结果

### 1. 本地回归（2026-12-31 复跑，HEAD `3053c78`）

| 项目 | 结果 |
| --- | --- |
| `npm.cmd test` | **363/363 通过**（`tests 363`、`pass 363`、`fail 0`） |
| `npm.cmd run test:workers` | **6 文件 / 20 项通过** |
| `npm.cmd run test:built` | 构建成功；**4/4 通过**（重建构建号仍为 `bde05ae90d2829349538`） |
| `npm.cmd run test:postgres` | **1/1 通过** |
| 既有完整回归（同一构建内容，2026-12-31 已归档） | `data:validate`、`data:build`、浏览器回归全部通过：`admin-entry-browser`；`rc6261-upgrade-ui` 6/6（Chromium+WebKit × 官方 RC6.23/RC6.25/RC6.26，旧缓存 404/420/422）；`map-ownership-ui` 5/5；`admin-ui` 17 项；`brand-ui`（5 环境 + PWA 升级/同意/缓存隔离 + 冷启动对比）；`exploration-ui` 8 组；`alpha-ui`；`stamp-drawer-ui`；`legacy-migration-ui` |
| 正式站只读 Playwright（2026-12-31 00:06 UTC 归档，33/33） | `final-prod-check.mjs` 全部通过；本次代码未变、构建内容相同，不重复改动生产 |

> 说明：上述浏览器结果为 Playwright Chromium/WebKit/Firefox 引擎或设备模拟，**不等同真实 iPhone 真机**。本轮核心 Node/Workers/built/PostgreSQL 为重新执行；其余浏览器与数据回归沿用同日同一构建内容的已归档结果。

### 2. 自动预览部署（Cloudflare Pages GitHub 集成）

- 项目：`food-passport-preview`（独立预览项目，与生产 `food-passport` 分离）；环境 `preview`；分支 `development/unified-account-api`。
- 分支推送后由 GitHub 集成自动部署：部署 ID **`3a2cb910-f724-447b-a4b6-cdd5b4c00ff1`**，创建时间 `2026-12-30T16:10:47Z`，各阶段（queued/initialize/clone_repo/build/deploy）均为 `success`。
- 提交：`3053c78fc80958b78229b1eaf8ab349683e8d756`；自动构建命令 `node scripts/build-restricted.mjs`，构建内容与候选 ZIP 一致（仅 `version.json` 的 `sourceCommit` 不同）。
- 地址：
  - 固定地址：`https://3a2cb910.food-passport-preview.pages.dev/`
  - 分支别名：`https://development-unified-account.food-passport-preview.pages.dev/`
- 访问保护：匿名访问 `/version.json`、版本化 Worker、`/api/account/status` 均为 **302 到 Cloudflare Access 登录页**，需负责人使用现有授权登录验收。
- 该部署的账户开关全部保持 `false`（`ACCOUNT_ENABLED`、`ACCOUNT_NATIVE_ENABLED`、`ACCOUNT_GOOGLE_ENABLED`、`ACCOUNT_AUTH_MAIL_HOOK_READY`），账户 API 仍关闭；本轮未启用任何账户环境。
- 说明：这是分支自动预览，不是从候选 ZIP 手动部署；生产未动。后续仅文档提交会由 GitHub 集成自动更新分支别名到同构建内容的新预览部署（构建号仍应为 `bde05ae90d2829349538`）；本文记录阶段一验收时已验证的部署 `3a2cb910-f724-447b-a4b6-cdd5b4c00ff1`。

### 3. 正式站只读复核（2026-12-31 约 01:28 JST；未修改生产）

| 只读项 | 当前结果 |
| --- | --- |
| `https://culipassia.com/version.json` | `200`，`Cache-Control: no-store`，`build = 46ed68eac36d587d7a5a`，`sourceCommit = 3fb92cd47dc2f8f55f5485658d19005f21f77f4a`（`rc6.26-admin-v2.0.7`，部署 `fed4586f-de75-4c63-a1c3-a9460223644e`） |
| `https://culipassia.com/api/account/status` | `200`，仅旧字段 `available:true, passwordEnabled:true, googleEnabled:true, emailUiEnabled:false`，无 native 字段 |
| `https://culipassia.com/offline-worker.js` | `200`，`Cache-Control: max-age=14400`，`cf-cache-status: REVALIDATED`（规则仍未生效） |
| `https://culipassia.com/offline-worker-46ed68eac36d587d7a5a.js` | `302` → Cloudflare Access 登录页（版本化 Worker 公开路径未放行） |
| `https://foodpassport.net/` | `301` → `https://culipassia.com/` |
| `https://foodpassport.net/offline-worker.js` | `200`，`Cache-Control: no-cache`，`cf-cache-status: DYNAMIC` |
| 生产页面/账户/部署 | 未修改；仍为 `rc6.26-admin-v2.0.7` |

---

## 三、发布前验收门禁

| 门禁 | 当前状态 | 说明 / 需要谁 |
| --- | --- | --- |
| A. 代码候选与产物冻结 | **通过** | build `bde05ae90d2829349538`、ZIP SHA-256 与 887 文件清单已复核 |
| B. 本地自动回归 | **通过** | 363/363、Workers 6/20、built 4/4、PostgreSQL 1/1；浏览器/数据回归见上 |
| C. 自动预览可验收 | **通过（受 Access 保护）** | 分支别名可访问；需负责人登录后验收；账户开关 false |
| D. `culipassia.com` Zone Cache Rule | **阻塞（负责人）** | 当前 Token 看不到 `culipassia.com` zone（只看到 `foodpassport.net`）；`/offline-worker.js` 仍 `max-age=14400` |
| E. `culipassia.com` Access 公开路径 | **阻塞（负责人）** | `/offline-worker-*.js` 仍 302；不修复则新版本 Worker 无法匿名加载 |
| F. 真 iPhone 验收 | **待负责人** | 预览仅验证候选功能；真实旧生产缓存跨版本升级受同源限制（见下） |
| G. 合并 `main` / 生产登记 / 部署 | **未批准，未执行** | 需负责人明确批准；部署必须从已登记 ZIP 在独立临时目录 `--no-bundle` 执行 |

---

## 四、负责人集中操作清单（仅阶段一发布前）

### D. 修复 `culipassia.com` Cache Rule（需有该 Zone 权限的账号）

本次只读 API 核对发现：当前本机 `cloudflare.env` Token 的 `/zones` 仅能看到 `foodpassport.net`，**看不到 `culipassia.com` zone**；旧 Zone 的规则保持原样（表达式仅精确匹配 `/offline-worker.js` 与 `/version.json`）。请在包含 `culipassia.com` 的 Cloudflare 账号/Zone 中操作（若当前 Token 属于不同账号或仅授权旧 Zone，请不要覆盖旧规则，改为在正确 Zone 新增规则）。

目标规则（沿用已在旧 Zone 验证过的 `set_cache_settings` 动作结构）：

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

- 表达式与动作含义：仅对 `/version.json`、`/offline-worker.js` 与 `/offline-worker-<build>.js` 关闭边缘缓存并保留源站浏览器 TTL；其他静态资源规则不变。`/offline-worker-*.js` 需要覆盖后续所有构建号。
- 若该 Zone 已有其他 Cache Rules，请**新增/合并**此规则，不要删除无关规则。
- 复核（规则生效后应立即成立）：
  - `GET https://culipassia.com/offline-worker.js` → `200`，`Cache-Control: no-cache`，`cf-cache-status: DYNAMIC`
  - `GET https://culipassia.com/version.json` → `200`，`Cache-Control: no-store`，`cf-cache-status: DYNAMIC`
  - 当前生产尚未包含版本化 Worker 文件，因此在候选部署前查询 `/offline-worker-<build>.js` 仍应确认不再 302；通过 Access 放行后应看到 Pages 的 404（文件尚未部署），而不是 Access 登录页。

### E. 放行 `culipassia.com` 的版本化 Worker 公开路径（Access）

现状：生产 `/version.json`、`/offline-worker.js` 已可匿名 200，但 `/offline-worker-46ed68eac36d587d7a5a.js` 返回 302 到 `tight-poetry-e14f.cloudflareaccess.com`。请沿用现有公开路径配置方式，仅在生产域名 `culipassia.com` 增加版本化 Worker 公开例外：

- 建议：放行 `/offline-worker-*.js`（或先精确放行即将发布的 `/offline-worker-bde05ae90d2829349538.js`；前缀方式可免去未来每次构建都改 Access）。
- 该路径仅包含公开静态 Worker 文件，不含用户数据；不要扩大改动 `/admin*`、`/api/admin/*`、`/api/internal/*`、`/api/account/*` 或其他受保护路径；不要对 `*.food-passport-preview.pages.dev` 通配应用加例外。
- 复核：匿名 `GET https://culipassia.com/offline-worker-46ed68eac36d587d7a5a.js` 不再 302 到 Access（当前生产无此文件时应为 404）；正式发布候选后应变为 200，`Cache-Control: no-cache`、`cf-cache-status: DYNAMIC`，且 `node scripts/release-version-check.mjs bde05ae90d2829349538` 对正式域名/项目别名/固定地址全部通过（需在部署后填入对应固定地址）。
- 若无法在发布前完成 Access 放行，**不要部署候选**：否则新页面的版本化 Worker 注册会被 Access 拦截，旧缓存修复无法生效。

### F. 负责人真机验收（预览）

1. 使用已有 Access 授权打开 `https://development-unified-account.food-passport-preview.pages.dev/`（若自动预览因后续文档提交更新，确认浏览到的构建号为 `bde05ae90d2829349538`；可在登录后查看 `/version.json`）。
2. 在真实 iPhone Safari 检查：页面正常加载、中国/港澳台归属与高亮一致、中国地方料理层级、三语、暗/亮、游客护照预览、无横向溢出；可另测无痕模式与主屏幕 PWA。
3. **同源旧缓存限制说明**：预览域名与生产 `culipassia.com` 不同源，无法在预览域名上继承生产旧 RC6.26 Service Worker/Cache Storage。真实旧缓存升级的自动化证据为 `tests/rc6261-upgrade-ui.mjs` 6/6（使用官方 RC6.23/RC6.25/RC6.26 真实包字节与候选包同源切换）；真实 iPhone 上“已打开过正式站旧版后升级”的最终确认需在负责人批准的正式发布窗口或同源受控测试环境完成，并保留回滚基线（当前正式站 `rc6.26-admin-v2.0.7` / build `46ed68eac36d587d7a5a` / 部署 `fed4586f-de75-4c63-a1c3-a9460223644e`）。本轮不宣称真实 iPhone 已通过。
4. 验收同时确认预览的四个 `ACCOUNT_*` 开关仍为 `false`、`/api/account/status` 因 Access 保护返回 302；阶段二账户联调尚未开始。

### G. 发布审批（本轮不执行）

- 本轮不合并 `main`、不写入 `release/releases.json` 生产状态、不部署生产。
- 负责人完成 D/E 并批准发布后，才将候选登记为生产发布、按 `docs/CLOUDFLARE-DEPLOYMENT.md` 通过 `scripts/deploy-cloudflare.mjs` 从校验 ZIP 独立临时目录 `--no-bundle` 部署，并记录新 build/deployment 与回滚基线。

---

## 五、本阶段结论与边界

- 阶段一已完成代码/产物保留、构建一致性复核、核心回归复跑、自动预览部署核对、正式站只读状态核对及 Cloudflare 修复准备；**外部 D/E/F/G 仍待负责人执行/批准**，正式发布前验收尚不能标记全部通过。
- 未启动阶段二（统一账户真实联调、切换账户开关、开放 Access `/api/account/*`），未启动阶段三（美食旅行明信片），未修改 Android 仓库，未修改管理后台与品牌资产，未触碰生产部署/数据库/真实用户数据。
- 等待负责人完成阶段一外部事项并验收；收到阶段二授权后再继续。
