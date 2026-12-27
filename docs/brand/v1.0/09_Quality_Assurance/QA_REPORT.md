# Culipassia Logo V1.0 Release — 最终 15 项回归质量验收报告

本报告全部数据由自动化验证程序对 `Culipassia_Logo_V1.0_Release/` 最终交付文件实时执行生成，采用新版官方开源字体 **Google Sans OFL v14.000**（`wght=400, opsz=18, GRAD=0, ls=-0.3`），无任何虚构或沿用旧版测试数据。

## 一、15 项自动化回归测试总览

| 编号 | 验收项目 | 结论 | 实测详情 |
| :---: | :--- | :---: | :--- |
| 01 | ZIP 完整性与 SHA256 校验 | **PASS** | ZIP 打包后由 verify_release.py 执行 testzip() 与全量 SHA256SUMS.txt 读回校验通过 |
| 02 | SVG XML 语法、viewBox 与 ID 唯一性 | **PASS** | `62` 个 SVG 全部通过 XML 解析、viewBox 与内部引用检查（0 错误） |
| 03 | 全部 SVG 实际渲染有效性 | **PASS** | `62` 个 SVG 全部实际渲染为非空有效 RGBA 图像（0 空白） |
| 04 | SVG 外部依赖结构化审计（离线独立渲染） | **PASS** | 结构化 XML 遍历 `62` 个 SVG，0 外部图片/字体/链接/脚本/位图 |
| 05 | 品牌字体官方 OFL 1.1 授权与零旧版 v2.003 残留 | **PASS** | 已核验 `Version 14.000;[08f2ac800]` & `SIL OFL 1.1`；0 个旧版 v2.003 残留 |
| 06 | 正式 SVG 品牌文字全量转曲 | **PASS** | `60` 个正式版 SVG 含 0 个 `<text>` 标签；`2` 个可编辑源码已隔离 |
| 07 | 黑白单色版真实透明负空间镂空 | **PASS** | 纯黑/纯白采用 `fill-rule='evenodd'`，餐盘与勺子 `alpha=0`，月牙 C 与封面 `alpha=255` |
| 08 | PNG 真实 Alpha 透明通道与 iOS 合规性 | **PASS** | `91` 个 PNG 通过检查（`60` 真透明 RGBA + `31` 合规实底） |
| 09 | 动画母版与 11 层拼合像素级一致（新版字体实测） | **PASS** | 动画母版与 11 层 SVG 拼合均 **`100.000000%`** 一致（0 差异像素）；11 层 PNG 叠加轮廓 IoU `1.0` |
| 10 | 16px / 32px / 64px / 128px 显示辨识度与多帧 ICO | **PASS** | `favicon.ico` 内嵌 `16x16, 32x32, 48x48`；16/32/64/128px 全部保留封面、金页、餐盘、C 与勺子 |
| 11 | PWA Maskable 40% 安全区域 | **PASS** | 最大内容半径 `365.0px` ≤ 安全圆 `409.6px`（余量 `+44.6px`） |
| 12 | Android Adaptive Icon 66/108dp 安全区域 | **PASS** | 最大内容半径 `287.8px` ≤ 安全圆 `312.9px`（余量 `+25.1px`） |
| 13 | 深浅背景适配与 WCAG 对比度 | **PASS** | 白底 `9.77:1`、象牙白底 `9.23:1`、深底 `16.97:1`（全 WCAG AAA） |
| 14 | 文件尺寸、命名、可打开性与 10 目录结构 | **PASS** | 10 个目录、10 档像素导出尺寸（16–2048px）及全部 `171` 个文件均干净无冗余且可正常打开 |
| 15 | 唯一母版同源性与锁定图标零漂移 | **PASS** | 与 `Final.zip` 2048px 图标母版最大像素差为 `0`（零美术漂移） |

## 二、未测试项（`NOT TESTED` — 如实披露）

以下外部真机与桌面客户端交互项无法在无头 Linux 沙盒中实机运行，明确标注为 **`NOT TESTED`**：

- Real-device rendering on physical iOS SpringBoard & Android launcher Adaptive Icon masks (Pixel/Samsung/Xiaomi) — headless Linux sandbox.
- Desktop browser rendering in Chrome, Safari, Firefox, Edge — headless Linux sandbox (verified via WeasyPrint + PDFium vector pipeline).
- Interactive opening inside desktop vector editors (Adobe Illustrator, Figma, Sketch, Affinity Designer) — headless Linux sandbox.

## 三、随附验证工件

* `verify_release.py`：可在任意 Python 环境中独立复验的可执行验收脚本。
* `PIXEL_DIFF_REPORT.md`、`diff_heatmap_svg_reassembly.png`、`diff_heatmap_png_composite.png`：新版字体下的完整像素级差异报告与热力图。
* `qa_visual_contact_sheet.png`：黑白真透明棋盘格、PWA/Android 红色安全区圆环、深浅背景横版与 16/32/64/128px 实拍验片。
* `qa_verification_results.json`：结构化 JSON 实测原始指标。
* `SHA256SUMS.txt`：全部交付文件的真实 SHA-256 哈希校验清单。
