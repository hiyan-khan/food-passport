# 预览演示模式（Culipassia Preview Demo Mode）

更新日期：2027-01-02（日本时间）
适用范围：隔离的 Cloudflare Pages 预览构建，分支 `development/food-travel-postcards-v1`。
正式站（`main` / `culipassia.com` / `foodpassport.net`）不包含、也不会启用此模式。

## 目标

在隔离的预览环境中，无需真实账户登录即可体验完整个人流程：浏览、从餐厅详情打卡（最多 4 张照片多选/缩略图/单张删除，感想可选）、四按钮成功仪式（分享/收藏/完成/盖章）、自动本地明信片（图文/纯图/纯文/空内容，使用全部已选照片）、分享（系统分享或回退自动保存图片）、收藏、盖章并进入沉浸式护照、首次领取护照、重印、成品查看器以及在设置中「重置演示数据」。所有个人数据只写入本浏览器的独立演示存储，不连接、不写入正式数据库，不调用真实账户或明信片写接口，不启用真实 AI 生图或付费服务。

实现复用现有页面、业务模型、动画、存储结构与三语文案；没有单独的简化版测试界面。

## 构建门禁

门禁实现：`scripts/demo-mode-gate.mjs`；注入与产物断言：`scripts/generate-data.mjs`、`scripts/build-restricted.mjs`。

| 场景 | 结果 |
| --- | --- |
| `FOOD_PASSPORT_DEMO_MODE=1`（本地调试或受控直传构建） | 启用 Demo Mode |
| `FOOD_PASSPORT_DEMO_MODE=0` | 关闭 Demo Mode（即使分支匹配） |
| `FOOD_PASSPORT_DEMO_MODE` 为其他值或空以外的非法值 | 抛错，终止构建 |
| `CF_PAGES=1`，`CF_PAGES_BRANCH === "development/food-travel-postcards-v1"`，`CF_PAGES_URL` 为 `https://<单级标签>.food-passport-preview.pages.dev`，且未显式设置 `FOOD_PASSPORT_DEMO_MODE` | 自动启用 Demo Mode |
| `CF_PAGES=1` 下分支不匹配、URL 为裸域 `food-passport-preview.pages.dev`、多级子域、非 `https`、带端口、其他域（含 `food-passport.pages.dev` 与正式域） | 不启用；若同时显式 `FOOD_PASSPORT_DEMO_MODE=1` 则抛错 |
| 非 `CF_PAGES` 环境且未设置 `FOOD_PASSPORT_DEMO_MODE` | 关闭 Demo Mode（`npm run data:build`、正式构建默认关闭） |

常量：`DEMO_BRANCH="development/food-travel-postcards-v1"`、`DEMO_NAMESPACE="food-passport-demo-preview"`。

`scripts/generate-data.mjs` 额外约束：

- Demo Mode 要求 `FOOD_PASSPORT_ACCOUNT_PILOT=1`（由 `scripts/build-restricted.mjs` 固定提供），并与匿名验收构建（`--acceptance`）互斥。
- 非 Demo 构建复制 `app/` 时过滤所有 `demo/` 目录；Demo 构建注入 `release-mode.mjs` 的 `demoMode=true`、`demoModuleUrl`、`demoNamespace`，并在 `app/` 与版本化 `app-<ns>/` 两个目录断言 `demo/controller.mjs` 与 flags 同时存在。
- 非 Demo 构建在同样两个目录断言没有 `demo/` 文件且 flags 为 `false/null/null`，并在 `workers-tests/built-smoke.spec.mjs` 中确认 `app-<ns>/demo/controller.mjs` 返回 404、公开文件清单不含 `demo/`。
- `scripts/build-restricted.mjs` 在构建前调用门禁，构建后再次断言两套 app 目录；Demo 构建仅在 `dist/version.json` 写入 `demoMode: true`，非 Demo 构建不写该字段。

## 运行时隔离

- 存储命名空间：`createUserStore({ namespace: "food-passport-demo-preview" })`。IndexedDB 数据库名与正式站相同但使用 `namespace` 前缀隔离，localStorage 回退键为 `food-passport-demo-preview:food-passport-user-state-v3` / `…-previous`；正式站键（`food-passport-user-state-v3`、`food-passport-private` 等）不被读取或写入。
- 主题：`FoodPassportTheme.configure("food-passport-demo-preview:")`，本地偏好键带前缀；正式站主题偏好不受影响。
- 语言与界面偏好：`preferenceKey()` 在 Demo Mode 下自动加 `food-passport-demo-preview:` 前缀；`user.locale` 随演示状态保存。
- 模拟身份：本机生成的 `DEMO-LOCAL-0001`（演示旅行者 / デモ旅行者 / Demo Traveler），不读取真实账户资料、不使用令牌。
- 账户控制器替换为 `app/demo/controller.mjs` 的 `createDemoController()`：`requireAccount()` 恒为 `true`，`guestRestricted()` 在 Demo Mode 下为 `false`；「我的」显示模拟身份与设置按钮，隐藏真实登录与游客备份区；详情打卡帮助、反馈提交提示使用演示文案。
- 反馈：`app/catalog/review.mjs` 在 `window.__FOOD_PASSPORT_DEMO_MODE === true` 时只在本机显示说明，不请求 `POST /api/account/review`。
- 不迁移历史收藏（`migrateFormalFavorites()` 跳过），不处理 `account=oauth` / `account_error=invite_required` 回调。

## 重置演示数据

`app/demo/controller.mjs` 的「演示设置」对话框提供两段式内联确认（点击重置 → 取消/确认重置），无网络请求。

确认后 `resetDemoData()` 在 `app/shell.mjs` 中：

1. 调用 `store.clearDemoState()`：仅允许 `namespace` 以 `food-passport-demo-` 开头，否则抛 `demo_storage_required`；清空该命名空间 IndexedDB 的 `profile` 与 `backups` 对象仓库、清除对应 localStorage 回退键，并重置导入修订观察值。
2. 用 `createUserState()` 重建空白档案并保留当前 `user.locale`。
3. 清理护照界面状态与盖章动画、刷新探索奖励/饮食筛选/详情工具/导航/语言与当前页面。

重置保留界面语言与主题；演示状态（打卡、餐厅收藏、护照、印章、明信片收藏与默认风格）回到首次使用状态，可反复体验首次领取护照与印章。正式站存储不受影响。

## 打卡成功仪式与明信片（仅本地）

`app/shell.mjs` 在 Demo Mode 传入 `localOnly: demoMode`，`app/postcards/ui.mjs` 实现打卡整合流程：

- 打卡表单只保留日期、可选照片与可选感想，不展示风格选择或照片角色分类；照片最多 4 张，支持一次多选、分批添加、缩略图预览、单张删除与 `N/4` 数量提示；默认风格读取「我的」中的 `user.settings.postcardStyleId`。
- 打卡记录以 `photos`（最多 4 张）保存全部照片，同时保留 `photoData` 首张兼容既有记录；合同 `POSTCARD_MAX_IMAGES=4`、前端与后端校验统一。
- 打卡成功后弹出精简成功仪式页，仅保留「分享、收藏、完成、盖章」四个按钮：分享与收藏并排，完成与盖章位于底部；有照片/文字时自动生成：纯文字为程序排版 `TEXT_ONLY`、纯照片为本地模拟 `IMAGE_ONLY`、图文为 `IMAGE_AND_TEXT`、空内容不生成明信片。无明信片时仅显示完成与盖章（或仅完成），无可领取印章时不展示盖章按钮。
- 分享整合图片保存：支持系统文件分享时调用 Web Share；不支持时自动下载保存 1080px 宽 PNG 并显示提示；查看器保留原有保存/分享/收藏/重新生成入口。官方 Logo 与本地化 Slogan 由程序叠加，不显示模型名、分辨率或内部模式名等调试信息。
- Demo 本地图片模式使用程序化边框/色调叠层与多图排版（2 张并排、3 张左大右双格、4 张 2×2 网格）模拟，不伪装成 AI 插画，并在仪式/查看器中明确标注「演示模式：本地排版模拟生成，未使用真实 AI」。
- `localOnly` 分支只执行 `renderLocalPreview()`，不请求 `/api/v1/postcards/*` 或 `/api/account/*`；共享请求幂等键与 `placeAward` 防重复发放。生成失败、加载中关闭仪式或关闭页面均保留已保存的打卡与印章权益；点击「盖章」仍直达沉浸式护照定位盖章。
- 收藏的明信片以本地轻量记录保存在用户状态 `postcards` 中，不进入云账户快照契约；随演示重置清空。
- 真实 AI 生图仍由服务端两道开关（`POSTCARDS_IMAGE_ENABLED=true` 且配置 `GEMINI_API_KEY`）控制，本轮未开启、未调用、未产生费用。
- 非 Demo 构建保留服务端 `/api/v1/postcards/*` 路径与本地降级路径。

## 本地构建与验证

```powershell
# Demo 预览构建（本地验证用）
$env:FOOD_PASSPORT_DEMO_MODE = '1'
node scripts/build-restricted.mjs
Remove-Item Env:FOOD_PASSPORT_DEMO_MODE

# 单测与门禁
node --test tests/demo-mode.test.mjs

# 浏览器端到端（针对上面的 Demo dist；两个脚本均需 Demo 构建）
node tests/demo-mode-ui.mjs
node tests/postcards-ui.mjs

# 非 Demo 正式结构构建（恢复默认 dist）
node scripts/build-restricted.mjs
```

`tests/demo-mode.test.mjs` 覆盖：门禁全部边界与拒绝路径、`build-restricted` 在 `CF_PAGES_BRANCH=main` 下拒绝显式 Demo、`clearDemoState` 仅清理演示命名空间并可继续保存、三语 Demo 文案与源码无网络调用、`release-mode` 默认关闭、临时目录中实际运行 `generate-data.mjs --offline` 校验 Demo/非 Demo 两套产物 flags 与文件过滤。

`tests/demo-mode-ui.mjs` 与 `tests/postcards-ui.mjs` 使用 Playwright 对本地 Demo 构建进行验收（非真实手机测试）：

- `demo-mode-ui.mjs` 桌面 zh-CN + en-US：预置正式站 localStorage 档案以证明命名空间隔离；免登录「我的」模拟身份；领取首本护照；随机餐厅收藏、带照片打卡（双重提交仅 1 条访问）；成功仪式自动读取默认风格、生成图文本地明信片、仅四个按钮（分享/收藏/完成/盖章）、分享回退保存 PNG；收藏、查看器重新生成；领取国家印章并沉浸式放置（重复确认不重复）；成品查看器无编辑器控件；本地反馈不提交；切换语言与主题后重置并确认保留、`postcards` 清空；再次完成首次领取护照、盖章与打卡；全程无 `/api/account/*` 与 `/api/v1/postcards/*` 请求、无控制台错误、正式站本地键未被改动。
- `demo-mode-ui.mjs` Pixel 7 设备模拟 ja-JP：日文模拟身份、首次领取护照与印章、带照片打卡与日文仪式/本地明信片、无横向溢出、重置保留语言、重置后可再次领取护照、零账户/明信片 API 请求。
- `postcards-ui.mjs` 桌面 zh-CN 深色：从餐厅详情出发，验证 4 张照片多选/分批添加/缩略图/单张删除/计数、全部照片进入本地明信片、纯图/纯文（长文本多语言不截断）/图文/空内容、成功页仅四按钮及布局、Web Share（stub）与不支持时自动保存 PNG、收藏/取消收藏、盖章与沉浸式护照放置、无印章隐藏盖章、成品查看器、失败/加载中关闭/直接关闭页面。
- `postcards-ui.mjs` 独立空内容场景（仅有完成+盖章、无可领取印章时仅有完成）、桌面 en-US 浅色与 Pixel 7 设备模拟 ja-JP 深色（2 张照片计数与缩略图、四按钮布局、分享回退保存 PNG、无横向溢出、零 API 请求）。

最近一次本地验证结果（2027-01-02，代码提交 `3fef104`）：

- `node --test tests/postcard-integration.test.mjs`：5/5 通过；`node --test tests/postcards.test.mjs`、`tests/account.test.mjs` 通过。
- `node tests/demo-mode-ui.mjs`、`node tests/postcards-ui.mjs`：桌面/Pixel 7 模拟全部通过。
- `npm test`：397/397 通过。
- `npm run test:workers`：7 个文件 22 项通过。
- `npm run test:built`：4 项通过（含非 Demo 产物不含 `demo/`）。
- `npm run test:postgres`：1 项通过。
- `npm run data:validate` 与 `npm run data:build` 通过。
- `node tests/menu-theme-ui.mjs`、`node tests/account-brand-ui.mjs`、`node tests/alpha-ui.mjs` 通过。
- `git diff --check` 通过。

## 预览部署与 Cloudflare Access

- 自动预览来自 Cloudflare Pages 项目 `food-passport-preview` 的预览部署（项目配置未修改）；分支 `development/food-travel-postcards-v1` 命中门禁后自动构建 Demo Mode。该项目的 Production 分支为 `development/food-passport-catalog-maintenance`，不触发 Demo 门禁；正式项目 `food-passport` 仅构建 `main`，不触发 Demo 门禁。
- 部署后需验证 `https://<部署别名>/version.json` 含 `"demoMode": true`，并确认 `app/release-mode.mjs` 的 flags 与 `app/demo/controller.mjs` 存在，再以真实浏览器确认页面行为。
- 当前 Cloudflare API Token 仅具备 Pages 权限，无法读取或修改 Zero Trust / Access 应用；探测确认预览与生产 `pages.dev`、`culipassia.com` 均被 302 重定向到 `tight-poetry-e14f.cloudflareaccess.com`。本轮未修改任何 Access、DNS、环境变量、管理员配置或生产设置。
- 负责人需在 Zero Trust → Access → Applications 中仅对 Demo 预览主机（分支别名 `development-food-travel-post.food-passport-preview.pages.dev` 及/或其固定部署 `<hash>.food-passport-preview.pages.dev`）配置免登录访问（Self-hosted 应用 + Bypass/Everyone，或从现有 `*.pages.dev` 应用中拆分出该主机），不得对 `*.food-passport-preview.pages.dev` 全部预览分支或其他项目取消保护。若由脚本处理，API Token 需额外具备账户级 **Access: Apps and Policies → Edit**（读取应用与策略）；在未获得授权前不修改。
- Cloudflare Access（边缘认证）与站内账户登录是两层独立认证；Demo Mode 不改变站内邀请制与账户权限规则。

## 本次预览交付记录（2027-01-02）

### 最新交付：照片上限 4 张与成功页精简

- 源码提交：`3fef104bfa3998f439c71e12fb877c50331424b4`（`development/food-travel-postcards-v1`，`Refine check-in photos and ceremony actions`）。
- 构建：`FOOD_PASSPORT_DEMO_MODE=1 node scripts/build-restricted.mjs`；`build=f97143068687061b4974`、`demoMode=true`、`sourceCommit=3fef104bfa3998f439c71e12fb877c50331424b4`，937 个文件；临时静态包 ZIP SHA-256：`f782b5cc0f689779764470cac22b287fc76f8bf93cbe0a219a5d04e2a545f7b2`。
- 以现有 Pages 直传项目 `food-passport-demo-preview` 从独立临时目录执行 `wrangler pages deploy . --no-bundle` 更新：
  - 稳定入口：`https://food-passport-demo-preview.pages.dev/`
  - 固定部署地址：`https://a2a6fa62.food-passport-demo-preview.pages.dev/`
  - Deployment ID：`a2a6fa62-645e-40e4-abd5-c61651fdefa7`；`version.json` 为 `build=f97143068687061b4974`、`demoMode=true`、`sourceCommit=3fef104bfa3998f439c71e12fb877c50331424b4`。
  - 该主机匿名返回 200 且 `Cache-Control: no-store`；未改动 `food-passport-preview`、Access、DNS、环境变量或正式项目。
- 线上 Playwright 无头验收（真实站点，非真实手机）：
  - 桌面 Chromium zh-CN：从餐厅详情选择 4 张照片（多选/分批/缩略图/单张删除/计数）→ 成功页四按钮（分享/收藏/完成/盖章）→ 系统分享（stub）与回退自动保存 1080px PNG → 收藏 → 盖章进入沉浸式护照放置 → 「我的」成品查看器无编辑器控件；全程无 `/api/*` 请求、无 4xx/5xx、无控制台错误。
  - Pixel 7 设备模拟 ja-JP（浅色）：2 张照片计数/缩略图 → 日文四按钮成功页（共有/お気に入り/完了/押印）与本地模拟标注 → 分享回退保存 PNG → 盖章放置 → 成品查看器无溢出；无 `/api/*` 请求、无 4xx/5xx、无控制台错误。
  - 截图证据：`C:\Users\Administrator\AppData\Local\Temp\opencode\demo-live-micro-shots\`（`live-desktop-checkin-photos.png`、`live-desktop-ceremony.png`、`live-desktop-viewer.png`、`live-mobile-ceremony-ja.png`、`live-mobile-viewer-ja.png`）。
- 回滚基线：上一 Demo 部署 `2ceb0f77-add0-4577-b44f-a75a8a37ec73`（`https://2ceb0f77.food-passport-demo-preview.pages.dev/`，源码 `d483eea`）；正式项目 `food-passport` 最新生产部署仍为 `adf1d052-4dd9-4b76-9cd4-382df23af78a`，`culipassia.com` / `foodpassport.net` 仍为 RC6.26.1 build `ad515367bb90950d150b` 且无 `demoMode`。
- 说明：本记录所在的文档提交不改变 Demo 构建内容；线上 `version.json` 的 `sourceCommit` 仍指向运行代码提交 `3fef104`。

### 上一轮交付：明信片打卡流程整合整改

- 源码提交：`d483eea970161dade7919148f859458967e3b577`（`development/food-travel-postcards-v1`，`Integrate postcard ceremony into check-in flow`）。
- 构建：`FOOD_PASSPORT_DEMO_MODE=1 node scripts/build-restricted.mjs`；`build=b4dad2b7dbae5b49763f`、`demoMode=true`、`sourceCommit=d483eea970161dade7919148f859458967e3b577`，937 个文件；临时静态包 ZIP SHA-256：`5d9171d18c5c352521b573b3e821f5bdf8b5a21a81162304c728c41e21688557`。
- 以现有 Pages 直传项目 `food-passport-demo-preview` 从独立临时目录执行 `wrangler pages deploy . --no-bundle` 更新：
  - 稳定入口：`https://food-passport-demo-preview.pages.dev/`
  - 固定部署地址：`https://2ceb0f77.food-passport-demo-preview.pages.dev/`
  - Deployment ID：`2ceb0f77-add0-4577-b44f-a75a8a37ec73`；`version.json` 为 `build=b4dad2b7dbae5b49763f`、`demoMode=true`、`sourceCommit=d483eea970161dade7919148f859458967e3b577`。
  - 该主机匿名返回 200 且 `Cache-Control: no-store`；未改动 `food-passport-preview`、Access、DNS、环境变量或正式项目。
- 线上 Playwright 无头验收（真实站点，非真实手机）：
  - 桌面 Chromium zh-CN：从餐厅详情打卡 → 成功仪式 → 自动本地模拟图文明信片（默认风格 `vintage_engraving`）→ 保存 1080px PNG / Web Share 文件分享（stub）/ 收藏 / 重新生成 → 领取印章并进入沉浸式护照完成盖章（重复确认仅 1 枚）→ 「我的」成品查看器无编辑器控件；全程无 `/api/*` 请求、无 4xx/5xx、无控制台错误。
  - Pixel 7 设备模拟 ja-JP（浅色）：从餐厅详情打卡 → 日文成功仪式与本地模拟标注 → 日文 Slogan → 无横向溢出 → 领取印章并盖章 → 设置对话框；无 `/api/*` 请求、无 4xx/5xx、无控制台错误。
  - 截图证据：`C:\Users\Administrator\AppData\Local\Temp\opencode\demo-live-integration-shots\`（`live-desktop-ceremony.png`、`live-desktop-viewer.png`、`live-mobile-ceremony-ja.png`、`live-mobile-settings-ja.png`）。
- 回滚基线：上一 Demo 部署 `eda8a058-6965-47f1-bfbe-a7a7b5add398`（`https://eda8a058.food-passport-demo-preview.pages.dev/`，源码 `48812ec`）；正式项目 `food-passport` 最新生产部署仍为 `adf1d052-4dd9-4b76-9cd4-382df23af78a`，`culipassia.com` / `foodpassport.net` 仍为 RC6.26.1 build `ad515367bb90950d150b` 且无 `demoMode`。
- 说明：本记录所在的文档提交不改变 Demo 构建内容；线上 `version.json` 的 `sourceCommit` 仍指向运行代码提交 `d483eea`。

### 初始 Demo Mode 交付（历史记录）

- 源码提交：`48812ec`（`development/food-travel-postcards-v1`，`Add isolated preview demo mode`）。
- 自动预览构建：`food-passport-preview` 项目的分支部署 `3324c3f0-f198-48ef-9d4d-a84af46d20a5`（源码 `48812ec`，构建 `build` 字段由构建生成）仍被 Cloudflare Access 302 拦截，未修改该项目或 Access 配置。
- 为负责人恢复可直接访问的 Demo 预览，使用现有 Pages API Token 新建独立预览项目 `food-passport-demo-preview`（仅 Pages 直传，无自定义域名、无环境变量、未接入 GitHub 自动构建），从独立临时目录以 `wrangler pages deploy --no-bundle` 上传同一 Demo 构建：
  - 稳定入口：`https://food-passport-demo-preview.pages.dev/`
  - 固定部署地址：`https://eda8a058.food-passport-demo-preview.pages.dev/`
  - 部署 ID：`eda8a058-6965-47f1-bfbe-a7a7b5add398`；`version.json`：`build=37eb5f7223f9a206827c`、`demoMode=true`、`sourceCommit=48812ec85f7ecd72d87985cc370743f3493f8f14`。
  - 该主机未被 Cloudflare Access 拦截（匿名 200，`Cache-Control: no-store`）；`/app/release-mode.mjs`、`/app/demo/controller.mjs` 及版本化目录资源均为 200/no-cache。
  - 该新项目未触碰正式项目 `food-passport`（最新部署仍为 `adf1d052-4dd9-4b76-9cd4-382df23af78a`）、`food-passport-preview`、Access、DNS、生产环境变量或数据库；`culipassia.com` / `foodpassport.net` 仍为 RC6.26.1（build `ad515367bb90950d150b`，无 `demoMode`）。
- 线上真实浏览器验证（Playwright 无头模式，非真实手机）：
  - 桌面 Chromium zh-CN：匿名 200 加载、模拟身份 `DEMO-LOCAL-0001`、免登录领取亚洲护照、随机餐厅收藏与带照片打卡、领取并放置国家印章、本地明信片（多行文字 + 风格 + 照片）下载 1080px PNG、设置内两段确认重置后档案清空且语言保留；全程无 `/api/*` 请求、无 4xx/5xx、无控制台错误。
  - Pixel 7 设备模拟 ja-JP：日文模拟身份、设置对话框无横向溢出、无 `/api/*` 请求、无 4xx/5xx、无控制台错误。截图证据：`C:\Users\Administrator\AppData\Local\Temp\opencode\demo-live-shots\`（`live-desktop-postcard.png`、`live-desktop-settings.png`、`live-mobile-settings-ja.png`）。
- 说明：仓库文档提交（本记录）不改变 Demo 构建内容；线上 `version.json` 的 `sourceCommit` 仍指向运行代码提交 `48812ec`。

## 未包含 / 限制

- 未部署生产，未改动 `main`、生产部署、生产数据库、Supabase、Resend、环境变量或付费额度。
- 真实 Gemini 生图与 `POSTCARDS_IMAGE_ENABLED=true` 保持关闭；明信片云端生成的持久化任务/额度与 Worker 内存 TTL 方案仍待正式上线前单独批准。
- 移动端验证仅为 Playwright 设备模拟，未进行真实 iPhone/Android 实机测试。
- Demo 数据只存在当前浏览器当前源（预览域名）下，不会跨设备同步，清除站点数据即消失。
