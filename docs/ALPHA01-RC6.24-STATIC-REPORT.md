# RC6.24 静态品牌候选

> 2026-12-27 本地接手更新：以下为云端历史报告。负责人已完成 iPhone 签收并接受旧版发现延迟，生产授权、本地复核及真实账户结果见 [本地发布验收](RC6.24-LOCAL-RELEASE.md)。

**继续暂停生产发布。** RC6.24 版本号及获批静态素材不变。Cloudflare 生产项目尚未认证。正式站只读检查仍返回 RC6.23 build `324c0b618c65d7fa5bc1`。动画代码、母版、图层及预览继续独立保留在 [PR #20](https://github.com/hiyan-khan/food-passport/pull/20)。

## 旧标签页诊断

在 RC6.23 页面留开的 Chromium 测试中，`/version.json` 已返回候选构建，页面也能显示旧版的更新按钮。有失败样本调用了 `registration.update()`，但观察窗内没有新的 Worker 请求，注册既无 `installing` 也无 `waiting`，旧 Worker 仍是 active。这些样本停在浏览器检查或调度阶段，仅凭此证据无法判定 Chromium 未发起请求的内部原因。

另一次观测中，`registration.update()` 返回时已经有 Worker，但状态为 `installing`。它随后正常进入 `installed`。这段是正常安装等待。RC6.23 原提示把发布元数据当作更新就绪信号，旧按钮在尚无等待 Worker 时安排延时刷新。因此，旧界面可在 Worker 还没到确认阶段时提供刷新操作。此前也观察到关闭后立刻重开时，页面已读到候选 HTML，而旧 Worker 仍控制页面、候选 Worker 仍在等待。

## 候选行为

- RC6.24 按已发布的 build 请求同一作用域的确切 Worker 地址。页面向已安装的 waiting Worker 或实际控制本页的 Worker核对构建 ID，再提示更新。
- 「立即更新」和「稍后更新」覆盖中英日三语及系统深浅色。稍后选择按标签页和构建保存，期间没有刷新计时器。用户确认后仅该页面在控制器到达目标构建时刷新一次。掉线、消息超时或操作仍在进行时保留当前页面。
- 写入、打卡图片读取、导入、登录或账户编辑、计划中及进行中的同步会阻挡该页刷新。多个支持新流程的标签页仍可使用各自版本的静态缓存。旧标签页不会因为另一个标签页确认而被强制升级。Worker 在无法确认同作用域其他页面兼容时保持等待。
- 预缓存依旧与安装解耦。保留旧页面使用的静态缓存，清理只触及本站作用域的静态缓存。IndexedDB、localStorage、无关 CacheStorage、业务数据及生产权限未修改。

## 已执行测试

| 项目 | 实际结果 |
| --- | --- |
| 数据校验、数据构建、素材 | 通过。官方静态素材仍使用过往验收原字节，品牌 SHA256、PWA 安装身份、192/512 图标与无动画构建断言通过 |
| Node.js、workerd 运行时、构建产物 | 289、13、3 项通过 |
| 本地 PostgreSQL、Edge | PostgreSQL 1 项通过。Edge 游客、账户同步、跨护照印章、旧域迁移和 17 项管理场景通过 |
| 静态浏览器 | Chrome、Firefox、桌面 WebKit、Android 和 iPhone 模拟通过 |
| 新版更新 | 两标签页离线与后台恢复、等待、稍后、三语提示、编辑窗口阻挡、用户主动更新通过。确认页刷新一次，另一页保留旧样式缓存与当前页面。本机数据及无关缓存保留 |
| RC6.23 旧标签页 | 常规切回旧标签页的触发仍可超时。用 Chromium 注册已发布版本的测试地址后，旧 Worker 保持控制直到用户用原按钮确认，随后升级和验收数据通过 |
| PWA 重启 | 使候选进入等待，再关闭旧应用窗口。观察到浏览器自然激活后重新打开，通过新图标、本机数据及离线已缓存资源检查。未强制刷新旧标签页 |

浏览器结果来自隔离本地环境。RC6.23 常规发现故障仍是发布阻断项。真实 iPhone、已有主屏图标刷新、真实 Google 登录、真实邀请限制及已有账号历史数据比对尚未签收。

## 交付与操作入口

候选代码和登记 ZIP 见 [PR #21](https://github.com/hiyan-khan/food-passport/pull/21) 与 [发布登记](../release/releases.json)。[Cloudflare 分支预览](https://release-culipassia-static-rc.food-passport-preview.pages.dev/) 仍按既有 Access 策略提供。[独立动画预览](https://development-culipassia-brand.food-passport-preview.pages.dev/brand-preview/) 保持可供单独验收。

- [iPhone 验收清单](RC6.24-IPHONE-ACCEPTANCE.md)
- [负责人部署与回滚步骤](RC6.24-STATIC-DEPLOY.md)

生产项目保留 RC6.23 的回滚点 `2cd6d77b-2f89-48ae-8aa7-dcf3e02c20ca`。本轮未合并生产分支，未部署生产，未修改任何生产数据、权限或配置。
