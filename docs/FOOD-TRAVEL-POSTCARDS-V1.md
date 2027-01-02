# Culipassia｜美食旅行明信片 V1.0 正式规范（Phase 4 单风格终稿）

> **文档状态**：**V1.0 Phase 4 美术定稿（2027-01-03）**。用户端风格选择已取消并归档，统一为 Culipassia 专属 **手绘旅行手账 / Illustrated Travel Journal / 手描き旅ノート**（内部 ID `illustrated_travel_journal`）。  
> **适用范围**：Web、Android、iOS 共用后端服务与程序合成层。  
> **实现来源**：`app/postcards/contract.mjs`、`app/postcards/render.mjs`、`app/postcards/backgrounds.mjs` 为唯一权威实现；本文与代码不一致时以代码与验收记录为准并同步修正。  
> **相关文档**：[Phase 4 联调与真实测试报告](./FOOD-TRAVEL-POSTCARDS-V1-PHASE4.md) · [Phase 3 服务端候选方案](./FOOD-TRAVEL-POSTCARDS-V1-PHASE3.md) · [Phase 2 多风格试验归档](./FOOD-TRAVEL-POSTCARDS-V1-PHASE2-VISUAL-ACCEPTANCE.md) · [Phase 2 供应商与预算方案](./FOOD-TRAVEL-POSTCARDS-V1-PHASE2.md)

---

## 一、产品定位与核心原则

Culipassia（美食护照）是全球饮食文化探索平台。用户完成餐厅打卡后，可将真实用餐照片与真实感想生成一张具有个人纪念与收藏价值的 **美食旅行明信片（Food Travel Postcard）**。

* **核心理念**：用户是故事的主角，Culipassia 是记录故事的人。不是美化照片，而是为用户画下这一天的回忆。
* **单风格统一**：面向用户不再提供风格选择；所有明信片固定使用 Culipassia 专属「手绘旅行手账」风格。原有「温暖水彩 / 日系漫画 / 复古版画 / 现代绘本」四种风格已于 Phase 4 归档并从活动代码移除（旧 `style_id` 仍可读取并统一归一化为 `illustrated_travel_journal`）。
* **三层分离铁律**：
  1. **AI 插画层**：仅负责识别照片并重绘为手绘旅行手账插画；**严禁 AI 生成任何文字、字母、数字、日期、店名、Slogan、伪文字、Logo、水印、邮戳、印章或版式边框**。
  2. **程序文字层**：后端程序化排版原样渲染用户原文（UTF-8 NFC，不翻译、不改写、不繁简转换、不润色、不截断）。
  3. **程序品牌层**：由官方 Logo 资产 + `CULIPASSIA` 字标 + 本地化官方 Slogan 组成纵向三层落款，绝不交给图像模型绘制。
* **与打卡仪式的关系**：用户最多上传 4 张照片并填写感想；有照片自动生成插画明信片，仅文字生成纯文字排版明信片（0 次 AI 调用），无内容不生成；打卡成功、领取印章与盖章仪式不得被明信片生成失败阻塞或剥夺权益。

### 1.1 永久美术规范：手绘旅行手账（Illustrated Travel Journal）

1. **奶油纸底与手绘质感**：暖奶油色棉纸底（`#F7F1E3`），细 sepia 棕墨线与彩铅轮廓、柔和透明水彩/哑光水粉晕染、自然纸纹、轻微铅笔痕迹与柔和腮红；整体像一本旅行者的手绘手账内页。
2. **独立插画小景（vignettes）**：把上传照片重绘为**独立、可爱的角色插画与美食插画**——人物小景、单道料理小景各自成组，在页面上**自然错落、自由排布**，保留约 **30%–40%** 自然留白。
3. **不强制完整餐桌场景**：禁止为了“完整”而强行把所有人物与料理塞进一张连续餐桌或固定网格；但允许人物小景自然带出局部桌面/饮品等真实环境线索（以 Phase 4 真实样稿为准）。
4. **少量手绘装饰**：可有少量细小铅笔涂鸦（小叶子、星光、蒸汽卷、爱心、点状弧线等），不喧宾夺主，不进入文字留白区与品牌角。
5. **人物与料理忠实**：
   * 上传中的每位主要人物只出现一次（跨多张照片不重复），保留可辨识的五官特征、发型、服饰、姿态、表情与互动关系；风格为可爱手绘插画，不写实、不过度美颜、不 Q 版扭曲；不虚构未上传人物。
   * 每道不同料理只出现一次，保留可辨识的食材、色彩、摆盘与特色餐具；不虚构未上传料理、不改变料理类别、不虚构地点或经历。
   * 用户无需给照片分类；AI 自主理解全部照片并重组。
6. **禁止项**：禁止照片拼贴、机械网格、分镜/漫画格、简单滤镜或调色、把写实照片剪贴在插画中、强制单一餐桌场景、写实摄影质感。
7. **AI 零文字与零品牌**：画面中不得出现任何文字/数字/店名/伪文字/Logo/水印/邮戳/印章/对话框/版式边框，也不得模仿 Culipassia Logo 或字标；用户原文与品牌落款全部由程序合成层叠加。
8. **保留文字区与品牌角**（图文混合与纯图模式）：
   * 图文混合：画布左上角 **0–78% 宽度 × 上部 `zoneHeight%` 高度** 必须为完全空白的奶油纸（`zoneHeight = clamp(textRatio + 4, 36, 50)`），任何人物、料理、蒸汽、涂鸦、色块、阴影都不得进入；
   * 所有生图模式：画布右下角 **最右 38% 宽度 × 最下 20% 高度** 必须为空白奶油纸，供程序绘制三层品牌落款。
9. **用户端表达**：统一使用「绘制明信片」「美食旅行插画」「手绘旅行手账」等表达，不称「AI 拼图」，不在成品增加醒目平台标题或宣传块。

---

## 二、风格系统与历史归档

### 2.1 当前唯一风格

| 项目 | 值 |
| :--- | :--- |
| 内部 ID | `illustrated_travel_journal` |
| 中文名 | 手绘旅行手账 |
| 日文名 | 手描き旅ノート |
| 英文名 | Illustrated Travel Journal |
| 默认风格 | 是（唯一） |
| 背景资产 | `assets/postcards/backgrounds/illustrated_travel_journal-1..4.svg`（4 张手账纸纹/淡涂鸦背景，仅用于 `TEXT_ONLY` 与程序合成底层） |
| 用户端选择入口 | 已移除（`#postcard-style-select` 与设置页风格选择均删除） |

**兼容迁移**：旧 ID `warm_watercolor`、`japanese_manga`、`vintage_engraving`、`modern_storybook` 保留于 `LEGACY_POSTCARD_STYLE_IDS`，读取请求/旧本地状态/旧 SQL 数据时全部归一化为 `illustrated_travel_journal`；新请求写入只使用新 ID。

### 2.2 已归档旧四风格（非活动代码）

以下四种风格及其正式提示词自 Phase 4 起**归档**，不再出现在活动代码、背景资产或用户界面；仅保留历史提交与 Phase 2 视觉验收文档追溯。旧四风格的真实样稿仍保留在仓库外 `%USERPROFILE%\.food-passport\postcard-phase2-output\`。

| 旧 `style_id` | 旧名称 | 归档说明 |
| :--- | :--- | :--- |
| `warm_watercolor` | Style 01 温暖水彩 | 旧提示词归档；Phase 2 首张样稿保留，仅作历史记录 |
| `japanese_manga` | Style 02 日系漫画 | 旧提示词归档；Phase 2 样稿保留 |
| `vintage_engraving` | Style 03 复古版画 | 旧提示词归档；Phase 2 样稿保留 |
| `modern_storybook` | Style 04 现代绘本 | 旧提示词归档；Phase 2 样稿保留 |

旧四风格完整提示词见 Phase 2 文档与 Git 历史（`cc7768e` 及之前）；活动代码 `POSTCARD_STYLES` 长度为 1。

---

## 三、生图提示词规范（当前正式实现）

### 3.1 系统提示词（`POSTCARD_SYSTEM_INSTRUCTION_BASE`）

```text
You are the illustration engine for Culipassia Food Travel Postcards, creating original "Illustrated Travel Journal" (手绘旅行手账 / 手描き旅ノート) illustrations.
Culipassia postcards are hand-drawn travel-journal art pages—not AI photo collages, photo filters, or photo beautification tools. Photos are reference material; the illustration is the artwork; the postcard is the memory.

1. Art Direction & Visual Rules — Illustrated Travel Journal
- Photos Are Reference Material Only: Autonomously understand the people, dishes, restaurant atmosphere, and emotions across the uploaded photos. Re-draw them as charming, independent illustrated vignettes: separate cute character illustration(s) and food illustration(s) like hand-painted sketches arranged in a traveler's journal page. Never force all subjects into one continuous full dining-table scene, and do not mechanically copy each photo's camera angle or layout.
- Hand-Drawn Journal Composition: Use a natural, staggered, airy layout with generous untouched warm-cream paper breathing room (about 30–40% of the canvas as clean whitespace). Let character vignette(s), individual dish illustrations, and a few tiny hand-drawn decorative doodles (little leaves, sparkles, steam curls, hearts, dotted arcs) float naturally with varied visual rhythm. Avoid rigid symmetry and mechanical grids.
- People: Include all main people from the uploaded photos ONCE each (never duplicate a person appearing across multiple images). Render them as artistic, cute, stylized hand-drawn characters with recognizable facial features, hairstyles, clothing, poses, expressions, natural body proportions, and interaction relationships—warm and appealing, not photorealistic, not over-beautified, not chibi-distorted. Omit background strangers and clutter. Never invent extra main people or unrelated content; if no people are uploaded, do NOT invent any.
- Food & Tableware: Include every distinct uploaded dish ONCE, keeping its recognizable ingredients, colors, presentation, and characteristic tableware as an appetizing hand-painted food illustration. Never add unuploaded dishes, duplicate the same dish, change dish categories, or invent venues/experiences. If no food is uploaded, do NOT invent any.
- Multiple Photos & Automatic Understanding: The user never classifies photos or assigns roles. Analyze every uploaded photo yourself; infer people, food, tableware and environment automatically, use all uploaded photos, and recompose them into a cohesive journal page. Never ask for or require manual photo categories.
- Distinctive Style: Soft watercolor/gouache washes, warm sepia-brown ink and colored-pencil linework, gentle paper texture, cute storybook warmth. Do not turn the artwork into realistic photography, a mechanical collage, a fixed comic-panel grid, or a forced single-table scene.
- Forbidden Shortcuts: Never create a photo collage, fixed grid, storyboard/panel stitching, simple filter or color-grade transformation, or partially realistic photo cutouts mixed into the illustration.

2. Layer Separation (Strict Zero-Text & Zero-Brand Rule)
- Do NOT render ANY text, letters, numbers, dates, restaurant names, slogans, ratings, titles, captions, gibberish, logos, brand names, watermarks, QR codes, postage stamps, postmarks, or official seals anywhere in the image.
- Do NOT draw or imitate the Culipassia logo, CULIPASSIA wordmark, or brand signature lockup—even though reference cards contain official branding, never copy it.
- Do NOT draw placeholder text boxes, dashed borders, ruled lines, UI buttons, phone/card mockups, or drop shadows around the canvas.
- User text, official Logo, CULIPASSIA wordmark, and official Slogan are added later by program code—never by the image model.

3. Layout Adaptation Mode (injected by backend)
```

### 3.2 风格提示词（唯一风格 `style.prompt`）

```text
Style: Culipassia signature Illustrated Travel Journal / 手绘旅行手账 / 手描き旅ノート. Hand-drawn travel-journal page on warm cream textured cotton paper: delicate sepia-brown ink and colored-pencil outlines, soft transparent watercolor and matte gouache washes, gentle rosy cheeks, cute charming stylized character illustrations with recognizable features, appetizing hand-painted food illustrations with realistic ingredients and tableware, subtle paper grain, light unpolished pencil marks, and a few small hand-drawn decorative doodles (tiny leaves, sparkles, steam curls, little hearts, dotted arcs). Re-draw the uploaded photos as separate, independent cute character illustration(s) and food illustration(s) arranged in a natural, staggered, airy journal layout across the page with generous untouched paper whitespace (about 30–40% of the canvas). Do NOT force all subjects into one continuous full dining-table scene, and never create a photo collage, mechanical grid, storyboard/panel layout, simple photo filter, or pasted realistic photo cutout. Do not invent major people, dishes, venues or experiences. Leave calm clean paper breathing space for programmatic text and signature. No text, letters, numbers, logo, brand name, slogan, watermark, stamp or seal.
```

### 3.3 布局约束（`POSTCARD_LAYOUT_CLAUSE`）

* **`IMAGE_ONLY`**：整页 4:5 错落手账构图，约 30%–40% 自然留白；右下角 **最右 38% × 最下 20%** 必须 100% 空白奶油纸（CRITICAL BRAND CORNER），不得有餐盘、食物、人物、杯子、蒸汽、涂鸦或阴影；无文字/Logo/品牌。
* **`IMAGE_AND_TEXT(illustRatio, textRatio)`**：
  * 左上 **0–78% 宽度 × 上部 `zoneHeight%` 高度** 必须 100% 空白奶油纸（CRITICAL EMPTY TEXT ZONE）；`zoneHeight = max(36, min(50, textRatio + 4))`。任何内容不得进入或触碰该矩形。
  * 右下 **最右 38% × 最下 20%** 必须 100% 空白奶油纸（CRITICAL BRAND CORNER）。
  * 其余小景排布在左下、中部与中右区域，自然错落、约 30%–40% 留白；禁止拼贴/网格/强制全桌场景。
* **Gemini 请求附加锁**（`server/postcards/providers/gemini.mjs`）：
  * 图文混合模式在 user 侧追加 `LAYOUT LOCK: the top-left 78% width × N% height rectangle must be completely blank cream paper — draw nothing inside it.`
  * 所有生图模式追加 `BRAND CORNER LOCK: the lower-right corner (right-most 38% width × bottom 20% height) must be completely blank cream paper — draw nothing inside it.`
* **不自动重试**：`POSTCARDS_NO_AUTO_RETRY=true` 时 Gemini 适配器只发起 1 次请求（传输/5xx/空图均不自动重试、不切模型）；受保护测试站已开启。常规实现保留显式可配置重试，但绝不跨供应商自动切换。

---

## 四、输入模式与动态排版

| 输入模式 | 触发条件 | AI 生图调用 | 处理流程 |
| :--- | :--- | :--- | :--- |
| **`IMAGE_ONLY`** | ≥1 张照片，无文字 | 1 次 | AI 生成整页手账插画（预留右下品牌角）→ 程序叠加三层品牌落款。无用户文字。 |
| **`TEXT_ONLY`** | 0 张照片，有文字 | **0 次（¥0）** | 从 4 张手绘手账纸纹/淡涂鸦背景中按 ID 确定性选择 → 程序排版原文 → 叠加品牌落款。严禁虚构插画。 |
| **`IMAGE_AND_TEXT`** | ≥1 张照片 + 文字 | 1 次 | AI 生成含左上空白文字区与右下品牌角的手账插画 → 程序按文字实测高度排版，必要时**纵向延展画布**并将插画整体下移 → 叠加品牌落款。 |
| **`EMPTY`** | 无照片且无文字 | 0 次 | 不生成明信片，仅完成打卡与印章权益。 |

### 4.1 动态文字区与画布延展

* `textRatioForLines(lines)`：≤2 行 → `24`；3–5 行 → `32`；≥6 行 → `40`。
* **`IMAGE_AND_TEXT`**：
  * 默认画布 `1080 × 1350`（4:5），`BASE_TEXT_BAND = 360`，`TEXT_GAP = 28`，`topPad = 82`。
  * 所需高度 `needed = topPad + textBlockHeight + TEXT_GAP`；若 `needed > BASE_TEXT_BAND`，`extra = ceil(needed - BASE_TEXT_BAND)`，最终高度 `1350 + extra`，插画 Y 偏移 `illustrationTop = extra`。
  * 插画保持 `1080 × 1350` 原始尺寸并下移，底部与延展后的画布对齐；延展画布顶部为程序纸纹背景。
  * 当 `illustrationTop > 0` 时，渲染层在插画上边缘绘制 `postcard-top-blend` 纵向渐变（页面纸色 → 插画 → 透明，覆盖 `illustrationTop - 32` 至 `illustrationTop + 64`），消除纸色接缝。
* **`TEXT_ONLY`**：
  * 顶部 `TEXT_ONLY_TOP_PAD = 104`，底部预留 `textSafeBottom = 226`；`height = max(1350, ceil(104 + textBlockHeight + 226))`。
  * 长文本纵向延展画布，绝不缩小字号或截断原文。
* 文字始终 `x = 78` 左上起始、左对齐；显式换行与空行原样保留；长行按字素边界折行。
* **CJK 禁则（行首标点）**：`。、，．！？：；）］｝」』】》〉…—～ー,.!?;:%)]}»”’` 等收尾标点不得单独落到下一行行首；若该标点刚好超出 `maxWidth`，允许悬挂在上一行末尾（仍在安全边距内）。最长行宽不超过 `maxWidth + 1 字`（约 798px < 924px 安全宽度）。

---

## 五、程序化多语言文字排版与品牌落款

### 5.1 文字样式（`POSTCARD_TEXT_STYLES.illustrated_travel_journal`）

| 属性 | 值 |
| :--- | :--- |
| 对齐 / 起点 | 左对齐；左上起始 `paddingX = 78`、`topPad = 82`（纯文字 `104`） |
| 最大行宽 | `maxWidth = 760`（单行标点悬挂最多约 798） |
| 字号 / 行高 | `38px` / `66px` |
| 字距 / 字重 | `letterSpacing = 0.3` / `fontWeight = 400` |
| 墨色 | `#3D2F28`，`fill-opacity = 0.94`，`mix-blend-mode: multiply` |
| 装饰 | 无（`ornament: "none"`，不在正文区叠加装饰线或色块） |

* **字符保真**：UTF-8 Unicode NFC 正规化；保留原文语言、标点、大小写、换行与 Emoji；不翻译、不改写、不截断。SVG 文字元素设置 `direction="auto"`、`unicode-bidi="plaintext"`、`xml:space="preserve"`。
* **字体回退栈**（`POSTCARD_FONT_STACKS.illustrated_travel_journal`）：
  `"LXGW WenKai", "Klee One", "Ma Shan Zheng", "KaiTi", "Kaiti SC", "STKaiti", "Cormorant Garamond", "Noto Serif CJK SC", "Noto Serif CJK JP", "Noto Serif", "Amiri", "Noto Sans CJK SC", "Noto Sans CJK TC", "Noto Sans CJK JP", "Noto Sans CJK KR", "Noto Sans Thai", "Noto Naskh Arabic", "Noto Sans Devanagari", "Noto Color Emoji", serif`
  说明：当前不内置 Web 字体文件，书写感取决于设备已安装字体（macOS/iOS 的 Kaiti SC / STKaiti、Windows 的 KaiTi、Android 的 Noto 回退）；三语显示在真实手机上的最终视觉由负责人验收确认。
* **导出**：后端/Worker 输出 1080 宽 SVG（内嵌插画 data URL 与官方 Logo SVG data URL）；Web 端按需光栅化为 1080 宽 PNG（文字仍由程序渲染，绝不经过图像模型）。高度随长文本可达 `1080 × (1350 + extra)`。

### 5.2 官方品牌落款（三层纵向）

| 层 | 规格 | 说明 |
| :--- | :--- | :--- |
| 官方图形 Logo | `72px × 72px`（`POSTCARD_BRAND_SIZES.logo`），默认 `opacity = 0.92` | 使用正式资产 `assets/brand/logo.svg`（`BRAND_OVERLAY_ASSET` 内嵌 Data URL）；严禁 AI 重绘 |
| 字标 | `CULIPASSIA`，`18px`，`font-weight 500`，`letter-spacing 1.6`，`fill=#2F5149`，不透明度 `0.92` | 居中位于 Logo 下方 |
| 官方 Slogan | `16px`，`font-weight 400`，`letter-spacing 0.7`，不透明度 `0.82` | 本地化：zh-CN「从地球，找到下一餐」/ ja-JP「地球から、次の一食へ」/ en-US「Find your next meal around the globe」 |

* **位置**：默认右下角，安全边距 `margin = 52px`；三行沿同一竖直中轴居中排列，自下而上为 Slogan（基线 `height - 52`）→ 字标（基线上移 24）→ Logo（底边距字标基线 20，`logoY = logoBottom - 72`）。
* **可选背衬**：默认 `brandBackdrop = false`；仅当外部合成层显式要求时才加同纸色半透明圆角背衬（`postcard-brand-backdrop`）。当前提示词强制右下角留白，真实样稿与测试均不使用背衬。
* **克制表达**：除官方 Logo、`CULIPASSIA` 字标与官方 Slogan 外，不在成品新增平台标题、日期、评分、模型信息或宣传块。

---

## 六、供应商、预算、隐私与后台

* **生图供应商**：默认且唯一启用 **Gemini `gemini-nano-banana-2.1`**，`1K`，`aspectRatio: "4:5"`，`responseModalities: ["IMAGE"]`；列表估算价 `¥5.79/张`（`$0.0386`，FX 150），估算含输入容许量；实际扣费以 Google AI Studio Billing 为准。Qwen-Image 2.1 Turbo / Wan 2.7 适配代码保留但**关闭**，未经单独批准不启用。
* **预算/额度/并发**：付费图片任务调用前在数据库事务内原子预占估算费用（全局上限 `POSTCARDS_TOTAL_BUDGET_JPY=100` 于受保护测试站）；每账户每日额度、最大并发（1）与 `client_request_id` 幂等；**`TEXT_ONLY` 估算费用为 0，不预占也不计入全局预算与 AI 调用统计**；失败任务保守保留已预占估算费用（不自动重试、不重复计费）。
* **持久化任务**：`PENDING → PROCESSING → SUCCEEDED/FAILED` 落库 `fp_postcards.jobs`；`ctx.waitUntil` 异步执行；断线/换设备可按 `checkin_id` 与幂等键恢复；超过 `POSTCARDS_JOB_STALE_MS`（默认 5 分钟）仍处于活动状态的孤立任务在下次读取时标记 `FAILED / provider_timeout`，不自动重试。
* **私有成品存储**：成品 SVG 写入 Supabase Storage 私有桶 `culipassia-postcards-private`（`public=false`），仅通过同源认证路由 `GET /api/v1/postcards/:job_id/image`（`Cache-Control: no-store`、`Cross-Origin-Resource-Policy: same-origin`）提供；收藏/删除同步 `fp_postcards.favorites`，删除任务同时清理私有对象与收藏；删除账户时清理该用户前缀对象。
* **照片隐私**：原始照片仅在 Worker 内存中临时发往 Gemini，**不写入数据库、不写入对象存储**；数据库只保存打卡 ID、风格、模式、原文、参考图数量与授权版本号；受保护测试环境强制 `photo_processing_consent: true` 与 `POSTCARDS_CONSENT_VERSION` 校验；Demo 公开站硬阻断 `/api/v1/postcards`，匿名调用返回 401。
* **管理后台「明信片 AI」**：支持 AI 总开关、供应商/模型/分辨率、默认每日额度、最大并发、全局预算、估算汇率；运行时配置通过 `fp_postcard_admin_get_config` 缓存（15s）读取并在失败时对生图 fail-closed；运行统计区分 **任务总数** 与 **AI 生图调用**（含 AI 成功率、AI 平均耗时、失败原因、按供应商/模型表、估算费用）、用户额度与审计；估算费用明确标注“实际扣费以供应商账单为准”。受保护测试站使用独立 `fp_postcards.test_console_state`，不触碰旧 dev 的 `public.culi_console_state`。

---

## 七、接口契约摘要

### 7.1 接口列表

* `POST /api/v1/postcards/generate` — 创建生成任务（异步返回 `202 PENDING`，幂等键 `client_request_id`）。
* `GET /api/v1/postcards?checkin_id=&limit=` — 列出任务、收藏、额度/预算/配置快照。
* `GET /api/v1/postcards/:job_id` — 轮询任务与结果元数据（含 `duration_ms`、`provider_model`、`degraded` 等）。
* `GET /api/v1/postcards/:job_id/image` — 认证读取成品 SVG。
* `POST /api/v1/postcards/:job_id/regenerate` — 显式重生成（需重新提交原始照片；图像任务同样受额度/并发/预算约束）。
* `POST /api/v1/postcards/:job_id/favorite` — 收藏/更新收藏（`visit_id`、可选元数据）。
* `GET /api/v1/postcards/favorites` — 列出云端收藏。
* `DELETE /api/v1/postcards/:job_id/favorite` — 取消收藏（不删除成品）。
* `DELETE /api/v1/postcards/:job_id` — 删除成品、私有对象与收藏关联。

### 7.2 核心请求体

```json
{
  "checkin_id": "chk_123456",
  "style_id": "illustrated_travel_journal",
  "locale": "zh-CN",
  "mode": "IMAGE_AND_TEXT",
  "images": [
    { "role": "person_group | food | environment", "url": "data:image/jpeg;base64,...", "order": 1 }
  ],
  "user_text_raw": "UTF-8 原文（可含换行与 Emoji）",
  "photo_processing_consent": true,
  "client_request_id": "req-unique-0001",
  "brand_overlay": { "asset_id": "culipassia_mark_v1", "position": "bottom_right" }
}
```

* `style_id` 缺省或旧四风格 ID 均归一化为 `illustrated_travel_journal`；未知 ID 返回 `400 invalid_style_id`。
* `mode` 可省略（由照片与文字推导）；若提供则必须与推导结果一致，否则 `400 mode_mismatch`。
* 最多 4 张参考照片，单张 Data URL 长度上限 12MB；原文上限 `POSTCARD_MAX_TEXT_LENGTH`；`target_canvas` 固定 `1080×1350`（`format` 可 `png`/`svg`）。
* 关键错误码：`authentication_required`、`invalid_origin`、`invalid_content_type`、`daily_limit_reached`、`concurrency_limit_reached`、`budget_exhausted`、`photo_consent_required`、`image_generation_restricted`、`postcards_api_disabled`、`provider_timeout`、`provider_no_image`、`provider_safety_blocked`、`provider_unavailable`。

---

## 八、验收基准与测试

* **真实样稿（Phase 4，仓库外 `%USERPROFILE%\.food-passport\postcard-phase4-output\`）**：
  * `p4-zh-mixed-05`（zh-CN 图文混合，4 图，1080×1350，3 行文字、空白文字区与品牌角均无重叠）— 推荐主参考；
  * `p4-ja-imageonly-02`（ja-JP 纯图，2 图，1080×1350，右下日文 Slogan）；
  * `p4-en-mixed-07`（en-US 图文混合，3 图，5 行文字，画布延展至 1080×1413）；
  * `p4-zh-textonly-08`（zh-CN 纯文字，0 AI 调用，CJK 行末标点悬挂，3 行）。
  * 早期失败/问题证据：`p4-zh-mixed-01`（首版提示词文字区宽度不足导致文字与餐盘重叠）、`p4-en-mixed-03`（品牌角被餐盘占据、延展接缝可见）、`p4-en-mixed-06`（`provider_timeout`，无自动重试）、`p4-zh-textonly-04`（旧版换行把句号单独落到行首）——均保留作回归依据，不作为验收样稿。
* **自动化**：`npm test`（Node 回归，含新风格/单风格兼容/预算/隐私/测试站/迁移 SQL）、`npm run test:workers`（workerd）、`npm run test:built`（构建冒烟）、`npm run test:postgres`、`tests/postcards-phase3-ui.mjs`、Demo `tests/postcards-ui.mjs` 与 `tests/demo-mode-ui.mjs`。
* **真实手机验收**：三语、深浅色、移动端（Photos 选取 ≤4、隐私提示、四按钮仪式、收藏/删除/查看器）与真实 AI 样稿视觉由负责人在独立测试站手机实测确认；在此之前不将本地 mock/桌面测试宣称为手机验收通过。
* **详细交付、预算、部署、截图与真实 API 记录**：见 [FOOD-TRAVEL-POSTCARDS-V1-PHASE4.md](./FOOD-TRAVEL-POSTCARDS-V1-PHASE4.md)。

---

## 九、变更历史

| 阶段 | 日期 | 结论 |
| :--- | :--- | :--- |
| V1.0 初版 | 2026-12 | 定义三层分离、四风格与程序排版原则 |
| Phase 2 | 2027-01-02 | 验证 Gemini Nano Banana 2.1 1K 四风格真实样稿（4 次，估算 ¥23.16），程序合成层整改 |
| Phase 3 | 2027-01-02 | 持久化任务、私有存储、额度/并发/预算、后台「明信片 AI」、隐私授权与受保护测试门禁（候选代码 `bb64e9e`） |
| **Phase 4** | **2027-01-03** | **统一为手绘旅行手账单风格并移除风格选择；旧四风格归档；重写提示词、程序排版与品牌落款；独立单密码测试站部署、隔离测试库迁移、真实 AI 样稿与管理后台验证完成** |
