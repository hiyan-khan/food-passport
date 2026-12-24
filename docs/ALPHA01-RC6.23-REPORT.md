# Alpha 0.1 RC6.23 · 公开访问与邀请制注册候选报告

日期：2026-12-25（日本时间）  
状态：**站内代码与自动化验收完成；尚未部署、未修改 Cloudflare / Supabase 生产配置。**
当前生产仍为 RC6.22 PWA 迁移部署；解除正式域 Cloudflare Access 拦截需要负责人按第 3 节手动操作或补充授权。

- 候选代码提交：`1c5dfe42bee43ec7a3e8dc81b6b62720685787c0`（分支 `feature/rc6.23-public-access-invite`，基于 `origin/main` `20b34c3`）
- 候选构建：`4d7c43783b31405e94a3`（`scripts/build-restricted.mjs`，accountPilot=true、offlineEnabled=true）
- 候选 `_worker.js` SHA-256：`B88A680FF7A0849312064E949DE766AE51E00F7A9159C233806CF824D0BE1F9C`
- 新部署 ID / 发布 ZIP SHA-256：**无（未部署）**
- 生产回滚基线：当前生产 `b88a29f9-5bb1-4da6-9a38-eb99a687c993`（RC6.22 PWA 迁移，source `7eed2b1`，ZIP SHA-256 `81C952040D4B5B44C660744A008497C8C615C5C405A854AA38257EC19526DD26`）；上一基线 `d5263ff3-f165-401f-9a91-8d47d86e7a28`（RC6.22 印章修复）。

## 1. 问题根因

1. **Cloudflare Access 拦截了整个正式站点及旧域公开入口**：未携带会话的请求被 Cloudflare Zero Trust 自托管应用直接返回 `302` 并跳转到 `https://tight-poetry-e14f.cloudflareaccess.com/cdn-cgi/access/login/...`，响应头带 `Www-Authenticate: Cloudflare-Access`。
   实测（2026-12-25）：
   - `https://culipassia.com/` → `302` Access 登录页（而非站点 200）
   - `https://culipassia.com/legacy-migration` → `302` Access 登录页
   - `https://foodpassport.net/legacy-migration?x=1` → `302` Access 登录页（Access 在重定向规则之前执行，导致旧域公开 301 和旧域游客导出页均被拦截）
   - `https://foodpassport.net/api/account/status` → `302` Access 登录页
   - `https://food-passport-dyk.pages.dev/` → `302` Access 登录页（预览别名仍保留保护，这是预期保留项）
   因此访客、无痕窗口、移动端和过期 Cookie 均无法直接进入站点，Google OAuth 回调也无法到达 Worker。
2. **OAuth 邀请校验没有区分「明确未受邀」与「查询失败」**：原回调把 `fp_account_invite_check` 的 `false`、RPC 错误和非布尔返回值统一当作拒绝并跳 `account_error=oauth`，前端没有 `invite_required` 文案与返回探索入口。
3. **游客前端仍尝试把个人操作写入本机游客库**：未登录时护照领取、打卡、收藏、盖章、偏好保存直接写游客 store，而不是提示登录；`?account_error=invite_required` 也未被启动流程识别。旧域游客备份导入后的本机暂存说明也不够明确。

## 2. 实际修改内容

- `server/account.mjs`
  - `inviteCheck(email)` 改为三态：`true` 受邀、`false` 明确未受邀、`null`（RPC 非 2xx、网络异常、非布尔 JSON/解析失败）。
  - 身份校验失败（非 Google、未验证邮箱、非法邮箱）仍为通用 `account_error=oauth` 并撤销会话。
  - 明确 `false`：先撤销 Supabase 会话（`/auth/v1/logout?scope=global`），返回 `302 /?account_error=invite_required` 并清除 PKCE Cookie；**不写任何 metadata、profile、nickname 或 UID**。
  - `null`：同样撤销会话，但 fail-closed 返回通用 `302 /?account_error=oauth`，不误报为受邀提示。
  - 仅 `true` 才继续既有 admin metadata / `fp_account_read` / 昵称流程。
- `app/account/copy.mjs`、`app/account/controller.mjs`
  - 新增三语游客登录提示与未受邀提示；中文严格使用：
    「Culipassia 目前处于 Alpha 内测阶段，暂仅向受邀用户开放注册。你仍然可以自由探索全球美食。」
    日文、英文对应翻译；新增“返回探索 / 探索に戻る / Back to explore”。
  - 新增独立 `guest`、`invite` 对话框画面和 `openPrompt` / `requireAccount` API；正常游客浏览绝不自动打开账户对话框；`resume()` 不会覆盖游客提示或未受邀画面；`enabled=false` 时仍显示未开通说明和返回探索入口。
  - `?account=oauth` 行为保留；`?account_error=invite_required` 清理 URL 查询后打开独立受邀提示，不依赖会话读取，也不会被旧 Cookie 覆盖。
  - 未重新开放邮箱注册：`ACCOUNT_EMAIL_UI_ENABLED=false` 时仍只显示 Google 优先界面和已有邮箱恢复入口。
- `app/shell.mjs`
  - 游客可继续使用地球仪、地区探索、全球餐厅目录、搜索/筛选/清真与素食筛选、今日推荐、三语切换。
  - 游客语言与饮食筛选只更新内存 `user`/explore 状态，不调用 `saveLocalePreference`、不写 `persist`/localStorage/IndexedDB。
  - 游客触发个人功能时统一弹出站内登录提示且不写入游客数据：领取/切换个人护照、保存阅读页、放置/重印印章、收藏、打卡、删除打卡、提交审核、删除个人记录等。
  - 游客护照页展示护照封面样式与印章样式预览（新增预览区与样式），不创建护照册；已有本机迁移/导入数据的游客可只读预览，不提供盖章/重印/修改入口。
  - 游客本机备份导出/导入保留为迁移路径：导入仅写入本机游客 store（pending local data，绝不写云端），文案明确“暂存在本机，登录后合并到账户”；登录后沿用既有 guest→account 合并/冲突处理。导入不再保存游客语言偏好。
  - 暴露 `__FOOD_PASSPORT_REQUIRE_ACCOUNT` / `__FOOD_PASSPORT_OPEN_ACCOUNT` 给餐厅详情审核对话框；登录/退出后刷新详情工具和护照/我的页面。
- `app/catalog/review.mjs`
  - 游客提交审核前调用站内账户提示，保留草稿、不发请求；服务端返回 `401/403` 时显示登录说明与“登录账户”按钮，草稿保留。
  - 反馈审核 API 仍需服务端登录，游客无法绕过前端调用。
- `app/i18n.mjs`、`app/passport/reader.css`
  - 三语新增游客护照/印章预览说明、游客登录 CTA、印章样式预览标题、审核登录按钮；更新游客打卡说明、本机备份待合并说明、导入成功说明和旧域/换设备导入说明。
- `tests/account.test.mjs`、`tests/alpha-ui.mjs`、`tests/stamp-drawer-ui.mjs`、`tests/legacy-migration-ui.mjs`、`workers-tests/account-oauth.spec.mjs`、`workers-tests/built-smoke.spec.mjs`、`vitest.workers.config.mjs`
  - 新增 OAuth 三态、未受邀不写入、未登录私人 API 全拒绝、三语提示、游客站内提示/不写本机、游客内存偏好、审核 401/403 草稿保留、账号态盖章/重印同步、旧域导出→新域导入→登录合并、构建产物与 workerd 运行时回归。

## 3. Cloudflare / Supabase 配置状态与手动操作清单

### 3.1 权限核验结果（只读）

本机 `~/.food-passport/cloudflare.env` 中仅有 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`（不输出任何密钥）。只读探测结果：

- Token verify 通过（active），账户读取、Pages 项目读取、两个自定义域名读取通过。
- `GET /accounts/{account}/access/apps` 返回 `200` 但数组为空；`/access/organizations`、`/access/groups` 返回 `403`（`10000 Authentication error`）；`GET /zones?name=culipassia.com` 为空；按 ID 访问 `culipassia.com` zone 返回 `403`（`9109 Unauthorized to access requested resource`）。
- 结论：**现有 Token 无 Zero Trust Access 管理和 `culipassia.com` Zone 权限，无法通过 API 查看/修改 Access 应用；本次未修改任何 Cloudflare 或 Supabase 生产配置。**

### 3.2 需要手动完成的 Cloudflare 配置

目标：正式域 `culipassia.com` 公开页面与账户 API 不再触发 Cloudflare Access 登录；旧域 `foodpassport.net` 的公开入口恢复 HTTP 301 到新域（保留路径与查询参数）；预览/固定部署和敏感服务继续受保护；WAF/DDoS/TLS/CDN/缓存规则不动。

路径：**Cloudflare Dashboard → Zero Trust (One) → Access → Applications**。

1. 找到保护 `culipassia.com` 的自托管应用（即把请求重定向到 `tight-poetry-e14f.cloudflareaccess.com/cdn-cgi/access/login/culipassia.com` 的应用），使其不再匹配公开路径：
   - 必须无 Access 登录的公开路径：`/`、`/index.html`、`/app/*`、`/assets/*`、`/data/*`、`/manifest.webmanifest`、`/offline-worker.js`、`/version.json`、`/robots.txt`、`/sitemap.xml`、`/privacy`、`/privacy.html`、`/terms`、`/terms.html`、`/legacy-migration`，以及账户 API `/api/account/*`（尤其 `/api/account/oauth-callback`、`/api/account/oauth-start`、`/api/account/status`、`/api/account/session`、`/api/account/state`、`/api/account/review` 等）。
   - 推荐做法（二选一）：
     - 删除或收窄当前覆盖整个 `culipassia.com` 的 Access 应用，改为仅对敏感路径前缀保留 Access（如 `/admin`、`/admin/*`、`/api/admin/*`、`/api/internal/*`、`/api/diagnostic/*`、`/api/debug/*`、`/_worker.js`、`/internal/*`、`/diagnostic/*`、`/debug/*`、`/private/*`、`/backups/*`、`/staging/*`）；或
     - 为公开路径建立独立的 Bypass（Everyone）应用/策略，并保留敏感路径的 Allow 应用。
   - 说明：敏感路径还受 Worker 的 `RESTRICTED_SITE_PASSWORD` Basic Auth 保护，Access 是额外一层，不要移除 Basic Auth。
2. `foodpassport.net` 旧域：
   - 保持 Cloudflare 旧域重定向规则 `7feb68da7f794f128c895ae699c98d43` 不变（GET/HEAD 的 `/`、`/index.html`、`/privacy`、`/privacy.html`、`/terms`、`/terms.html` → 301 `https://culipassia.com` 同路径并保留查询参数）。
   - 在 Access → Applications 中为上述旧域公开路径配置 Bypass（Everyone），否则 Access 会先返回 302，301 永远不可见。
   - 为保留旧域游客导出页与旧 PWA/OAuth 路由，旧域以下路径也需要不经过 Access 邮箱验证：`/legacy-migration`、`/app/*`（至少 `/app/legacy-migration.mjs`）、`/data/*`、`/offline-worker.js`、`/version.json`、`/manifest.webmanifest`、`/api/account/oauth-callback`（以及账户 API 所需 `/api/account/*`）。
   - 敏感路径继续保留保护。
3. **不要移除**以下保护：`food-passport-dyk.pages.dev`、固定部署 URL（`<deployment-id>.food-passport.pages.dev`）和其他非公开预览环境的 Access 应用；后台/内部/诊断路径访问控制；WAF、DDoS、TLS、CDN 及现有缓存规则。
4. 若希望由脚本自动修改 Access/Zone，需要具备以下权限的 Cloudflare API Token（仍保存于 `~/.food-passport/cloudflare.env`，不要发送到聊天或提交 Git）：
   - Account → Access: Apps and Policies → Edit
   - Account → Access: Organizations → Read
   - Account → Cloudflare Pages → Edit（部署用）
   - Zone → Zone Read（`foodpassport.net`、`culipassia.com`）
   - Zone → Rulesets / Redirect Rules → Edit（仅在需要调整规则时）
   当前 Token 缺少 Access 与 `culipassia.com` Zone 权限。

### 3.3 需要手动核对/完成的 Supabase 配置

路径：**Supabase Dashboard → Authentication → Hooks**（Auth Hooks）：

1. 确认 **Before User Created** Hook 指向 `public.fp_account_allow_invited_user` 且已启用；若未启用，未受邀 Google 首次 OAuth 可能在 Supabase Auth 层留下 `auth.users` 行（业务账号、UID、profile 仍会被 Worker 和数据库 RPC 拦截，但应在 Auth 层先阻断）。
2. 确认 **Custom Access Token** Hook 指向 `public.fp_account_require_invited_token` 且已启用，继续阻止未受邀用户刷新/签发访问令牌。
3. 保持 `ACCOUNT_EMAIL_UI_ENABLED=false`、`ACCOUNT_INVITE_DB_ENABLED=true`、`ACCOUNT_GOOGLE_ENABLED=true`、`ACCOUNT_ENABLED=true` 及现有邀请名单不变；不要重新开放邮箱注册入口。
4. 确认 Authentication → URL Configuration 的 Redirect URLs 同时保留 `https://culipassia.com/api/account/oauth-callback*` 与 `https://foodpassport.net/api/account/oauth-callback*`（前次检查已存在，本次未改动）。
5. 本次未执行数据库迁移、未修改表结构、未重置/清空数据、未重新生成 UID。

### 3.4 解除 Access 后的线上验收清单

1. 匿名/无痕访问 `https://culipassia.com/` 应为站点 `200` 且 `X-Robots-Tag` 保留 noindex，不再出现 `cloudflareaccess.com` 跳转；`/app/*`、`/data/*`、`/api/account/status` 等公开资源/API 正常。
2. `curl -I https://foodpassport.net/` 与 `/privacy?x=1` 应为 `301` 到 `https://culipassia.com/...` 且路径/查询参数保留；`/legacy-migration` 可打开并导出。
3. 真机 iOS Safari、Android Chrome 及桌面无痕/过期 Cookie 访问正常；PWA 启动、离线 Worker、缓存不出现 Access 拦截。
4. 用真实未受邀 Google 账号验证：看到三语未受邀提示（中文原文精确匹配）、可返回探索、无新 UID/profile/业务数据写入。
5. 用真实受邀新 Google 账号验证注册成功；用已有受邀账号验证登录、UID `1796157129`、昵称 `hiyan`、revision 与护照/印章/收藏/打卡历史保持不变。
6. 匿名直接调用 `/api/account/state`（GET/POST）、`/api/account/review`、nickname/locale/delete 等应全部 `401`；不同用户无法读取或修改彼此数据（服务端 `auth.uid()` 归属校验与现有 RLS/RPC 测试通过）。
7. 旧域 PWA/OAuth 回调路径、`www` 重定向、管理后台 Basic Auth、`/api/admin/*`/`/api/internal/*` 保护正常。

## 4. 访客与注册用户权限矩阵

说明：未受邀 Google 用户在 OAuth 回调被拒绝后，会看到三语未受邀提示并可点击“返回探索”以**游客身份继续自由浏览**全部公开内容；其注册、业务 UID、个人功能与云端数据写入仍全部禁止，个人操作继续显示站内登录提示（再次使用未受邀 Google 仍会被拒绝）。

| 功能 | 未登录访客 | 已登录受邀用户 | 未受邀 Google 用户 |
|---|---|---|---|
| 地球仪、地理层级探索 | 允许 | 允许 | 允许（返回探索后以游客身份浏览） |
| 全球餐厅目录/搜索/筛选/今日推荐 | 允许 | 允许 | 允许（以游客身份浏览） |
| 清真/素食筛选与三语界面 | 允许（仅内存，不持久化） | 允许（可同步偏好） | 允许（以游客身份，仅内存） |
| 护照/印章样式预览 | 允许（只读预览，不创建/修改） | 允许 | 允许（以游客身份只读预览） |
| 个人护照领取/切换/保存页 | 站内登录提示，拒绝写入 | 允许，云端归属本人 | 拒绝（显示未受邀提示/站内登录提示，不创建账号或 UID） |
| 美食打卡/删除打卡 | 站内登录提示，拒绝写入 | 允许，云端归属本人 | 拒绝（不写个人业务数据） |
| 印章收集、放置、重印 | 站内登录提示/只读预览，拒绝写入 | 允许，服务端校验重印规则 | 拒绝（不写个人业务数据） |
| 收藏 | 站内登录提示，拒绝写入 | 允许，云端归属本人 | 拒绝（不写个人业务数据） |
| 审核/反馈提交 | 站内登录提示，保留草稿；直连 API 401 | 允许（受邀请与限流校验） | 拒绝（API 401/403，不写业务数据） |
| 本机备份导出/导入 | 允许（仅本机 pending local data，不写云端） | 账户备份/云端同步 | 允许（仅本机游客 pending data，不写云端） |
| 云端同步/账户设置/删除账户 | 401/拒绝 | 允许（需身份验证/再验证） | 无账号、无 UID、无个人业务数据，拒绝 |

## 5. 自动化与真实浏览器测试结果

| 测试层 | 结果 | 说明 |
|---|---|---|
| Node.js 回归 `node --test` | **285 passed / 0 failed** | 包含 OAuth 三态/未受邀不写入/未登录私人 API 全 401、账号 UI 文案、同步合并等 |
| 数据校验 `scripts/validate-data.mjs` | 通过 | `tokyo: 238 unique stable IDs / 238 records`；`Valid manifest, 248 countries, 39 local cuisine nodes.` |
| 数据构建 `scripts/generate-data.mjs` | 通过 | `tokyo: 232 searchable stores, 1 memorial entries (tokyo-2026-12-21-r3)` |
| 受限/离线候选构建 `scripts/build-restricted.mjs` | 通过 | build `4d7c43783b31405e94a3`；`dist/app/release-mode.mjs` accountPilot=true |
| Cloudflare Workers 真实运行时 `vitest.workers.config.mjs` | **13 passed / 0 failed** | 新增 `account-oauth.spec.mjs`：未受邀 `invite_required`+撤销会话+零 profile 写入；RPC 错误/非布尔/网络异常 fail-closed `oauth`；受邀成功 |
| 构建产物冒烟 `vitest.built.config.mjs` | **2 passed / 0 failed** | 构建产物匿名 200/noindex、`status` 200、OAuth 回调 302 `oauth`、管理/内部路径 401 Basic Auth、accountPilot=true、三语未受邀文案、PWA/manifest/no-store |
| 浏览器回归 `tests/alpha-ui.mjs`（Edge 移动视口 390×844） | PASS | 游客正常浏览不自动弹窗；点赞/护照领取触发站内提示且游客库零写入；护照/印章样式预览；`?account_error=invite_required` 中/日/英三语提示+URL 清理+返回探索；`?account=oauth` 正常登录；`?account_error=oauth` 不误弹邀请提示；游客语言/清真筛选仅内存不持久化；审核游客提示、401/403 登录动作与草稿保留、503 重试 |
| 浏览器回归 `tests/stamp-drawer-ui.mjs`（Edge 移动视口） | PASS | 模拟账号登录加载远端快照；护照抽屉、跨护照盖章、重印与 `/api/account/state` 同步通过 |
| 浏览器回归 `tests/legacy-migration-ui.mjs` | PASS | 旧域 IndexedDB 导出（含旧收藏映射、原数据保留）→ 新域「我的」游客导入为待合并本机数据（远端仍为空）→ 模拟登录后合并写入云端并显示收藏 |
| `scripts/cloudflare-config-check.mjs --migration`（只读） | 通过（仅限现有 Token 权限） | Token、账户、Pages 项目、两个自定义域 active 可读；Access 探测为空/403（见 3.1） |

### 未执行的真实环境项（阻塞原因）

- 因 Cloudflare Access 仍拦截正式域名（且现有 Token 无权限修改），**未执行**线上真实手机 iOS Safari / Android 实测、正式域名无痕访问、旧域线上 301 实测、真实受邀/未受邀 Google 登录、线上 PWA 无 Access 启动验收。
- 未创建生产测试账号、未发送邀请/登录邮件、未写入生产数据库。
- 本地 Playwright 使用桌面 Edge 移动视口模拟；真实 iPhone WebKit/Android 设备仍需在 Access 解除后由负责人或具备环境者验收。

## 6. 现有用户数据完整性

- 本轮未执行任何生产数据库写入、迁移、重置或 schema 修改。
- 生产只读基线（前序检查）：Google 账户 `shulunfu@gmail.com`（auth user `58d74064-8793-4ebe-b7f9-d4d4acb18c2e`）保留 UID `1796157129`、昵称 `hiyan`、registration `complete`、revision 27；邀请表 3 个受邀邮箱、1 个已绑定活跃 UID；无新增/删除用户。
- 候选代码不改变 `fp_account_read`/`fp_account_write`/`fp_account_nickname` 签名、RLS/授权或 UID 分配逻辑；`sync.mjs` 合并不覆盖既有 UID/历史；旧域游客数据通过导出/导入与登录合并保留，不删除原域数据。
- 部署前需再次用只读方式记录当前快照哈希/UID/revision 并在部署后核对（负责人批准部署时执行）。

## 7. 遗留问题与回滚方案

### 遗留问题

1. **Cloudflare Access 解除尚未执行**：需要按 3.2 在 Zero Trust 控制台手动配置或补充具备 Access + 两区权限的 Token；在此之前正式站点仍会跳 Cloudflare Access，本候选不能视为已上线。
2. **Supabase Auth Hooks 后台状态未核验**：数据库函数存在，但需按 3.3 在 Supabase Dashboard 确认两个 Hook 已启用。
3. 解除 Access 后仍需完成 3.4 的线上真实浏览器/真机/真实邀请账号验收，再构建并登记发布 ZIP 并申请部署批准。

### 回滚方案

- **应用回滚**：不部署本候选即保持当前生产 `b88a29f9-5bb1-4da6-9a38-eb99a687c993`（RC6.22 PWA 迁移）；若部署后出现异常，通过既有 Cloudflare Pages 部署记录回滚到 `b88a29f9-5bb1-4da6-9a38-eb99a687c993`，必要时回滚到 `d5263ff3-f165-401f-9a91-8d47d86e7a28`（RC6.22 印章修复）。不改数据库、不恢复覆盖生产数据。
- **Cloudflare Access 配置改动回滚**：修改前由负责人在 Zero Trust 控制台导出/截图现有 Access 应用名称、域名、路径、策略（当前 API Token 无法读取）；若公开访问异常，可恢复原 Access 应用策略。旧域重定向规则 `7feb68da7f794f128c895ae699c98d43` 不改即可保留回滚。
- **代码回滚**：候选提交 `1c5dfe4` 位于独立分支 `feature/rc6.23-public-access-invite`，未合并 `main`，回滚直接切回 `20b34c3` 即可。
