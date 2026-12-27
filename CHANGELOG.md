# Culipassia 发布记录

## Alpha 0.1 RC6.24（2026-12-27 正式发布）

已通过 PR #21 合并并部署至 https://culipassia.com。生产部署 `affed55e-ce72-4606-a4cd-74663e900598`，构建 `cb3b3979a7c650646eb4`。本地及上线后验收、剩余限制见 [发布报告](docs/RC6.24-LOCAL-RELEASE.md)。

- 接入正式 Culipassia Logo V1.0 静态素材，覆盖导航、账户、关于、空态与页脚，并更新浏览器图标、PWA 图标及 Open Graph 分享图。
- PWA 保留安装标识和作用域。Service Worker 激活与预缓存分离，更新操作可以在静态资源仍在下载时继续。
- 动画开发保留在 `development/culipassia-brand-v1`。静态候选不包含动画代码、图层或预览页面。

### RC6.24 PWA 验收修订

- 版本检查使用候选构建的 Worker 地址。Worker 安装完后等待确认，页面提供中英日三语的「立即更新」和「稍后更新」。
- 确认后只刷新确认更新的页面。若正在打卡、编辑账户、导入备份或同步，则保留页面，等待用户完成操作。
- 多标签页保持旧版本所需的静态缓存。更新不清除本机业务资料或其他应用缓存。

## Alpha 0.1 RC6.23

当前生产回滚基线。见 [RC6.23 发布记录](docs/ALPHA01-RC6.23-REPORT.md) 和 [已登记的部署](release/releases.json)。
