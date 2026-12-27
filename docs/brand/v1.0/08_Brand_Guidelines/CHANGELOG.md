# Culipassia Logo V1.0 — CHANGELOG

## V1.0 Release (`Culipassia_Logo_V1.0_Release.zip` — 2026-12-25)

### Fixed & Upgraded
* **品牌字体合规升级**：将原旧版专有 `Google Sans Regular (v2.003)` 替换为 Google Fonts 官方开源版本 **`Google Sans OFL v14.000;[08f2ac800]`**（SIL Open Font License 1.1），锁定参数 `wght=400, opsz=18, GRAD=0`，横版基准字号 `144` / 字距 `-0.3`、竖版字号 `96` / 字距 `-0.2`（等比例缩放），全部正式版 SVG 均已重新转曲为固定矢量路径，零旧版 v2.003 残留。
* **新增统一动画母版**：在 `00_Master/` 与 `06_Animation_Layers/` 交付 **`culipassia_animation_master.svg`**，包含 11 个独立唯一 ID 矢量组，支持 CSS/JS/GSAP/Lottie/Rive 直接控制；补齐完整图层定位、旋转中心、初始/最终状态、透明度与依赖清单（`ANIMATION_SPECS.json` & `ANIMATION_GUIDE.md`）。
* **修复 SVG 动画拼合验证**：修正 `xml.etree.ElementTree` 默认命名空间注册缺陷，基于新版字体重新实测，静态母版 vs `culipassia_animation_master.svg` 及 11 层 SVG 拼合均达到 **`100.000000%`（0 差异像素）**，新增 `PIXEL_DIFF_REPORT.md` 与双差异热力图。
* **修复 SVG 外部依赖审计脚本**：重写为结构化 XML 节点与属性审计脚本 `09_Quality_Assurance/verify_release.py`，正确区分标准 XML 命名空间（`http://www.w3.org/2000/svg` 等）与真实外部依赖，全部正式与源码 SVG 均通过离线独立渲染验收（0 失败）。
* **补齐正式发布文档与校验清单**：附上官方 `FONT_LICENSE_OFL.txt`、`FONT_SOURCE_README.txt`、字体对比归档图 `font_comparison_archive.png`、本 `CHANGELOG.md` 与全量 `SHA256SUMS.txt`。

### Locked (Unchanged)
* 严格锁定护照造型、餐盘与月牙 C、勺子与凹面阴影、结构光影、接触阴影及 6 项品牌标准色，经 `2048×2048` 像素比对与 `Final.zip` 图标母版差异为 `0`（`100%` 零漂移）。

---

## V1.0 Final (`Culipassia_Logo_V1.0_Final.zip` — 2026-12-25)
* 修复黑白单色版，改用 SVG 复合路径 `fill-rule="evenodd"` 实现真实透明负空间镂空。
* 首次完成品牌文字矢量转曲、XML 语法修复（转义 `&`）、11 层动画拆分、全套 Web/Favicon/App/PWA/Social 素材补齐及 10 目录工程化整理。

## V1.0 Complete Kit (`Culipassia_Logo_V1.0_Complete_Kit.zip` — 2026-12-25)
* 初版全彩母版打包（含 79 个初始资产文件）。
