# Tokyo Food Passport · 东京全球美食护照

面向东京居民、留学生与游客的世界料理探索目录。

**免费公开网页：** https://hiyan-khan.github.io/tokyo-food-globe/  
**代码仓库与唯一正式数据源：** https://github.com/hiyan-khan/tokyo-food-globe

## 当前版本

从线上 V3.0 迁移：34 种料理、56 家候选餐厅、8 家含食べログ评分记录。评分来自约 3–4 个月前的网页快照，不是实时分数。保留交互地球仪、筛选、搜索、排序、随机推荐、地图链接和本机收藏。

当前网页以中文为主；中日英完整界面是后续目标。56 家是候选目录，不表示营业、地址、价格和评分都已核实。未知资料保持 null 或待复核，不推算、不补造。

## 官方品牌素材

`assets/branding/food-passport-logo.png` 是 Food Passport 唯一官方 Logo 原图（1254×1254）。页面标志、浏览器图标和 PWA 图标只能使用该原图或从其等比例缩放得到的 PNG；不得重绘、拉伸、裁切圆环或用 SVG、CSS、Emoji 仿制。原图背景保持完整，未做透明化处理。

## 发布与维护

GitHub Actions 在每次推送到 `main` 时运行测试、检查 `data.js` 是否与规范数据同步，并仅在通过后自动发布到 GitHub Pages。拉取请求只运行检查，不发布。页面是静态网站，无需登录或服务端。

日常维护只在此仓库修改源码和餐厅数据。NAS Docker 预览用于本机开发、测试及备份，默认仅绑定 `127.0.0.1:18080`，不开放管理端口。

需要 Node.js 20+。运行 `npm test` 校验数据，运行 `npm run data:build` 从规范数据库生成网页使用的 `data.js`。

## 数据与许可

`restaurants.json` 是维护用数据源，`data.js` 为生成文件。不同平台评分分开展示，并保留来源和评价人数。来源复核日期不代表评分当天实时更新。MIT 仅授权代码，不自动授权第三方评分、评论、照片或地图数据；详情见 [DATA_POLICY.md](DATA_POLICY.md)。贡献方式见 [CONTRIBUTING.md](CONTRIBUTING.md)。

逐步核查东京 23 区和多摩地区，完善中日英与手机体验，评估数据许可。用户评价和同步收藏需先制定数据审核及隐私方案。
