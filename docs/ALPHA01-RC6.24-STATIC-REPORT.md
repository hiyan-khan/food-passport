# Alpha 0.1 RC6.24 静态品牌候选

## 状态

RC6.24 静态版已构建，生产仍为 RC6.23。候选基于生产分支 `0f23493`，只交付静态品牌、图标、分享元数据、授权记录与静态缓存改动。构建产物不包含 `brand-preview/`、动画母版或动画图层。原 [PR #20](https://github.com/hiyan-khan/food-passport/pull/20) 及 [动画开发分支](https://github.com/hiyan-khan/food-passport/tree/development/culipassia-brand-v1) 独立保留。[动画预览（现有 Access 策略）](https://development-culipassia-brand.food-passport-preview.pages.dev/brand-preview/)

正式素材包 SHA256 为 `a9ad79b59c443ebc5275cd9e35af9759f8a9e7c7a7db0283d57fc3e9be0ac5ed`，清单 170 项全部匹配。入库静态资源与许可证通过逐字节校验。候选 ZIP 的源码提交、构建 ID、文件数、ZIP SHA256 和逐文件清单见 [发布登记](../release/releases.json)。

## 发布前验收

- 数据校验、构建与项目 Node.js 回归 288 项通过，另行执行 workerd 运行时和构建验收。workerd 13 项、构建 3 项、本地 PostgreSQL 1 项通过。
- Edge 通过游客流程、邀请拒绝与提示、模拟账户同步、打卡和印章、旧域导入导出以及 17 项管理浏览器验收。地理位置测试会修改同一 URL 返回的测试数据，因此该测试禁用 Service Worker，PWA 另有独立验收。
- Chrome、Firefox、WebKit 桌面及 Android / iPhone 模拟通过静态 SVG 渲染、显示尺寸、深浅底资产、游客首页和资源加载验收。真实设备与原生 Safari 尚未验证。
- Chromium 重开 RC6.23 的已安装会话并触发浏览器更新检查后，进入 RC6.24，保留 IndexedDB、localStorage 和无关缓存。Maskable 图标进入新缓存，已缓存的导航 SVG 可离线读取。
- Chromium 保留 RC6.23 旧标签页的热更新仍超时，观察到旧 Worker 保持 active。候选使新版 Worker 的激活独立于预缓存，并为新版更新按钮保留有界的页面导航，但尚未证实从旧标签页原地升级可靠。单独通过 Chromium 的浏览器更新检查触发后，旧标签页正常切换，缓存更新且本地记录保留。常规回到旧标签页触发的升级仍未通过，此项阻断生产发布。
- 生产基线只读检查确认 `https://culipassia.com/` 匿名 200，账户状态报告 Google 登录已启用，匿名个人状态接口返回 401，旧域首页 301。真实 Google 登录、真实邀请注册、已存在用户云端记录及社交平台抓取未执行。

静态候选 [PR #21](https://github.com/hiyan-khan/food-passport/pull/21) 已生成 [Cloudflare 分支预览（现有 Access 策略）](https://release-culipassia-static-rc.food-passport-preview.pages.dev/)。生产部署使用另一个 Pages 项目。

## 发布与回滚

Cloudflare 生产项目 `food-passport` 的部署脚本和 Wrangler 在本环境中均未认证。静态 PR 保持草稿，生产分支及正式域名尚未切换。上线前应验证旧标签页升级并通过既有 `scripts/deploy-cloudflare.mjs` 认证检查。部署凭据应通过私密渠道配置。

若日后上线后出现严重异常，通过 Cloudflare Pages 选回 RC6.23 已登记部署 `2cd6d77b-2f89-48ae-8aa7-dcf3e02c20ca`（构建 `324c0b618c65d7fa5bc1`），复核匿名首页、版本、Service Worker 和旧域重定向。回滚仅切换网页与静态缓存版本，保留业务数据。当前生产仍在此基线，无需执行回滚。[Cloudflare 部署记录](CLOUDFLARE-DEPLOYMENT.md)
