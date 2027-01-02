# 美食旅行明信片 V1.0 – Web 开发与预览交付说明

日期：2026-12-31
分支：`development/food-travel-postcards-v1`（从已冻结的 `main` / RC6.26.1 基线 `55a99f09888ac42ef3159c2fc2a73abbf5016616` 创建）
状态：**Web 开发、自动化测试与本地预览已完成，待负责人统一验收；未合并 `main`、未部署生产、未调用付费生图 API、未迁移数据库。**

> 2027-01-02 更新：已完成「美食旅行明信片 V1.0 打卡流程整合整改」，独立工作室入口已替换为打卡成功仪式 + 成品明信片流程；第四节的初始工作室说明为历史交付记录，第六节为整合整改记录。
> 2027-01-02 微调更新：根据负责人体验反馈，打卡照片上限统一为 4 张（多选/分批添加/缩略图/单张删除），打卡成功页精简为「分享、收藏、完成、盖章」四个按钮并将保存图片整合到分享及其回退机制；最新实现、验收与 Demo 预览部署见第七节。
> 2027-01-02 Phase 2 更新：已完成多供应商接入准备、配置说明与本机安全密钥录入方式（Gemini Nano Banana 2.1 优先、Qwen-Image 2.1 Turbo / Wan 2.7 适配保留且阿里云区域为日本东京、统一 Provider 接口、预算/额度守卫、后台切换预留与横向对比工具）；负责人已批准 Gemini 首轮预算 ≤300 日元（先单张 1K 探针，再四种风格），Qwen/Wan 由负责人独立测试美术效果。未配置密钥、未执行真实生成调用。详见 [FOOD-TRAVEL-POSTCARDS-V1-PHASE2.md](./FOOD-TRAVEL-POSTCARDS-V1-PHASE2.md)。

> 2027-01-02 Phase 3 更新：负责人已初步通过四种样稿并批准 Gemini Nano Banana 2.1 为默认模型；两项视觉微调（现代绘本柔和绘本化提示词、漫画/现代绘本正文降字重）已纳入；正式服务候选（任务持久化/断线恢复、私有云存储/收藏/删除/跨设备同步、额度/并发/预算、管理后台 AI 配置与统计、照片隐私授权、受保护测试环境与防 Demo 消耗）已实现并本地验证，**未执行迁移/部署/新的付费调用**，配置方案与预算见 [FOOD-TRAVEL-POSTCARDS-V1-PHASE3.md](./FOOD-TRAVEL-POSTCARDS-V1-PHASE3.md)。

完整产品/技术规范已归档：[FOOD-TRAVEL-POSTCARDS-V1.md](./FOOD-TRAVEL-POSTCARDS-V1.md)（原 `culipassia_v1_0.md` 冻结版）。

## 一、已实现范围

### 1. 共享合同与提示词（`app/postcards/contract.mjs`）
- 四种独立艺术风格：`warm_watercolor`（默认）、`japanese_manga`、`vintage_engraving`、`modern_storybook`，各自拥有独立 Style Module Prompt。
- 系统提示词原样固化「零文字/零日期/零 Logo/零印章」约束，并按 `IMAGE_ONLY` 或 `IMAGE_AND_TEXT` 注入动态留白比例；后端构建 `systemPrompt` + `stylePrompt`，绝不将用户文字交给图像模型渲染。
- 输入模式推导：`EMPTY` 跳过生成、`TEXT_ONLY` 零 AI 调用、`IMAGE_ONLY` 一次生图、`IMAGE_AND_TEXT` 一次生图 + 动态文字区。
- 文本仅做 UTF-8 NFC 正规化与换行统一，不翻译、不改写、不繁简转换、不截断；保留多语言、Emoji 与 RTL 原文。
- 动态文字区：≤2 行预留 24%，3–5 行 32%，≥6 行 40%；实际排版溢出不缩字号、不裁切，画布高度纵向延展，宽度保持 1080px。
- 请求校验覆盖 `checkin_id`、`style_id`、`mode`、`target_canvas`、`images`（角色/顺序/URL/上限 10 张）、`user_text_raw`（最大 8000 字符）与 `brand_overlay`。

### 2. 程序化排版与官方品牌叠加（`app/postcards/render.mjs`、`backgrounds.mjs`）
- 同构纯 SVG 渲染器同时用于 Pages Worker 与 Web 本地预览；文字为真实可选择的 Unicode `<text>`，设置 `direction="auto"`、`unicode-bidi="plaintext"`、各风格专用字体回退栈及暖墨色 `mix-blend-mode:multiply`。
- **TEXT_ONLY**：不虚构 AI 插画，从 4 风格 × 4 变体（16 张）纸纹/抽象装饰素材池确定性选取底图（`assets/postcards/backgrounds/` + `manifest.json`，可重复导出）。
- **IMAGE_ONLY / IMAGE_AND_TEXT**：AI 底图与文字、官方品牌资产严格分层；文字区溢出时在下方无缝延展同风格纸纹，原图保持 4:5 不拉伸。
- 官方独立图形 Logo `assets/brand/v1.0/01_Standard_Logo/culipassia_icon_transparent.svg` 由程序嵌入右下/左下（首轮视觉验收整改后宽度 10% = 108px @ 1080w，为原 216px 的 50%，不透明度 0.62），并与官方本地化 Slogan 组成统一角落品牌签名；不重绘、不变造。
- Worker/API 输出 SVG 中间结果（`image/svg+xml`）；Web 端用浏览器完整字体引擎栅格化为 **1080 × 动态高度 PNG** 下载（`svgImageToPngBlob`）。

### 3. 共用后端接口（`server/postcards.mjs`，已接入 `server/restricted-pages.mjs`）
- `POST /api/v1/postcards/generate`
- `GET /api/v1/postcards/{job_id}`
- `GET /api/v1/postcards/{job_id}/image`
- `POST /api/v1/postcards/{job_id}/regenerate`
- `GET /api/v1/postcards`（当前用户任务列表与当日额度）
- 鉴权复用现有账户 `/api/account/session`（需要已完成注册且无待设置密码的账户会话）；POST 强制同源 `Origin` 与 JSON Content-Type；跨用户任务返回 404；响应均 `no-store` + noindex。
- 每日额度默认 5 次（`POSTCARDS_DAILY_LIMIT` 可配置），超限 429 `daily_limit_reached`。
- 任务并发/异步：存在 `ctx.waitUntil` 时返回 202 `PENDING` 并后台处理；否则同步返回结果。V1 使用 Worker 内存任务表（24h TTL），**不新增数据库迁移**。
- 生图 Provider 封装（`generateGeminiPostcardImage`）：
  - 仅在 `POSTCARDS_IMAGE_ENABLED=true` 且提供 `GEMINI_API_KEY` 时调用；默认/未配置时图片模式 fail-closed 返回 `provider_unavailable`，**TEXT_ONLY 始终可用且零付费 API 成本**。
  - 4:5、`responseModalities:["IMAGE"]`、`imageSize:"1K"`；支持多份 `inlineData` 取最大尺寸；参考图 data URL/公网 HTTPS（拒绝 localhost/内网地址），单图/总量限流。
  - 429/5xx/超时指数退避 `1s → 3s` 最多 2 次重试；安全拦截/空图剥离冗余修饰并按 STRICT RETRY 重试 1 次，必要时回退 `GEMINI_IMAGE_FALLBACK_MODEL`（默认 Pro）；`IMAGE_AND_TEXT` 仍无图时自动降级为 TEXT_ONLY 并保留原文。
  - 模型 ID 与价格按规范标注「待核查」；实际调用仍受 `POSTCARDS_IMAGE_ENABLED` + 密钥双重门禁，未经负责人批准不会产生付费调用。

### 4. Web 入口与工作室（`app/postcards/ui.mjs`、`postcards.css`、`app/shell.mjs`）
- 「我的」页新增明信片卡片：
  - 默认风格选择（4 风格）持久化到 `user.settings.postcardStyleId`，纳入账户快照投影/冲突合并/备份/旧数据迁移（缺省自动归一化为 `warm_watercolor`）。
  - 最近打卡快捷制作与「预览明信片样式」入口（游客/无打卡时可用示例记录本地预览）。
- 明信片工作室（桌面双栏、移动单栏）：
  - 风格切换、原文编辑与字数提示、最多 8 张照片上传与客户端压缩（长边 ≤1280px JPEG）、已有打卡照片自动带入、照片角色（料理/人物/环境）选择与移除。
  - 实时本地 SVG 预览（TEXT_ONLY 为完整排版结果；含图片模式为本地布局预览并明确标注未调用 AI/未上传）。
  - 云端生成时调用共用 API、轮询任务、显示服务端结果、重新生成与 PNG 下载；未登录/未配置 Provider 时优雅回退本地预览并给出说明，不阻断 UI。
  - 三语（中/日/英）完整文案；浅色/深色/跟随系统主题样式；无横向溢出。
- 打卡成功/印章仪式不强制选风格或编辑；风格设置位于个人「我的」页。

## 二、自动化测试结果（本分支）

| 项目 | 结果 |
| --- | --- |
| `node --test tests/postcards.test.mjs tests/postcards-server.test.mjs` | **17/17 通过**：风格/提示词/合同校验、NFC/多语言/Emoji/RTL、动态比例、长文不截断、官方 Logo 嵌入与位置、背景池 16 张、IMAGE_ONLY/IMAGE_AND_TEXT/溢出延展、偏好同步/迁移、鉴权/同源/配额/重试/降级/Provider 重试与模型回退等 |
| `npm.cmd test` | **386/386 通过**（既有回归 + 明信片 Node 专项） |
| `npm.cmd run test:workers` | **7 文件 / 22 项通过**（含 `workers-tests/postcards.spec.mjs` 真实 workerd 路由与生成/图片/降级关闭验证） |
| `npm.cmd run test:built` | **4/4 通过**（含 built worker `/api/v1/postcards/generate` 401 断言） |
| `npm.cmd run test:postgres` | **1/1 通过** |
| `npm.cmd run data:validate` | 通过（238 unique stable IDs / 238 records；246 active + 2 archived；42 local cuisine nodes） |
| `npm.cmd run data:build` | 通过（232 可搜索门店，1 条纪念条目） |
| `node tests/postcards-ui.mjs` | **desktop + mocked cloud 路径 + Pixel 7 全部通过**：卡片/风格持久化、本地 TEXT_ONLY/图文预览、Unicode/长文溢出、照片压缩/角色/移除、真实 1080px PNG 下载、未配置云端时回退、mock 提交/轮询/鉴权图片 URL/重绘、英文界面、日语移动布局无溢出 |
| `node tests/menu-theme-ui.mjs` / `tests/account-brand-ui.mjs` / `tests/alpha-ui.mjs` | 均通过（未破坏既有主题、菜单、账户图标与游客流程） |

> 测试中所有图像 Provider 均为注入的 mock；**没有调用真实 Gemini API 或产生付费额度**。以上为本地/模拟验证，不等同真实 iPhone/Android 验收。

## 三、配置与安全边界

| 配置 | 默认 | 说明 |
| --- | --- | --- |
| `POSTCARDS_ENABLED` | 开启（仅显式 `"false"` 关闭） | 关闭时接口返回 503 `postcards_unavailable`；未修改任何 Cloudflare 环境变量 |
| `POSTCARDS_IMAGE_ENABLED` | 关闭 | 必须显式 `"true"` 才允许调用生图 Provider；当前未设置 |
| `GEMINI_API_KEY` | 未设置 | 仅存在于后续获批的密钥配置；本轮未读取/写入/调用 |
| `GEMINI_IMAGE_MODEL` / `GEMINI_IMAGE_FALLBACK_MODEL` | `gemini-3.1-flash-image` / `gemini-3-pro-image`（待核查） | 模型快照与计费上线前需负责人核查确认 |
| `POSTCARDS_DAILY_LIMIT` | 5 | 每账户每日生成/重绘上限 |

- 未启用生产统一账户/原生接口，未修改生产环境变量、数据库、Auth、RLS、管理密码或隐藏入口。
- 参考图 URL 拒绝私网/非 HTTPS；任务与图片接口按用户隔离；请求体 16MB 上限；错误响应不暴露上游密钥或图像内容。
- TEXT_ONLY 完全本地程序排版，零付费 API 调用。

## 四、分支预览交付

- 分支：`development/food-travel-postcards-v1`（代码提交 `ced0b532113835863e7d03615657c693b64b7a80`；远端已推送）。
- Cloudflare Pages `food-passport-preview` 自动分支预览部署：`08ec1df8-b039-43b1-95df-57c5c0f458ac`（queued/initialize/clone_repo/build/deploy 全部成功）。
  - 固定地址：`https://08ec1df8.food-passport-preview.pages.dev/`
  - 分支别名：`https://development-food-travel-post.food-passport-preview.pages.dev/`
- 预览站整体保持 Cloudflare Access 保护（匿名根路径与 `/version.json` 均 302）；Preview 的四个 `ACCOUNT_*` 开关仍为 `false`，未修改 Preview/Production 环境变量、Access、生产部署或数据库。
- 预览验收路径：使用授权进入后打开应用 →「我的」→「美食旅行明信片」卡片 → 选择默认风格并保存 →「预览明信片样式」→ 编辑多语言文字/切换风格/上传照片 → 查看本地 TEXT_ONLY 或图文布局预览 → 下载 1080px PNG。当前预览未配置图像 Provider 与账户开关，云端 AI 生成按钮会优雅回退本地预览，不会产生付费调用。
- 后续仅文档提交会由 GitHub 集成自动更新分支别名到同代码内容的新部署（构建内容一致）；本记录对应代码提交 `ced0b53`。

## 五、已知限制与后续待批准事项

1. **付费 API 未实调**：真实 Gemini 模型 ID、价格、额度与视觉质检/OCR 服务未核查、未联调；需负责人单独批准额度与密钥后方可启用 `POSTCARDS_IMAGE_ENABLED`。当前未接入独立 OCR/视觉质检模型，已通过提示词、重试、降级与错误路径覆盖。
2. **任务存储为 Worker 内存**：多 isolate/重启不共享任务与每日额度；正式上线前需另行批准 Durable Object/KV/数据库方案或外部队列；本轮无数据库迁移。
3. **服务端输出 SVG、Web 栅格化 PNG**：Cloudflare Worker 运行时无法直接运行 Playwright/Pango；V1 Web 以 SVG 为排版中间件并由浏览器生成 1080px PNG。Android/iOS 若需服务端直出 PNG，需要另行批准独立渲染服务。
4. **预览环境**：分支自动预览 `food-passport-preview` 的现有 Preview 配置不含图像 Provider，账户开关仍为 `false`；游客可在「我的」使用本地示例预览与 TEXT_ONLY PNG；真实云端生成路径需本地 mock/单元测试或后续配置隔离账户预览后验收。
5. 未合并 `main`、未部署生产、未冻结为本发布版本；待负责人统一验收。

## 六、V1.0 打卡流程整合整改（2027-01-02）

代码提交：`d483eea970161dade7919148f859458967e3b577`（`Integrate postcard ceremony into check-in flow`，分支 `development/food-travel-postcards-v1`）。

### 1. 打卡与成功仪式
- 餐厅详情打卡表单保留日期、可选照片与可选感想；不再出现艺术风格选择、照片角色/内容分类或独立复杂工作室入口。默认风格仍在「我的」明信片卡片的偏好项中设置，打卡时自动读取 `user.settings.postcardStyleId`。
- 打卡成功后立即弹出成功仪式页（徽章/光环/星点简洁动画，遵循 `prefers-reduced-motion`），展示餐厅、日期、解锁护照与新印章数量，并始终提供「领取印章」入口（存在待领取印章时）。
- 新增请求级幂等键：同一提交使用 `requestId`，`recordVisit` 对重复请求返回原打卡记录而不重复新增访问、印章或护照；`placeAward` 继续只允许 `pending` 印章放置，重复确认不会重复发放。
- 点击「领取印章」会关闭仪式与餐厅详情，进入沉浸式护照并直接打开待领取印章的定位盖章对话框；盖章、关闭/跳过或生成失败均不回滚已成功的打卡及印章权益。

### 2. 自动明信片与成品展示（`app/postcards/`）
- 有照片/文字时按共享 `derivePostcardMode` 自动进入生成：仅有照片 → `IMAGE_ONLY`；仅有文字 → 程序排版 `TEXT_ONLY`（不调用 AI）；图文都有 → `IMAGE_AND_TEXT`；两者都没有 → 正常完成打卡，不生成空明信片。
- Demo Mode (`localOnly: true`) 全程只做本地排版模拟，不调用 `/api/account/*` 或 `/api/v1/postcards/*`，并在仪式与成品查看器中明确标注「演示模式：本地排版模拟生成，未使用真实 AI」；图片模式以程序化边框/色调叠层模拟本地排版，不伪装成 AI 插画。
- 成品区域以一张完整明信片为主，提供：保存 PNG（1080px 宽、长文动态高度）、分享（Web Share API 文件分享，不支持时给出保存后分享的明确提示）、收藏/取消收藏、重新生成（Demo 本地切换纸纹/模拟变体，云端路径保留原服务端幂等/额度逻辑；重新生成失败保留当前成品）。
- 程序化品牌层在官方图形 Logo 旁叠加本地化官方 Slogan（中/日/英），Logo 108px 与 Slogan 组成低调统一的角落品牌签名；不显示模型名、分辨率、内部模式名等调试信息。
- 收藏的明信片以轻量记录保存在本地用户状态 `postcards`（访问 ID、风格、模式、生成轮次），随备份/迁移校验并随删除打卡清理；按设备本地数据设计，不进入现有云账户快照体积/字段契约，跨设备同步时由 `attachLocalPhotos` 保留本机收藏，避免影响 `schemaVersion=3`/Postgres 校验。
- 「我的」页面移除了原可视化编辑/示例工作室入口；改为默认风格偏好 + 收藏明信片列表，点击只打开成品查看器（无风格/文字/照片编辑控件）；到访历史只对含照片或文字的打卡提供「查看明信片」。

### 3. 本轮回归结果

| 项目 | 结果 |
| --- | --- |
| `npm test` | **396/396 通过**（含新增 `tests/postcard-integration.test.mjs` 4 项：打卡幂等、收藏/备份/云快照隔离、Logo+Slogan 与本地模拟变体、重复盖章防护） |
| `npm run test:workers` | 7 文件 / **22 项通过** |
| `npm run test:built` | **4 项通过**（非 Demo 结构产物，无 `demo/`） |
| `npm run test:postgres` | **1 项通过** |
| `npm run data:validate` / `data:build` | 通过（238 unique stable IDs；232 可搜索门店） |
| `node tests/postcards-ui.mjs`（Demo 构建） | **全通过**：真实浏览器从餐厅详情开始，覆盖自动默认风格、图文/纯图/纯文/空内容、重复提交、保存 PNG、文件分享（stub）与不支持回退、收藏/取消收藏、重新生成、领取印章并完成沉浸式护照盖章、复制单确认、成品查看器、失败重试、加载中跳过/关闭仪式/直接关闭页面、en-US 浅色与 ja-JP Pixel 7 深色；全程无 `/api` 请求与错误 |
| `node tests/demo-mode-ui.mjs`（Demo 构建） | **全通过**：隔离正式本地档案、模拟身份、免登录首本护照、打卡+成功仪式+本地明信片、领取/放置/重印、重置清空 postcards 且保留语言/主题、Pixel 7 日文布局；零账户/明信片 API 请求 |
| `node tests/menu-theme-ui.mjs` / `tests/account-brand-ui.mjs` / `tests/alpha-ui.mjs` | 均通过 |

> 浏览器测试中的 Web Share 为脚本 stub，移动端为 Playwright Pixel 7 设备模拟，不等同真实 iPhone/Android 实机；真实 Gemini 生图与付费 API 保持关闭。

### 4. Demo 预览站更新（不涉及生产）

- 构建：`FOOD_PASSPORT_DEMO_MODE=1 node scripts/build-restricted.mjs`；`build=b4dad2b7dbae5b49763f`、`demoMode=true`、`sourceCommit=d483eea970161dade7919148f859458967e3b577`，937 个文件；临时静态包 ZIP SHA-256：`5d9171d18c5c352521b573b3e821f5bdf8b5a21a81162304c728c41e21688557`。
- 以现有 Pages 直传项目 `food-passport-demo-preview` 更新（临时目录、`wrangler pages deploy . --no-bundle`、未改项目配置/Access/环境变量/生产项目）：
  - 稳定入口：`https://food-passport-demo-preview.pages.dev/`
  - 固定部署：`https://2ceb0f77.food-passport-demo-preview.pages.dev/`
  - Deployment ID：`2ceb0f77-add0-4577-b44f-a75a8a37ec73`
  - 上一 Demo 回滚部署：`eda8a058-6965-47f1-bfbe-a7a7b5add398`（固定地址 `https://eda8a058.food-passport-demo-preview.pages.dev/`）
- 线上 Playwright 无头验收（真实站点、桌面 zh-CN 与 Pixel 7 模拟 ja-JP）：从餐厅详情打卡 → 成功仪式 → 本地模拟明信片 → 保存 PNG/分享/收藏/重新生成 → 领取印章并进入沉浸式护照盖章 → 成品查看器；全程无 `/api/*` 请求、无 4xx/5xx、无控制台错误，截图见 `C:\Users\Administrator\AppData\Local\Temp\opencode\demo-live-integration-shots\`。
- 正式项目 `food-passport` 未改动，最新生产部署仍为 `adf1d052-4dd9-4b76-9cd4-382df23af78a`；`culipassia.com` / `foodpassport.net` 仍为 RC6.26.1 build `ad515367bb90950d150b` 且无 `demoMode`。

## 七、负责人体验微调：照片上限 4 张与成功页精简（2027-01-02）

代码提交：`3fef104bfa3998f439c71e12fb877c50331424b4`（`Refine check-in photos and ceremony actions`）。本轮仅调整以下两项，未重构其他已验收功能。

### 1. 打卡照片最多 4 张
- 打卡照片输入改为 `multiple`，支持一次多选、分批添加、最多 4 张；显示 `N/4` 简洁数量提示，缩略图网格预览并支持单张删除；超过上限时忽略多余照片并提示「最多可添加 4 张照片。」。
- 访问记录新增 `photos` 数组（最多 4 张本地 data URL），保留 `photoData` 首张字段兼容既有打卡记录与旧逻辑；`validateUserState` 校验 `photos` 上限与格式；账户云快照仍不包含照片，同步时 `attachLocalPhotos` 恢复本机全部照片。
- 明信片合同 `POSTCARD_MAX_IMAGES` 统一为 **4**，前端请求、后端请求校验与相关测试统一为最多 4 张；系统提示词明确由 AI 自主理解全部已选照片中的人物、料理与环境并重新构图，不要求用户手动分类。
- Demo 本地模拟生成使用全部已选照片：1 张保持原单图布局；2 张并排；3 张左大右双格；4 张 2×2 网格，由程序化矢量排版模拟，仍清楚标注未使用真实 AI。
- 三语打卡照片标签更新为最多 4 张（`照片（可选，最多 4 张…）` / `写真（任意、最大 4 枚…）` / `Photos (optional, up to 4…)`），新增缩略图移除 aria 与超限提示三语文案。

### 2. 打卡成功页面精简
- 成功页仅保留四个按钮：**分享**、**收藏**、**完成**、**盖章**；移除独立的「保存图片」「重新生成」「重试」「跳过」按钮与右上角关闭按钮（保留 Esc/点击遮罩关闭，底部「完成」关闭）。
- 分享与收藏并排；完成与盖章固定于底部；「领取印章」改名「盖章」并作为金色主要操作按钮。无明信片时仅显示完成与盖章；无可领取印章时不渲染盖章按钮（仅有完成）。
- 图片保存能力整合进分享流程：系统 Web Share 可用时分享 PNG 文件；不支持系统分享（或分享调用失败且非用户取消）时自动下载保存 PNG 并给出明确提示。查看器保留原有保存/分享/收藏/重新生成按钮，不影响已有收藏查看流程。
- 精简成功页纵向空间与冗余文案：移除副标题与顶部 kicker、缩小徽章与间距、精简印章提示文案、收紧结果框与按钮高度/网格，优先保证手机端一屏内完成操作。
- 生成失败、加载中关闭仪式或直接关闭页面仍完整保留已保存的打卡与印章权益；点击「盖章」仍直接进入沉浸式护照定位盖章，`placeAward` 防重复发放逻辑不变。

### 3. 本轮验证结果

| 项目 | 结果 |
| --- | --- |
| `npm test` | **397/397 通过**（新增多照片存储/备份/同步恢复校验用例） |
| `npm run test:workers` | 7 文件 / **22 项通过** |
| `npm run test:built` | **4 项通过** |
| `npm run test:postgres` | **1 项通过** |
| `npm run data:validate` / `data:build` | 通过 |
| `node tests/postcards-ui.mjs`（Demo 构建） | **全通过**：桌面 zh-CN 深色（4 张照片多选/分批/缩略图/删除/计数、全部照片进入本地明信片、成功页仅 4 按钮及布局、系统分享 stub 与保存回退 PNG、收藏、盖章/沉浸式护照放置、查看器、无印章时隐藏盖章按钮、失败/加载中关闭/关闭页面）、空内容独立场景、en-US 浅色与 Pixel 7 ja-JP 深色（2 张照片计数与缩略图、四按钮布局、分享回退保存 PNG、无横向溢出）；全部零 `/api` 请求与错误 |
| `node tests/demo-mode-ui.mjs`（Demo 构建） | **全通过**：隔离档案、模拟身份、免登录护照、打卡成功仪式四按钮、分享回退保存 PNG、收藏、查看器重生成、盖章放置、重置保留语言/主题与清空状态；Pixel 7 日文布局；零 API 请求 |
| `node --test tests/postcards.test.mjs tests/postcard-integration.test.mjs tests/account.test.mjs` | 通过（含 `POSTCARD_MAX_IMAGES=4`、4 张合法/5 张拒绝、2/3/4 张渲染、旧单图兼容与云同步恢复） |
| `node tests/menu-theme-ui.mjs` / `tests/account-brand-ui.mjs` / `tests/alpha-ui.mjs` | 均通过 |

### 4. Demo 预览站更新（不涉及生产）

- 构建：`FOOD_PASSPORT_DEMO_MODE=1 node scripts/build-restricted.mjs`；`build=f97143068687061b4974`、`demoMode=true`、`sourceCommit=3fef104bfa3998f439c71e12fb877c50331424b4`，937 个文件；临时静态包 ZIP SHA-256：`f782b5cc0f689779764470cac22b287fc76f8bf93cbe0a219a5d04e2a545f7b2`。
- 使用现有 Pages 直传项目 `food-passport-demo-preview` 从独立临时目录执行 `wrangler pages deploy . --no-bundle` 更新（未改项目配置/Access/环境变量/生产项目）：
  - 稳定入口：`https://food-passport-demo-preview.pages.dev/`
  - 固定部署：`https://a2a6fa62.food-passport-demo-preview.pages.dev/`
  - Deployment ID：`a2a6fa62-645e-40e4-abd5-c61651fdefa7`
  - 回滚基线：上一 Demo 部署 `2ceb0f77-add0-4577-b44f-a75a8a37ec73`（固定地址 `https://2ceb0f77.food-passport-demo-preview.pages.dev/`，源码 `d483eea`）
- 线上 Playwright 无头验收（真实站点，非真实手机）：
  - 桌面 zh-CN：从餐厅详情选择 4 张照片（多选/分批/删除/计数）→ 成功页四按钮与分享回退保存 1080px PNG / 收藏 / 盖章并进入沉浸式护照放置 → 「我的」成品查看器；无 `/api/*` 请求、无 4xx/5xx、无控制台错误。
  - Pixel 7 设备模拟 ja-JP 浅色：2 张照片计数与缩略图 → 日文成功页四按钮与本地模拟标注 → 分享回退保存 PNG → 盖章放置 → 成品查看器无溢出；无 `/api/*` 请求、无 4xx/5xx、无控制台错误。
  - 截图证据：`C:\Users\Administrator\AppData\Local\Temp\opencode\demo-live-micro-shots\`（`live-desktop-checkin-photos.png`、`live-desktop-ceremony.png`、`live-desktop-viewer.png`、`live-mobile-ceremony-ja.png`、`live-mobile-viewer-ja.png`）。
- 正式项目 `food-passport` 与生产域名未改动：最新生产部署仍为 `adf1d052-4dd9-4b76-9cd4-382df23af78a`，`culipassia.com` / `foodpassport.net` 仍为 build `ad515367bb90950d150b` 且无 `demoMode`。

## 八、Phase 2 多供应商接入准备（2027-01-02，待负责人批准）

- 技术方案与配置说明已归档：[FOOD-TRAVEL-POSTCARDS-V1-PHASE2.md](./FOOD-TRAVEL-POSTCARDS-V1-PHASE2.md)；本地配置模板：`docs/postcards-phase2.env.example`。
- 已实现统一 Provider 接口与目录：`server/postcards/core.mjs`、`config.mjs`、`providers/{gemini,qwen,wan,index}.mjs`；Gemini 默认模型更新为 `gemini-nano-banana-2.1`（`x-goog-api-key` 请求头、默认禁用同供应商回退），新增 Qwen-Image 2.1 Turbo 与 Wan 2.7 Image 适配器。
- 已实现运行时 Provider/模型/分辨率/每日额度/总预算配置解析（支持无密钥后台覆盖对象）、图片任务预算预占与 `budget_exhausted`（HTTP 402）守卫、不自动跨供应商重试；未改动前端交互、未配置任何真实密钥、未调用真实 API、未部署生产。
- 已新增离线预检/受控对比脚本 `scripts/postcards-provider-benchmark.mjs`（默认 dry-run，无网络；Gemini 真实执行需 `--execute --approve`、照片目录及 300 日元上限；Qwen/Wan 东京无免费额度假设，保留适配供负责人独立测试，仅显式 `--allow-paid --max-budget-jpy` 可运行）及 `tests/postcards-providers.test.mjs` mock 测试。
- 已新增一次性本机 Gemini Key 录入脚本 `scripts/postcards-key-intake.mjs`：仅监听 `127.0.0.1`、30 分钟有效、提交即失效、密码框输入且不回显/记录 Key，写入仓库外 `%USERPROFILE%\.food-passport\postcards-phase2.env`（限制权限），并写入本机 Gemini 1K / 300 日元探针门禁。
- 待负责人操作：核对 AI Studio 项目/Billing Tier 与 9,583 日元 Prepay 余额归属并保持 Auto-reload 关闭；运行本机 Key 录入脚本完成 Gemini Key 配置；随后先执行单张 1K 探针，确认调用成功、账单扣费与生成效果后再执行四种正式风格。Qwen/Wan 适配保留，由负责人独立测试美术效果。
