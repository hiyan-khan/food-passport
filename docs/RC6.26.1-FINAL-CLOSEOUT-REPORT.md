# Culipassia 当前版本最终收尾与冻结交付报告（RC6.26.1 合并候选）

日期：2026-12-31（日本时间）  
分支：`development/unified-account-api`（代码/构建基线 `9fc9e8f3a01027f3ee631a147ea70c0c9d827b1d`；本报告与候选登记随后的文档提交推送，分支 tip 以 `origin/development/unified-account-api` 为准；独立开发分支，**未合并 `main`、未部署预览或生产**）  
候选构建：**`bde05ae90d2829349538`**（sourceCommit `9fc9e8f3a01027f3ee631a147ea70c0c9d827b1d`）  
状态：**最终收尾与候选验证完成，已进入冻结状态**；等待负责人完成外部配置/审批、真机验收与下一版本指令。本轮未开发美食旅行明信片功能。

> **后续状态更新（2026-12-31，Web First 阶段一）**：负责人已解除阶段性冻结并仅启动阶段一（RC6.26.1 收尾及发布前验收）。本报告作为历史收尾基线保留；分支推送后 GitHub 集成已自动创建受 Access 保护的预览部署（`food-passport-preview` / `3a2cb910-f724-447b-a4b6-cdd5b4c00ff1`，分支别名 `https://development-unified-account.food-passport-preview.pages.dev/`），并非从候选 ZIP 手动部署，生产未动。最新阶段一复核、Cloudflare 修复准备与负责人门禁见 [RC6.26.1-PRE-RELEASE-ACCEPTANCE.md](./RC6.26.1-PRE-RELEASE-ACCEPTANCE.md)；阶段二/三未启动。
>
> **真机验收及账户图标整改补充（2026-12-31 晚）**：负责人真机验收后进行了全局菜单对齐 Android、外观主题整改及离线 Worker 主题脚本预缓存修复，随后完成账户界面旧 FP 占位图标替换为 Culipassia V1.0 官方独立图形 Logo。**本报告以下内容保留为 `9fc9e8f` / build `bde05ae90d2829349538` 的历史交付记录，已被新候选取代，不得用于当前发布。** 当前候选为源提交 `d5f6fa7a3c90466fa568c1d92875b1dee1a96afe`、build `ad515367bb90950d150b`、891 文件 / 113,367,648 字节、ZIP `culipassia-alpha01-rc6.26.1-unified-d5f6fa7.zip`（106,742,241 字节，SHA-256 `85FF1404AAF5B608EDFC93C1AE6CBDEED373C42A7AE72855314BB49CA9D89618`）；自动预览部署 `c70d9620-847f-4617-9e27-27c24d1ddf06`（提交 `d5f6fa7`，分支别名不变，受 Access 保护）。完整整改说明、回归结果、新候选登记与剩余门禁见 [RC6.26.1-PRE-RELEASE-ACCEPTANCE.md](./RC6.26.1-PRE-RELEASE-ACCEPTANCE.md) 和 `release/rc6.26.1-unified-candidate.json`；生产仍未部署。

---

## 一、已完成事项

### 1. 远程基线与分支整合（与 Codex 错开，不覆盖对方成果）

- 只读核对并合并 `origin/main` 最新管理员后台发布线：`e0a19c9`（合并 `11f2107`，含 Admin V2.0.5/V2.0.6 生产记录）、`2cdf577`（合并 `bed79ed`，含 Admin V2.0.7 隐藏入口），以及 `9fc9e8f`（合并 `b0a9e9e`，记录 Admin V2.0.7 生产部署）。当前本地分支相对 `origin/main` 仅领先自身整合/文档提交，未推送 `main`、未改动 Codex 分支。
- 合并前核对正式站：`https://culipassia.com` 为 `rc6.26-admin-v2.0.7`，`version.json` 与 `index.html` 的 build 均为 **`46ed68eac36d587d7a5a`**，sourceCommit `3fb92cd47dc2f8f55f5485658d19005f21f77f4a`，部署 `fed4586f-de75-4c63-a1c3-a9460223644e`；`foodpassport.net` 根路径 301 跳转至 `culipassia.com`。
- 保留完整历史候选：`fix/rc6.26.1-globe-ownership` 的 `f128216` 及旧 RC6.26.1 热修复候选报告/预览记录未被覆盖；其旧候选 ZIP 为历史参考，不是本次合并候选。

### 2. 代码与 PWA 收尾修复

- `6522bf1`：稳定旧缓存升级后的自动 Service Worker 激活流程（`app/pwa-update.mjs` 300ms 错峰规避 Chromium `skipWaiting()` 与并发 registration/update 竞争；`scripts/offline-worker.js` 的 `confirmActivation` 激活稳定性修复）。
- `d1a27b3`：修复 `tests/map-ownership-ui.mjs` 标签绘制竞态（等待 `.globe-label.is-visible[data-node-id="cn"]` 实际完成绘制再断言），连续 3 次回归通过。
- 合并后最终构建 `bde05ae90d2829349538`（内容命名空间 `c79a119302a0`，887 个文件，解压 113,329,695 字节）：
  - `manifestVersion`：`2026-12-28-alpha-0.1-rc6.26-preview`
  - 版本化资源：`app-c79a119302a0/`、`data-c79a119302a0/`、`assets-c79a119302a0/`、`manifest-c79a119302a0.webmanifest`、`offline-worker-bde05ae90d2829349538.js`
  - 版本化地理数据：canonical `b5d7287952837eab`；versioned `cd60c503f921d56c`（246 现役 + 2 归档；42 个 L4 节点，其中中国 17 个）
  - 数据校验：238 unique stable IDs / 238 records；数据构建：232 可搜索门店 + 1 条纪念条目（`tokyo-2026-12-27-rc6.25`）
  - 版本化 Worker 与根 `offline-worker.js` 字节一致；`offline-worker.js` SHA-256 `07C39F26F585B96B99669AF287E6CA51775F9080C8BEB8FD691505300E3C7078`；`_worker.js` SHA-256 `2455C4A0349A81E5A63BEC923DE8C778946062074F9339FE94C954113343F611`
  - 统一账户 API 契约与安全实现保持既有通过状态：原生 Google ID Token/Refresh Token、Bearer 严格互斥、原生预认证、Snapshot v3 乐观锁与冲突合并、邀请守卫、测试 host 白名单、真实 PostgreSQL 并发。
  - 管理员后台功能完整保留，新增的十连点隐藏管理入口仅在现有密码会话下打开 `/admin/`，不会让管理员资源进入离线缓存（`tests/admin-entry-browser.mjs` 已断言 Worker 含入口模块且排除 `admin/` 路由）。

### 3. 隔离验证与回归（不与生产/真实账户联调混淆）

- Node.js 全量回归、Workers/workerd 真实运行时、构建产物冒烟、隔离 PostgreSQL、数据校验与构建全部通过。
- 最终构建 `dist/` 上的 Playwright 浏览器回归全部通过（Chromium/WebKit/Firefox/Edge 引擎与设备模拟，**不等同真实 iPhone 真机**）。
- 正式站 `https://culipassia.com` 只读全功能检查 33/33 通过（未登录、不改写任何生产数据）。

### 4. 文档与候选登记

- 更新：`docs/ACCOUNT-API-STAGING-ENABLEMENT-PLAN.md`、`docs/UNIFIED-ACCOUNT-API-REPORT.md`、`docs/ACCOUNT-API-ANDROID-ALIGNMENT.md`、`docs/UNIFIED-ACCOUNT-API.md`、`docs/CLOUDFLARE-CACHE-RULE.md`。
- 新增本报告 `docs/RC6.26.1-FINAL-CLOSEOUT-REPORT.md`。
- 新增候选登记：`release/rc6.26.1-unified-candidate.json`（状态 `candidate-verified-not-deployed`，不写入 `release/releases.json` 生产记录）；逐文件 SHA-256 清单：`release/rc6.26.1-unified-candidate-files.json`；候选 ZIP 位于仓库上级目录。
- 未修改 `release/releases.json` 的生产状态（仅随 `origin/main` 合并带入既有管理员发布记录）；未修改 `server/account*.mjs` 契约、`supabase/**`、`schema/**`、`data/**`、`assets/**` 或 Android 仓库文件。

### 5. Web ↔ Android 同步核对（只读）

- Android 仓库 `D:\projects\culipassia-android` 当前工作树干净，分支 `feature/phase-1.3-full-web-parity`，HEAD `4961f51`（`docs(reports): archive Phase 1.3 final closeout and freeze verification report`）；前序 `03efa1c` 新增端到端 UID/打卡/收藏/护照/印章/重印/三向冲突同步一致性测试，`e7ce5bd` 归档阶段验收报告；`main` 仍冻结于 `509e996`、未合并未发布。本轮未修改 Android 文件，未在 Android 工作树执行并行干扰操作。
- Android 归档的 `docs/reports/PHASE-1.3-FINAL-CLOSEOUT-REPORT.md` 记录（由 Android 侧执行，本轮只读摘录、未重跑）：JVM 单元测试 34/34、模拟器 `Medium_Phone_API_37.0` Instrumentation 9/9（含三语 × 明暗 × 14 页面 84 张截图审计）、小米 17 Pro 真机冷启动/视觉/性能实测（地球仪 1330 帧 0 掉帧、UI P99 7ms、PSS 约 214.6 MB）；该报告另记录 HyperOS 对真机 test APK 安装保护仍使部分测试受限且未关闭系统保护。Android 仓库的 `docs/RC6.26-ANDROID-SYNC-REPORT.md` 中真实账户联网同步结果仍待真实联调补全。
- Web ↔ Android 契约核对结论：两侧 UID 均来自 Supabase 同一 `auth.users.id` / `fp_account_read` 永久 10 位 UID；Snapshot v3、tombstones、跨册重印、仅本机 `photoData`、Token 单飞刷新、Debug 默认拒绝账户网络且仅允许 `https://development-unified-account.food-passport-preview.pages.dev`、Release 固定 `https://culipassia.com` 的规范一致；本轮 Web 候选未改契约字段。真实 Google 登录、打卡/收藏/护照/印章双向同步仍被隔离后端未启用阻塞（见第五节），不能宣称真实双端联调通过。

---

## 二、测试结果（最终候选 build `bde05ae90d2829349538`）

| 项目 | 命令 / 方式 | 结果 |
| --- | --- | --- |
| Node.js 全量回归 | `npm.cmd test` | **363/363 通过** |
| 数据校验 | `npm.cmd run data:validate` | 通过：238 unique stable IDs / 238 records；246 active + 2 archived；42 local cuisine nodes |
| 数据构建 | `npm.cmd run data:build` | 通过：232 可搜索门店，1 条纪念条目 |
| workerd 真实运行时 | `npm.cmd run test:workers` | **6 文件 / 20 项通过** |
| 构建产物冒烟（workerd） | `npm.cmd run test:built` | **4/4 通过**（重建后 build 仍为 `bde05ae90d2829349538`） |
| 隔离 PostgreSQL | `npm.cmd run test:postgres` | **1/1 通过** |
| 管理员隐藏入口浏览器测试 | `node tests/admin-entry-browser.mjs` | 桌面点击、移动触控、Worker 含入口模块且排除 `admin/` 路由全部通过 |
| 旧缓存升级 PWA UI | `node tests/rc6261-upgrade-ui.mjs` | **6/6 通过**（Chromium + WebKit × RC6.23/RC6.25/RC6.26，404/420/422 个旧缓存；自动版本化 Worker 修复、缓存隔离、数据保留、港澳台归属与 L4 详情） |
| 地图归属 UI | `node tests/map-ownership-ui.mjs` | **5/5 通过**（桌面/移动 × dark/light + 未来中国 L4） |
| 管理后台浏览器回归 | `node tests/admin-ui/run.mjs` | **17 项通过**（鉴权、审核、目录、审计、解析、批量添加、重复邀请、CSV 导入导出、重发、队列与移动端布局） |
| 品牌与 PWA | `node tests/brand-ui.mjs` | 5 种环境通过；旧缓存自动修复；等待 Worker/后台发现/三语控件/账户弹窗守卫/单标签同意/缓存隔离/controller 已新时重载提示/数据保留通过；冷启动 5 轮对比正常 |
| 探索 UI | `node tests/exploration-ui.mjs` | **8 组通过**（desktop/android/firefox/webkit/iphone + denied/timeout/restricted 定位权限） |
| 游客与账户提示 | `node tests/alpha-ui.mjs` | 通过（游客浏览、站内提示、护照/印章预览、三语、邀请提示、审核重试与草稿、390px 布局） |
| 移动护照与印章 | `node tests/stamp-drawer-ui.mjs` | 通过（已登录抽屉、全局印章、跨护照放置、重印与账户同步） |
| 旧域迁移 | `node tests/legacy-migration-ui.mjs` | 通过（旧域 IndexedDB 导出、旧收藏映射、源保留、新域游客导入与登录合并） |
| 正式站只读 Playwright 检查 | `final-prod-check.mjs`（只读，匿名） | **33/33 通过**：`version.json`/meta 为 `46ed68...`、`no-store`；`/api/account/status` 旧字段无 native；桌面/移动（Pixel 7 模拟）加载；地球仪 亚洲→东亚→中国 L3/L4（`selectedOwners = [46,196,197,198]`；HKG/MAC/TWN/北京→`cn`，东京→`jp`；地方面板列出以 `cn.` 开头的快捷项且 `hk/mo/tw` 标签数为 0）；餐厅目录 232 条；目录搜索/预算筛选/重置交互无报错；随机打开详情；游客收藏打开站内登录提示（含 Google 登录与邮箱恢复按钮）；游客护照预览（7 枚样式印章、6 封面）；三语菜单真实切换（zh-CN/en-US/ja-JP 排序与导航文案）；移动日文与深浅色；移动端无横向溢出；桌面与移动 Service Worker 注册并创建当前构建缓存命名空间；无未捕获脚本错误、无失败请求（排除分析域名与被关闭预览时主动取消的图片请求）。 |
| 正式站 HTTP 头与入口 | 只读 `fetch`（原始记录见日志） | `culipassia.com/version.json` `no-store`；`culipassia.com/offline-worker.js` `Cache-Control: max-age=14400`、`cf-cache-status: REVALIDATED`；匿名 `culipassia.com/offline-worker-46ed68eac36d587d7a5a.js` 返回 **302 到 Cloudflare Access 登录页**；`foodpassport.net/` 301 → `culipassia.com/`；`foodpassport.net/offline-worker.js` 为 `no-cache`、`DYNAMIC`。 |
| 依赖检查 | `package.json` / 锁文件 | 未新增或移除依赖 |
| 真实 Google / Supabase / Resend / 真 iPhone / Android 联网联调 | — | **未执行**（见第五节阻塞项） |

浏览器截图证据（本轮临时目录，未提交）：`final2-brand-screens` 15 张、`final2-exploration-screens` 35 张、`final2-admin-screens` 1 张、正式站桌面/移动/暗亮/三语/护照预览截图 `prod-final-check/`（`desktop-china-local.png`、`desktop-passport-preview.png`、`desktop-en-US.png`、`desktop-ja-JP.png`、`desktop-world.png`、`mobile-ja-light.png`、`mobile-ja-dark.png`、`mobile-restaurants-ja.png`）。先前 RC6.26.1 升级截图归档 `docs/previews/rc6.26.1/` 保留不变。

---

## 三、提交 SHA 与候选版本

| 项目 | 值 |
| --- | --- |
| 当前分支 | `development/unified-account-api` |
| 代码/构建基线提交 | `9fc9e8f3a01027f3ee631a147ea70c0c9d827b1d`（合并 Admin V2.0.7 生产记录；文档/候选登记提交紧随其后） |
| 合并提交链 | `e0a19c9e4728af9f5d19c5a2d47583d3a834dbc2` → `2cdf577da1b6f178226f0ed58f538a7e488bdbd0` → `9fc9e8f3a01027f3ee631a147ea70c0c9d827b1d` |
| 关键修复提交 | `6522bf1fbc5f333a44cdcff05edeb63df6eda6ce`、`d1a27b3c80f06a7e710bf4545705a71e827e1d77` |
| 并入的 `origin/main` 基线 | `b0a9e9efe19c1641d4fe76b7664cdb8cfc10a380`（含 `11f2107`、`bed79ed`、`3fb92cd`） |
| 候选构建号 | **`bde05ae90d2829349538`** |
| 候选文件数与解压大小 | 887 个文件；113,329,695 字节 |
| 候选 ZIP | `C:\Users\Administrator\Documents\ChatGPT\美食护照\culipassia-alpha01-rc6.26.1-unified-9fc9e8f.zip` |
| ZIP 大小与 SHA-256 | 106,732,300 字节；**`9B7E2846FCCDB45C4A32E74088275B5091184FC60B79BE65713E37A5A9CB2D6A`** |
| ZIP 独立校验 | 已解压至独立临时目录：887/887 文件存在，逐文件 SHA-256 与 `release/rc6.26.1-unified-candidate-files.json` 全部一致，无 `functions/`、无 `wrangler.*` |
| 候选记录 / 清单 | `release/rc6.26.1-unified-candidate.json` / `release/rc6.26.1-unified-candidate-files.json` |
| 历史旧候选（保留） | `fix/rc6.26.1-globe-ownership` 候选 `f9a9045153f50b16539c`；ZIP SHA-256 `6B56C9350A53C0B44523246BEF99DEE53DB34A8E15E4693F0411246B78013A6D`；旧预览 `bca12071-7735-4608-af9b-035acb302baa`（不代表本次合并候选） |

候选 ZIP **未登记为生产版本、未部署到任何预览或生产环境**。正式发布仍需负责人明确批准，并从已登记 ZIP 按 `docs/CLOUDFLARE-DEPLOYMENT.md` 使用 `scripts/deploy-cloudflare.mjs` 在独立临时目录 `--no-bundle` 部署。

---

## 四、当前生产与回滚基线（只读核对）

- 正式域名：`https://culipassia.com`（`foodpassport.net` 仅 301 跳转）
- 正式版本：`rc6.26-admin-v2.0.7`（Admin V2.0.7，Web `RC6.26`）
- Build：`46ed68eac36d587d7a5a`；sourceCommit：`3fb92cd47dc2f8f55f5485658d19005f21f77f4a`
- 部署 ID：`fed4586f-de75-4c63-a1c3-a9460223644e`
- 生产登记 ZIP：`../culipassia-admin-v2.0.7-3fb92cd.zip`；SHA-256 `8B78E02D653CC0FCB5967483096F980B0170613393367E40FB56662E4215529B`
- 前一正式部署：`rc6.26-admin-v2.0.6`，build `6ab0852150fefd204489`，部署 `20a88c3e-961a-4a5a-9630-ea17e1e4f72d`
- 正式账户接口 `/api/account/status`：仍返回旧字段 `{"available":true,"captchaRequired":false,"captchaSiteKey":"","passwordEnabled":true,"googleEnabled":true,"emailUiEnabled":false}`，无 `nativeBearerEnabled`/`nativeGoogleIdTokenEnabled`，说明统一账户 API 尚未进入生产。
- 本轮未触碰上述生产部署、环境变量、数据库、Supabase、Google Cloud、Resend 或 Cloudflare 配置。

---

## 五、剩余阻塞与负责人集中操作清单

### A. 统一账户隔离 Stage 启用（需负责人授权与安全录入）

均仅限 `food-passport-dev` / `cvamoknezejnuqloxpat` 与 `food-passport-preview` 的 Preview 环境；不得改生产，四个 `ACCOUNT_*` 开关在获批前保持 `false`：

1. 旧 dev Supabase：启用 Google Provider（仅填 Staging Web Client ID/Secret，核对 Authorized redirect URI 为 `https://cvamoknezejnuqloxpat.supabase.co/auth/v1/callback`，Skip nonce checks 保持 OFF，Site URL 与 Redirect URLs 仅精确预览域名/回调）；启用三个 Auth Hooks（Send Email = `fp_account_deny_direct_auth_email`、Before User Created = `fp_account_allow_invited_user`、Custom Access Token = `fp_account_require_invited_token`）。
2. 由负责人提供 2 个可控测试邮箱（1 受邀、1 未受邀），仅插入旧 dev `fp_account.invited_emails`；不写入仓库/聊天/报告。
3. 补齐 `food-passport-preview` Preview 缺失变量：`ACCOUNT_RATE_SECRET`（Secret）、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SERVICE_ROLE_KEY`（Secret）、`ACCOUNT_INVITE_DB_ENABLED=true`、`ACCOUNT_EMAIL_UI_ENABLED=false`、`ACCOUNT_PASSWORD_ENABLED=false`；保持已有测试变量（`ACCOUNT_TEST_MODE=true`、旧 dev URL、`ACCOUNT_TEST_ALLOWED_HOSTS=development-unified-account.food-passport-preview.pages.dev`、`ACCOUNT_EMAIL_DELIVERY=resend-api`、`ACCOUNT_EMAIL_FROM_DOMAIN=staging.culipassia.com`、`RESEND_API_KEY`、Google `aud`/`azp`）。
4. 获批启用窗口内将 `ACCOUNT_ENABLED`、`ACCOUNT_NATIVE_ENABLED`、`ACCOUNT_GOOGLE_ENABLED`、`ACCOUNT_AUTH_MAIL_HOOK_READY` 切为 `true` 并重试部署（当前仍全部 `false`）。
5. Cloudflare Access：仅对精确主机 `development-unified-account.food-passport-preview.pages.dev` 增加 `/api/account/*` 公共路径例外（当前访问 `/api/account/status` 仍 302 登录页）；`/`、`/admin`、`/api/admin/*`、`/api/internal/*` 与其他预览主机保持受保护。
6. 负责人本机 `%USERPROFILE%\.gradle\gradle.properties` 配置联调用 `culipassia.googleServerClientId=<STAGING_WEB_CLIENT_ID>` 与 `culipassia.apiBaseUrl=https://development-unified-account.food-passport-preview.pages.dev`（当前尚未配置，不得提交到仓库）；Android Debug 包重新构建后仅在隔离预览验证。
7. 真实联调（另行批准）：使用测试邮箱完成 Google 登录、Refresh 轮换、Resend 发信、Web/Android 同 UID 与打卡/收藏/护照/印章/重印/冲突同步；不得用正式用户数据做破坏性测试。通过后再另行批准生产发布。

### B. 正式站 Cloudflare 配置（需 Zone/Access 权限；当前授权 Token 无 Zone 修改权限）

1. 修复 `culipassia.com` Zone Cache Rule：恢复并扩展为 `/version.json` 与 `/offline-worker-*`（至少含 `/offline-worker.js` 和版本化 Worker）的 `cache: false`、`browser_ttl: respect_origin`。实测 `/offline-worker.js` 仍为 `max-age=14400` / `REVALIDATED`（`foodpassport.net` 当前已为 `no-cache` / `DYNAMIC`）。
2. **新发现阻塞**：匿名访问 `https://culipassia.com/offline-worker-<build>.js` 当前 302 至 Cloudflare Access 登录页。RC6.26.1 客户端会注册该版本化 Worker，正式发布前必须在 Access 中放行该公开路径（精确当前构建文件名或按上线策略放行 `/offline-worker-*.js`），并做匿名/已登录真实浏览器复核；否则版本化 Worker 会被 Access 拦截导致更新/离线失效。
3. 修复后在匿名与已登录浏览器核对响应头、版本化 Worker 可获取、Service Worker 激活与旧缓存升级。

### C. 真机与发布审批

1. 真实 iPhone Safari 普通模式（保留旧 RC6.26 等旧缓存）、无痕模式、主屏幕 PWA 的自动升级验收：尚未执行；现有测试仅为 Playwright WebKit/Chromium 设备模拟，不宣称真实 iPhone 已通过。
2. Android 真机/测试包限制：Android 侧归档报告记录小米 17 Pro 已完成 Debug 包实测，但 HyperOS 对 test APK 安装保护仍使部分仪器化测试受限；真实账户联网同步联调仍待 A 节完成。不得关闭系统安全保护或覆盖 Android 并行工作。
3. 正式发布：需负责人明确批准候选 build `bde05ae90d2829349538` 与登记 ZIP，按 `scripts/deploy-cloudflare.mjs` 从独立临时目录部署并记录新生产 build/deployment 与回滚基线；禁止从仓库根目录部署、禁止使用未登记 ZIP、禁止直接合并 `main`。

---

## 六、冻结说明

- 本分支已完成当前版本可自主执行的收尾、回归、文档、候选登记与推送准备；不再新增功能，等待负责人完成第五节外部配置/审批与下一版本指令。
- 冻结范围：`development/unified-account-api` 候选源码与候选 ZIP（`bde05ae90d2829349538`）；Android 仓库保持独立冻结基线 `4961f51`（未触碰）。冻结期间不修改生产、不改变四个 `ACCOUNT_*` 开关、不开放 Access 例外、不进行真实账户联调、不开发美食旅行明信片功能。
- 任何解冻操作须基于新一轮明确指令与负责人批准；每次仅执行获批的小范围变更并记录新的构建、测试与回滚证据。
