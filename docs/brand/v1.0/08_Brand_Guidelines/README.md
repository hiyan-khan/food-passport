# Culipassia Logo V1.0 — 正式发布版品牌视觉资产包（Release）

本压缩包（`Culipassia_Logo_V1.0_Release.zip`）为 **Culipassia（美食护照 / culipassia.com）Logo V1.0** 的官方唯一正式品牌视觉资产来源，适用于官网、PWA、iOS / Android 移动端 App、社交媒体及品牌动画工程。

## 关键定稿规范

* **美术设计**：锁定「轻微光影」深墨绿美食护照母版（零 AI 二次重绘，与 `Final.zip` 图标像素差异为 `0`）。
* **正式品牌字体**：官方开源 **Google Sans OFL v14.000**（`wght=400, opsz=18, GRAD=0`，横版基准字号 `144` / 字距 `-0.3`，竖版字号 `96` / 字距 `-0.2`），授权协议 **SIL Open Font License 1.1**（见 `08_Brand_Guidelines/FONT_LICENSE_OFL.txt`）。所有正式发布版 SVG 均已完成文字转曲，零字体与外部网络依赖。
* **核心品牌色**：深墨绿 `#164C43` · 暖金色 `#E8B44F` · 象牙白 `#FFF8E7` · 接触阴影 `#113E36` · 勺头阴影 `#E9DEC6` · 深色背景 `#121817`。
* **动画工程**：内置 `culipassia_animation_master.svg` 及 11 个同画布独立图层，与静态母版拼合实现 `100.000000%`（0 差异像素）一致。

## 目录结构（共 171 个文件）

* `00_Master/` — 唯一静态与动画 SVG 母版、`2048px` 高清图标母版，及隔离目录 `editable_text_source/`
* `01_Standard_Logo/` — 独立图标、横版、竖版、白底、深色背景适配版、透明版及小尺寸极简版
* `02_Monochrome/` — 纯黑（`#000000`）与纯白（`#FFFFFF`）真负空间镂空单色版（图标 / 横版 / 竖版）
* `03_Web_Favicon/` — 多分辨率 `favicon.ico`（16/32/48）、`favicon.svg`、`apple-touch-icon.png`（180px）及浅/深色导航栏 Logo
* `04_App_PWA/` — `192/512/1024px` PWA 普通与 Maskable 安全区图标、iOS 无透明通道 RGB 图标、Android Adaptive 前景/背景层（象牙白 & 深墨绿双版本）
* `05_Social_Media/` — X、Instagram、通用正方形头像、圆形裁切预览与 `2048px` 透明高清图标
* `06_Animation_Layers/` — `culipassia_animation_master.svg`、11 层独立 SVG/PNG 图层、餐盘双状态素材、`ANIMATION_SPECS.json`、`ANIMATION_GUIDE.md`
* `07_PNG_Exports/` — `16 / 32 / 48 / 64 / 128 / 192 / 256 / 512 / 1024 / 2048px` 全尺寸透明背景图标
* `08_Brand_Guidelines/` — 本说明、`BRAND_GUIDELINES.md`、`FONT_LICENSE_OFL.txt`、`FONT_SOURCE_README.txt`、`font_comparison_archive.png`、`CHANGELOG.md`
* `09_Quality_Assurance/` — `verify_release.py`、`QA_REPORT.md`、`PIXEL_DIFF_REPORT.md`、差异热力图、`qa_visual_contact_sheet.png`、`qa_verification_results.json`、`SHA256SUMS.txt`
