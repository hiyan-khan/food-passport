# RC6.24 本地发布验收

日期：2026-12-27。负责人已授权通过最终检查后合并 PR #21 并发布。

## 范围与源码

- 发布候选源码：`1b3c4801057c1ab0d7fdb697ae1cf4da68f498d2`；云端报告分支头：`67248ba2177c959a7f3449fd7872e12a7df2e1aa`。两者差异仅文档和产物登记。
- 构建：`cb3b3979a7c650646eb4`。静态品牌和 PWA 安全更新；没有动画脚本、动画图层或 brand-preview 页面。PR #20 保留独立草稿分支。
- 本地修订仅测试的 Windows 路径处理、部署后的公开访问/管理权限检查以及发布记录，不改变部署应用文件。
- 未修改数据库、Auth Hooks、RLS、邀请名单、生产环境变量、DNS、SSL/TLS、Access 或域名绑定。正式账户只读检查。

## 实际验证

| 项目 | 结果 |
| --- | --- |
| Node.js 完整回归 | 289/289，通过，无跳过 |
| workerd 运行时 | 13/13，通过 |
| workerd 构建冒烟 | 3/3，通过 |
| 本地 PostgreSQL first-write | 1/1，通过 |
| 数据校验和构建 | 通过；238 个稳定 ID，248 个国家，39 个料理节点 |
| 静态浏览器 | Chromium 141、Firefox 142、WebKit 26、Android 和 iPhone 模拟全部通过 |
| Edge 应用及管理界面 | 游客、邀请限制提示、三语、护照/印章预览通过；管理界面 17 项通过，使用隔离 fixture |
| RC6.23 升级 | 显式请求候选 Worker 后，旧按钮确认及关闭重开两条路径均通过；本机历史数据、安装身份和无关缓存保留 |
| RC6.24 更新 | 多标签页、后台/离线恢复、稍后更新、语言、账户编辑阻挡、仅确认页刷新及数据保留通过 |
| 真实 iPhone 静态品牌 | 负责人在本次任务开始前确认通过 |
| 真实 Google 与历史数据 | 负责人在发布前确认 Google 登录正常、页面数据与原记录一致；浏览器已有会话，只读核对 |
| 生产与回滚 | 当前 RC6.23 build `324c0b618c65d7fa5bc1`；指定部署成功且为当前生产；RC6.23 ZIP 431 文件校验通过 |

Windows 首轮品牌单元测试和新版 PWA fixture 因路径分隔符失败；修正测试路径后分别复跑通过。没有延长超时或删减断言。首次沙箱内完整测试未结束，随后在允许本地子进程的环境重跑，289 项全部通过。

## 产物复现

本地没有云端 ZIP。从 Git 原始 LF 字节重建，443 个文件 SHA256 与云端 `release/rc6.24-files.json` 全部一致。默认 Windows CRLF checkout 曾造成不同构建标识；该产物未发布。

- 本地包：`culipassia-alpha01-rc6.24-1b3c480-local.zip`
- ZIP SHA256：`C5E8297A629CEAABF0457E90053B3B90C3A8C2DA1B3E74D033DBE389748BCACD`
- 云端 ZIP SHA256：`3E08052C04FB28765B9F219357D6060C8338F1A7E22683AB9DCFC0930D81E3BE`
- ZIP 容器因平台压缩及文件元数据不同而哈希不同；解压后逐文件零差异，构建标识相同，部署脚本 verify 通过。
- `_worker.js` SHA256：`3AECC62D745CA1D5342CF93D720EFE6F868E5D78014499E92249D897C844D11A`
- 官方品牌清单登记 170 项；本地对仓库实际采用的品牌文件及授权文件逐一匹配该清单。未包含在仓库的整套交付素材沿用云端 170 项校验报告，不宣称本地重复检验了缺席文件。

## 兼容性及后续验收

负责人接受 RC6.23 部分旧标签页常规切回不能立即发现新版这一限制；不要求 30 秒内自动升级。没有清空用户数据或强制刷新其他标签页。

生产发布后仍需核对真实站点版本、静态资源、游客访问、域名跳转、PWA 启动及现有账户数据。社交抓取与既有手机系统图标缓存不作为已刷新结果。

回滚目标：`2cd6d77b-2f89-48ae-8aa7-dcf3e02c20ca`。固定 pages.dev 地址保持现有 Access 保护，API 已确认部署存在且成功，正式域名当前正常提供同一部署。发生严重故障立即切回此部署，不清理用户数据。

## 正式发布结果

- PR #21 已由草稿转为正式审核并合并；合并提交 `79fdccd3301393095e4a24593bf01df224507b25`。
- 分支头 `75327946be243c3f4453b569b02026d4d7022cba` 的 push、pull_request 两项 GitHub Actions 和 Cloudflare Pages 预览检查全部成功。Actions PR run：`52067708403`。
- 使用既有认证和部署脚本 Direct Upload，从独立临时目录上传、`--no-bundle`。生产部署：`affed55e-ce72-4606-a4cd-74663e900598`。
- Cloudflare API 已确认其为 `food-passport` 当前 canonical production deployment；正式和旧域绑定均 active，production branch 仍为 main。
- 正式站 `https://culipassia.com/version.json` 返回 `cb3b3979a7c650646eb4`。保留已验收产物中的 RC6.24 release-candidate manifest 字符串，避免改变构建；正式发布状态由本报告、CHANGELOG 和 release/releases.json 登记。
- 29 项公开关键文件（正式品牌、favicon 引用、Apple Touch/PWA/分享图、入口、更新脚本、robots、sitemap 等）SHA256 与部署清单一致。
- 正式站桌面 Chromium、iPhone WebKit 模拟的深浅色、游客 Google 登录入口、布局与图片加载全部通过，无 pageerror。PWA 控制器、正常刷新、离线已有页面检查通过。
- 正式站既有账户页面由旧版通过正常刷新和「更新并刷新」进入 RC6.24，无白屏或刷新循环；登录会话保留，昵称、UID、到访、收藏和三个护照档案与负责人确认的发布前基线一致。没有增删改真实记录。Google 重新登录由负责人在发布前确认；上线后检查的是会话延续与账户显示，不虚报再次执行 OAuth 认证。未创建真实未受邀账户；邀请限制以隔离回归、生产游客入口及未改动的服务端/数据库代码共同核查。
- `foodpassport.net/` 返回 301 → `https://culipassia.com/`；robots、sitemap 返回 200。生产管理和诊断路径仍受现有 Access 保护。
- 正式 ZIP 无 brand-preview、动画脚本或动画图层；PR #20 仍独立、未合并。
- RC6.23 指定回滚部署在上线后再次确认存在且成功，未触发回滚。

## 剩余非关键事项

- 根路径 `/favicon.ico` 被既有 Cloudflare Access 规则重定向到登录页。页面明确引用的 `/assets/brand/v1.0/03_Web_Favicon/` 图标均公开 200 且字节正确。为遵守授权边界，本次未修改 Access。根路径回退请求不记为通过。
- `/brand-preview/` 在生产边缘也被现有 Access 保护，因此不以其 HTTP 状态证明不存在；无动画结论依据部署清单、源码及隔离构建 404 断言。
- RC6.23 旧标签页即时自动发现的限制保留。手机既有系统图标缓存与社交平台抓取缓存未宣称已刷新。
- 首次生产命令因自动审批服务额度不足而未执行；负责人要求继续后通过正常审批完成，未绕过审批。

本地证据保存在工作区上级的 `rc624-*-tests.log`、`rc624-pwa-*.log`、`rc624-deployment.log`、`rc624-production-after.json` 与 `rc624-production/`。后者含正式站截图和结构化验收结果；截图均为无个人信息的游客页面。
