# Culipassia Logo V1.0 接入与验收

## 开发基准与素材来源

- 基准为远端 `main` 的 `0f23493e1e829a6d3e6d36ef868b210b44c7ef21`（Alpha 0.1 RC6.23）。开发分支为 `development/culipassia-brand-v1`。
- 交付文件为 `Culipassia_Logo_V1.0_Release.zip`，ZIP SHA256 为 `a9ad79b59c443ebc5275cd9e35af9759f8a9e7c7a7db0283d57fc3e9be0ac5ed`。ZIP 共 171 个文件，SHA256 清单记录的 170 个文件全部通过校验，清单自身包含在 ZIP 中。入库文件以原始字节保存。
- 字标使用转曲版 Google Sans OFL v14.000，锁定参数为 `wght=400`、`opsz=18`、`GRAD=0`、基准字号 144、字距 -0.3。正式字体出处、SIL OFL 1.1、版本变更、品牌规范、QA 及原始校验清单见 [品牌交付记录](brand/v1.0/)。

## 变更清单

| 文件或目录 | 变更 |
| --- | --- |
| `.gitattributes` | 保留正式文件字节和换行符，避免跨平台 checkout 改变 SHA256 |
| `assets/brand/v1.0/` | 统一存放正式静态母版、网站 Logo、Favicon、PWA 及分享图 |
| `index.html`、`app/brand.mjs`、`app/boot.mjs`、`app/explore.css`、`app/shell.css`、`app/shell.mjs`、`app/account/controller.mjs`、`app/acceptance.mjs` | 接入桌面及移动导航、首页、关于、登录与邀请注册界面、账户渲染出错提示、社区空态和个人页页脚。应用在加载目录或显示目录错误时继续呈现同一静态导航标识 |
| `admin/index.html`、`admin/admin.css` | 管理页接入正式标志与标签页图标 |
| `manifest.webmanifest`、`scripts/generate-data.mjs`、`scripts/offline-worker.js`、`Dockerfile` | 发布 16/32/48 px PNG、ICO、SVG、Apple Touch、192/512 px 常规和 Maskable PNG。保持 Manifest ID、scope 与 start URL，构建自动生成新的缓存版本。Worker 先激活，再按入口和品牌图标优先级限时后台预缓存。较慢资源由之后的公开静态请求补充缓存。浅底条款与隐私页用官方浅底字标，分享图用官方 1024 px 方形象牙底图。Docker 构建输入补齐既有构建脚本所需的两个入口文件 |
| `brand-preview/` | 独立动画预览、动画母版、11 个原始 SVG 图层及工程说明。仅在验收构建中输出 |
| `docs/brand/v1.0/` | 正式品牌规范、字体授权、版本资料、质量报告与校验清单 |
| `assets/branding/`、`assets/icons/`、`scripts/refresh-culipassia-icon.mjs` | 清理被替换的旧品牌文件及旧图标生成脚本 |
| `tests/brand.test.mjs`、`tests/brand-ui.mjs`、`tests/explore.test.mjs`、`tests/final-qa.test.mjs`、`workers-tests/built-smoke.spec.mjs` | 将旧品牌断言改为官方文件完整性、资源加载、图标规格、缓存升级、渲染一致性及浏览器现行行为的断言 |

主应用沿用现有深色界面。深浅底资源在对应界面使用。新版 Service Worker 仍按本站作用域轮换静态缓存，Manifest 身份和本地存储的数据库、命名空间及键保持原值。餐厅目录、地理和护照数据、认证后端、权限及数据库迁移没有代码变更。

## 动画与复验

预览路径为 `/brand-preview/`，通过「播放动画」手动触发。2.16 秒内依次呈现餐盘滚入、护照展开、餐盘落位、C 形阴影、勺子及字标。终帧恢复原始母版坐标，深色背景使用正式深底字标。支持浅色、深色、透明背景及系统外观设定。开启 `prefers-reduced-motion` 时显示静态标志。主站入口不请求动画资源，默认构建也不包含预览页面及动画资产。

```sh
pnpm install --frozen-lockfile
npm test
npm run test:postgres
npm run data:validate
npm run data:build
pnpm run test:workers
pnpm run test:built
npm run backup:drill

pnpm exec playwright install chromium firefox webkit
FOOD_PASSPORT_BRAND_PREVIEW=1 pnpm run build:restricted
BRAND_BASELINE_DIST=/absolute/path/to/rc6.23/dist \
  BRAND_SCREENSHOTS=/absolute/path/to/screenshots node tests/brand-ui.mjs
```

`BRAND_BASELINE_DIST` 指向从上述基准提交运行 `pnpm run build:restricted` 生成的目录。可用 `BRAND_CHROME_PATH` 指定真实 Chrome 可执行文件。`BRAND_CASES=pwa` 只运行 PWA 升级与冷启动对照测试。

## 回滚

- 验收阶段，关闭草稿 PR 或在开发分支执行代码回退。生产仍使用登记的 RC6.23 部署。
- 正式发布后若需回滚，按现有 Cloudflare Pages 流程选回 RC6.23 部署 `2cd6d77b-2f89-48ae-8aa7-dcf3e02c20ca`（build `324c0b618c65d7fa5bc1`），同时回退应用代码的品牌接入提交。保持入口、Manifest 作用域及后台鉴权，复核首页、版本端点、Worker、游客访问与邀请流程。由作用域内静态缓存切换处理资源回滚，保留 IndexedDB、localStorage 和云端账户记录。[发布登记](../release/releases.json) · [部署流程](CLOUDFLARE-DEPLOYMENT.md)

## 测试结果

| 验证 | 实际结果 |
| --- | --- |
| `npm test` | 288 通过，0 失败。含正式素材哈希、餐厅数据、地理和护照、同步、注册与数据库权限回归 |
| `npm run data:validate` / `npm run data:build` | 均通过。238 个稳定餐厅 ID，248 个国家和地区，232 条可搜索餐厅记录及 1 条纪念记录 |
| `pnpm run test:workers` | workerd 13 通过，0 失败。覆盖 Google OAuth 回调成功、未受邀拒绝与故障时关闭注册，以及账户场景 |
| `pnpm run test:built` | workerd 构建产物冒烟 3 通过，0 失败。核验游客入口、管理 401、官方 SVG 与 ICON、PWA 清单和缓存列表 |
| `npm run test:postgres`、`npm run backup:drill` | 均通过。真实本地 PostgreSQL 保留首次写入的墓碑记录，隔离 PGlite 演练恢复 UID、账户、邀请与迁移数据 |
| 既有浏览器验收 | Edge 跑通 `alpha-ui`、`stamp-drawer-ui`、`legacy-migration-ui` 和 `test:admin-ui`。覆盖游客三语流程、模拟邀请与登录、旧域导出和新域合并、账号同步、跨护照盖章与重印、管理保护 |
| 品牌浏览器验收 | Chrome 141 桌面和 Android Pixel 7 模拟、Firefox 142 桌面、WebKit 26 桌面和 iPhone 13 模拟通过。资源可解码、导航不重叠、深浅版终帧与对应正式素材逐像素一致，差异为 0。透明及减少动态效果检查通过 |
| PWA 安装与升级 | Chrome 安装资格检查无错误。另在独立 Chrome 配置中执行了安装、启动命令与卸载，启动目标指向候选站点。已有 RC6.23 页面升级时只刷新一次，移除了旧版作用域缓存，新 Logo 可在无网络时从缓存读取，IndexedDB 收藏、localStorage 旧记录及无关缓存均保留 |

### 性能采样

同一 Chrome 环境、禁用 Worker、新浏览上下文交错测试 5 次冷启动。RC6.23 的 `app-ready` 样本为 497、595、564、820、1711 ms，中位数 595 ms。V1.0 候选样本为 431、572、585、952、1702 ms，中位数 585 ms。首屏品牌资源编码体积由 12,685 B 增至 18,539 B（+5,854 B）。这些样本波动较大，未测生产网络延迟。

2.16 秒预览中，Chrome 桌面、Android 模拟、Firefox、桌面 WebKit 和 iOS 模拟记录的帧间隔 P95 分别为 33、17、17、18、49 ms。iOS 模拟在云端软件渲染下帧间隔较长，真机流畅度仍待验收。动画依赖限于浏览器 Web Animations API。

### 构建产物与预览

候选源码 `f2290a1a009caceb517e9680b279f3cd126467fe`。默认构建 `610f6739b8c45fe66967` 的 ZIP 含 442 个文件，解压测试通过，SHA256 为 `eca9d3e6a5ba6b47fde4676e085397240d1c342b3f7e469b4f92c49d5a11c74b`。本次将 ZIP 保留为本地验收产物。Cloudflare Pages Git 预览只在本品牌验收分支启用动画页面，默认构建经测试不含预览资源。

- 草稿 PR [#20](https://github.com/hiyan-khan/food-passport/pull/20)
- Cloudflare Pages 受 Access 保护的[分支预览](https://development-culipassia-brand.food-passport-preview.pages.dev/)和[动画路径](https://development-culipassia-brand.food-passport-preview.pages.dev/brand-preview/)
- 另有供本次会话验收的独立 Cloud 预览，使用本地 workerd 和测试构建。禁用真实账户服务，保留游客浏览。实测首页、动画页、SVG、ICO 和清单返回 200。

### 发布前待验收

- Chromium 自动化中的原页面热更新有超时记录。关闭旧页面并重新打开的浏览器更新路径通过，旧标签页保持打开时的升级行为仍需在真实设备验收。
- WebKit 检查来自 Linux 自动化环境。真实 macOS Safari、iOS 和 Android 真机尚未测试。Chrome 的安装协议通过，原生桌面独立窗口及手机主屏图标刷新仍需验收。
- 真实 Google OAuth、真实邀请邮件和生产云端数据对账未执行。账户权限覆盖来自 workerd、本地数据库和浏览器模拟。连接生产 Supabase 的 `test:db-live` 会临时插入测试用户和邀请，本轮未执行。
- Open Graph 元数据和图片已在构建中检查。正式域发布前尚无法验证社交平台爬虫抓取及平台缓存。
- 生产只读检查确认 `culipassia.com` 首页匿名返回 200，版本仍为 `324c0b618c65d7fa5bc1`，旧域首页仍 301。PR 保持草稿，等待产品负责人验收及正式发布批准。
