# Culipassia Logo V1.0 品牌视觉规范手册（正式发布版）

**品牌名称**：Culipassia（中文：美食护照）  
**官方网站**：culipassia.com  
**核心理念**：通过美食探索世界  
**发布版本**：Logo V1.0 Release（2026-12-25）

---

## 一、Logo 设计理念

Culipassia 是一个充满温度与探索乐趣的全球饮食文化与数字护照收藏平台。Logo V1.0 以「微微打开的美食护照」为唯一视觉原型：哑光深墨绿色圆角护照搭配微启暖金色内页，封面放置完整圆形象牙白餐盘与圆润勺子；在统一的左上方 45° 单一光源下，餐盘内壁凹面阴影自然勾勒出品牌首字母 **C**，与勺头真实凹面阴影及餐具短距离接触阴影形成克制的 80% 平面 + 20% 立体质感，同时天然支持「餐盘滚入 → 贴合护照 → 统一受光形成 C」的品牌动态 Logo。

---

## 二、品牌标准色（已锁定，禁止修改）

| 角色 | 名称 | HEX | RGB | 使用说明 |
| :--- | :--- | :--- | :--- | :--- |
| 主品牌色 | 深墨绿 | `#164C43` | `22, 76, 67` | 护照前后封面主体、餐盘月牙 C、浅底品牌文字 |
| 辅助品牌色 | 暖金色 | `#E8B44F` | `232, 180, 79` | 微微打开的护照内页主色 |
| 餐具与反白色 | 象牙白 | `#FFF8E7` | `255, 248, 231` | 圆形餐盘、勺子主体、深色模式品牌文字、App/社媒浅底 |
| 餐具接触阴影 | 深墨绿暗部 | `#113E36` | `17, 62, 54` | 餐盘与勺子右下方短距离接触阴影 |
| 勺头凹面阴影 | 暖米灰 | `#E9DEC6` | `233, 222, 198` | 勺头左侧真实凹面阴影 |
| 深色模式背景 | 炭墨深灰 | `#121817` | `18, 24, 23` | 深色模式页面背景、深底标准展示板 |
| 结构微光影色 | 书脊 / 底边 / 金页遮挡 | `#1E5A50` / `#113F37` / `#D59E3C` / `#D29B3A` | — | 仅限全彩母版局部结构光影，禁止单独挪用为主色 |

---

## 三、品牌字体参数与官方开源授权信息（已实核）

* **字体名称**：`Google Sans`（官方开源可变字体版）
* **字体版本**：`Version 14.000;[08f2ac800]`
* **版权声明**：`Copyright 2025 The Google Sans Project Authors (github.com/googlefonts/googlesans)`
* **锁定参数**：
  * 可变轴参数：**`wght = 400`** · **`opsz = 18`** · **`GRAD = 0`**（与静态 `GoogleSans-Regular.ttf` 100% 一致）
  * 横版与导航栏字标：基准字号 **`144`** · 字距 **`-0.3`**
  * 竖版字标：字号 **`96`** · 字距 **`-0.2`**（按 `96 / 144` 等比例缩放）
* **授权协议**：**SIL Open Font License, Version 1.1**（允许免费商业使用、品牌 Logo、矢量转曲、软件嵌入与合规分发）
* **官方来源链接**：
  * Google Fonts：`https://fonts.google.com/specimen/Google+Sans`
  * 官方仓库：`https://github.com/googlefonts/googlesans`
  * 官方授权全文：`https://github.com/google/fonts/blob/main/ofl/googlesans/OFL.txt`
* **随包归档文件**：
  * 官方授权副本：`08_Brand_Guidelines/FONT_LICENSE_OFL.txt`
  * 官方说明文档：`08_Brand_Guidelines/FONT_SOURCE_README.txt`
  * 字体选型对比归档图：`08_Brand_Guidelines/font_comparison_archive.png`
* **矢量化与纯净度**：全部正式发布版 SVG 均已转为固定矢量路径（零 `<text>` 标签、零外部字体依赖、零旧版专有 Google Sans v2.003 残留）；仅 `00_Master/editable_text_source/` 隔离保留可编辑文本参考源。

---

## 四、Logo 安全留白与最小使用尺寸

* **安全留白（Clear Space）**：以护照封面高度 `H` 为基准，标准场景四周最小留白为 **`0.25H`**；紧凑导航栏上下留白不小于 `0.15H`，左右不小于 `0.25H`。
* **最小使用尺寸**：
  * 极简独立图标（去微阴影）：数字屏幕最小 **`16 × 16 px`**，印刷最小高度 `6 mm`（使用 `03_Web_Favicon/favicon.svg` 或 `01_Standard_Logo/culipassia_icon_small_minimal.svg`）。
  * 完整光影独立图标：数字屏幕最小 **`48 × 48 px`**，印刷最小高度 `12 mm`。
  * 横版组合 Logo：数字屏幕最小高度 **`28 px`**（宽约 `90 px`），印刷最小宽度 `25 mm`。
  * 竖版组合 Logo：数字屏幕最小宽度 **`64 px`**，印刷最小宽度 `18 mm`。

---

## 五、不同背景的使用规则与禁止事项

* **浅色背景（`#FFFFFF` / `#FFF8E7`）**：使用标准全彩版（深墨绿文字 `#164C43`，WCAG 对比度 `9.64:1` / `9.11:1`，AAA 级）。
* **深色背景（`#121817` 及深灰/黑色）**：使用 `*_dark_bg` 或 `*_for_dark_bg_transparent`（象牙白文字 `#FFF8E7`，对比度 `16.95:1`，AAA 级）。
* **单色印刷 / 烫金 / 丝印 / 复杂底图**：必须使用 `02_Monochrome/` 中采用 `fill-rule="evenodd"` 真透明镂空的纯黑或纯白单色版。
* **禁止使用方式**：禁止变形拉伸、切开餐盘外圈、以普通字母替代月牙 C、添加斜向反光/渐变/模糊投影/描边、擅自修改 6 项标准色，或在线上直接部署 `editable_text_source/` 未转曲源文件。

---

## 六、各平台素材对应关系

| 使用场景 | 对应文件 | 规格 |
| :--- | :--- | :--- |
| 浏览器 ICO / 矢量 Favicon | `03_Web_Favicon/favicon.ico`, `favicon.svg` | `16 / 32 / 48px` 多帧 + 极简矢量 |
| iOS Safari 主屏图标 | `03_Web_Favicon/apple-touch-icon.png` | `180×180px` 无透明通道 RGB |
| 官网浅色 / 深色导航栏 | `03_Web_Favicon/web_navbar_logo_light.svg` / `dark.svg` | `viewBox="0 0 1000 310"` |
| PWA `any` / `maskable` | `04_App_PWA/{ivory_bg,deep_green_bg}/pwa-*.png` | `192 / 512 / 1024px`（Maskable 严格位于 40% 安全圆内） |
| iOS App Store | `04_App_PWA/{ivory_bg,deep_green_bg}/ios-app-icon-*-1024x1024.png` | `1024×1024px` 实底 RGB |
| Android Adaptive Icon | `04_App_PWA/android_adaptive_foreground/` + 背景层 | 严格位于 `66dp / 108dp` 安全圆内 |
| 社交媒体头像 | `05_Social_Media/` | X (`400px`)、IG (`320 / 1080px`)、通用 (`1024px`)、圆形预览 |
| 动态 Logo 工程 | `06_Animation_Layers/culipassia_animation_master.svg` 等 | 11 层唯一 ID + 餐盘双状态 + JSON 参数表 |

---

## 七、完整文件目录清单（共 171 个文件）

- `00_Master/culipassia_animation_master.svg`
- `00_Master/culipassia_master_horizontal.svg`
- `00_Master/culipassia_master_icon.svg`
- `00_Master/culipassia_master_icon_2048.png`
- `00_Master/culipassia_master_vertical.svg`
- `00_Master/editable_text_source/FONT_LICENSE_INFO.txt`
- `00_Master/editable_text_source/culipassia_editable_text_horizontal.svg`
- `00_Master/editable_text_source/culipassia_editable_text_vertical.svg`
- `01_Standard_Logo/culipassia_horizontal_dark_bg.png`
- `01_Standard_Logo/culipassia_horizontal_dark_bg.svg`
- `01_Standard_Logo/culipassia_horizontal_for_dark_bg_transparent.png`
- `01_Standard_Logo/culipassia_horizontal_for_dark_bg_transparent.svg`
- `01_Standard_Logo/culipassia_horizontal_transparent.png`
- `01_Standard_Logo/culipassia_horizontal_transparent.svg`
- `01_Standard_Logo/culipassia_horizontal_white_bg.png`
- `01_Standard_Logo/culipassia_horizontal_white_bg.svg`
- `01_Standard_Logo/culipassia_icon_dark_bg.png`
- `01_Standard_Logo/culipassia_icon_dark_bg.svg`
- `01_Standard_Logo/culipassia_icon_small_minimal.svg`
- `01_Standard_Logo/culipassia_icon_small_minimal_16.png`
- `01_Standard_Logo/culipassia_icon_small_minimal_32.png`
- `01_Standard_Logo/culipassia_icon_small_minimal_64.png`
- `01_Standard_Logo/culipassia_icon_transparent.png`
- `01_Standard_Logo/culipassia_icon_transparent.svg`
- `01_Standard_Logo/culipassia_icon_white_bg.png`
- `01_Standard_Logo/culipassia_icon_white_bg.svg`
- `01_Standard_Logo/culipassia_vertical_dark_bg.png`
- `01_Standard_Logo/culipassia_vertical_dark_bg.svg`
- `01_Standard_Logo/culipassia_vertical_for_dark_bg_transparent.png`
- `01_Standard_Logo/culipassia_vertical_for_dark_bg_transparent.svg`
- `01_Standard_Logo/culipassia_vertical_transparent.png`
- `01_Standard_Logo/culipassia_vertical_transparent.svg`
- `01_Standard_Logo/culipassia_vertical_white_bg.png`
- `01_Standard_Logo/culipassia_vertical_white_bg.svg`
- `02_Monochrome/culipassia_horizontal_mono_black.png`
- `02_Monochrome/culipassia_horizontal_mono_black.svg`
- `02_Monochrome/culipassia_horizontal_mono_white.png`
- `02_Monochrome/culipassia_horizontal_mono_white.svg`
- `02_Monochrome/culipassia_icon_mono_black.png`
- `02_Monochrome/culipassia_icon_mono_black.svg`
- `02_Monochrome/culipassia_icon_mono_white.png`
- `02_Monochrome/culipassia_icon_mono_white.svg`
- `02_Monochrome/culipassia_vertical_mono_black.png`
- `02_Monochrome/culipassia_vertical_mono_black.svg`
- `02_Monochrome/culipassia_vertical_mono_white.png`
- `02_Monochrome/culipassia_vertical_mono_white.svg`
- `03_Web_Favicon/apple-touch-icon.png`
- `03_Web_Favicon/favicon-16x16.png`
- `03_Web_Favicon/favicon-32x32.png`
- `03_Web_Favicon/favicon-48x48.png`
- `03_Web_Favicon/favicon.ico`
- `03_Web_Favicon/favicon.svg`
- `03_Web_Favicon/web_navbar_logo_dark.png`
- `03_Web_Favicon/web_navbar_logo_dark.svg`
- `03_Web_Favicon/web_navbar_logo_light.png`
- `03_Web_Favicon/web_navbar_logo_light.svg`
- `04_App_PWA/android_adaptive_foreground/android-adaptive-foreground-1024x1024.png`
- `04_App_PWA/android_adaptive_foreground/android-adaptive-foreground-432x432.png`
- `04_App_PWA/android_adaptive_foreground/android-adaptive-foreground.svg`
- `04_App_PWA/deep_green_bg/android-adaptive-background-deepgreen-1024x1024.png`
- `04_App_PWA/deep_green_bg/android-adaptive-background-deepgreen-432x432.png`
- `04_App_PWA/deep_green_bg/android-adaptive-background-deepgreen.svg`
- `04_App_PWA/deep_green_bg/ios-app-icon-deepgreen-1024x1024.png`
- `04_App_PWA/deep_green_bg/pwa-icon-deepgreen-1024x1024.png`
- `04_App_PWA/deep_green_bg/pwa-icon-deepgreen-192x192.png`
- `04_App_PWA/deep_green_bg/pwa-icon-deepgreen-512x512.png`
- `04_App_PWA/deep_green_bg/pwa-icon-deepgreen.svg`
- `04_App_PWA/deep_green_bg/pwa-maskable-deepgreen-1024x1024.png`
- `04_App_PWA/deep_green_bg/pwa-maskable-deepgreen-192x192.png`
- `04_App_PWA/deep_green_bg/pwa-maskable-deepgreen-512x512.png`
- `04_App_PWA/deep_green_bg/pwa-maskable-deepgreen.svg`
- `04_App_PWA/ivory_bg/android-adaptive-background-ivory-1024x1024.png`
- `04_App_PWA/ivory_bg/android-adaptive-background-ivory-432x432.png`
- `04_App_PWA/ivory_bg/android-adaptive-background-ivory.svg`
- `04_App_PWA/ivory_bg/ios-app-icon-ivory-1024x1024.png`
- `04_App_PWA/ivory_bg/pwa-icon-ivory-1024x1024.png`
- `04_App_PWA/ivory_bg/pwa-icon-ivory-192x192.png`
- `04_App_PWA/ivory_bg/pwa-icon-ivory-512x512.png`
- `04_App_PWA/ivory_bg/pwa-icon-ivory.svg`
- `04_App_PWA/ivory_bg/pwa-maskable-ivory-1024x1024.png`
- `04_App_PWA/ivory_bg/pwa-maskable-ivory-192x192.png`
- `04_App_PWA/ivory_bg/pwa-maskable-ivory-512x512.png`
- `04_App_PWA/ivory_bg/pwa-maskable-ivory.svg`
- `05_Social_Media/brand_icon_transparent_2048x2048.png`
- `05_Social_Media/circle_avatar_preview_deepgreen_1024x1024.png`
- `05_Social_Media/circle_avatar_preview_deepgreen_1024x1024.svg`
- `05_Social_Media/circle_avatar_preview_ivory_1024x1024.png`
- `05_Social_Media/circle_avatar_preview_ivory_1024x1024.svg`
- `05_Social_Media/instagram_avatar_ivory_1080x1080.png`
- `05_Social_Media/instagram_avatar_ivory_320x320.png`
- `05_Social_Media/universal_square_avatar_deepgreen_1024x1024.png`
- `05_Social_Media/universal_square_avatar_ivory_1024x1024.png`
- `05_Social_Media/x_avatar_deepgreen_400x400.png`
- `05_Social_Media/x_avatar_ivory_400x400.png`
- `06_Animation_Layers/ANIMATION_GUIDE.md`
- `06_Animation_Layers/ANIMATION_SPECS.json`
- `06_Animation_Layers/culipassia_animation_master.svg`
- `06_Animation_Layers/horizontal_canvas_png/layer_01_passport_back_cover.png`
- `06_Animation_Layers/horizontal_canvas_png/layer_02_gold_inner_pages.png`
- `06_Animation_Layers/horizontal_canvas_png/layer_03_passport_front_cover.png`
- `06_Animation_Layers/horizontal_canvas_png/layer_04_passport_spine_edge_shadows.png`
- `06_Animation_Layers/horizontal_canvas_png/layer_05_plate_contact_shadow.png`
- `06_Animation_Layers/horizontal_canvas_png/layer_06_spoon_contact_shadow.png`
- `06_Animation_Layers/horizontal_canvas_png/layer_07_plain_circular_plate.png`
- `06_Animation_Layers/horizontal_canvas_png/layer_08_plate_inner_c_shadow.png`
- `06_Animation_Layers/horizontal_canvas_png/layer_09_spoon_body.png`
- `06_Animation_Layers/horizontal_canvas_png/layer_10_spoon_inner_shadow.png`
- `06_Animation_Layers/horizontal_canvas_png/layer_11_wordmark_culipassia.png`
- `06_Animation_Layers/horizontal_canvas_svg/layer_01_passport_back_cover.svg`
- `06_Animation_Layers/horizontal_canvas_svg/layer_02_gold_inner_pages.svg`
- `06_Animation_Layers/horizontal_canvas_svg/layer_03_passport_front_cover.svg`
- `06_Animation_Layers/horizontal_canvas_svg/layer_04_passport_spine_edge_shadows.svg`
- `06_Animation_Layers/horizontal_canvas_svg/layer_05_plate_contact_shadow.svg`
- `06_Animation_Layers/horizontal_canvas_svg/layer_06_spoon_contact_shadow.svg`
- `06_Animation_Layers/horizontal_canvas_svg/layer_07_plain_circular_plate.svg`
- `06_Animation_Layers/horizontal_canvas_svg/layer_08_plate_inner_c_shadow.svg`
- `06_Animation_Layers/horizontal_canvas_svg/layer_09_spoon_body.svg`
- `06_Animation_Layers/horizontal_canvas_svg/layer_10_spoon_inner_shadow.svg`
- `06_Animation_Layers/horizontal_canvas_svg/layer_11_wordmark_culipassia.svg`
- `06_Animation_Layers/icon_canvas_png/layer_01_passport_back_cover.png`
- `06_Animation_Layers/icon_canvas_png/layer_02_gold_inner_pages.png`
- `06_Animation_Layers/icon_canvas_png/layer_03_passport_front_cover.png`
- `06_Animation_Layers/icon_canvas_png/layer_04_passport_spine_edge_shadows.png`
- `06_Animation_Layers/icon_canvas_png/layer_05_plate_contact_shadow.png`
- `06_Animation_Layers/icon_canvas_png/layer_06_spoon_contact_shadow.png`
- `06_Animation_Layers/icon_canvas_png/layer_07_plain_circular_plate.png`
- `06_Animation_Layers/icon_canvas_png/layer_08_plate_inner_c_shadow.png`
- `06_Animation_Layers/icon_canvas_png/layer_09_spoon_body.png`
- `06_Animation_Layers/icon_canvas_png/layer_10_spoon_inner_shadow.png`
- `06_Animation_Layers/icon_canvas_svg/layer_01_passport_back_cover.svg`
- `06_Animation_Layers/icon_canvas_svg/layer_02_gold_inner_pages.svg`
- `06_Animation_Layers/icon_canvas_svg/layer_03_passport_front_cover.svg`
- `06_Animation_Layers/icon_canvas_svg/layer_04_passport_spine_edge_shadows.svg`
- `06_Animation_Layers/icon_canvas_svg/layer_05_plate_contact_shadow.svg`
- `06_Animation_Layers/icon_canvas_svg/layer_06_spoon_contact_shadow.svg`
- `06_Animation_Layers/icon_canvas_svg/layer_07_plain_circular_plate.svg`
- `06_Animation_Layers/icon_canvas_svg/layer_08_plate_inner_c_shadow.svg`
- `06_Animation_Layers/icon_canvas_svg/layer_09_spoon_body.svg`
- `06_Animation_Layers/icon_canvas_svg/layer_10_spoon_inner_shadow.svg`
- `06_Animation_Layers/plate_states/plate_state_01_plain_aligned_horizontal.png`
- `06_Animation_Layers/plate_states/plate_state_01_plain_aligned_horizontal.svg`
- `06_Animation_Layers/plate_states/plate_state_01_plain_centered.png`
- `06_Animation_Layers/plate_states/plate_state_01_plain_centered.svg`
- `06_Animation_Layers/plate_states/plate_state_02_with_c_aligned_horizontal.png`
- `06_Animation_Layers/plate_states/plate_state_02_with_c_aligned_horizontal.svg`
- `06_Animation_Layers/plate_states/plate_state_02_with_c_centered.png`
- `06_Animation_Layers/plate_states/plate_state_02_with_c_centered.svg`
- `07_PNG_Exports/culipassia_icon_1024x1024_transparent.png`
- `07_PNG_Exports/culipassia_icon_128x128_transparent.png`
- `07_PNG_Exports/culipassia_icon_16x16_transparent.png`
- `07_PNG_Exports/culipassia_icon_192x192_transparent.png`
- `07_PNG_Exports/culipassia_icon_2048x2048_transparent.png`
- `07_PNG_Exports/culipassia_icon_256x256_transparent.png`
- `07_PNG_Exports/culipassia_icon_32x32_transparent.png`
- `07_PNG_Exports/culipassia_icon_48x48_transparent.png`
- `07_PNG_Exports/culipassia_icon_512x512_transparent.png`
- `07_PNG_Exports/culipassia_icon_64x64_transparent.png`
- `08_Brand_Guidelines/BRAND_GUIDELINES.md`
- `08_Brand_Guidelines/CHANGELOG.md`
- `08_Brand_Guidelines/FONT_LICENSE_OFL.txt`
- `08_Brand_Guidelines/FONT_SOURCE_README.txt`
- `08_Brand_Guidelines/README.md`
- `08_Brand_Guidelines/font_comparison_archive.png`
- `09_Quality_Assurance/PIXEL_DIFF_REPORT.md`
- `09_Quality_Assurance/QA_REPORT.md`
- `09_Quality_Assurance/SHA256SUMS.txt`
- `09_Quality_Assurance/diff_heatmap_png_composite.png`
- `09_Quality_Assurance/diff_heatmap_svg_reassembly.png`
- `09_Quality_Assurance/qa_verification_results.json`
- `09_Quality_Assurance/qa_visual_contact_sheet.png`
- `09_Quality_Assurance/verify_release.py`
