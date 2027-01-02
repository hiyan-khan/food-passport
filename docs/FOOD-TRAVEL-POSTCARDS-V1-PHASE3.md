# Culipassia｜美食旅行明信片 V1.0 Phase 3 正式服务建设候选方案与审批清单

> **后续状态（2027-01-03，Phase 4）**：本方案已由 [Phase 4 单风格终稿规范](./FOOD-TRAVEL-POSTCARDS-V1.md) 与 [Phase 4 联调/真实测试报告](./FOOD-TRAVEL-POSTCARDS-V1-PHASE4.md) 落地：用户端四风格选择已归档，统一为手绘旅行手账；迁移脚本仅执行于隔离旧 dev Supabase（`cvamoknezejnuqloxpat`，非生产库）；独立单密码测试站已部署于 `food-passport-postcards-test.pages.dev`；生产库/正式站/Demo 未改动。本文保留为 Phase 3 候选方案与审批追溯记录。
>
> **日期**：2027-01-02（JST）  
> **分支**：`development/food-travel-postcards-v1`（基线 `cc7768e`）  
> **当前状态**：**候选代码与本地测试已完成；未部署生产或 Demo；未执行 Phase 3 数据库迁移；未创建云端私有存储桶；未产生新的付费 AI 调用。**  
> **审批门禁**：新增云存储/数据库迁移、独立受保护测试环境部署与 Phase 3 真实 AI 测试预算需负责人集中批准后执行。未获批准不修改生产环境、不调用付费服务、不充值。

---

## 一、交付范围与审批事项摘要

| 事项 | 当前状态 | 需负责人批准/确认 |
| :--- | :--- | :--- |
| 任务持久化、断线恢复、收藏/删除、额度/并发/预算、后台配置与统计、隐私授权 | 代码、迁移脚本与本地/Workers/构建/浏览器验证已完成 | 审阅候选代码与配置方案 |
| Supabase 数据库迁移（新 schema/表/RPC） | 仅新增 `supabase/migrations/20270103000000_postcard_phase3.sql`，**未执行** | 批准后由负责人在主账户 Supabase 项目执行 |
| 私有云端图片存储（Supabase Storage 私有桶） | 迁移内含建桶语句，**未创建桶**；代码只通过服务端代理访问 | 批准后建桶并确认现有 Supabase 套餐容量/费用归属 |
| 独立受保护测试环境 | 环境门禁/白名单/防 Demo 匿名消耗代码已完成；**未创建项目、未部署** | 批准后创建独立测试项目与环境变量，不触碰 `food-passport`/`culipassia.com` |
| Phase 3 真实 AI 生成验收 | 本地/浏览器使用 mock provider 跑通完整 UI→HTTP→任务→成品链路；**未发起新的付费 Gemini 调用** | 批准 Phase 3 测试预算上限（建议 **≤100 日元**）及测试照片 |
| Qwen / Wan | 适配代码保留；后台默认仅允许 Gemini，Qwen/Wan 禁用 | 暂不启用；后续另行批准 |

---

## 二、负责人首轮视觉验收后的两项微调（已纳入代码，不重新生成现有四张样稿）

现有四张原始插画与成品保持原样（SHA-256 见 `docs/FOOD-TRAVEL-POSTCARDS-V1-PHASE2-VISUAL-ACCEPTANCE.md`），未产生新调用。

1. **现代绘本提示词强化**（`app/postcards/contract.mjs` 与 `docs/FOOD-TRAVEL-POSTCARDS-V1.md`）：
   - 由偏「编辑插画」调整为「柔和绘本插画」：强调柔和哑光水粉/干刷色块、圆润轮廓、概括化人物造型与温柔绘本表情，明确 `not manga linework or sharp G-pen ink`，并保留禁止拼贴/网格/写实剪贴、独立艺术语言的约束。
2. **日系漫画与现代绘本正文降字重**（`POSTCARD_TEXT_STYLES`）：
   - `japanese_manga.fontWeight` 由 `600` 降为 `400`；
   - `modern_storybook.fontWeight` 由 `600` 降为 `400`；
   - 对齐、边距、行高、装饰保持上一轮视觉基线；现有成品不重排。

---

## 三、八项 Phase 3 目标的实现与验证

### 3.1 明信片生成任务持久化与断线恢复

- 新增 `server/postcards/persistence.mjs`：
  - 默认内存仓储 + 迁移后的 Supabase 持久化仓储（新 RPC `fp_postcard_reserve_job` / `update_job` / `get_job` / `list_jobs` / `delete_job` / `user_usage`）；
  - 任务在调用图片模型前先以 `PENDING` 落库，再原子更新为 `PROCESSING` / `SUCCEEDED` / `FAILED`；记录 provider/model/resolution、估算费用、耗时、`usage`、结果元数据与私有 SVG 对象键；
  - 支持客户端幂等键 `client_request_id`：网络中断重试复用同一任务，不重复扣额度/预算、不重复调用付费模型；
  - 超时未完成的 `PROCESSING` 任务（默认 5 分钟）在读取或下一次预留时标记 `FAILED / provider_timeout`，**不自动重试或再次计费**；
  - 客户端 `app/postcards/ui.mjs` 在打开打卡仪式/查看器时先按 `checkin_id` 恢复已有任务（进行中轮询、已成功直接显示），已收藏明信片按 `jobId` 直接读取云端结果，避免断线/刷新/重新打开时重复生成扣费；重新生成才显式创建新任务。
- 验证：`tests/postcards-phase3.test.mjs` 覆盖跨 handler/isolate 交接、幂等重放、对象存储读取与陈旧任务失败；`tests/postcards-phase3-ui.mjs` 覆盖第二设备打开已收藏明信片不触发新 AI 调用。

### 3.2 私有云端图片存储、收藏、删除与跨设备同步

- 私有存储：Supabase Storage 私有桶 `culipassia-postcards-private`（迁移内 `public=false`，无 anon/authenticated 策略；仅 Worker 服务端密钥读写）。
- 访问方式：成品图片只通过同源认证路由 `GET /api/v1/postcards/:job_id/image` 返回，绝不暴露公开对象 URL；响应头保持 `Cache-Control: no-store` 与 `Cross-Origin-Resource-Policy: same-origin`。
- 收藏 API：`POST /api/v1/postcards/:job_id/favorite`、`GET /api/v1/postcards/favorites`、`DELETE /api/v1/postcards/:job_id/favorite`；收藏记录写入 `fp_postcards.favorites`，按用户隔离。
- 删除 API：`DELETE /api/v1/postcards/:job_id` 同时删除私有 SVG 对象、收藏关联并清空请求/结果/用量内容字段，仅保留不可逆的计费估算数值用于保守预算核算；删除后再访问返回 404。
- 跨设备同步：客户端登录后调用 `GET /api/v1/postcards/favorites` 合并云端收藏到本地；本地已有云端 `jobId` 但云端已删除的记录自动移除；收藏/取消收藏/删除同步至服务端；账号删除时（开启云存储配置后）额外调用私有存储前缀清理，避免遗留成品。
- UI：保持既有右侧查看/保存/分享/收藏/重生成流程；在已收藏列表增加低调的删除按钮与确认提示，三语/深浅色沿用既有视觉系统。

### 3.3 服务端额度、并发和预算控制

- 额度：默认每日额度由后台配置/环境变量决定，单用户覆盖写入 `fp_postcards.user_limits`；按 UTC 自然日校验（与既有配额日期一致）。
- 并发：默认每用户最大并发任务 `1`（可配置 1–10），由 `fp_postcard_reserve_job` 在事务内检查 `PENDING/PROCESSING` 数量，超限返回 `429 concurrency_limit_reached`。
- 预算：付费图片任务在调用前按估算价格预占；累计估算费用超过全局预算上限返回 `402 budget_exhausted`；`TEXT_ONLY` 仍免费且不调用 AI；真实账单仍以供应商控制台为准。
- 所有拒绝（额度/并发/预算/受限测试环境/缺少授权）均发生在调用 AI Provider 之前，不消耗费用；测试断言 Provider 请求次数为 0 或 1。

### 3.4 管理后台 AI 服务管理

- 后台 API（沿用既有管理员密码会话 + CSRF，生产控制台路由）：
  - `GET /admin/api/postcards/overview?range=today|yesterday|week|month|all`
  - `POST /admin/api/postcards/config`
  - `POST /admin/api/postcards/limits`
- 页面：`console/public/postcards-ui.mjs`（导航「明信片 AI / ポストカード AI / Postcard AI」），支持三语与深浅色，展示：
  - AI 生图切换开关、供应商/模型/分辨率、默认每日额度、最大并发、全局预算上限、估算汇率；
  - 当前生效配置、环境变量/迁移就绪状态（不显示任何密钥/Base URL）；
  - 任务总数、成功率、平均耗时、今日/区间估算费用、失败原因、按供应商/模型分组、每日趋势；
  - 用户用量与单独额度设置/清除（`fp_postcards.user_limits`）；
  - 配置与额度操作审计（`fp_postcards.audit`）。
- 供应商范围：默认仅允许 Gemini；Qwen/Wan 保留目录与适配代码但在后台显示为未启用，除非显式批准候选供应商开关。运行时配置由 `GET fp_postcard_admin_get_config` 缓存读取；读取失败时付费图片生成 **fail-closed**；配置/统计均不返回 API Key。

### 3.5 用户上传照片隐私、授权提示与删除机制

- **原始照片不持久化**：请求内参考照片仅在 Worker 内存中临时发往 AI Provider 绘制插画；数据库 `request_json` 仅保存打卡 ID、风格、模式、原文、参考图数量与授权版本，经过 `sanitizePostcardJobInput` 明确剔除 `images`/Base64；不创建参考图对象。
- **授权提示**：打卡表单照片区下方新增三语隐私提示与隐私政策链接；客户端生成请求附带 `photo_processing_consent: true` 与 `client_request_id`；受保护测试环境可开启 `POSTCARDS_REQUIRE_PHOTO_CONSENT=true` 强制校验，缺失时返回 `400 photo_consent_required`。
- **删除机制**：单张明信片删除（API + 管理后台收藏列表按钮）、取消收藏、删除打卡时尽力清理云端成品、删除账户时触发私有存储前缀清理；数据库表通过 `auth.users(id) on delete cascade` 随账户删除级联清除。
- **隐私政策**：`data/global/about.json` 三语隐私政策已补充明信片照片临时处理、私有云成品存储、删除与 Demo 不调用付费 AI 说明（生成的 `/privacy.html` 与 `/privacy` 保持既有构建方式）。

### 3.6 受保护独立测试环境与公开 Demo 防滥用

- 代码内置双层门禁：
  1. **Demo 主域名硬阻断**：默认拦截 `food-passport-demo-preview.pages.dev`（及其子域）上所有 `/api/v1/postcards` 请求，返回 `403 postcards_api_disabled`，即使误配付费密钥也无法被匿名 Demo 消耗；`POSTCARDS_BLOCKED_HOSTS` 可追加。
  2. **受保护测试环境**：`POSTCARDS_PROTECTED_TEST_ENABLED=true` 时必须同时满足：请求 Host 在 `POSTCARDS_ALLOWED_HOSTS` 白名单内；已登录账户（现有账户会话）；用户邮箱或 UID 在 `POSTCARDS_TEST_ALLOWED_EMAILS` / `POSTCARDS_TEST_ALLOWED_UIDS` 白名单内；白名单缺失时 fail-closed（503）。不满足返回 `403 image_generation_restricted`，不进入额度/预算预留、不调用 AI。
- 独立测试环境建议（待批准后创建，不触碰生产）：
  - 独立 Cloudflare Pages 项目（提议 `food-passport-postcards-test`）及独立测试主机名，**不得**使用正式 `food-passport` 项目、`culipassia.com` 或 Demo 预览项目；
  - Cloudflare Access 仅允许负责人与批准测试者；
  - 配置 `POSTCARDS_CLOUD_STORAGE_ENABLED=true`（需先执行迁移）、`POSTCARDS_PROTECTED_TEST_ENABLED=true`、`POSTCARDS_ALLOWED_HOSTS=<测试主机>`、`POSTCARDS_TEST_ALLOWED_EMAILS=<批准测试邮箱>`、`POSTCARDS_REQUIRE_PHOTO_CONSENT=true`、`POSTCARDS_IMAGE_ENABLED=true`、`POSTCARDS_PROVIDER=gemini`、`POSTCARDS_TOTAL_BUDGET_JPY=100`、`POSTCARDS_DAILY_LIMIT=5`、`POSTCARDS_MAX_CONCURRENT=1`、`POSTCARDS_AI_ENABLED=true`；`POSTCARDS_ENABLE_CANDIDATE_PROVIDERS` 保持未设置；
  - 本机 Gemini Key 仍只位于仓库外安全文件/Worker Secret，不写入仓库或聊天。

### 3.7 三语、深浅色及移动端流程验收

`tests/postcards-phase3-ui.mjs`（本地非 Demo 构建 + 进程内真实 Postcard BFF + mock provider，无付费网络调用）已通过：

1. **桌面 zh-CN 深色**：2 张照片 + 原文 `IMAGE_AND_TEXT` → 私密云端成品、收藏、跨设备同步、重新打开不重复调用 AI、删除；
2. **移动 Pixel 7 ja-JP 深色**：1 张照片 `IMAGE_ONLY`，验证日文隐私提示、布局不溢出；
3. **桌面 en-US 浅色**：纯文字 `TEXT_ONLY`，验证 AI Provider 调用次数不增加、无虚构插画、英文隐私提示；
4. 已加载截图/DOM 断言验证三语、深浅色和移动端完整交互流程，保持现有 4 按钮仪式、4 张照片上限、查看器、收藏与删除。

### 3.8 多场景稳定性验证

- 本地/自动化场景：`IMAGE_AND_TEXT`、`IMAGE_ONLY`、`TEXT_ONLY`、2 张照片、1 张照片、纯文字、幂等重放、并发拒绝、预算拒绝、陈旧任务失败、跨设备收藏、删除清理均通过。
- 真实用户不同照片/真实 AI 稳定性矩阵（需批准预算与提供额外测试照片，见第六节）尚未执行；不将 mock 验证宣称为真实 AI 验收。

---

## 四、新增云服务、数据库迁移与配置方案（等待批准）

### 4.1 迁移与私有桶

- 迁移文件：`supabase/migrations/20270103000000_postcard_phase3.sql`（**仅新增，未执行**）。
- 内容：
  - 新建 schema `fp_postcards`，表 `jobs`、`favorites`、`user_limits`、`service_config`、`audit`；
  - 唯一索引保证 `(user_id, client_request_id)` 幂等；
  - 创建私有 Storage 桶 `culipassia-postcards-private`（`public=false`）；
  - 新增 12 个 `public.fp_postcard_*` security definer 函数，撤销 `public/anon/authenticated` 执行权，仅授权 `service_role`；
  - 表数据仅 `service_role` 可读写；原始上传照片无任何存储列/对象路径。
- 已使用本地 PGlite 对迁移与核心 RPC（预留/幂等/更新/收藏/配置/用户额度/统计/删除）做过语法与行为冒烟验证；**未在云端 Postgres 执行**。执行前需负责人批准。
- 迁移执行后验证：表/函数存在；bucket 为 private；`anon`/`authenticated` 无表/RPC 权限；Worker 服务端密钥可调用 RPC 且不暴露给前端。

### 4.2 环境变量/密钥清单（仅受保护测试环境；不改生产）

模板文件：`docs/postcards-phase3.env.example`（复制到独立测试项目变量/密钥，真实值不入库）。

| 变量 | 测试环境建议值 | 说明 |
| :--- | :--- | :--- |
| `POSTCARDS_ENABLED` | 保持默认开启 | 明信片 BFF 总开关 |
| `POSTCARDS_CLOUD_STORAGE_ENABLED` | `true`（迁移后） | 启用 Supabase 持久化与私有桶；为 `false` 时保持现有内存行为 |
| `POSTCARDS_STORAGE_BUCKET` | `culipassia-postcards-private` | 私有桶名称，禁止 public |
| `POSTCARDS_PROTECTED_TEST_ENABLED` | `true` | 强制 Host + 测试用户白名单 |
| `POSTCARDS_ALLOWED_HOSTS` | 独立测试主机名 | 精确匹配 host（含端口若本地测试） |
| `POSTCARDS_TEST_ALLOWED_EMAILS` / `..._UIDS` | 负责人批准邮箱/UID | 至少配置一项；否则 fail-closed |
| `POSTCARDS_REQUIRE_PHOTO_CONSENT` | `true` | 强制照片处理授权字段 |
| `POSTCARDS_AI_ENABLED` | `true` | 后台 AI 服务开关的环境总闸；后台可再关闭 |
| `POSTCARDS_IMAGE_ENABLED` | `true`（仅批准后） | 付费图片调用总门禁 |
| `POSTCARDS_PROVIDER` | `gemini` | Qwen/Wan 暂不启用 |
| `POSTCARDS_TOTAL_BUDGET_JPY` | `100` | 全局估算预算硬上限 |
| `POSTCARDS_DAILY_LIMIT` | `5` | 默认每账户每日额度 |
| `POSTCARDS_MAX_CONCURRENT` | `1` | 每账户最大并发任务 |
| `POSTCARDS_FX_USD_JPY` | `150` | 估算汇率（非实际扣款） |
| `GEMINI_API_KEY` | 仅 Worker Secret | 不写入仓库/聊天/日志 |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | 现有账户项目 | 服务端 RPC/私有桶访问，绝不输出到客户端 |
| `POSTCARDS_BLOCKED_HOSTS` | 可选追加 | 默认已拦截 Demo 预览项目主机 |
| `POSTCARDS_ENABLE_CANDIDATE_PROVIDERS` | 不设置 | 保持 Qwen/Wan 后台禁用 |

### 4.3 存储与云费用评估

- 不新增第三方供应商：复用已有 Supabase 项目（新增独立 schema + 私有 Storage 桶）与现有 Cloudflare Pages 项目（仅测试环境独立项目，处于现有 Pages 配额范围）。
- 容量估算：程序合成 SVG 含内嵌 AI 插画，Phase 2 四张成品约 `1.14–1.25 MB/张`；按约 `1.2 MB/张` 估算：
  - 100 张已保存明信片 ≈ 120 MB；
  - 500 张 ≈ 600 MB；
  - 1,000 张 ≈ 1.2 GB；
  - 数据库任务/收藏/审计行（不含原图）为 KB 级，1000 条约数 MB；SQLite/DB 主存储影响很小。
- 原始上传照片不入云，不占对象存储；主要潜在成本为 Supabase Storage 容量/出站流量与数据库现有套餐余量。**未购买/扩容任何套餐；实际套餐容量与升级费用由负责人在 Supabase Dashboard 核对批准后再执行。**

---

## 五、Phase 3 真实 AI 测试预算申请

### 5.1 现有额度与原则

- 模型：`gemini-nano-banana-2.1`，1K，估算列表价 `¥5.79 / 张`（`$0.0386`，汇率 150）。
- Phase 2 已用 4 次、估算 ¥23.16；此前负责人已核对 Prepay 余额约 ¥9,583（实际余额/账单余额以负责人查看 AI Studio Billing 为准）。
- Phase 3 不自动重试、不切供应商/更贵模型、不充值、不购买新套餐；每个场景失败即停止并报告，不自动追加重试。

### 5.2 计划测试矩阵与估算

| 场景 | 模式 | 语言 / 主题 / 设备 | 付费 AI 调用 | 估算（JPY） |
| :--- | :--- | :--- | :---: | :---: |
| A | `IMAGE_AND_TEXT`（2 张照片 + 原文） | zh-CN / 深色 / 桌面 | 1 | ¥5.79 |
| B | `IMAGE_ONLY`（1 张照片） | ja-JP / 深色 / Pixel 7 移动端 | 1 | ¥5.79 |
| C | `IMAGE_AND_TEXT`（1 张照片 + 原文） | en-US / 浅色 / 桌面 | 1 | ¥5.79 |
| D | 不同用户 + 不同照片混合 | zh-CN 或 en-US / 桌面 | 1 | ¥5.79 |
| E | `TEXT_ONLY` 三语 | zh-CN / ja-JP / en-US | 0 | ¥0 |
| F | 断线恢复 / 打开已收藏成品 | 复用 A–D 任务 | 0 | ¥0 |
| 小计 | — | — | **4** | **¥23.16** |
| 失败/稳定性缓冲（人工审核后按需） | — | — | 最多 4 | 最多 ¥23.16 |
| **申请硬上限** | — | — | **最多 8（受 ¥100 守卫）** | **≤ ¥100** |

- 建议负责人批准 **Phase 3 真实测试硬上限 ≤100 日元**（预计实际仅需 ¥23.16 左右，最坏不超过 ¥46.32；100 日元为安全上限，不自动使用）。
- 真实测试需要负责人提供/批准至少两组不同用户照片（A 组可用 Phase 2 固定 4 张参考图；D 组需另一组不同人物/料理照片）与一个测试账户；不得使用真实用户隐私照片。
- 测试后核对 AI Studio Billing 实际扣费并记录到验收报告；如实际扣费异常立即停用 `POSTCARDS_IMAGE_ENABLED` 并回退测试环境配置。

---

## 六、本地验证结果与候选状态

> 以下验证均在本地完成，除既有的本地 mock/构建外**未产生新的付费 AI 调用、未部署、未执行云端迁移**。

- `npm test`：**418/418 通过**（包含新增 `tests/postcards-phase3.test.mjs` 9 项、`tests/postcards-phase3-sql.test.mjs` 1 项，以及既有 Postcards/账户/全站回归）。
- `npm run test:workers`：7 个测试文件 / **22/22 通过**（workerd 真实运行时）。
- `npm run test:built`：**4/4 通过**（非 Demo 构建产物冒烟）。
- `npm run test:postgres`：**1/1 通过**（既有 PostgreSQL 集成测试）。
- `npm run test:postcards-phase3-ui`（或 `node scripts/build-restricted.mjs` + `node tests/postcards-phase3-ui.mjs`）：**通过**（桌面 zh-CN 深色图文混合/收藏/跨设备恢复/删除；Pixel 7 ja-JP 深色纯图片；桌面 en-US 浅色纯文字零 AI 调用；隐私提示/无溢出）。
- Demo 构建回归：`tests/postcards-ui.mjs` 5 项、`tests/demo-mode-ui.mjs` 2 项通过，保持零 API 请求。
- 数据校验与构建：`node scripts/validate-data.mjs`、`node scripts/generate-data.mjs` 通过（含更新后的三语隐私政策）；本地 PGlite 迁移/RPC 行为测试通过（418 项中的 SQL 测试）。
- 本地管理后台页面冒烟：三语/深浅色 `postcards-ui.mjs` 在模拟 API 下正常渲染无报错（配置表单、运行统计、用户额度、审计表格）。

### 6.1 回滚与安全边界

- 候选代码全部通过 `POSTCARDS_CLOUD_STORAGE_ENABLED` / 测试环境变量与现有生产行为隔离；未设置云存储开关时保持既有内存路径，不改变当前正式站部署 `food-passport`（生产未部署）。
- 迁移仅新增 schema/表/函数/私有桶，不修改现有账户表、邀请、目录或生产部署；不执行逆向迁移。
- 如测试环境异常：关闭 `POSTCARDS_IMAGE_ENABLED` / `POSTCARDS_AI_ENABLED`，删除测试项目部署；生产无影响。
- Qwen/Wan 适配保留，未启用、未提供付费预算、未调用。

---

## 七、需要负责人批准的事项（请逐项确认）

1. **数据库迁移与私有桶**：批准在主 Supabase 账户项目执行 `supabase/migrations/20270103000000_postcard_phase3.sql` 并创建私有桶 `culipassia-postcards-private`；确认现有套餐容量/费用可接受。
2. **受保护独立测试环境**：批准创建独立 Cloudflare Pages 测试项目与测试主机名、Cloudflare Access 白名单，并配置第四节环境变量；不触碰生产或 Demo 项目。
3. **Phase 3 真实 AI 测试预算**：批准硬上限 **≤100 日元**（预计 4 次约 ¥23.16，最多 8 次，不充值、不自动重试）；批准两组测试照片与测试账户。
4. **生产上线**：本轮**不部署生产**；待上述真实测试与三语/移动端/浏览器验收通过后，再提交单独的生产发布审批。
