# RC6.26.1 升级前后截图

日期：2026-12-29  
候选构建：`f9a9045153f50b16539c`（LF 源码 `4841c0f` 受限构建）  
升级前：官方 RC6.25 解压包（构建 `3eac4deead7ae5df6c32`，完整预热旧缓存）  
升级后：同一浏览器上下文自动切换到 RC6.26.1 版本化 Worker 后的页面  
脚本：`node tests/rc6261-screenshots.mjs`（本地静态服务与官方旧包/候选包，不连接生产或真实账户）

## 文件

| 视图 | 文件模式 | 数量 |
| --- | --- | ---: |
| 世界视角 | `upgrade-{before,after}-{desktop,mobile}-{dark,light}-01-world.webp` | 8 |
| 东亚区域视角 | `upgrade-{before,after}-{desktop,mobile}-{dark,light}-02-east-asia.webp` | 8 |
| 选中中国（关闭浮窗，完整显示大陆与台湾） | `upgrade-{before,after}-{desktop,mobile}-{dark,light}-03-china-selected.webp` | 8 |
| 中国地方料理（湖南）视角 | `upgrade-{before,after}-{desktop,mobile}-{dark,light}-04-china-local.webp` | 8 |

- 桌面：Chromium 1366×900；移动：Playwright WebKit（Safari 引擎）iPhone 13 视口 390×844。
- `dark`/`light` 分别为系统深浅色偏好；当前应用地球仪界面为深色优先，浅色模式仅影响少量组件（更新横幅、部分面板），因此地球仪截图像素一致；两种模式均实际以对应 `colorScheme` 生成。
- 关键差异见 `03-china-selected` 与 `04-china-local`：升级前（旧 RC6.25 缓存应用）选中/聚焦中国时台湾仍按独立未选中陆地颜色显示，升级后大陆、台湾、香港、澳门统一使用选中高亮色。
- 截图仅含合成测试数据与本地候选构建，不含个人信息、真实账户或生产数据。
