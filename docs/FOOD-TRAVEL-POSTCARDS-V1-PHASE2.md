# 美食旅行明信片 V1.0｜Phase 2 多供应商技术方案与配置说明

日期：2027-01-02（日本时间）
分支：`development/food-travel-postcards-v1`
状态：**Phase 2 首轮真实生成与视觉验收已完成：累计 4 次 Gemini Nano Banana 2.1 1K 调用（估算 ¥23.16 / 上限 ¥300），无重试/无跨供应商/无充值；负责人已初步通过四种样稿并批准 Gemini Nano Banana 2.1 为 V1.0 默认生图模型。实际账单需负责人在 AI Studio Billing 核对。Phase 3 正式服务候选方案与审批清单见 [FOOD-TRAVEL-POSTCARDS-V1-PHASE3.md](./FOOD-TRAVEL-POSTCARDS-V1-PHASE3.md)。**

> 前端交互（打卡成功页、成品查看器、收藏等）保持已冻结状态不变；本文档所述变更仅涉及后端正片 Provider 接入、配置、预算守卫、测试与离线对比工具。

---

## 一、调整后的 Phase 2 目标与边界

1. **优先接入 Gemini Nano Banana 2.1**：正式模型代码 `gemini-nano-banana-2.1`，确认现有 Gemini API 预付余额（9,583 日元）是否可用于该模型，并仅做受控真实测试。
2. **保留候选供应商适配**：`Qwen-Image 2.1 Turbo`（`qwen-image-2.1-turbo`）与 `Wan 2.7`（`wan2.7-image`）已接入统一 Provider 接口；阿里云区域确定为 **日本（东京，`ap-northeast-1`）**，东京工作空间不适用 Model Studio 中国（北京）新用户免费额度，因此不假设免费试用，适配代码保留，由负责人独立测试美术效果。
3. **统一 Provider 接口**：业务代码只调用统一接口，不直接依赖单一模型；按配置选择唯一 Provider/模型/分辨率。
4. **管理后台能力预留**：配置解析器已支持无密钥的运行时覆盖对象，后续管理后台可切换 Provider、模型、分辨率、每日额度与总预算；密钥仍仅保存在 Worker Secret/环境变量。
5. **横向对比方法**：同一组参考照片（1–4 张）、同一段固定原文、四种正式艺术风格（`warm_watercolor` / `japanese_manga` / `vintage_engraving` / `modern_storybook`）分别调用各模型，输出原始图 + 程序排版成品 + 对比画廊。
6. **预算与安全红线**：
   - 首轮 Gemini 真实测试预算 **≤ 300 日元**（脚本默认上限 300，超出需显式 `--allow-higher-budget`，且当前不应使用）。
   - Qwen/Wan 区域为日本东京，**无免费额度假设**；默认关闭 / 0 日元付费预算，适配代码保留供负责人独立测试美术效果；本工具仅在显式 `--allow-paid --max-budget-jpy <n>` 时才会调用，且不属于本轮已批准的 Gemini 测试范围。
   - **不自动跨供应商重试**：一个 Provider 失败不会自动切换另一个 Provider。
   - **不擅自充值/开启自动充值**：脚本不执行任何购买、充值、余额转移操作。
   - 未获批准前不配置生产环境变量、不部署生产、不调用任何真实 API。

---

## 二、模型与余额核对结论（截至 2027-01-02 官方文档）

> 价格、模型代码与额度政策来自以下公开文档，实际账单、税费、汇率与额度归属以各供应商控制台为准；本文档不构成余额保证。

### 2.1 Gemini Nano Banana 2.1（优先）

- **模型代码**：`gemini-nano-banana-2.1`（Stable；2026-10 更新）。
- **能力**：高性价比图像生成与多轮对话式编辑；支持 `1K` / `2K` / `4K` 输出（默认 `1K`），支持多参考图融合（官方文档说明最多 14 张参考输入、4 位人物/10 个对象一致性），支持 `4:5` 宽高比。
- **计费层级**：官方定价表标注 **Free Tier: Not available**，属于付费层级模型，必须使用已关联有效账单/预付余额的 Paid Tier 项目。
- **官方定价（Standard，按 1M tokens，USD）**：
  - 输入（文本/图片/视频）：`$1.50` / 1M tokens
  - 输出图像：`$30.00` / 1M tokens
  - 折算每张图像输出：`1K = $0.0336`、`2K = $0.0504`、`4K = $0.113`
  - Batch 层级约为上述标准价一半（本项目首轮对比不使用 Batch）。
- **现有 9,583 日元余额适用性**：
  - 官方 Billing 文档说明：**Prepay 余额用于抵扣关联账单账户下的 Gemini API 使用费用**；当预付余额为 0 时，该账单账户下所有项目 API Key 会返回 HTTP 402；余额购买后 12 个月过期、通常不可退款，仅适用于 Gemini API 费用，不适用于其他 Google Cloud 服务；用量扣减有约 10 分钟延迟，期间可能出现短暂超额。
  - 因此 **9,583 日元余额只有在以下条件同时满足时才适用于 Nano Banana 2.1**：① API Key 所属 AI Studio/Google Cloud 项目已关联到显示该 9,583 日元 Prepay 余额的账单账户；② 项目处于 Paid Tier / Prepay 且有正余额；③ 未使用错误的 Key/项目或未开通自动充值。
  - **代码无法读取负责人 Google 账户余额或账单归属**。执行真实调用前需负责人在 <https://aistudio.google.com/billing> 与 Projects 页面核对：项目 Billing Tier 显示 Prepay/Paid、可用预付余额约 ¥9,583、自动充值（Auto-reload）关闭；并优先用该项目的 API Key 做一次最小 1K 探针（本阶段暂不执行）。
  - 若出现 HTTP 402 `prepayment credits are depleted` 或 403 鉴权/账单错误，应先核对项目与账单归属，**不得在脚本中绕过或充值**。
- **本仓库默认值**：`GEMINI_IMAGE_MODEL` 默认 `gemini-nano-banana-2.1`；`GEMINI_IMAGE_FALLBACK_MODEL` 默认空（禁用自动同供应商回退，避免预算失控；仅当显式配置时才会在无图/安全拦截时尝试指定回退模型，仍不跨供应商）。

### 2.2 Qwen-Image 2.1 Turbo（候选，日本东京区域）

- **模型代码**：`qwen-image-2.1-turbo`。
- **区域**：阿里云 Model Studio **日本（东京，`ap-northeast-1`）**；工作空间专属域名示例 `https://{WorkspaceId}.ap-northeast-1.maas.aliyuncs.com/compatible-mode/v1`。
- **接口**：OpenAI 兼容模式 `POST {QWEN_BASE_URL}/images/generations`；同步、非流式；支持 1–10 张参考图（Base64 `data:{mime};base64,...` 或公网 URL）；输出 `b64_json` 时 `n=1`。
- **4:5 输出版式（本仓库暂定映射，可在后续配置中调整）**：`1K = 896x1120`、`2K = 1536x1920`（满足官方 512×512–2048×2048 像素面积范围与比例限制）。
- **参考价格**：公开列表约 `$0.014–$0.016/张`（区域间有差异；**以 Model Studio 日本东京账单为准**；本仓库预算估算保守使用 `$0.016/张`）。
- **免费额度修正**：官方 Model Studio 新用户免费额度仅适用于 **中国（北京）区域**；**日本（东京）工作空间不享有该免费额度**，也不应假设存在模型免费试用。适配代码保留，由负责人独立测试美术效果；若未来要真实调用，需另行明确付费预算批准。

### 2.3 Wan 2.7 Image（候选，日本东京区域）

- **模型代码**：`wan2.7-image`（标准版；本次不接入更贵的 `wan2.7-image-pro`）。
- **区域**：阿里云 Model Studio **日本（东京，`ap-northeast-1`）**；工作空间专属域名示例 `https://{WorkspaceId}.ap-northeast-1.maas.aliyuncs.com`。
- **接口**：DashScope 同步多模态接口 `POST {WAN_BASE_URL}/api/v1/services/aigc/multimodal-generation/generation`；请求体为 `input.messages[0].content`（图片对象按序 + 文本提示词）与 `parameters`（`size`、`n:1`、`watermark:false`）；响应图片为有效期 24 小时的 URL，适配器立即下载转为 data URL。
- **4:5 输出版式（暂定映射）**：`1K = 896*1120`、`2K = 1536*1920`（标准版参考图编辑/生成支持 1K/2K，不支持 4K；像素总范围 768×768–2048×2048）。
- **参考价格**：公开参考约 `$0.0275–$0.03/张`（区域间有差异；**以 Model Studio 日本东京账单为准**；本仓库保守使用 `$0.03/张`）。
- **免费额度修正**：与 Qwen 相同，东京工作空间不适用中国（北京）新用户免费额度；不假设免费试用，适配代码保留，由负责人独立测试美术效果；真实调用需另行明确付费预算批准。

---

## 三、统一 Provider 接口与实现（已完成）

### 3.1 代码结构

| 文件 | 职责 |
| --- | --- |
| `server/postcards/core.mjs` | 统一错误类型、参考图校验/解析、生成图安全下载（拒绝私网/非 HTTPS）、响应解析、错误码归一化 |
| `server/postcards/config.mjs` | Provider/模型目录、分辨率/4:5 尺寸映射、估算价格与汇率、环境变量与后台覆盖解析、公开配置投影、预算检查与扣减 |
| `server/postcards/providers/gemini.mjs` | Gemini Nano Banana 2.1 适配器（`x-goog-api-key` 请求头、`generateContent`、重试与安全降级、仅显式配置时同供应商回退） |
| `server/postcards/providers/qwen.mjs` | Qwen-Image 2.1 Turbo 适配器（OpenAI 兼容 `/images/generations`，全部参考图 + 统一提示词，`b64_json`/URL 响应） |
| `server/postcards/providers/wan.mjs` | Wan 2.7 Image 适配器（DashScope 多模态同步接口，全部参考图 + 统一提示词，输出 URL 立即下载） |
| `server/postcards/providers/index.mjs` | 统一 `generatePostcardImage({ env, config, input, ... })` 调度；只调用当前配置的唯一 Provider，不做跨供应商循环/回退 |
| `server/postcards.mjs` | BFF 路由与任务编排：按配置选择 Provider、每日额度、总预算守卫、结果合成；保留旧导出兼容测试 |
| `scripts/postcards-provider-benchmark.mjs` | Phase 2 离线预检（默认 dry-run）与受控真实对比测试脚本（需显式 `--execute --approve`） |
| `docs/postcards-phase2.env.example` | 本地配置模板（无真实密钥） |

### 3.2 统一接口约定

适配器实现同一契约：

```js
generatePostcardImage({
  env,            // Worker env / 本地进程环境（含密钥，不写入日志）
  config,         // resolvePostcardConfig(...) 的结果（Provider/模型/分辨率/凭据/超时）
  input,          // 已通过 validateGenerateRequest 的统一请求（images 最多 4 张、原文、风格、模式）
  textRatio,      // 程序文字区比例（文字仍由程序排版，模型不绘制文字）
  fetchImpl,      // 可注入（测试用 mock；真实调用使用 fetch）
  timeoutMs
}) => {
  dataUrl, mimeType, base64, model, provider, resolution, usage?
}
```

- 所有适配器都接收全部参考照片（最多 4 张，无手动角色分类），发送统一的系统提示词 + 风格提示词；模型只输出 4:5 插画，文字、官方 Logo 与 Slogan 仍由程序叠加。
- **不自动跨供应商重试**：`generatePostcardImage` 只调度 `config.providerId` 对应适配器；Gemini/Qwen/Wan 都不包含调用其他供应商的分支。`IMAGE_AND_TEXT` 在图片模型安全拦截/无图时降级为程序 `TEXT_ONLY` 是既有本地排版降级，不调用其他供应商，也不产生额外供应商费用。
- 若需对比其他供应商，必须由负责人显式运行另一条命令/指定另一 Provider，而不是失败后自动切换。

### 3.3 配置项（环境变量 / Worker Secrets）

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `POSTCARDS_ENABLED` | 开启（仅 `"false"` 关闭） | 明信片接口开关 |
| `POSTCARDS_IMAGE_ENABLED` | 关闭 | 图片 Provider 总门禁；必须显式 `"true"` 才允许付费/真实调用；`TEXT_ONLY` 不受影响 |
| `POSTCARDS_PROVIDER` | `gemini` | 当前 Provider：`gemini` / `qwen` / `wan` |
| `POSTCARDS_MODEL` | 各 Provider 默认模型 | 统一模型覆盖；也可用 `GEMINI_IMAGE_MODEL` / `QWEN_IMAGE_MODEL` / `WAN_IMAGE_MODEL` |
| `POSTCARDS_RESOLUTION` | `1K` | 分辨率：Gemini 支持 `1K/2K/4K`；Qwen/Wan 支持 `1K/2K` |
| `POSTCARDS_DAILY_LIMIT` | `5` | 每账户每日生成/重绘次数上限（现有行为） |
| `POSTCARDS_TOTAL_BUDGET_JPY` | `0` | 总预算上限（日元估算，0 表示阻止付费图片调用）；预检脚本 Gemini 首轮另硬限制 300 日元 |
| `POSTCARDS_FX_USD_JPY` | `150` | 仅用于日元估算的美元汇率，可随实际汇率/后台配置调整；不参与真实扣款 |
| `GEMINI_API_KEY` | 未设置 | Gemini API Key（仅 Gemini 使用；请求通过 `x-goog-api-key` 头发送，不放 URL） |
| `GEMINI_IMAGE_MODEL` | `gemini-nano-banana-2.1` | Gemini 模型覆盖 |
| `GEMINI_IMAGE_FALLBACK_MODEL` | 空 | 默认禁用；显式设置时仅允许同供应商模型回退，绝不跨供应商 |
| `QWEN_API_KEY` / `DASHSCOPE_API_KEY` | 未设置 | Qwen 专用 Key 或通用 DashScope Key |
| `QWEN_BASE_URL` | 未设置（必填） | 日本东京工作空间示例：`https://{WorkspaceId}.ap-northeast-1.maas.aliyuncs.com/compatible-mode/v1` |
| `QWEN_IMAGE_MODEL` | `qwen-image-2.1-turbo` | Qwen 模型覆盖 |
| `WAN_API_KEY` / `DASHSCOPE_API_KEY` | 未设置 | Wan 专用 Key 或通用 DashScope Key |
| `WAN_BASE_URL` | 未设置（必填） | 日本东京工作空间示例：`https://{WorkspaceId}.ap-northeast-1.maas.aliyuncs.com`（适配器自动追加接口路径） |
| `WAN_IMAGE_MODEL` | `wan2.7-image` | Wan 模型覆盖 |

> 安全：`apiKey` 只在服务端内部使用；`publicPostcardConfig()`、`GET /api/v1/postcards` 与预检输出都不会返回密钥或完整 base URL。密钥仅允许放在本机 `%USERPROFILE%\.food-passport\postcards-phase2.env`（不入库）或后续经批准的 Cloudflare Worker Secrets；不得写入 Git、聊天、前端包或日志。
>
> 预算：当前服务端预算账本与每日额度一样使用 Worker 内存（`store.budget`），用于本阶段受控验证；正式上线如需跨 isolate/重启持久化、后台重置/审计，需另行批准持久化存储方案。预算按公开列表价 × 可配置汇率**估算**，每次图片任务在调用前预占，失败也保留预占（保守）；真实账单仍以供应商控制台为准。`TEXT_ONLY` 不消耗预算。

### 3.4 管理后台后续接入约定（本次不修改前端/后台 UI）

- `resolvePostcardConfig(env, overrides)` 与 `createPostcardHandler({ config })` 已支持传入**无密钥配置对象**（或返回该对象的函数），覆盖项：
  ```json
  {
    "provider": "gemini",
    "model": "gemini-nano-banana-2.1",
    "resolution": "1K",
    "dailyLimit": 5,
    "totalBudgetJpy": 300,
    "fxUsdJpy": 150
  }
  ```
- 后续管理后台只需：
  1. 校验并保存上述非密钥字段（可按次/按日持久化）；
  2. 把保存值作为 `config` 传给 `createPostcardHandler`（或改为从数据库/配置存储读取）；
  3. 继续通过 Worker Secrets 管理各供应商 API Key 与 Base URL，不在后台页面回显密钥；
  4. 提供切换 Provider/模型/分辨率、修改每日额度与总预算、查看估算消耗/剩余预算的能力。
- 当前 `GET /api/v1/postcards` 已增加安全的 `config` 摘要及 `total_budget_jpy` / `budget_spent_jpy` / `budget_remaining_jpy` / `estimated_cost_jpy` 字段，供后续后台/验收读取；前端现有字段与交互不变。

---

## 四、首轮真实测试计划与执行记录

> **执行状态（2027-01-02 更新）**：本机 Gemini Key 已通过一次性 localhost 录入页写入仓库外安全文件（未进入聊天/日志/仓库）；首张 `warm_watercolor` 1K 探针已完成并通过负责人初步美术验收；随后按同一脚本、同一 4 张参考照片、同一原文、同一 `gemini-nano-banana-2.1` / 1K 对剩余 3 种风格各执行 1 次真实调用，无重试、无供应商切换、无充值。累计真实调用 **4 次**，估算列表价 **¥23.16**（`$0.1544`），远低于 300 日元上限。实际账单扣费仍需负责人在 AI Studio Billing 核实（约 10 分钟延迟）；完整用量、耗时、文件校验与视觉验收见 [FOOD-TRAVEL-POSTCARDS-V1-PHASE2-VISUAL-ACCEPTANCE.md](./FOOD-TRAVEL-POSTCARDS-V1-PHASE2-VISUAL-ACCEPTANCE.md)。下方 4.1–4.5 保留为执行前固定条件与观察点，4.6 为实际执行结果。

### 4.1 参考素材与固定条件

- **参考照片**：1–4 张 JPG/PNG/WebP，放在本机目录例如 `%USERPROFILE%\.food-passport\postcard-phase2-photos\`；同一批文件按文件名排序后用于所有 Provider 和四种风格，不在测试中临时换图。
- **固定原文**：脚本默认 `今天的晚餐很温暖 🍜\nCafé — 東京\nA warm dinner worth remembering.`（可由 `--text` 固定覆盖，但所有对比保持相同）。
- **四种正式风格**：`warm_watercolor`（温暖水彩）、`japanese_manga`（日系漫画）、`vintage_engraving`（复古版画）、`modern_storybook`（现代绘本）。
- **统一模式**：`IMAGE_AND_TEXT`（4 张参考图上限内全量传入；模型只生成插画，原文与官方 Logo/Slogan 由程序排版）。
- **输出**：每 Provider × 每风格生成 1 张；输出目录包含 `raw-<provider>-...`（供应商原始图）、`postcard-<provider>-...svg`（程序合成成品）、`comparison.json`（估算成本/用量/配置摘要）与 `comparison.html`（横向对比画廊）。

### 4.2 预算估算（按默认 `POSTCARDS_FX_USD_JPY=150`，仅估算）

| Provider / 模型 | 分辨率 | 单张估算（USD） | 单张估算（JPY） | 4 种风格估算（JPY） |
| --- | --- | --- | --- | --- |
| Gemini Nano Banana 2.1 | 1K | `$0.0386`（含 $0.005 输入余量） | ¥5.79 | ¥23.16 |
| Gemini Nano Banana 2.1 | 2K | `$0.0554` | ¥8.31 | ¥33.24 |
| Gemini Nano Banana 2.1 | 4K | `$0.118` | ¥17.70 | ¥70.80 |
| Qwen-Image 2.1 Turbo | 1K/2K | `$0.016` | ¥2.40 | ¥9.60 |
| Wan 2.7 Image | 1K/2K | `$0.030` | ¥4.50 | ¥18.00 |

- Gemini 首轮 4 风格 1K 估算约 ¥23.16，远低于 **300 日元**硬上限；脚本在每次调用前检查 `已用估算 + 本次估算 ≤ 上限`，超过即停止且不发起请求。300 日元按 1K 估算约可容纳 51 次调用（实际受输入 tokens、汇率、税费与账单延迟影响）。
- 9,583 日元余额在 1K 下理论可覆盖约 1,600+ 次估算调用，但**该数字仅作量级参考，不构成余额适用性证明**；必须先在 AI Studio Billing 核对项目/余额归属，并在首轮 300 日元内验证扣费。
- Qwen/Wan 区域为日本东京，东京工作空间无 Model Studio 中国（北京）新用户免费额度，不纳入本轮已批准的 Gemini 测试；适配代码保留，由负责人独立测试美术效果，默认 0 日元付费预算。

### 4.3 执行前负责人操作清单

1. **Gemini 余额核对（只读）**
   - 登录 <https://aistudio.google.com/billing> 与 Projects：确认目标项目 Billing Tier 为 Paid/Prepay、Prepay 余额显示约 9,583 日元、Auto-reload 关闭。
   - 在 **同一项目** 创建/选择 `GEMINI_API_KEY`；**不要把 Key 发到聊天、Git、日志或写入任何仓库文件**。
   - 若页面显示余额为 0、项目仍在 Free Tier、或余额币种/归属与预期不符，先暂停，不调用、不充值；把只读核对结果告知我。
2. **本机安全录入 Gemini Key（推荐方式）**
   - 在已检出 `development/food-travel-postcards-v1`（含本提交）的仓库目录打开 PowerShell，运行：
     ```powershell
     node scripts/postcards-key-intake.mjs
     ```
   - 脚本只监听 `127.0.0.1`，打印一次性地址 `OPEN_ON_THIS_COMPUTER: http://127.0.0.1:<port>/<随机token>`，30 分钟有效且提交一次后立即失效；**不要分享该地址**。
   - 在同一台电脑浏览器打开该地址，把 Gemini API Key 粘贴到密码输入框，勾选确认（已核对 Prepay 余额/账单归属、Auto-reload 关闭、批准 ≤300 日元且先做单张 1K 探针、不充值），点击“保存到本机安全文件”。
   - 录入页不会回显、记录或发送 Key；保存后文件位于 `%USERPROFILE%\.food-passport\postcards-phase2.env`（仓库外，权限限制为当前用户读写）。脚本仅写入 `GEMINI_API_KEY` 并设置本机探针门禁：`POSTCARDS_IMAGE_ENABLED=true`、`POSTCARDS_PROVIDER=gemini`、`POSTCARDS_RESOLUTION=1K`、`POSTCARDS_TOTAL_BUDGET_JPY=300`；其他 Qwen/Wan 配置行保持不变。
   - 录入完成后关闭页面，可先运行离线核对（只打印是否就绪，不打印 Key）：
     ```powershell
     node scripts/postcards-provider-benchmark.mjs --dry-run --provider-env-file "$env:USERPROFILE\.food-passport\postcards-phase2.env"
     ```
     预期 `provider=gemini model=gemini-nano-banana-2.1 resolution=1K ready=true key_configured=true`。
   - 也支持手动复制 `docs/postcards-phase2.env.example` 后自行填写，但优先推荐上述一次性本机录入页，避免 Key 经过剪贴板/聊天/终端历史。
3. **Qwen / Wan（保留适配，独立测试）**
   - 区域已确定为日本东京（`ap-northeast-1`）；东京工作空间不适用中国北京新用户免费额度，不假设免费试用，不纳入本轮批准测试。
   - 适配代码与东京工作空间 Base URL 配置保留；由负责人独立测试美术效果，后续如需真实调用再单独批准付费预算并配置 `QWEN_BASE_URL` / `WAN_BASE_URL`。
4. **审批顺序**
   - 负责人已完成 Gemini 首轮预算（≤300 日元）与顺序批准：先执行 **单张 1K 探针** 验证调用成功、账单扣费与生成效果；确认后再执行四种艺术风格。
   - **当前状态**：本机 Key 录入与首张探针已完成；剩余 3 种风格已按批准顺序各调用 1 次完成。实际账单请负责人在 AI Studio Billing 核对，本项目不执行充值或额外调用。

### 4.4 预检与受控执行命令（历史参考；**请勿重复执行付费命令**）

> 警告：下方 `--execute --approve` 命令会发起真实付费调用。首轮 4 种风格已经全部生成；如需复核或重排成品，请使用无网络的 `--recompose`（见 4.6）。

```powershell
# 离线预检（不读真实密钥也可运行；无网络调用、无费用）
node scripts/postcards-provider-benchmark.mjs --dry-run

# 明确指定本地 env 文件时（不会打印密钥）
node scripts/postcards-provider-benchmark.mjs --dry-run --provider-env-file "$env:USERPROFILE\.food-passport\postcards-phase2.env"

# ↓↓↓ 以下仅在负责人完成本机 Key 录入并由开发方确认后执行 ↓↓↓
# Gemini 第一步：单张 1K 探针（验证 Key/模型可用性、账单扣费与生成效果；上限 300 JPY）
node scripts/postcards-provider-benchmark.mjs --execute --approve --provider gemini --resolution 1K --styles warm_watercolor --max-budget-jpy 300 --photos "$env:USERPROFILE\.food-passport\postcards-phase2-photos" --out ".\postcards-phase2-output"

# Gemini 第二步：探针确认成功后，四种正式风格完整对比（去掉 --styles；同样拒绝超过 300 JPY）
node scripts/postcards-provider-benchmark.mjs --execute --approve --provider gemini --resolution 1K --max-budget-jpy 300 --photos "$env:USERPROFILE\.food-passport\postcards-phase2-photos" --out ".\postcards-phase2-output"
```

- 说明：脚本参数使用 `--provider-env-file`（避免与 Node.js 自带 `--env-file` 冲突）；Key 录入页使用 `scripts/postcards-key-intake.mjs`。
- Qwen/Wan 在东京无免费额度假设，不包含在上述命令中；适配代码保留给负责人独立测试。若未来另行批准付费对比，脚本要求显式 `--allow-paid --max-budget-jpy <n>`（仍需 `--execute --approve`）。
- 执行脚本会在每次调用前打印 Provider/模型/分辨率/估算费用/预算上限；任何 Provider 失败即停止，不自动切换/重试另一个 Provider；不执行充值。
- 执行后核对：`comparison.html` 人工视觉对比；`comparison.json` 记录估算成本与配置摘要；AI Studio Billing 核对实际 Prepay 扣费（用量更新约 10 分钟延迟）。

### 4.5 首轮验收观察点

- **单张 1K 探针**：调用成功（`gemini-nano-banana-2.1` / `1K`）、无 401/402/403；AI Studio Billing 在账单延迟后显示 Prepay 扣费约 ¥5–6 量级；原始图与程序排版成品无文字/Logo/印章违规，生成效果可接受。
- **探针确认后**：四种正式风格人物/料理还原、零文字/零 Logo/零印章违规、构图与留白质量；程序层文字不截断、官方 Logo/Slogan 正确叠加。
- 耗时、失败码、估算 vs 实际扣费差异。
- 横向对比结论只基于同一参考图/原文/四种风格，不自动跨供应商替代；Qwen/Wan 仅保留适配，等待负责人独立测试美术效果。

### 4.6 首轮真实执行结果（2027-01-02）

固定条件：同一 4 张参考照片（`postcard-phase2-photos`）、同一固定原文（`今天的晚餐很温暖 🍜\nCafé — 東京\nA warm dinner worth remembering.`）、`IMAGE_AND_TEXT`、`1K`、`4:5`、模型 `gemini-nano-banana-2.1`。

| 风格 | 调用次数 | 生成耗时 | 估算列表价 | Gemini `usageMetadata`（可核实响应用量） | 原始图尺寸 / 字节 | 成品 SVG / PNG |
| :--- | :---: | :---: | :---: | :--- | :--- | :--- |
| `warm_watercolor`（首张探针） | 1 | 未采集（探针脚本尚未记录） | ¥5.79 / $0.0386 | 未采集（首张响应未保存 `usageMetadata`，不补造） | 928×1152 / 846,015 B | 1080×1350，SVG 1,136,091 B；PNG 1,864,225 B |
| `japanese_manga` | 1 | 22.209 秒 | ¥5.79 / $0.0386 | prompt 5,456；candidates 1,761；thoughts 1,875；total 9,092；输入图 4,480 tokens / 输出图 1,120 tokens | 928×1152 / 933,685 B | 1080×1350，SVG 1,252,528 B；PNG 2,103,006 B |
| `vintage_engraving` | 1 | 19.303 秒 | ¥5.79 / $0.0386 | prompt 5,474；candidates 1,629；thoughts 1,452；total 8,555；输入图 4,480 tokens / 输出图 1,120 tokens | 928×1152 / 918,592 B | 1080×1350，SVG 1,233,178 B；PNG 2,047,140 B |
| `modern_storybook` | 1 | 27.351 秒 | ¥5.79 / $0.0386 | prompt 5,463；candidates 2,198；thoughts 1,123；total 8,784；cached 1,791；输入图 4,480 tokens / 输出图 1,120 tokens | 928×1152 / 846,396 B | 1080×1350，SVG 1,136,024 B；PNG 1,832,377 B |
| **合计** | **4** | 后 3 张合计 68.863 秒；首张未采集 | **¥23.16 / $0.1544** | 仅后 3 张有响应用量；实际余额变动以 AI Studio Billing 为准 | — | 全部 4:5 / 1080×1350 |

- 真实调用命令仅执行：首张 `--styles warm_watercolor` 1 次；随后 `--styles japanese_manga,vintage_engraving,modern_storybook` 各 1 次。脚本在写入新记录前会把首张已提交的 ¥5.79 纳入累计预算校验（`prior committed=¥5.79`），4 次累计远低于 ¥300 上限。
- **未发生**：自动重试、自动切换模型/供应商、额外探针、充值、生产/Demo 部署。
- **可核实用量**：后 3 张的 `usage` 原样来自 Gemini 响应 `usageMetadata`，保存于 `comparison.json`；首张探针因脚本版本较早未采集响应用量与耗时，已如实标注为「未采集」，不伪造。
- **实际扣费核对**：需负责人查看 <https://aistudio.google.com/billing> 项目 Prepay 变动（用量更新约 10 分钟延迟）；本仓库仅记录估算列表价，不宣称已核实实际扣费。
- **程序合成层重排（0 次 AI 调用）**：
  ```powershell
  node scripts/postcards-provider-benchmark.mjs --recompose --out "$env:USERPROFILE\.food-passport\postcard-phase2-output"
  ```
  该命令读取现有 4 张原始插画，重新执行四风格程序排版、108px 官方 Logo + 本地化 Slogan 统一角落签名、底部留白/对比度采样与位置选择，并重写 `comparison.html` 四风格并排画廊与 `comparison.json`，不发起任何网络付费请求。
- 输出文件均保存在仓库外：`%USERPROFILE%\.food-passport\postcard-phase2-output\`（4 张原始插画、4 张成品 SVG、4 张 1080×1350 PNG 预览、`comparison.json`、`comparison.html`）；仓库不提交 Key、参考照片或生成图片。

---

## 五、已完成的本地验证

> 以下为 2027-01-02 首轮视觉验收整改后的最终本地验证结果（除已记录的真实 Gemini 调用外，其余测试均使用 mock/本地构建，无额外网络调用或费用）。

- `npm test`：**408/408 通过**（含 `tests/postcards.test.mjs` 10 项、`tests/postcards-providers.test.mjs`、`tests/postcards-server.test.mjs`、`tests/postcard-integration.test.mjs` 等）。
- `npm run test:workers`：7 个文件 / 22 项通过。
- `npm run test:built`：4/4 通过（构建 `dist/` 后在 Workers 运行时冒烟）。
- `npm run test:postgres`：1/1 通过。
- `node scripts/validate-data.mjs` / `node scripts/generate-data.mjs`：通过（东京 238 条审核记录生成 232 家可检索门店，1 条纪念记录；manifest 246 个活跃国家）。
- Demo 构建浏览器回归：`node tests/postcards-ui.mjs`（桌面 zh-CN、en-US、移动 Pixel 7 ja-JP 暗色等 5 项）与 `node tests/demo-mode-ui.mjs`（2 项）全部通过；保持冻结的四按钮布局、4 张照片上限、打卡/盖章/收藏流程与零 API 请求，未改动前端交互代码。
- `node --test tests/postcards-providers.test.mjs`：配置目录/密钥不泄露/管理后台覆盖、预算守卫、Gemini Nano Banana 2.1 默认与显式同供应商回退、Gemini `usageMetadata` 采集、Qwen OpenAI 兼容请求（东京 workspace）、Wan DashScope 请求与输出下载、统一调度不跨供应商、Handler 预算/覆盖集成、本机一次性 Gemini Key 录入（localhost/不回显/保留既有配置）、dry-run 脚本与未批准拒绝执行。
- `node --test tests/postcards.test.mjs`：四种风格独立提示词与永久美术规范断言、程序排版四风格对齐/行高/边距/装饰断言、108px 官方 Logo + Slogan 统一签名、左下/右下与背衬切换、长文延展不截断、图片/文字/混合模式、官方背景池 16 张，以及简体中文/日本語/繁體中文/한국어/العربية/עברית/हिन्दी/ไทย/Emoji/法语多语言原样保留测试。
- 所有 provider 测试均使用注入的 mock `fetchImpl`，**未访问 Google/Alibaba 网络接口，未读取任何真实密钥，未产生费用**。
- 前端 `app/` 交互代码与 Demo 站本地渲染未改动；`POSTCARDS_IMAGE_ENABLED` 在正式环境保持关闭，未部署生产或 Demo 预览站。

---

## 六、参考来源（访问日期 2027-01-02）

- Gemini Nano Banana 2.1 模型与定价：<https://ai.google.dev/gemini-api/docs/models/gemini-nano-banana-2.1>
- Gemini 图像生成文档：<https://ai.google.dev/gemini-api/docs/image-generation>
- Gemini Billing / Prepay（含 12 个月有效期、402、约 10 分钟延迟）：<https://ai.google.dev/gemini-api/docs/billing>
- Gemini 开发者定价：<https://ai.google.dev/gemini-api/docs/pricing>
- Qwen-Image 生成与编辑 API 参考：<https://help.aliyun.com/en/model-studio/qwen-image-generation-and-editing-api-reference>
- Qwen-Image 2.1 Turbo 模型信息：<https://www.alibabacloud.com/help/en/model-studio/qwen-image-2-1-turbo>
- Wan 2.7 图像生成与编辑 API 参考：<https://help.aliyun.com/en/model-studio/wan-image-generation-and-editing-api-reference>
- Wan 2.7 模型信息：<https://help.aliyun.com/en/model-studio/wan-2-7-image>
- Model Studio 新用户免费额度规则：<https://help.aliyun.com/en/model-studio/new-free-quota>
