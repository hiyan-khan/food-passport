# 美食旅行明信片 V1.0 – Web 开发与预览交付说明

日期：2026-12-31
分支：`development/food-travel-postcards-v1`（从已冻结的 `main` / RC6.26.1 基线 `55a99f09888ac42ef3159c2fc2a73abbf5016616` 创建）
状态：**Web 开发、自动化测试与本地预览已完成，待负责人统一验收；未合并 `main`、未部署生产、未调用付费生图 API、未迁移数据库。**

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
- 官方独立图形 Logo `assets/brand/v1.0/01_Standard_Logo/culipassia_icon_transparent.svg` 由程序嵌入右下/左下（宽度 20%，不透明度 0.62），不重绘、不变造。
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
