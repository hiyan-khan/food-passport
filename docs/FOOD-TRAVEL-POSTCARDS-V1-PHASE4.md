# Culipassia｜美食旅行明信片 V1.0 Phase 4 联调、真实测试与交付报告

> **日期**：2027-01-03（JST）  
> **分支**：`development/food-travel-postcards-v1`（基于 `bb64e9e`，Phase 4 代码提交 `8a7dee1` → `cd41e52` → `730ad76` → `7c24134` → `cae3474`；最终文档/部署记录提交见文末）  
> **本轮状态**：**独立测试站已部署并完成隔离测试数据库迁移、真实 Gemini 1K 样稿测试、三语/移动/深浅色管理后台截图与完整本地回归；未部署正式站、未合并 `main`、未修改生产数据库/正式账户/Android/iOS。**  
> **待负责人**：使用测试站密码在真实手机上完成最终视觉与交互验收；在 Google AI Studio Billing 核对实际扣费。  
> **后续修复（2027-01-03）**：真机验收发现的自主打卡菜单自动收起/文件选择器打断/自动回滚顶部问题已修复并重新部署，根因与验证见 [Phase 4.1 打卡稳定性修复报告](./FOOD-TRAVEL-POSTCARDS-V1-PHASE4.1-CHECKIN-STABILITY.md)（新构建 `319102da7ffc5cc48931`，部署 `86590c2d`，提交 `64f33d8`）。

---

## 一、交付入口与安全获取测试密码

| 项目 | 值 |
| :--- | :--- |
| 独立测试站 | **https://food-passport-postcards-test.pages.dev** |
| Cloudflare Pages 项目 | `food-passport-postcards-test`（独立项目；未触碰 `food-passport`、`food-passport-preview`、`food-passport-demo-preview`） |
| 单密码门禁页 | `https://food-passport-postcards-test.pages.dev/test-access`（未登录访问任意页面/接口会跳转或返回 401） |
| 管理后台 | `https://food-passport-postcards-test.pages.dev/admin/`（需先通过测试站门禁，再输入独立管理密码；无生产账户/邀请/邮件/Google 登录入口） |
| 最终交付部署 | `0ea35505-e2b8-4ecf-b4bf-691906ad7ec2` · `https://0ea35505.food-passport-postcards-test.pages.dev`（别名 `https://food-passport-postcards-test.pages.dev`；`version.json` sourceCommit `07db686`，含全部运行代码、测试、文档与截图；创建于 2027-01-02T15:35:44Z） |
| 测试身份 | `Test Traveler` / UID `3405897075` / `test-station@local.invalid`（隔离测试 UUID `11111111-1111-4111-8111-111111111111`） |
| 测试数据库 | 隔离旧 dev Supabase `cvamoknezejnuqloxpat`（Tokyo / Free；**不是**生产账户库 `ntlovpzuiurbhfnxgbql`）；数据库大小迁移前 14.56 MB → 迁移后 14.97 MB |

### 1.1 测试站密码在哪里、如何查看与轮换

* 测试站密码、管理密码、HMAC 会话密钥均在本机仓库外安全文件中，**不写入 Git、不打印在聊天/日志**：
  * 文件：`%USERPROFILE%\.food-passport\postcards-test-station.env`（ACL 仅当前 Windows 用户 `Administrator` 可读写；`icacls /inheritance:r /grant:r "Administrator:(R,W)"`）。
  * 查看方式（仅负责人本机执行）：`Get-Content "$env:USERPROFILE\.food-passport\postcards-test-station.env"`。
  * 文件内字段：`TEST_STATION_PASSWORD`（App 单密码门禁，≥12 字符随机）、`TEST_STATION_SESSION_SECRET`（HMAC Cookie 签名，≥32 字符随机）、`ADMIN_PASSWORD` / `ADMIN_SECRET`（独立管理后台，不复用测试密码）、`TEST_STATION_ACCOUNT_ID` / `TEST_STATION_ID` / `TEST_STATION_EMAIL` / `TEST_STATION_UID` / `TEST_STATION_NICKNAME`、`TEST_STATION_URL`、`TEST_STATION_ADMIN_URL`。
  * Cloudflare 端：`TEST_STATION_PASSWORD`、`TEST_STATION_SESSION_SECRET`、`ADMIN_PASSWORD`、`ADMIN_SECRET`、`SUPABASE_SERVICE_ROLE_KEY`、`GEMINI_API_KEY` 均以 `secret_text` 存在 Pages 项目环境变量；`TEST_STATION_PASSWORD` 等不落库、不出现在页面或管理后台（自动化已断言管理后台 HTML 不含任何密钥）。
* **轮换方式**（验收后建议轮换一次）：
  1. 在本机生成新的随机密码（≥12 字符，建议 24+ 字符 URL 安全随机串）与会话密钥；
  2. 更新 `%USERPROFILE%\.food-passport\postcards-test-station.env`（保持 ACL 仅当前用户）；
  3. 通过 Cloudflare Dashboard 或 API 更新 `food-passport-postcards-test` 的 production `env_vars`（`TEST_STATION_PASSWORD` / `TEST_STATION_SESSION_SECRET` 为 `secret_text`；后者变化会使旧会话立即失效）；
  4. 重新从 `dist/` 以 `wrangler pages deploy <tempdir> --project-name food-passport-postcards-test --no-bundle` 部署一次使新变量生效；旧密码立即失效。
* 注意：测试站所有响应带 `Cache-Control: no-store`、`Vary: Cookie`、`X-Robots-Tag: noindex, nofollow, noarchive`；App 页面/静态资源同样经门禁保护。

---

## 二、Phase 4 代码变更摘要

| 提交 | 内容 |
| :--- | :--- |
| `8a7dee1` | 统一为手绘旅行手账单风格；新提示词/布局约束；新程序排版与 72/18/16 三层纵向品牌落款；移除用户端风格选择；4 张新背景并移除 16 张旧背景；旧风格数据迁移兼容；新增 `server/test-station.mjs`、隔离测试身份/状态/测试后台 store、测试站路由分支；迁移追加 `test_state` / `test_console_state` 及 RPC；新增测试 |
| `cd41e52` | 生图提示词加入 `CRITICAL BRAND CORNER`（右下 38%×20% 空白区）与 Gemini user 侧 `BRAND CORNER LOCK`；延展画布时顶部过渡渐变 |
| `730ad76` | 延展画布渐变接缝改进；CJK 行首禁则（收尾标点悬挂，不单独落行首） |
| `7c24134` | 修复 `TEXT_ONLY` 误计 AI 估算费用/预算的问题（任务记录与 SQL 预留 cost=0）；管理统计新增 AI 生图任务口径（`ai_jobs`/`ai_succeeded`/`ai_failed`/`ai_active`/`ai_success_rate`/`ai_avg_duration_ms`/`text_only_jobs`），供应商分组排除 `TEXT_ONLY`；后台界面区分任务总数与 AI 生图调用 |
| `cae3474` | **关键修复**：`handlePostcards` 将运行时后台配置以错误键名 `configOverrides` 传入 handler 导致后台 `daily_limit`/`ai_enabled` 等不生效；现改为 `config` 并兼容别名；新增回归测试（后台每日额度生效、`ai_enabled=false` 零 Provider 调用 fail-closed）；SQL 用户统计补齐 `used_today` 供后台显示 |

### 2.1 联调中发现并修复的问题

1. **图文混合文字与餐盘重叠**（首张真实样稿 `p4-zh-mixed-01`）：首版布局约束仅描述“左上 72% 宽度 × 上部 32%”，模型只预留约 50% 宽度，第三行文字压在右上餐盘上。→ 改为精确矩形 `CRITICAL EMPTY TEXT ZONE`（0–78% 宽 × 上部 36–50% 高）+ Gemini `LAYOUT LOCK`；重测 `p4-zh-mixed-05` 通过。
2. **延展画布接缝与品牌角被餐盘占据**（`p4-en-mixed-03`）：5 行英文使画布延展到 1413px，初版硬切产生纸色接缝，且右下角被鸡饭餐盘占据、品牌落款叠在餐盘上。→ 提示词加入 `CRITICAL BRAND CORNER`（右 38% × 底 20% 空白）+ `BRAND CORNER LOCK`；渲染器为延展插画添加纸色→插画→透明的顶部渐变（`postcard-top-blend`）；重测 `p4-en-mixed-07` 通过。
3. **CJK 句号单独落到行首**（`p4-zh-textonly-04`）：`谢谢这一晚的灯光、热汤，还有坐在对面的人。` 折行时把 `。` 单独放下一行。→ 增加行首禁则悬挂标点；重测 `p4-zh-textonly-08` 通过。
4. **失败任务 5 分钟阻塞并发**（`p4-en-mixed-06`）：Gemini 请求异常/超时后 `waitUntil` 被回收，任务停留在 `PROCESSING`，并发上限 1 导致后续请求 429 `concurrency_limit_reached`；5 分钟后读取触发 stale 机制标记 `FAILED / provider_timeout`。已按 Phase 3 设计保守保留该次预算估算（不自动重试、不重复计费）；测试脚本等待 stale 回收后再继续，未绕过并发限制。
5. **`TEXT_ONLY` 被计入预算与费用**：任务记录对所有模式都写入 `runtimeConfig.estimateJpy`（5.79），SQL 预算汇总按所有任务 `cost_estimate_jpy` 求和，导致 2 个纯文字任务虚增 ¥11.58 预算、后台统计与实际不符。→ 任务记录仅对图片模式记录估算费用，SQL 对 `p_reserve_cost=false` 强制存 0；已修正隔离测试库中历史 `TEXT_ONLY` 行为 cost=0（预算回到真实 ¥34.74）。
6. **后台运行时配置未生效**：`handlePostcards` 传 `configOverrides` 而 `createPostcardHandler` 读取 `config`，导致后台保存的 `daily_limit`/`ai_enabled`/预算等不进入运行时。→ 修复接线并加回归测试；测试站保存 `daily_limit=20` 后公共接口 `/api/v1/postcards` 实测返回 `daily_limit: 20` 且纯文字任务可正常提交。
7. **后台统计口径与 `used_today` 别名不一致**：用户表返回 `today_used` 而界面读取 `used_today` 显示 `—`；统计把纯文字任务混入 AI 成功率与平均耗时。→ SQL 同时返回两个别名、界面兼容读取；新增 AI 口径字段并在后台展示 `任务总数`（成功/失败 + AI 生图 + 纯文字）与 `成功率/平均耗时`（AI 生图口径）。

---

## 三、隔离测试数据库迁移与测试身份

* 迁移文件：`supabase/migrations/20270103000000_postcard_phase3.sql`（含 Phase 4 追加的 `test_state` / `test_console_state` / 专用 RPC；单事务、幂等可重复执行，仅新增对象）。
* **执行前只读检查**（旧 dev `cvamoknezejnuqloxpat`，连接串通过 DPAPI 解密 `dev-db.credential.dpapi`，未打印密码）：
  * PostgreSQL 17.12，`postgres` 用户，数据库大小 14.56 MB；
  * `fp_postcards` schema 不存在、`auth.users` 0 行、Storage 桶 0 个、`fp_postcard_*` 函数 0 个；
  * 既有 `public.culi_console_state` 存在（旧 dev 同时作为隔离管理控制台 store；本次未修改/未覆盖其数据，迁移后仍为 1 行）。
* **执行后检查**：
  * `fp_postcards` 表：`audit`、`favorites`、`jobs`、`service_config`、`test_console_state`、`test_state`、`user_limits`；
  * 私有桶 `culipassia-postcards-private`（`public=false`）；`storage.buckets` 1 行；
  * `public.fp_postcard_*` 函数 16 个；全部撤销 `public/anon/authenticated` 执行权、仅授予 `service_role`；表仅 `service_role` 可读写（PGlite 测试断言权限）；
  * 测试身份写入 `auth.users`（UUID `11111111-1111-4111-8111-111111111111`、`test-station@local.invalid`、email confirmed、无密码登录）并在 `fp_account.profiles` 创建 `Test Traveler`，由既有触发器分配 UID `3405897075`；
  * 数据库大小 14.97 MB（新增 KB 级）；未触碰生产 `ntlovpzuiurbhfnxgbql`、既有账户/目录/邀请/管理状态；
  * 测试站状态表 `fp_postcards.test_state` 使用 `station_id='postcards-test-station'` 独立存储；测试后台使用 `fp_postcards.test_console_state` 独立行。
* 迁移后统计：10 个任务行（6 个 AI 生图 + 4 个纯文字，其中 2 个纯文字为联调 UI 测试后删除的 tombstone），Storage 对象 7 个 / 5,306,169 字节（6 个成功 AI 成品里的 5 个留存 + 2 个留存纯文字成品；失败任务无对象；2 个已删除纯文字对象已清理），收藏当前仅保留 1 个真实样稿 `pc_4fa1ab2d62f5ce2e113b`（zh-CN 图文混合，供负责人打开测试站「我的」直接查看）。
* 测试站状态已重置为干净快照（`test_state.revision=6`，`visits=0`，locale `zh-CN`，无 `postcards`/照片字段），避免负责人验收时看到联调测试造访记录。

---

## 四、测试站环境变量（Cloudflare Pages production，仅列变量名与安全值）

变量通过 Cloudflare API 以 `deployment_configs.production.env_vars` 设置（secrets 为 `secret_text`，值仅来自本机仓库外安全文件/环境变量，未打印）。

| 类别 | 变量 | 值 / 说明 |
| :--- | :--- | :--- |
| 测试站门禁 | `TEST_STATION_MODE` | `true` |
| | `TEST_STATION_ALLOWED_HOSTS` | `food-passport-postcards-test.pages.dev`（生产/正式/Demo 主机硬拒绝） |
| | `TEST_STATION_ACCOUNT_ID` / `TEST_STATION_ID` / `TEST_STATION_EMAIL` / `TEST_STATION_UID` / `TEST_STATION_NICKNAME` | 隔离测试身份（`11111111-1111-4111-8111-111111111111` / `postcards-test-station` / `test-station@local.invalid` / `3405897075` / `Test Traveler`） |
| | `TEST_STATION_PASSWORD` / `TEST_STATION_SESSION_SECRET` | secret；单密码门禁与 HttpOnly `__Host-` 会话 Cookie 签名（7 天 TTL） |
| 明信片服务 | `POSTCARDS_ENABLED` / `POSTCARDS_CLOUD_STORAGE_ENABLED` | `true` |
| | `POSTCARDS_STORAGE_BUCKET` | `culipassia-postcards-private` |
| | `POSTCARDS_PROTECTED_TEST_ENABLED` / `POSTCARDS_ALLOWED_HOSTS` | `true` / 测试主机 |
| | `POSTCARDS_TEST_ALLOWED_EMAILS` / `POSTCARDS_TEST_ALLOWED_UIDS` | 测试邮箱 / `3405897075` |
| | `POSTCARDS_REQUIRE_PHOTO_CONSENT` | `true` |
| | `POSTCARDS_AI_ENABLED` / `POSTCARDS_IMAGE_ENABLED` | `true` |
| | `POSTCARDS_NO_AUTO_RETRY` | `true`（本轮测试不自动重试、不切模型/供应商） |
| | `POSTCARDS_PROVIDER` / `POSTCARDS_RESOLUTION` | `gemini` / `1K` |
| | `POSTCARDS_DAILY_LIMIT` / `POSTCARDS_MAX_CONCURRENT` | 环境默认 `8` / `1`；后台配置覆盖每日额度为 `20`（见第六节） |
| | `POSTCARDS_TOTAL_BUDGET_JPY` / `POSTCARDS_FX_USD_JPY` | `100` / `150` |
| 数据库 | `SUPABASE_URL` | `https://cvamoknezejnuqloxpat.supabase.co`（隔离旧 dev，非生产） |
| | `SUPABASE_SERVICE_ROLE_KEY` | secret（仅服务端） |
| 管理后台 | `ADMIN_ENABLED` | `true` |
| | `ADMIN_PASSWORD` / `ADMIN_SECRET` | secret（独立于测试站密码；测试主机专用后台，生产主机仍仅 `culipassia.com`） |
| | `ADMIN_INVITE_WRITES_ENABLED` / `ADMIN_MAIL_ENABLED` / `INVITE_REVOKE_ENABLED` | `false`（测试站管理后台仅开放明信片 AI 配置/统计/审计，不暴露生产账户/邀请/邮件操作） |
| | `GEMINI_API_KEY` | secret（复用已验证 Key；仅服务端 Secrets） |
| 未启用 | `POSTCARDS_ENABLE_CANDIDATE_PROVIDERS` | 未设置；Qwen / Wan 保留但关闭 |

---

## 五、真实 Gemini API 测试记录（≤8 次、≤100 日元、不自动重试）

* 模型：`gemini-nano-banana-2.1`，`1K`，`4:5`；列表估算 `¥5.79/张`（`$0.0386`，FX 150）。
* 约束：`POSTCARDS_NO_AUTO_RETRY=true`；不自动重试、不切供应商/模型、不充值；每个请求 `client_request_id` 独立，失败不自动重发；并发 1；硬预算 ¥100。
* **实际结果**（隔离测试库 `fp_postcards.jobs` 与 `~/.food-passport/postcard-phase4-output/`）：

| # | 运行名 | 模式 / 语言 / 照片 | 任务 ID | 状态 | 耗时 | 估算费用 | 结果 / 用途 |
| :---: | :--- | :--- | :--- | :--- | ---: | ---: | :--- |
| 1 | `p4-zh-mixed-01` | IMAGE_AND_TEXT / zh-CN / 4 图 | `pc_46ff95e249497d69d629` | SUCCEEDED | 20,781 ms | ¥5.79 | **问题证据**：首版提示词文字区宽度不足，第三行压到餐盘；保留不作为验收样稿 |
| 2 | `p4-ja-imageonly-02` | IMAGE_ONLY / ja-JP / 2 图 | `pc_462d96a12c38dd390714` | SUCCEEDED | 19,393 ms | ¥5.79 | **验收样稿**：日文纯图，右下「地球から、次の一食へ」 |
| 3 | `p4-en-mixed-03` | IMAGE_AND_TEXT / en-US / 3 图 | `pc_4c3b8f223175d0e2e1ae` | SUCCEEDED | 19,428 ms | ¥5.79 | **问题证据**：品牌角被餐盘占据、延展接缝明显 |
| 4 | `p4-en-mixed-06` | IMAGE_AND_TEXT / en-US / 3 图 | `pc_4f4e86503e9ec715c56d` | **FAILED** `provider_timeout` | — | ¥5.79（保守保留） | Gemini 请求异常/超时后 `waitUntil` 回收，5 分钟后 stale 标记失败；不自动重试；阻塞并发期间后续请求 429，等待回收后恢复 |
| 5 | `p4-zh-mixed-05` | IMAGE_AND_TEXT / zh-CN / 4 图 | `pc_4fa1ab2d62f5ce2e113b` | SUCCEEDED | 20,589 ms | ¥5.79 | **验收样稿（主参考）**：新提示词严格留白；已收藏供测试站查看 |
| 6 | `p4-en-mixed-07` | IMAGE_AND_TEXT / en-US / 3 图 | `pc_43708e3dae0ea498c1b7` | SUCCEEDED | 25,561 ms | ¥5.79 | **验收样稿**：5 行英文，画布延展 1080×1413，品牌角落于空白区；最终代码已进一步柔化延展接缝 |
| — | `p4-zh-textonly-04` | TEXT_ONLY / zh-CN / 0 图 | `pc_4cfabea6be026730378e` | SUCCEEDED | 219 ms | ¥0 | 0 AI 调用；**问题证据**：旧换行把句号单独落到行首 |
| — | `p4-zh-textonly-08` | TEXT_ONLY / zh-CN / 0 图 | `pc_445e9581af0e16f9452d` | SUCCEEDED | 246 ms | ¥0 | **验收样稿**：0 AI 调用，标点悬挂修复，3 行完整 |
| — | UI 联调纯文字 ×2 | TEXT_ONLY / zh-CN / 0 图 | `pc_4adf9e09…` / `pc_47d2aadf…` | SUCCEEDED→已删除 | 151 / 166 ms | ¥0 | 测试站浏览器 App 打卡→收藏→跨设备→删除链路；已清理并重置状态 |

**汇总（以隔离库与后台统计为准）**：

* AI 生图调用（付费预留）：**6 次**（≤8 次上限）：成功 5 次，失败 1 次（`provider_timeout`）；AI 成功率 **83.3%**；AI 成功平均耗时 **21.15 秒**（20,589–25,561 ms 区间内，失败无耗时）。
* 估算费用：`6 × ¥5.79 = ¥34.74`（`$0.2316`）；全局预算 `¥100`，**剩余 ¥65.26**；未充值、未升级套餐。
* `TEXT_ONLY`：4 个任务（含 2 个已删除联调任务）全部 **0 次 AI 调用、¥0、不占预算**。
* 累计估算（Phase 2 四风格 4 次 ¥23.16 + Phase 4 ¥34.74）= **¥57.90 / 累计上限 ¥300**。
* **实际供应商账单金额需负责人在 Google AI Studio Billing 核对**；后台与本文金额均为列表价估算，不构成实际扣款。Token 用量已记录于隔离库 `jobs.usage_json`（成功 5 次：prompt 3,524–6,168 / candidates 1,617–1,870 / thoughts 1,209–1,588 / total 6,524–9,342）。
* 真实原始插画（`*-raw.jpg`）已人工检查：**无 AI 生成文字、字母、数字、Logo、水印或印章**；所有文字、官方 Logo、`CULIPASSIA` 字标与本地化 Slogan 均由程序合成。
* 验收样稿文件与 SHA-256（均保存在仓库外 `%USERPROFILE%\.food-passport\postcard-phase4-output\`，含原图/原始插画/成品 SVG/PNG 预览与 JSON 记录）：

| 样稿 | 成品 SVG SHA-256 | 预览 PNG SHA-256 | 原始插画 JPG SHA-256 |
| :--- | :--- | :--- | :--- |
| `p4-zh-mixed-05` | `ce25824def59b78ed2fe112e24b05196a528d71b2e91de45194d1bce0bd44381` | `a4e6a58e2e111e65d2bdb63d8ee102c487696f16f35d7c66f62910936af3b263` | `99e94ed9f24eab00560b034aa1855d51a6c7e5e158888997644b86912c9a9f4e` |
| `p4-ja-imageonly-02` | `d145795e6964a959a65d4e68bd88e88fe4463b2d7e68e77b118ab707c648e287` | `515b678d389e15113363b889cfa3e6def976c1c305ade7dbc9db2107818c6ea8` | `54850243e877a346f3bcc904ebd56ea0ee5f82a50e713cefde5771dc53e9c463` |
| `p4-en-mixed-07` | `e1280e43e7cc15dc2e1cbee9aa7d5991482e2d047d379b43d49ea4dfb8b249c6` | `83941d049115e8644cbca06e6452c5bb5ba36526f6c2236d0b32afdf14aab2c2` | `3667d49d1e29041076808febc111520df216e5147e955aa3b998087665cba02a` |
| `p4-zh-textonly-08` | `4f4f2ddd97d2fff3d34b38578bd1b113f82146d11f591f970a38ce81976b44de` | `a08f934224a4f2387b087255a1df92400213c5e9bc05654346f38304297e7081` | —（纯文字无原始插画） |

### 5.1 视觉自检结论（对照参考样稿）

* **通过项**：奶油纸底、独立可爱人物与料理手绘小景、自然错落与 30%–40% 留白、少量手绘小装饰（叶子/星光/蒸汽/爱心/点线）；左上柔和深咖啡文字与插画无重叠；右下官方 Logo（72px）+ `CULIPASSIA`（18px）+ 本地化 Slogan（16px）纵向落款位于空白区，三语均正确（`从地球，找到下一餐` / `地球から、次の一食へ` / `Find your next meal around the globe`）；原始 AI 插画零文字/零 Logo；`TEXT_ONLY` 无虚构插画且 0 费用；5 行英文自动延展画布不裁切不缩字；CJK 标点不再行首孤立。
* **如实说明**：
  * 图标/正文手写感依赖设备字体回退（本机 Windows 渲染接近楷体/无衬线回退；未打包 Web 字体）；真实手机（iPhone/Android）字形与观感需负责人最终确认。
  * `p4-en-mixed-07` 由修复品牌角后的线上版本生成，其延展接缝已明显减轻；更平滑的「纸色→插画→透明」渐变（`postcard-top-blend`）在最后一次渲染微调中合入，未额外消耗 AI 调用重新生成该张。
  * 首张 `p4-zh-mixed-01` 的文字重叠、`p4-en-mixed-03` 的品牌角重叠与 `p4-zh-textonly-04` 的行首句号保留为问题证据，不应当作验收样稿。

---

## 六、管理后台「明信片 AI」验证与截图

* 入口：`https://food-passport-postcards-test.pages.dev/admin/`（测试站门禁登录后，使用独立 `ADMIN_PASSWORD` 登录；后台仅允许测试主机 + `TEST_STATION_MODE=true`，生产/Demo 域名硬拒绝）。
* 实测验证（浏览器自动化 + 线上 API）：
  * 配置：AI 总开关、供应商 `gemini`、模型 `gemini-nano-banana-2.1`、分辨率 `1K`、每日额度、并发 `1`、全局预算 `¥100`、汇率 `150`；Qwen/Wan 显示未启用且不可选；**未显示任何密钥/Base URL**（自动化断言页面 HTML 不含测试密码、管理密码、会话密钥、ADMIN_SECRET）。
  * 通过界面将默认每日额度从 `8` 保存为 `20`（二次确认；写入 `fp_postcards.service_config` 并生成 `postcards.config.update` 审计记录），随后公共接口 `/api/v1/postcards` 实测返回 `daily_limit: 20`，证明后台配置已进入运行时。
  * 统计（最终截图时点，月度）：任务总数 **10**（成功 9 / 失败 1）· AI 生图 6 + 纯文字 4；成功率 **83.3%**（AI 5/6 · 进行中 0）；平均耗时 **21.15s**（AI · 21,150 ms）；今日/区间估算费用 **¥34.74**；按供应商/模型：gemini / gemini-nano-banana-2.1 / 1K，AI 任务 6（成功 5 / 失败 1 / 平均 21,150 ms / ¥34.74）；失败原因：`provider_timeout` ×1；用户表显示 Test Traveler / UID / 今日已用 10 / 任务 10 / 成功 9 / 失败 1 / ¥34.74 / 每日额度 20 / 并发 1；配置审计记录（含每日额度保存）可见。负责人当前剩余每日额度 10、剩余预算 ¥65.26。
  * 估算费用与实际账单已明确区分：页面与文档均标注“费用为列表价估算，实际扣费以供应商账单为准”。
* 截图（仓库内 `docs/screenshots/postcards-phase4/`；原始输出在 `%USERPROFILE%\.food-passport\postcard-phase4-output\screenshots\`）：

| 文件 | 场景 |
| :--- | :--- |
| `admin-postcards-desktop-zh-CN-light.png` | 桌面 1440px · 简体中文 · 浅色 · 明信片 AI（配置/统计/用户额度/审计完整长截图） |
| `admin-postcards-desktop-en-US-dark.png` | 桌面 1440px · English · 深色 |
| `admin-postcards-mobile-ja-JP-dark.png` | Pixel 7 移动端 · 日本語 · 深色（无横向溢出） |
| `admin-postcards-mobile-zh-CN-light.png` | Pixel 7 移动端 · 简体中文 · 浅色（无横向溢出） |
| `test-station-app-desktop-zh-CN.png` | 测试站 App 桌面首页（门禁登录后） |
| `test-station-app-mobile-ja-JP.png` | 测试站 App Pixel 7 日文首页 |
| `test-station-app-ceremony-textonly-zh-CN.png` | 线上 App 纯文字打卡明信片仪式（0 AI 调用） |
| `test-station-app-cloud-favorite-device-b-zh-CN.png` | 第二设备打开云端已收藏明信片（跨设备同步） |

---

## 七、线上测试站与隔离服务验证结果

| 验证项 | 结果 |
| :--- | :--- |
| 匿名访问 `/` | `302 → /test-access`，`Cache-Control: no-store` |
| 匿名访问 `/api/v1/postcards` | `401 {"error":"test_station_auth_required"}` |
| 匿名访问 `/admin/` | `302 → /test-access`；`/admin/api/session` 无管理登录返回 `401 password_required` |
| 错误密码登录 | `401 {"error":"invalid_password"}`（服务端恒定时间比较 + 350ms 延迟） |
| 正确单密码登录 | `200 {"ok":true}`，HttpOnly `__Host-fp-test-session` Cookie（Secure/SameSite=Lax） |
| 登录后 App 静态页面 | `200 text/html`，`Cache-Control: no-store`，`Vary: Cookie`，`X-Robots-Tag: noindex` |
| 测试身份接口 `/api/account/status` `/session` | 无 Google/邮箱验证码/邀请入口；返回 `Test Traveler` / `test-station@local.invalid` / UID `3405897075` / `registration: complete` |
| 隔离账户状态 `/api/account/state` | 写入 revision 0→1 成功；第二独立会话（设备 B）读取到同一快照；旧 revision 写入返回 `conflict:true, revision:1`；随后重置干净空快照至 revision 6（`visits=0`）；含 `photoData`/`postcards`/图片 Data URL 的快照被 400 `invalid_snapshot` 拒绝 |
| 跨设备收藏 `/api/v1/postcards/favorites` | 设备 B 会话读取 `cloud_sync:true`，包含真实样稿收藏；打开成品从同源私有路由加载、不触发新 AI 调用 |
| 线上 App 浏览器联调（zh-CN 桌面 + 第二设备） | 门禁登录→首页→「我的」显示隔离测试身份、无风格选择入口→随机餐厅纯文字打卡→生成纯文字明信片（0 AI，任务 `pc_47d2…` 已删除）→收藏→关闭仪式→「我的」出现记录→新浏览器上下文（设备 B）登录→「我的」同步记录并打开云端成品→删除记录成功；浏览器 `pageerror`/`console.error` 均为 0；测试后状态重置、仅保留真实样稿收藏 |
| 管理后台登录与明信片页 | 线上测试主机通过独立管理密码登录；三语/深浅色/桌面/移动渲染正常，无横向溢出、无密钥泄露；配置保存与审计生效 |
| 生产/正式域保护 | 单元测试覆盖：`culipassia.com`、`www.culipassia.com`、`foodpassport.net`、`www.foodpassport.net`、`food-passport-dyk.pages.dev`、`food-passport-demo-preview.pages.dev` 及其子域即使 `TEST_STATION_MODE=true` 也返回 503/不进入测试站；`TEST_STATION_ALLOWED_HOSTS` 为空/密码过短/会话密钥过短/非隔离 Supabase 时配置返回 null（fail-closed） |
| 生产库与生产账户 | 未连接生产库 `ntlovpzuiurbhfnxgbql` 执行任何写操作；未改正式站账户/权限/邀请；旧 dev `culi_console_state` 保持 1 行未动；私有桶 `public=false`；无公开对象 URL |
| 正式站/Demo/移动端 | 未部署 `food-passport`、`food-passport-preview`、`food-passport-demo-preview`；未合并 `main`；未改 Android/iOS |

---

## 八、最终回归结果（2027-01-03，分支工作树）

| 检查 | 结果 |
| :--- | :--- |
| `node --test tests/*.test.mjs console/*.test.mjs`（`npm test`） | **423 / 423 通过**（含新 `tests/test-station.test.mjs` 3 项、SQL 迁移/RPC 1 项、单风格/渲染/品牌/供应商/测试站/运行时配置覆盖/纯文字零成本等） |
| `npm run test:workers`（workerd） | **7 文件 / 22 / 22 通过** |
| `npm run test:built`（非 Demo 构建 `_worker.js` 冒烟） | **4 / 4 通过**（构建脚本 exit 0；直接运行 vitest 确认 exit 0） |
| `npm run test:postgres` | **1 / 1 通过** |
| `npm run data:validate` / `npm run data:build` | 通过（238 unique stable IDs / 238 records；Tokyo 232 searchable stores + 1 memorial） |
| `tests/postcards-phase3-ui.mjs`（本地构建 + 进程内 BFF + mock Provider） | **PASS**：zh-CN 桌面深色图文混合/收藏/跨设备/删除；ja-JP Pixel 7 深色纯图；en-US 浅色纯文字；AI Provider 调用次数 2（仅图片模式） |
| Demo 构建 `tests/postcards-ui.mjs` | **5 项 PASS**（四图多选/上限/仪式四按钮/分享/保存兜底/收藏/盖章/查看器/无溢出/零 API 请求） |
| Demo 构建 `tests/demo-mode-ui.mjs` | **2 项 PASS**（桌面 zh-CN+en-US 重置复跑、Pixel 7 ja-JP；零账户/明信片 API 请求） |
| 测试站本地/线上浏览器回归 | 本地单元 3 项 + 线上门禁/账户/状态/后台/App 纯文字联调全部通过（见第七节） |

> 说明：`npm run test:built` 通过 npm 包装执行时在本机 PowerShell 因 esbuild 警告输出显示非零包装退出码，直接用 `node scripts/build-restricted.mjs` + `node node_modules/vitest/vitest.mjs run --config vitest.built.config.mjs` 复核两者退出码均为 0、4/4 通过。

---

## 九、部署、回滚与未变更边界

* **Cloudflare Pages 部署（仅测试项目 `food-passport-postcards-test`）**：每次均从 `dist/` 复制到独立临时目录后使用官方 Wrangler CLI `--no-bundle` 直传（未使用手动上传，未从仓库根目录部署）：
  * 初始部署 `5901a400-b6ca-4103-9b4f-046cfba2b5a0`（Phase 4 测试站首版）
  * 后续运行代码部署：`7b61954a`（提示词/关闭自动重试）→ `e037b441`（品牌角锁）→ `eec3ca3e`（标点/接缝）→ `946c180f`（AI 统计/纯文字零成本）→ `705c5821`（运行时后台配置修复，sourceCommit `cae3474`）
  * 最终交付部署 `0ea35505-e2b8-4ecf-b4bf-691906ad7ec2`（`https://0ea35505.food-passport-postcards-test.pages.dev`，2027-01-02T15:35:44Z，sourceCommit `07db686`，`--commit-dirty=false --no-bundle`），含全部运行代码、文档与截图。部署后复核：匿名 `/` 302 `/test-access` 且 `no-store`；`version.json` sourceCommit `07db686`；公共接口 `daily_limit: 20`、`used_today: 10`、`budget_spent_jpy: 34.74`、`budget_remaining_jpy: 65.26`；管理后台 `fp_postcard_admin_stats` 返回 AI 生图 6（成功 5 / 失败 1，成功率 83.3%，平均 21,150 ms）、纯文字 4、费用 ¥34.74；隔离库迁移函数已再次幂等应用以包含 `used_today` 别名。
* **回滚**：测试站无生产数据；如需停用，可在 Cloudflare Pages 项目关闭 `POSTCARDS_IMAGE_ENABLED` / `POSTCARDS_AI_ENABLED` 或删除/回退测试项目部署；代码可通过分支历史回退（不合并 `main`、不影响正式站）；数据库仅做加性 schema/表/函数/私有桶，旧 dev 原有表与 `culi_console_state` 未修改，无需逆向迁移。
* **未触碰**：生产站（`food-passport` / `culipassia.com` / `foodpassport.net`）、Demo 预览项目、生产 Supabase `ntlovpzuiurbhfnxgbql`、正式账户/邀请/邮件、旧 dev `culi_console_state`、Android/iOS、`main` 分支。

---

## 十、待负责人验收与后续建议

1. **真实手机验收**：打开 `https://food-passport-postcards-test.pages.dev`，用本机安全文件中的 `TEST_STATION_PASSWORD` 进入；在手机上体验三语、深浅色、照片选择（≤4）、隐私提示、真实生成样稿、四按钮仪式、收藏/删除、跨设备恢复；管理员用独立 `ADMIN_PASSWORD` 查看 `/admin/`「明信片 AI」。当前测试站已清理联调造访，保留 1 个真实 zh-CN 样稿收藏供查看；每日额度已设为 20（今日已用 10，剩余 10 个任务额度），全局预算剩余 ¥65.26（约可再生成 11 张 1K 图）。
2. **实际账单核对**：在 Google AI Studio Billing 核对 Phase 4 实际扣费（本文估算 ¥34.74；Phase 2 估算 ¥23.16 亦建议一并核对），如与估算偏差较大请反馈。
3. **正式上线另案审批**：本轮未合并 `main`、未部署正式站/生产数据库迁移；待真实手机验收通过后另行审批生产迁移、正式站部署与回滚步骤。
4. **可选优化建议**：若希望不同手机均稳定呈现书写感字体，可在后续加入经许可的手写字体子集/Web 字体并对字体加载失败提供回退；本轮未引入新第三方字体资产以避免扩大改动与体积。

## 附：部署记录（最终）

- 运行代码提交：`cae3474`（`Apply admin runtime postcard config to handler and report used_today`）；文档/截图提交：`07db686`（`Document Phase 4 single style, test station delivery and real test report`）。
- 最终交付部署：`0ea35505-e2b8-4ecf-b4bf-691906ad7ec2`（`https://0ea35505.food-passport-postcards-test.pages.dev`，别名 `https://food-passport-postcards-test.pages.dev`），由提交 `07db686` 的非 Demo 构建产物从独立临时目录以 Wrangler `--no-bundle` 直传；`dist/version.json.sourceCommit = 07db6869158d7336446a69d7029011538559a914`。
- 远端隔离数据库在最终部署后再次幂等应用迁移文件（仅更新 `fp_postcard_*` 函数以包含统计 `used_today` 别名；未改任何生产库）。
- 本附记的后续文档提交仅更新部署记录，不改变运行代码。
