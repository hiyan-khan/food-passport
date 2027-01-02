# Culipassia｜美食旅行明信片 V1.0 Phase 2 首轮视觉验收报告

> **归档说明（2027-01-03，Phase 4）**：本文记录的四风格试验与样稿已在 Phase 4 归档，不再作为活动代码或用户可选风格；最终统一风格为「手绘旅行手账 / Illustrated Travel Journal」，见 [V1.0 正式规范](./FOOD-TRAVEL-POSTCARDS-V1.md) 与 [Phase 4 报告](./FOOD-TRAVEL-POSTCARDS-V1-PHASE4.md)。原四张样稿仍保留于仓库外 `postcard-phase2-output/` 供历史追溯。
>
> **日期**：2027-01-02  
> **分支**：`development/food-travel-postcards-v1`（基线 `52a9d0f`，本次整改集中提交）  
> **范围**：保留已通过初步美术验收的 `warm_watercolor` 原始插画；更新永久美术规范与四种风格正式提示词；用 Gemini Nano Banana 2.1 1K 各生成剩余 3 种风格；统一整改程序合成层并离线重排四张成品；提供四风格对比画廊与测试结果。  
> **未做**：未改动正式站、生产数据库、真实账户、Android/iOS；未部署生产或 Demo 预览站；未充值、未自动重试、未切换模型或供应商；Qwen/Wan 仅保留适配，等待负责人独立测试。

---

## 一、交付摘要

- **真实调用**：累计 4 次（首张 `warm_watercolor` 探针 1 次 + 剩余 3 种风格各 1 次），均为 `gemini-nano-banana-2.1`、`1K`、`4:5`、同一 4 张参考照片、同一固定原文、`IMAGE_AND_TEXT` 模式。
- **累计估算列表价**：**¥23.16 / $0.1544**（每张 ¥5.79 / $0.0386），远低于批准的 **¥300** 上限。实际扣费以 AI Studio Billing 为准，需负责人核对。
- **产物**：4 张 AI 原始插画、4 张程序合成成品（1080×1350 SVG + PNG 预览）、四风格并排对比画廊 `comparison.html`、完整元数据 `comparison.json`，都位于仓库外：
  `%USERPROFILE%\.food-passport\postcard-phase2-output\`
- **程序合成层**：官方 Logo 缩至 108px（原 216px 的 50%），与本地化官方 Slogan 组成低调统一的角落品牌签名；按底部左右留白/亮度自动选位并支持纸色背衬；四风格采用各自的字体、对齐、行高、边距与装饰排版；文字全部由程序排版，保留原文/语言/换行/标点/Emoji，不翻译不润色不截断，长文沿现有机制纵向延展。
- **本轮结论**：技术、程序排版、多语言与回归验证通过；四风格原始插画与成品已自检并可供负责人最终美术验收。负责人确认前不宣称已完成最终美术验收或可上线。

---

## 二、固定条件与提示词

### 2.1 固定输入条件

| 项目 | 固定值 |
| :--- | :--- |
| 参考照片 | `%USERPROFILE%\.food-passport\postcard-phase2-photos\` 内固定 4 张照片（按文件名排序，与首张探针一致） |
| 固定原文 | `今天的晚餐很温暖 🍜`<br>`Café — 東京`<br>`A warm dinner worth remembering.` |
| 模式 | `IMAGE_AND_TEXT`（插画由 AI 生成；文字、Logo、Slogan 由程序叠加） |
| 模型 / 分辨率 | `gemini-nano-banana-2.1` / `1K`（实际响应 `model` 字段同名） |
| 宽高比 | `4:5`（原始图 928×1152；成品画布 1080×1350） |
| 供应商 | 仅 Gemini；不自动重试、不自动切换供应商或更昂贵模型 |

### 2.2 永久美术规范与正式提示词更新

更新文件：`app/postcards/contract.mjs`、`docs/FOOD-TRAVEL-POSTCARDS-V1.md`。

1. **永久美术原则**（写入系统提示词、四种风格正式提示词与长期视觉验收规范）：
   - 照片只是参考素材；AI 必须自主理解人物、料理、餐厅环境与情绪，自由重构视角、光影、色彩与空间，融合为一张完整、统一、有叙事感的插画。
   - 不机械复制原图布局/机位；**禁止**照片拼贴、固定网格、分镜/漫画格拼接、简单滤镜/调色、或把局部写实照片剪贴进插画。
   - 人物艺术化、漫画化/插画化，保留可辨识特征、发型、服饰、表情、姿态与互动关系；不重复人物，不凭空增加主要人物、料理或无关内容。
   - AI 画面**严禁**任何文字、字母、数字、日期、店名、Slogan、评分、标题、伪文字、Logo、水印、邮戳、印章、二维码、对话框或版式边框。
   - 四风格必须拥有独立绘画语言，不能仅靠换色/纸张纹理区分。
   - 用户端使用「绘制明信片」「美食旅行插画」「生成明信片」等表达，不称「AI 拼图」；成品不新增醒目平台名称/标题/宣传文案。
2. **四种风格提示词**已更新（与 `app/postcards/contract.mjs` 逐字一致，完整内容见 `docs/FOOD-TRAVEL-POSTCARDS-V1.md` 第 4 节）：
   - `warm_watercolor`：在保留原温暖水彩语言基础上补充「自由重构为单一叙事场景、禁止拼贴/网格/滤镜/写实剪贴、为程序文字与品牌签名留白」。
   - `japanese_manga`：强调从全部参考照片重新组成统一叙事，G 笔线条/赛璐璐/网点/高光/蒸汽，无分格对话框与拟声词，明确「不是换色水彩或版画」。
   - `vintage_engraving`：强调自由重构、铜版雕线与交叉排线/点刻、克制手工淡彩、无证书边框/花饰，明确「不是换色或纸张纹理转换」。
   - `modern_storybook`：强调自由重构、平涂水粉与干刷色块、概括轮廓与铅笔松弛感、非儿童剪贴画/商业海报，明确「不是换色水彩或版画」。
3. **视觉验收规范**：在 `docs/FOOD-TRAVEL-POSTCARDS-V1.md` 新增第 1.1 节永久美术创作规范、第 6.1.1 节四风格程序排版规范，并更新第 6.2 节品牌签名规范。

---

## 三、真实调用、耗时、费用与可核实用量

### 3.1 逐风格结果

| 风格 | 调用次数 | 生成耗时 | 估算列表价 | Gemini `usageMetadata`（来自真实响应） | 原始图尺寸 / 字节 | 成品 SVG / PNG 字节 |
| :--- | :---: | :---: | :---: | :--- | :--- | :--- |
| `warm_watercolor`（首张探针） | 1 | 未采集* | ¥5.79 / $0.0386 | 未采集* | 928×1152 / 846,015 B | 1,136,091 / 1,864,225 B |
| `japanese_manga` | 1 | 22.209 秒 | ¥5.79 / $0.0386 | prompt 5,456；candidates 1,761；thoughts 1,875；total 9,092；输入图 4,480 tokens、输出图 1,120 tokens | 928×1152 / 933,685 B | 1,252,528 / 2,103,006 B |
| `vintage_engraving` | 1 | 19.303 秒 | ¥5.79 / $0.0386 | prompt 5,474；candidates 1,629；thoughts 1,452；total 8,555；输入图 4,480 tokens、输出图 1,120 tokens | 928×1152 / 918,592 B | 1,233,178 / 2,047,140 B |
| `modern_storybook` | 1 | 27.351 秒 | ¥5.79 / $0.0386 | prompt 5,463；candidates 2,198；thoughts 1,123；total 8,784；cached 1,791；输入图 4,480 tokens、输出图 1,120 tokens | 928×1152 / 846,396 B | 1,136,024 / 1,832,377 B |
| **合计** | **4** | 后 3 张合计 68.863 秒；首张未采集* | **¥23.16 / $0.1544** | 仅后 3 张有响应用量；首张如实标注未采集 | — | — |

\* 首张探针调用时脚本版本尚未采集 `usageMetadata` 与耗时；原始图与成品保留不变，**不补造、不推测**其用量或耗时。后 3 张的 `usage` 原样写入 `comparison.json`，来源字段 `usage_source = "gemini_response"`。

### 3.2 预算、重试与账单核对

- 脚本在第二次执行前已将首张估算纳入累计预算检查：`prior committed=¥5.79`，新增 3 次估算 ¥17.37，累计 ¥23.16，低于 `--max-budget-jpy 300`。
- 3 张新增调用均一次成功，`call_count = 1`；无自动重试、无同供应商回退、无跨供应商切换、无充值、无额外探针。
- **可核实实际用量**：后 3 张的 token 明细来自 Gemini 响应 `usageMetadata`；原始记录保存在 `comparison.json`。
- **待负责人核对事项**：实际 Prepay 扣费需在 <https://aistudio.google.com/billing> 查看（用量更新约 10 分钟延迟）。本仓库只记录列表价估算，不宣称已核实实际扣费。Gemini 响应未返回可直接换算账单金额的字段。

---

## 四、交付文件与校验

输出目录：`%USERPROFILE%\.food-passport\postcard-phase2-output\`（仓库外，不提交 Key、参考照片或生成图片）。

| 文件 | 尺寸 | 字节 | SHA-256 |
| :--- | :---: | ---: | :--- |
| `raw-gemini-1k-warm_watercolor.jpg` | 928×1152 | 846,015 | `83B41F880C2053D6428B0C58D474757352EBA8330D214ED1BF631150ACADA825` |
| `raw-gemini-1k-japanese_manga.jpg` | 928×1152 | 933,685 | `9F81209F07E29D5E8ADF4AA24A577A7ADCD46BE2CF0CAAD12BD555EE42C70033` |
| `raw-gemini-1k-vintage_engraving.jpg` | 928×1152 | 918,592 | `AE53EAF9AC694A20A62AE1C26B8C8A85231496ECCE54ED476395E6D11CEF0800` |
| `raw-gemini-1k-modern_storybook.jpg` | 928×1152 | 846,396 | `89292E200449438BD6241266E47743AC164E591778502226D237636448536A7F` |
| `postcard-gemini-1k-warm_watercolor.svg` | 1080×1350 | 1,136,091 | `B20B278B39CC5263879DA128627765E75AFBDA37F53B1713E8F908417A011CEA` |
| `postcard-gemini-1k-japanese_manga.svg` | 1080×1350 | 1,252,528 | `C3C95BA0AC6656CA2F1B8601BF58225B831F4D38EACDC342C2D61EBF85374054` |
| `postcard-gemini-1k-vintage_engraving.svg` | 1080×1350 | 1,233,178 | `77AF7B2BDA17D3ACAA0EC82AC6DA7956F4BBB5B57BD9C7215CFE287286BE65A2` |
| `postcard-gemini-1k-modern_storybook.svg` | 1080×1350 | 1,136,024 | `0CF640734287F29FB0D50A14562576D4E28179D2105CA0ADD9B47B26D21E896A` |
| `postcard-gemini-1k-warm_watercolor-preview.png` | 1080×1350 | 1,864,225 | `DACE1C6213534888887D849F0C695020D828A9D8B9D715C46E46A3245B6129C0` |
| `postcard-gemini-1k-japanese_manga-preview.png` | 1080×1350 | 2,103,006 | `C8688BCAABCC5CA606793B59A7ABB068CA760098A1735C57C6AB13747CFE713C` |
| `postcard-gemini-1k-vintage_engraving-preview.png` | 1080×1350 | 2,047,140 | `E41593FDB399ABDE25FA1865A17408863567A1E729CB0101BCC3AB71BB00D431` |
| `postcard-gemini-1k-modern_storybook-preview.png` | 1080×1350 | 1,832,377 | `C38B238C5FAC754832357082B91F098993DD29DFD20A5A80A588D174057C98E2` |
| `comparison.html` | 四风格并排画廊 | — | 上排 AI 原始插画、下排程序合成成品；含耗时/调用/估算/用量/品牌位置 |
| `comparison.json` | 元数据与校验记录 | — | 包含每风格模型、响应模型、耗时、usage、费用估算、留白采样与合成宽高 |

> `warm_watercolor` 原始插画未重生成、未改动（SHA-256 与首轮探针一致），符合「保留已通过初步美术验收原图」要求。

---

## 五、程序合成层整改

### 5.1 品牌签名

- **尺寸**：官方图形 Logo 宽高从 `216px` 缩至 **`108px`**（1080px 画布宽度的 10%），为原线性尺寸的 50%，不透明度保持 0.62。
- **统一签名**：Logo 与官方本地化 Slogan（`从地球，找到下一餐` / `地球から、次の一食へ` / `Find your next meal around the globe`）并排组成一个低调控件式角落签名；Slogan 18px、`opacity 0.68`、`letter-spacing 0.8`，与 Logo 垂直居中对齐，间隔 18px，安全边距 36px。
- **官方资产**：继续使用 `assets/brand/v1.0/01_Standard_Logo/culipassia_icon_transparent.svg` 正式矢量资产，未重绘或变造；未新增平台名称、标题或宣传文案。
- **按留白/对比度适配**：`scripts/postcards-provider-benchmark.mjs --recompose` 用无头 Chromium 采样底图底部左右各 34%×12% 区域的亮度均值与方差，按 `mean - 0.9 * stddev` 选择更安静的一角；若亮度均值 `<178` 或标准差 `>24`，自动启用同风格纸色半透明背衬。渲染层 `renderPostcardSvg()` 支持 `brandPosition` 与 `brandBackdrop`，文字块底部固定预留 156px 安全区，不被签名遮挡。
- **四张成品位置采样**：

| 风格 | 签名位置 | 区域平均亮度 | 方差 | 背衬 |
| :--- | :---: | :---: | :---: | :---: |
| `warm_watercolor` | 左下 `bottom_left` | 247 | 7 | 无（留白充足） |
| `japanese_manga` | 右下 `bottom_right` | 247 | 8 | 无 |
| `vintage_engraving` | 右下 `bottom_right` | 243 | 2 | 无 |
| `modern_storybook` | 右下 `bottom_right` | 242 | 10 | 无 |

### 5.2 四风格程序排版

| 风格 | 字体栈主字体 | 对齐 | 左右边距 | 字号/行高 | 字距/字重 | 装饰 |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| `warm_watercolor` | `LXGW WenKai` / `Klee One` / Noto Serif CJK | 居中 | 96px | 44 / 72px | 0.15 / 500 | 淡雅水彩横线 + 墨点 |
| `japanese_manga` | `M PLUS Rounded 1c` / Noto Sans CJK | 左对齐 | 84px | 42 / 64px | 0.35 / 600 | 手绘墨条 + 朱红圆点 |
| `vintage_engraving` | `Cormorant Garamond` / Noto Serif CJK / Amiri | 居中 | 106px | 40 / 64px | 1.1 / 500 | 双细线 + 菱形花饰 |
| `modern_storybook` | `Plus Jakarta Sans` / Noto Sans | 左对齐 | 88px | 44 / 70px | 0.1 / 600 | 赭色竖条 + 淡青横条 |

- 四风格不再统一左对齐/统一行高，避免打字机式机械排列，同时保持同风格内部一致。
- 文字统一保留原文、语言、显式换行、空行、标点与 Emoji（UTF-8 NFC，`direction="auto"`、`unicode-bidi="plaintext"`、`xml:space="preserve"`），不翻译、不润色、不截断；按字素簇折行，最宽可用宽度随风格边距收紧。
- 输入模式与交互不变：
  - 仅图片：完整 AI 插画 + 底部角落品牌签名，不生成文字区/文字装饰；
  - 仅文字：程序生成风格纸面与文字排版，**不调用 AI、不虚构插画**；
  - 图文混合：AI 上部插画 + 下部纸纹过渡区程序排版原文；
  - 无图无文：正常打卡与印章，不生成明信片；
  - 保持 4:5（1080×1350），长文按现有机制纵向延展纸纹（不缩小到不可读、不裁切）。
- 四张成品原始图均在下方留白区生成，3 行原文排入约 32% 文字区后仍保持 1080×1350；无重叠、无溢出、无截断。

### 5.3 重排与画廊

离线重排命令（不调用网络、不产生费用）：

```powershell
node scripts/postcards-provider-benchmark.mjs --recompose --out "$env:USERPROFILE\.food-passport\postcard-phase2-output"
```

执行结果：4 张原始插画均保持原样，重新生成 4 张 SVG 与 4 张 1080×1350 PNG 预览，并更新 `comparison.html`（四风格并排：上排原始插画、下排完成明信片，含耗时/调用/估算/响应用量）与 `comparison.json`。

---

## 六、四风格视觉验收观察（自检）

> 以下为开发侧视觉自检，最终美术验收结论以负责人确认为准。

| 风格 | AI 原始插画观察 | 程序合成成品观察 | 自检结论 |
| :--- | :--- | :--- | :--- |
| `warm_watercolor` | 已通过负责人初步验收；温暖透明水彩、同桌两人与三道料理自然融合、底部留白、无文字/Logo/水印/邮戳 | 居中衬线感排版 + 水彩横线；左下角 108px 官方 Logo + Slogan 位于留白处，与文字无重叠 | 保留原图；成品符合规范 |
| `japanese_manga` | 清晰 G 笔线稿、赛璐璐肤色、网点与食物高光、蒸汽线条；人物特征与餐桌关系可辨；无文字/分镜/对话框 | 左对齐圆润黑体 + 墨条朱点；右下角紧凑签名；原文完整三行，右侧留白充足 | 通过自检 |
| `vintage_engraving` | 铜版雕线、交叉排线与点刻、克制赭红/灰绿淡彩；人物与料理为版画语言而非照片；无边框/证书装饰/文字/印章 | 居中古典衬线 + 双细线菱形花饰；右下角签名克制；与版画纸色协调 | 通过自检 |
| `modern_storybook` | 平涂水粉/干刷色块、概括轮廓、炭笔飞白与不对称构图；与另外三风格有明显笔触/色块/造型差异；无文字/Logo | 左对齐粗体无衬线 + 赭色竖条与淡青横条；右下角签名低调；文字清晰无重叠 | 通过自检；相对保留较多人物面部细节，是否进一步几何化留给负责人最终美术验收判断 |

- **四风格独立性**：水彩透明湿画、日漫赛璐璐线稿、铜版排线淡彩、平涂水粉炭笔在笔触、明暗塑造、线条语言、色彩组织与纸感上均有明确区分，不是简单换色或纸张纹理替换。
- **无违规内容**：4 张原始插画均未见可读文字、伪文字、Logo、水印、邮戳、印章、二维码或拼贴分格；4 张成品中只有程序叠加的原文、官方 Logo 与官方 Slogan。
- **人物与料理**：同一批 4 张参考照片中的两位主要人物、火锅/面食/肉丸鸡排三道主体料理与餐桌关系在各风格中均可辨识，无重复人物、无虚构主菜；背景陌生人/杂物按提示词要求被弱化或省略。
- **品牌克制性**：签名占角落约 300×108px，未形成醒目横幅或标题；左下/右下选择与底部留白一致，不遮挡人物、料理与文字。

---

## 七、程序排版、多语言与回归测试

### 7.1 自动化测试结果

| 命令 | 结果 |
| :--- | :--- |
| `npm test` | **408/408 通过**（含 Postcards 合同/渲染/Provider/Server/集成测试） |
| `npm run test:workers` | 7 个文件 / **22/22 通过**（workerd 真实运行时） |
| `npm run test:built` | **4/4 通过**（构建 `dist/` 后 Workers 产物冒烟） |
| `npm run test:postgres` | **1/1 通过** |
| `node scripts/validate-data.mjs` | 通过（238 条审核记录、246 活跃国家、42 本地料理节点） |
| `node scripts/generate-data.mjs` | 通过（232 家可检索门店、1 条纪念记录） |
| `node tests/postcards-ui.mjs`（Demo 本地构建） | 5 项浏览器场景通过：桌面 zh-CN / en-US、移动 Pixel 7 ja-JP 暗色、4 张照片多选/删除/计数、四按钮布局、空态/失败关闭保留权益、零 API 请求 |
| `node tests/demo-mode-ui.mjs`（Demo 本地构建） | 2 项场景通过：桌面 zh-CN + en-US、移动 Pixel 7 ja-JP，零 API 请求 |

### 7.2 程序排版与多语言覆盖

- `tests/postcards.test.mjs` 10 项全部通过：
  - 四风格独立提示词与永久美术规范（禁止拼贴/网格/滤镜/写实剪贴、参考素材原则、独立艺术语言、零文字/Logo/Slogan/水印）。
  - 文本 NFC 正规化保留原始语言、标点与 Emoji；显式换行、空行保留。
  - 4 种风格程序排版：居中/左对齐、四种边距、行高、字距、字重与四种装饰断言；两种左对齐与两种居中形成风格化差异。
  - **多语言逐字保留测试**：简体中文、日本語（含假名）、繁體中文、한국어、العربية、עברית、हिन्दी、ไทย、Emoji（家庭 ZWJ 组合、国旗、食物、咖啡）、Français（重音 Café）在各风格下显式换行不丢行、字素簇不拆散；长日文按字素折行后拼接与原文完全一致。
  - 官方 Logo 宽度 108px、官方 SVG 字节与原始资产一致、Slogan 本地化（zh-CN / en-US）与左下/右下 + 背衬切换。
  - `TEXT_ONLY` 不生成 `postcard-illustration`、不虚构插画；`IMAGE_ONLY` 不生成文字/文字区/文字装饰；`IMAGE_AND_TEXT` 长文延展纸纹且文字块底部避开品牌签名；4 张上限与官方 16 张背景池回归。
- `tests/postcards-providers.test.mjs` 新增 Gemini `usageMetadata` 采集断言（mock 响应 10/2/12 tokens 原样返回），并继续覆盖预算守卫、401/402/403 错误映射、同供应商显式回退与不跨供应商。
- 浏览器 Demo 构建回归确认前端交互未改动：4 张照片上限、四个按钮布局、打卡成功仪式、收藏/查看器、盖章与零 API 请求保持原样。

---

## 八、待负责人确认与后续

1. **实际账单**：请在 AI Studio Billing 核对此轮 4 次调用的真实 Prepay 扣费与余额变动（更新约 10 分钟延迟），确认无异常。首张探针未采集响应 `usageMetadata`/耗时，后 3 张响应级用量已记录在 `comparison.json`。
2. **最终美术验收**：请查看 `comparison.html` 或 4 张 `*-preview.png`，确认四种风格原始插画与程序排版成品；特别确认 `modern_storybook` 的人物概括程度与四风格区分度是否需要下一轮微调。
3. **范围保持**：Qwen/Wan 适配保留未进行真实调用；未部署正式站/Demo，未修改账户、数据库或移动端。收到最终美术验收意见后再决定是否进入下一轮或部署评估。

---

## 九、负责人初步视觉验收结论与 Phase 3 微调记录（2027-01-02）

- 负责人已完成四种明信片样稿的初步视觉验收，**批准 Gemini Nano Banana 2.1 作为 V1.0 默认生图模型**；四种风格原则上通过，**现有四张原始插画与成品全部保留、未重新生成**。
- 两项微调已纳入 Phase 3 开发（代码与正式文档同步，旧样稿不重排）：
  1. **现代绘本**：提示词强化柔和哑光水粉/干刷色块、概括化且圆润的人物造型、温柔绘本质感，并明确区别于日系漫画线稿（`not manga linework or sharp G-pen ink`）。
  2. **日系漫画 / 现代绘本程序正文降字重**：`app/postcards/contract.mjs` 中两种风格正文 `fontWeight` 均由 `600` 调整为 `400`，避免宣传海报式排版；其他排版基线保持不变。
- 详细 Phase 3 服务建设、配置方案与审批预算见 [FOOD-TRAVEL-POSTCARDS-V1-PHASE3.md](./FOOD-TRAVEL-POSTCARDS-V1-PHASE3.md)。
