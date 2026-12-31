# Culipassia 发布记录

## Alpha 0.1 RC6.26.1（2026-12-31 正式发布）

已通过 PR #28 合并候选（合并提交 `b65ca4d3b37f977c7f80b84e716adfea83c8ac0a`）、PR #29 登记生产包（合并提交 `0930e89f6ddd823b5d558328600f8254f86e0e00`），完成两域 Access 全量资源门禁（PR #31）后，使用登记 ZIP `culipassia-alpha01-rc6.26.1-unified-d5f6fa7.zip`（SHA-256 `85FF1404AAF5B608EDFC93C1AE6CBDEED373C42A7AE72855314BB49CA9D89618`）正式部署至 https://culipassia.com。最终生产部署 `adf1d052-4dd9-4b76-9cd4-382df23af78a`，构建 `ad515367bb90950d150b`（891 文件），发布源码 `d5f6fa7a3c90466fa568c1d92875b1dee1a96afe`；回滚基线 `rc6.26-admin-v2.0.7` 保留。上线后验证、首次 Access 阻断回滚经过、全量资源/Service Worker/缓存升级与冒烟结果见 [正式发布报告](docs/RC6.26.1-RELEASE-REPORT.md)。

本版包含统一账户 API 代码（生产开关与原生入口保持关闭，不启用联调）、RC6.26.1 PWA 版本化静态资源与缓存升级修复、全局菜单对齐 Android 与系统/浅色/深色外观主题、账户界面 Culipassia V1.0 官方独立图形 Logo 及旧 FP 占位清理。未修改生产环境变量、管理员密码、隐藏后台入口、数据库/Auth/RLS 或真实用户数据。

## Alpha 0.1 RC6.26（2026-12-29 正式发布）

已通过 PR #25 合并（合并提交 `cb0f08614809b075af7b0d9b31f926be2a0e70aa`），经 PR #26 登记生产包（合并提交 `42388bde354c09346d9e82981983189044666c31`）后部署至 https://culipassia.com。生产部署 `1925cba4-f1ed-4e46-9fc2-aedc085cd1c5`，构建 `51c8e9ba56d68d28f851`（450 文件），发布源码 `db2f900d3c42dd75ddef4edb4bd8a5dbd4a1bec2`，ZIP SHA-256 `D44DB8030933A71325DE408553F2662EC0089DAC511F5D46821C4C77CC05F6FB`；上线后验收、兼容性、Android 同步交接与 RC6.25 回滚方案见 [正式发布报告](docs/RC6.26-RELEASE-REPORT.md)。

完成港澳台 L4 料理分类整改（246 现役 + 2 归档国家/地区；42 个 L4 节点，中国 17 个）与地球仪产品归属统一（HKG/MAC/TWN/CHN 统一归属 `cn`，原始几何与素材未改）；保留 245 现役 + 2 归档历史国家章及历史奖励/快照 v3/重印/盖章兼容；修复 PWA 现有标签页升级静态缓存预热队列。未修改数据库/Auth/RLS/服务端/账户同步/印章发放规则，未合并 `development/unified-account-api`，未启用原生账户接口。网站手动深浅色模式切换登记为后续需求，不阻塞本次发布。

## Alpha 0.1 RC6.25（2026-12-28 正式发布）

已通过 PR #22 合并（合并提交 `b16e6f6f02cbe1e3b3b6d88971d80f76deae3116`），经 PR #23 登记生产包后部署至 https://culipassia.com。生产部署 `f6bd7389-de0e-4697-9561-11c0e4652a75`，构建 `3eac4deead7ae5df6c32`，发布源码 `99f3805429b74adabf897daa533772db331ed85c`；上线后验收、兼容性边界、遗留事项与回滚方案见 [发布报告](docs/RC6.25-LOCAL-RELEASE.md)。

修复附近模式残留 5 公里限制，定位、排序与显式距离条件分离；首次访问非阻塞定位且坐标仅存内存。餐厅页统一为四项高级筛选、四项排序，评分禁用。新增有来源/日期/适用范围的饮食属性及关联菜品的料理做法；未知数据不进入严格筛选。保留稳定 ID、地图链接、账户记录和 RC6.24 PWA 更新流程。取消第三方评分排序及接入计划。详见 [开发报告](docs/RC6.25-DEVELOPMENT-REPORT.md) 和 [数据核验](docs/RC6.25-RESTAURANT-AUDIT.md)。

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
