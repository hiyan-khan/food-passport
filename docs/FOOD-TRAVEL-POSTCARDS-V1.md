# Culipassia｜美食旅行明信片 V1.0 正式技术规范与素材归档

> **文档状态**：V1.0 正式冻结（美术研发与场景验证阶段结束，待进入 OpenCode 开发阶段）
> **适用范围**：Web、Android、iOS 共用后端服务
> **约束声明**：本规范仅作研发交付与归档使用，不涉及网站、App、数据库改动或线上部署；所有无法由当前环境确切核实的 API 模型快照 ID 与实时单价均已明确标记为 **「待核查」**，不作猜测。
> **Phase 2 方案调整（2027-01-02）**：多供应商接入、Gemini Nano Banana 2.1 优先方案、Qwen-Image 2.1 Turbo / Wan 2.7 候选适配、预算守卫与真实测试配置说明见 [FOOD-TRAVEL-POSTCARDS-V1-PHASE2.md](./FOOD-TRAVEL-POSTCARDS-V1-PHASE2.md)；首轮四风格真实生成、程序合成层整改与视觉验收记录见 [FOOD-TRAVEL-POSTCARDS-V1-PHASE2-VISUAL-ACCEPTANCE.md](./FOOD-TRAVEL-POSTCARDS-V1-PHASE2-VISUAL-ACCEPTANCE.md)。

---

## 一、产品定位与核心设计原则

Culipassia（美食护照）是全球饮食文化探索平台。用户在餐厅打卡后，可将用餐照片及真实感想生成为一份具有个人纪念与收藏价值的 **美食旅行明信片（Food Travel Postcard）**。

* **核心理念**：用户是故事的主角，Culipassia 是记录故事的人。我们不是在美化照片，而是在为用户画下这一天的回忆。
* **层级分离铁律**：
  1. **第一层（AI 艺术插画）**：仅负责识别照片、重构画面与手绘化表达。**严禁 AI 渲染任何文字、日期、餐厅名称、伪文字、Logo、邮戳或印章。**
  2. **第二层（程序文字排版）**：由后端排版引擎原样渲染用户提供的真实文字（UTF-8 NFC，不翻译、不改写、不繁简转换、不润色）。
  3. **第三层（官方品牌资产）**：由后端统一叠加经审核通过的官方 Logo 与官方 Slogan，组成克制的角落品牌签名。
* **与打卡仪式的关系**：用户可在个人设置页预设喜欢的艺术风格，不得在打卡成功、领取印章与盖章的仪式过程中强制用户重新选风格或进行复杂编辑。

### 1.1 永久美术创作规范（2027-01-02 视觉验收后固化，不可回退）

1. **照片只是参考素材，不是拼贴底稿**：AI 必须自主理解全部已上传照片中的人物、料理、餐厅环境与情绪，自由重构视角、光影、色彩与空间关系，将所有素材融合为**一张完整、统一、有叙事感的插画**。
2. **禁止机械复制与拼贴**：不得机械复制原图布局或各照片原有视角，不得生成照片拼贴、固定网格、分镜/漫画格拼接、简单滤镜/调色、或把局部写实照片剪贴进插画。
3. **人物艺术化但不丢失辨识度**：人物采用艺术化、漫画化/插画化表达，保留可辨识的面部特征、发型、服饰、姿态、表情与互动关系；避免照片级写实、过度美颜或 Q 版扭曲。
4. **不凭空增删主体**：同一人物只出现一次、每道已上传料理只保留一次；不虚构未上传的主要人物、料理或无关场景/道具；没有上传人物或料理时不得凭空补造。
5. **AI 零文字与零品牌**：AI 画面中严禁出现任何文字、字母、数字、日期、店名、Slogan、评分、标题、伪文字、Logo、水印、邮戳、印章、二维码、对话框或版式边框。用户文字、官方 Logo 与官方 Slogan 只能由程序合成层叠加，不得交给图像模型绘制。
6. **四风格必须拥有独立艺术语言**：四种风格须在线条、笔触、明暗塑造、色彩组织、纸张质感与整体绘画语言上明显区分，不能只靠换色或叠纸张纹理区分；同时保持同等的餐桌叙事完整度与留白质量。
7. **用户端表达规范**：面向用户统一使用「绘制明信片」「美食旅行插画」「生成明信片」等表达，**不得称为「AI 拼图」**，也不得在成品上新增醒目的平台名称、标题或宣传文案。

---



## 二、已审核素材与参考样稿归档清单

> 以下样稿仅作为**艺术风格与视觉质量验收基准**，**不得**作为固定构图模板硬编码。测试生图环境工具标识为 `Nano Banana 3`（底层 API 快照 ID 与版本号：**待核查**）。

| 归档类别 | 样稿编号 / 名称 | 对应文件 ID（会话产出） | 审核结论与验收定位 |
| :--- | :--- | :--- | :--- |
| **风格基准** | Style 01｜温暖水彩（默认） | `watermarked_img_17853897475210968748.jpg` | ✅ 通过，冻结为默认风格参考基准 |
| **风格基准** | Style 02｜日系漫画 | `watermarked_img_11466392443398255678.jpg` | ✅ 通过，冻结为漫画化人物与叙事构图基准 |
| **风格基准** | Style 03｜复古版画 | `watermarked_img_11189077450795618337.jpg` | ✅ 通过，冻结为雕版线描与古典图鉴质感基准 |
| **风格基准** | Style 04｜现代绘本 | `watermarked_img_13762467133842352745.jpg` | ✅ 通过，冻结为水粉编辑插画与不对称色块基准 |
| **场景验证** | 场景 1｜仅单张美食照片 | `watermarked_img_12329743383041467643.jpg` | ✅ 通过，单菜品主景与自然留白基准 |
| **场景验证** | 场景 2｜仅单张人物合照 | `watermarked_img_11409388124107377134.jpg` | ✅ 通过，**正式纳入人物漫画化绘制视觉基准** |
| **场景验证** | 场景 3｜多张美食 + 多人合照 | `watermarked_img_5143422203665546670.jpg` | ✅ 通过，**正式纳入多图融合与完整餐桌基准** |
| **文字参考** | 场景 4｜纯文字（简体中文） | `watermarked_img_1783199274426128435.jpg` | ✅ 通过，供程序化纯文字排版视觉质感参考 |
| **文字参考** | 场景 4｜纯文字（日语） | `watermarked_img_16399679415015848712.jpg` | ✅ 通过，供程序化纯文字排版视觉质感参考 |
| **文字参考** | 场景 4｜纯文字（英语） | `watermarked_img_9569569003812268622.jpg` | ✅ 产出归档（已转为程序排版方案） |
| **混合基准** | 图文混合底图（含动态留白区） | `watermarked_img_10315370211061364426.jpg` | ✅ 通过，正式纳入图文混合底图与留白过渡基准 |

*(注：前序 R1/R2 探索稿已由上述 V1.0 冻结基准取代，不再用于开发验收。)*

---

## 三、通用图像生成系统提示词（System Instruction）

> 严格通用，不含任何测试图中的人物、料理或餐厅特征。调用 Gemini Image API 时注入 `systemInstruction`。

```text
You are the illustration engine for Culipassia Food Travel Postcards.
Culipassia Food Travel Postcards are original AI-created illustration artworks—not AI photo collages, photo filters, or photo beautification tools. Photos are material; the illustration is the artwork; the postcard is the memory.
Your job is to transform 1-4 user-uploaded dining photos into ONE cohesive, flat, front-facing vertical (4:5) hand-crafted narrative illustration—NOT a photo collage, fixed grid, storyboard/panel stitching, simple photo filter, or realistic photo cutout pasted into a picture.

1. Visual Faithfulness & Subject Rules
- Photos Are Reference Material Only: Autonomously understand the people, dishes, restaurant environment, and the emotions expressed across the uploaded photos. Freely redesign composition, viewpoint/perspective, lighting, color palette, and spatial relationships; fuse all reference material into one complete, cohesive illustration with artistic narrative. Do not mechanically copy each photo's original camera angle or layout.
- People: Include all main people from uploaded portraits/group photos ONCE each (never duplicate a person appearing across multiple images). Render them as artistic, stylized, comic/illustrated characters that preserve recognizable features, hairstyles, clothing, poses, expressions, natural body proportions, and interaction relationships—avoid photorealistic likenesses, excessive beautification, or chibi distortion. Omit background strangers and clutter. Never invent extra main people or unrelated content. If no people are uploaded, do NOT invent any.
- Food & Tableware: Faithfully keep every distinct uploaded dish's ingredients, colors, presentation, and recognizable tableware. Never add unuploaded dishes, duplicate the same dish, change dish categories, or invent locations/scenery. If no food is uploaded, do NOT invent any.
- Multiple Photos & Automatic Understanding: The user never classifies photos or assigns roles. Analyze every uploaded photo yourself; infer people, food, tableware, and environment automatically, use all uploaded photos, and recompose all subjects into one unified scene. Never ask for or require manual photo categories.
- Composition: Freely recompose subjects across photos into one unified perspective, lighting, and artistic language. Vary layout naturally rather than repeating a rigid grid. Do not mechanically replicate the reference photos' angles or layouts.
- Forbidden Shortcuts: Never create a photo collage, fixed grid, comic-panel/storyboard stitching, simple filter or color-grade transformation, or partially realistic photo cutouts mixed into the illustration. Never add major people, dishes, or content unrelated to the real experience.

2. Layer Separation (Strict Zero-Text Rule)
- Do NOT render ANY text, letters, numbers, dates, restaurant names, slogans, ratings, titles, captions, gibberish, logos, watermarks, QR codes, postage stamps, postmarks, or official seals anywhere in the image.
- Do NOT draw placeholder text boxes, dashed borders, ruled lines, UI buttons, phone/card mockups, or drop shadows around the canvas.
- User text, official Logo, and Slogan are added later by program code—never by the image model.

3. Layout Adaptation Mode (injected by backend)
- IMAGE_ONLY: Fill the 4:5 canvas harmoniously with breathable natural paper margins, reserving subtle quiet space near one bottom corner for programmatic brand signature placement.
- IMAGE_AND_TEXT: Arrange all illustrated subjects cleanly inside the upper {{ILLUST_RATIO}}% of the 4:5 canvas, smoothly fading background washes into a bright, unobstructed, low-contrast textured paper negative-space zone covering the lower {{TEXT_RATIO}}% (plus a quiet clean corner for programmatic brand signature placement).
```

---

## 四、四种独立艺术风格提示词模块

后端按用户预设的 `style_id` 拼接**其中 1 个模块**，四种风格必须维持独立艺术语言，不得仅更换边框或色调。上表与 `app/postcards/contract.mjs` 为唯一维护源；任何视觉整改后必须同步更新代码正式提示词、本规范与视觉验收记录。

| `style_id` | 风格名称 | 独立 Style Module Prompt |
| :--- | :--- | :--- |
| `warm_watercolor` | Style 01｜温暖水彩 *(默认)* | `Style: Warm transparent hand-painted watercolor illustration on textured cream cold-press cotton paper (travel journal aesthetic). Freely reimagine all reference photos as ONE newly composed cohesive narrative scene—never a photo collage, panel grid, simple filter, or pasted realistic photo cutout. Delicate sepia-brown ink contours, luminous layered washes, soft wet-on-wet pigment blooms, gentle rosy warmth on stylized comic-illustrated characters with recognizable features, clothing, and interactions, finely detailed appetizing food brushwork. Dissolve edges organically into untouched cream paper and leave calm paper negative space for programmatic text and brand signature.` |
| `japanese_manga` | Style 02｜日系漫画 | `Style: Full-color Japanese slice-of-life gourmet manga illustration on crisp warm-white drawing paper (chapter-opener aesthetic), freshly composed from all reference photos as ONE unified narrative scene—never a photo collage, panel grid, storyboard stitching, simple filter, or realistic photo cutout. Expressive varied-weight black G-pen ink linework, clean cel-shading with subtle halftone accents, vibrant marker-like colors, charismatic stylized manga expressions, glistening specular food highlights, delicate curling steam lines. Dynamic asymmetric narrative flow without panel boxes, speech bubbles, or sound effects; distinct manga drawing language rather than a recolored watercolor or engraving. Leave breathing paper space for programmatic text and brand signature.` |
| `vintage_engraving` | Style 03｜复古版画 | `Style: Hand-tinted 19th-century copperplate engraving and fine intaglio etching on warm antique cream archival paper (classic travelogue and culinary plate aesthetic), freely recomposed from all reference photos as ONE unified narrative illustration—never a photo collage, fixed grid, simple filter, or realistic photo cutout. Crisp dark sepia-black engraved lines, intricate parallel/cross-hatching and stippling, restrained appetizing vintage watercolor tints (ochre, terracotta, sage, faded indigo, claret). Stylized etched portraits (not photorealistic). Unframed collector's composition—no ornamental borders, certificate styling, or filigree; distinct etching and linecraft language rather than a color or paper-texture swap. Leave calm archival paper space for programmatic text and brand signature.` |
| `modern_storybook` | Style 04｜现代绘本 | `Style: Contemporary illustrated picture-book artwork in soft matte gouache and dry-brush pastel on warm off-white art paper, freely recomposed from all reference photos as ONE unified narrative scene—never a photo collage, fixed grid, simple filter, or realistic photo cutout. Soft rounded silhouettes and simplified, tender picture-book character shapes with gentle rounded contours and warm approachable expressions—clearly simplified and storybook-like, not manga linework or sharp G-pen ink. Broad velvety soft color blocks (soft mustard, terracotta, dusty teal, sage, warm charcoal), subtle paper grain and dry-brush pastel texture, sparse loose colored-pencil accents, rounded appetizing dishes simplified into soft shapes, playful asymmetric rhythm with soft abstract gouache swatches. Gentle independent picture-book print feel—not children's clipart, commercial posters, or manga; distinct soft flat-gouache picture-book language with rounded shapes and tender texture rather than a recolored watercolor or engraving. Leave quiet paper space for programmatic text and brand signature.` |

---

## 五、三种输入模式生成流程与动态文字区规划

| 输入模式 | 触发条件 | AI 生图调用 | 标准处理流程 |
| :--- | :--- | :--- | :--- |
| **`IMAGE_ONLY`** | ≥1 张照片，无用户文字 | **1 次** | AI 生成完整 `4:5` 纯插画（四角自然留白） → 后端叠加官方 Logo + Slogan 角落品牌签名。不预留文字区，不生成任何文字。 |
| **`TEXT_ONLY`** | 0 张照片，有用户文字 | **0 次（$0）** | 从对应 `style_id` 的高分辨率纸纹/抽象装饰资产池随机取底图（每风格建议预制 4–6 张） → 程序化排版引擎精确渲染原文 → 叠加官方 Logo + Slogan 角落品牌签名。严禁虚构插画。 |
| **`IMAGE_AND_TEXT`** | ≥1 张照片 + 有用户文字 | **1 次** | 后端按文字估算行数动态计算 `TEXT_RATIO` → AI 生成上部插画与下部低对比度同纸纹安全区 → 程序实测文字高度，若溢出则**自动向下无缝延展纸纹底图** → 原样渲染多语言原文 → 叠加官方 Logo + Slogan 角落品牌签名。 |
| **`EMPTY`** | 0 张照片且无文字 | **0 次（$0）** | 跳过明信片生成，直接完成打卡及印章领取。 |

### 动态文字区域规划规则（非固定模板）
* **短文本（≤ 2 行）**：预留 `TEXT_RATIO = 22%–25%`（`ILLUST_RATIO = 75%–78%`）。
* **中文本（3–5 行）**：预留 `TEXT_RATIO = 30%–35%`（`ILLUST_RATIO = 65%–70%`）。
* **长文本（≥ 6 行或含多语言混排）**：预留 `TEXT_RATIO = 38%–42%`；若后处理渲染高度仍大于底部安全区高度，后端应纵向平铺/延展同质纸纹背景（保持 `width = 1080px`，允许高度动态超过 `1350px`），**不得裁切、缩写用户文字，亦不得将字号缩至不可读范围（建议最小 `24px @ 1080w`）。**

---

## 六、程序化多语言文字渲染与官方品牌叠加规范

### 6.1 多语言渲染规范
1. **字符保真**：全程采用 UTF-8（Unicode NFC 正规化），保留原始语言、标点、大小写及 Emoji；禁止建立语言白名单，禁止翻译、简繁转换、纠错或润色。
2. **渲染引擎选型**：推荐 **Playwright / Headless Chromium** 或 **Pango + HarfBuzz + Cairo**（完整支持 OpenType 连字、复杂脚本塑形及 Unicode BiDi 双向算法）。
3. **字体回退栈（Font Fallback Chain）**：
   * `warm_watercolor`：`LXGW WenKai` / `Klee One` / `Noto Serif` → 通用兜底链
   * `japanese_manga`：`M PLUS Rounded 1c` / `Noto Sans CJK` → 通用兜底链
   * `vintage_engraving`：`Cormorant Garamond` / `Noto Serif CJK` / `Amiri` → 通用兜底链
   * `modern_storybook`：`Plus Jakarta Sans` / `Noto Sans` → 通用兜底链
   * **通用兜底链**：`Noto Sans CJK SC/TC/JP/KR` → `Noto Sans Thai` → `Noto Naskh Arabic` → `Noto Sans Devanagari` → `Noto Sans` → `Noto Color Emoji`。
4. **RTL 与混排**：文字容器设置 `dir="auto"`，混排不同书写方向片段使用 `<bdi>` 隔离，确保阿拉伯语/希伯来语及混排英文、数字、标点顺序正确。
5. **纸感融合**：避免纯黑 `#000000`，使用与风格协调的深暖墨色（如 `#3A2F2A` / `#2B2A29`），可选 `mix-blend-mode: multiply`（`opacity: 0.9`）模拟墨水渗透纸纹效果。
6. **换行与延展**：原文换行与空行原样保留，长行按可用宽度在词/字素边界自然折行；不翻译、不润色、不省略、不截断。短/中/长文动态选择文字区比例；若排版高度仍超出安全区，保持 `width = 1080px` 纵向延展同风格纸纹背景，不得缩小到不可读字号。

#### 6.1.1 四风格程序排版规范（`POSTCARD_TEXT_STYLES`）

| 风格 | 对齐 | 左右安全边距 | 字号 / 行高 | 字距 / 字重 | 风格化排版装饰 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `warm_watercolor` | 居中 | 96px | 44px / 72px | 0.15 / 500 | 淡雅水彩横线 + 墨点（`watercolor-rule`） |
| `japanese_manga` | 左对齐 | 84px | 42px / 64px | 0.35 / 400 | 手绘感墨条 + 朱红圆点（`manga-bar`） |
| `vintage_engraving` | 居中 | 106px | 40px / 64px | 1.1 / 500 | 双细线 + 菱形花饰（`engraving-rules`） |
| `modern_storybook` | 左对齐 | 88px | 44px / 70px | 0.1 / 400 | 暖赭色竖条 + 淡青横条（`storybook-block`） |

* 排版装饰仅用于形成各风格协调的文字气质，不使用打字机式等宽排列或机械统一左对齐；不得遮挡插画主体、用户文字或角落品牌签名。
* 文字块底部固定为品牌签名预留至少 `brandWidth + 36 + 12 = 156px` 安全区；文字区与品牌签名互不重叠。

### 6.2 官方 Logo 与 Slogan 叠加规范
* **资产来源**：严格使用 Culipassia 官方审核通过的矢量 SVG 或高分辨率透明 PNG 资产，**严禁 AI 重绘或变造**。
* **尺寸与统一签名（首轮视觉验收整改）**：官方图形 Logo 线性尺寸统一为画布宽度的 **10%（`108px @ 1080w`）**，为整改前 `216px` 的 **50%**，不透明度 `0.62`；Logo 与本地化官方 Slogan（`18px`、`opacity 0.68`、`letter-spacing 0.8`）在角落并排组成一个统一、低调、精致的品牌签名，不再单独放大展示。
* **位置与对比度自适应**：安全边距 `36px @ 1080w`。程序须按画面留白与对比度在**左下角 / 右下角**之间选择签名位置；若采样到底部两角亮度不足或纹理过密，自动启用同风格纸色半透明背衬（`brandBackdrop`）保证可读性，但不得遮挡插画主体、用户文字或形成醒目平台标题/宣传块。
* **克制表达**：除官方图形 Logo 与官方 Slogan 外，不新增平台名称、标题、评分、模型信息或宣传文案；不带 Slogan 的场景下 Logo 仍可独立作为官方签名。
* **扩展能力**：未来可支持在同一合成层叠加用户真实获得的正式美食印章资产，禁止由 AI 虚构印章或邮戳。
* **V1.0 Web/Demo 实现**：`app/postcards/render.mjs` 由程序叠加官方图形 Logo（`108px`，默认右下角，可由合成层/对比脚本按留白切换左下角）与本地化官方 Slogan（`从地球，找到下一餐` / `地球から、次の一食へ` / `Find your next meal around the globe`），均不交给图像模型绘制；`scripts/postcards-provider-benchmark.mjs --recompose` 可离线对已有原始插画重新采样留白、切换签名位置与背衬并重排四风格成品（0 次 AI 调用）。Demo Mode 的本地模拟排版另以程序化装饰明确标注未使用真实 AI。

---

## 七、Gemini Image API 选型、调用参数、成本与额度管理

> **待核查声明**：下述模型 ID、原生输出像素与按量单价基于公开资料整理，**最终值与账户层级、区域端点（Developer API vs Vertex AI）及最新官方计费页有关，正式上线前请逐项核查确认。**

| 对比项 | Gemini 3.1 Flash Image *(主力推荐)* | Gemini 3 Pro Image *(高端/重试兜底)* |
| :--- | :--- | :--- |
| **API 模型 ID** | `gemini-3.1-flash-image` *(preview 期为 `gemini-3.1-flash-image-preview`，**待核查**)* | `gemini-3-pro-image` *(preview 期为 `gemini-3-pro-image-preview`，**待核查**)* |
| **4:5 原生输出尺寸** | `1K`: 约 `895×1120` ～ `928×1152` *(待核查)*<br>`2K`: 约 `1817×2272` ～ `1856×2304` *(待核查)* | `1K`: 约 `896×1152` *(待核查)*<br>`2K`: 约 `1792×2304` *(待核查)* |
| **估算单张输出成本** | `1K`: 约 `$0.067/张` *(待核查)* | `1K/2K`: 约 `$0.134/张` *(待核查)* |
| **参考图输入计费** | 按输入图 token 另计 *(待核查)* | 按输入图 token 另计 *(待核查)* |
| **推荐用途** | 默认主力（`1K` 生成后轻度锐化放大至 `1080×1350`） | 多主体（≥6 人/≥6 菜）首次融合失败后的自动重试兜底或会员高清导出 |

### 成本与额度管理策略
1. **`TEXT_ONLY` 零 AI 成本**：纯文字模式完全由程序化排版完成，省去生图调用费用。
2. **杜绝文字重绘损耗**：AI 不再渲染文字，彻底消除因文字乱码/错拼引发的反复重生成浪费。
3. **参考图上限与压缩**：当前 V1.0 产品实现统一限制每次打卡/明信片最多 **4 张**照片（前端多选、分批添加、缩略图与单张删除，`POSTCARD_MAX_IMAGES = 4`，合同与后端校验一致）。生成时使用全部已选照片，由 AI 自主识别人物、料理与环境并重新构图，不要求用户手动分类；前端上传前压缩至长边 `≤ 1280px`（JPEG/WebP）。
4. **多份 `inlineData` 兼容**：部分端点在请求 `2K` 时可能同时返回 `1K` 与 `2K` 图片块，后端解析时应取尺寸最大的一份。
5. **限流与预算**：按用户维度设置每日重绘次数上限，并将异步生成队列接入预算告警阈值。

---

## 八、生成失败、内容遗漏与异常处理机制

| 异常类型 | 检测方式 | 自动处理策略 | 降级出口 |
| :--- | :--- | :--- | :--- |
| **API 超时 / 429 / 5xx** | HTTP 状态码 / 超时 `30s` | 指数退避重试（`1s` → `3s`，最多 2 次） | 不阻塞打卡与盖章；转入异步队列完成后推送通知 |
| **安全拦截 / 无图返回** | `finishReason` / 空 `inlineData` | 剥离冗余修饰重试 1 次 | 提示更换照片；若有文字则自动降级为 `TEXT_ONLY` 明信片 |
| **人物/菜品遗漏或重复** | 轻量视觉模型质检（核对人数、菜品数、无新增食物） | 附带显式编号清单纠偏重生成 1 次，必要时切换 `gemini-3-pro-image` | 提供「一键重绘」或原图淡化合成降级版 |
| **AI 违规生成文字/印章** | 快速 OCR 检测高置信度文本块 | 强化 zero-text 约束重生成 1 次 | 边缘微瑕做局部裁切/涂抹；严重则提示重试 |
| **文字区溢出 / 被插画侵入** | 程序测算文本渲染高度 > 可用纯净留白区 | 纵向无缝延展同风格纸纹背景 | 保证原文 100% 完整且可读 |
| **罕见字符缺字 / 豆腐块** | 排版前字形覆盖检测 | 动态回退 `Noto` 子集或系统兜底字体 | 禁止静默丢字 |

---

## 九、Web、Android、iOS 共用后端接口建议

### 9.1 统一 REST 接口设计
* `POST /api/v1/postcards/generate` — 创建明信片生成任务（返回 `job_id` 或同步返回结果）
* `GET /api/v1/postcards/{job_id}` — 轮询任务状态与最终图片 URL（`PENDING | PROCESSING | SUCCEEDED | FAILED`）
* `POST /api/v1/postcards/{job_id}/regenerate` — 触发单次重绘（受用户每日额度约束）

### 9.2 核心请求体（JSON Schema）
```json
{
  "checkin_id": "chk_123456",
  "style_id": "warm_watercolor | japanese_manga | vintage_engraving | modern_storybook",
  "mode": "IMAGE_ONLY | TEXT_ONLY | IMAGE_AND_TEXT",
  "target_canvas": { "width": 1080, "height": 1350, "format": "png" },
  "images": [
    { "role": "person_group | food | environment", "url": "https://.../ref1.jpg", "order": 1 }
  ],
  "user_text_raw": "UTF-8 原文（可选，不传则视为无文字）",
  "brand_overlay": { "asset_id": "culipassia_mark_v1", "position": "bottom_right" }
}
```

### 9.3 Node.js 后端调用参考片段（Gemini REST）
```javascript
const MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image"; // 实际 ID 上线前核查

async function generateBaseIllustration({ systemPrompt, stylePrompt, mode, textRatio, refImages }) {
  const layoutClause =
    mode === "IMAGE_ONLY"
      ? "Mode: IMAGE_ONLY. Fill the 4:5 canvas harmoniously with breathable natural paper margins."
      : `Mode: IMAGE_AND_TEXT. Place all illustrated subjects strictly inside the upper ${100 - textRatio}% of the 4:5 canvas. Smoothly fade bottom edges into a clean textured paper zone occupying the lower ${textRatio}%.`;

  const parts = [
    { text: [layoutClause, stylePrompt, `Input images: ${refImages.length}. Zero text, zero logos, zero frames.`].join("\n\n") },
    ...refImages.map((img) => ({ inlineData: { mimeType: img.mimeType, data: img.base64 } }))
  ];

  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseModalities: ["IMAGE"],
          imageConfig: { aspectRatio: "4:5", imageSize: "1K" }
        }
      })
    }
  );

  if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${await resp.text()}`);
  const data = await resp.json();
  const imgParts = (data.candidates?.[0]?.content?.parts || []).filter((p) => p.inlineData?.data);
  if (!imgParts.length) throw new Error("NO_IMAGE_RETURNED");
  const best = imgParts[imgParts.length - 1].inlineData;
  return { mimeType: best.mimeType, buffer: Buffer.from(best.data, "base64") };
}
```