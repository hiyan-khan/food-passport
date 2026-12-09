# Alpha 0.1 RC6 综合修复与账户体验重构报告

日期：2026-12-09（日本时间）  
状态：**RC6 本地候选已构建，未部署；等待 RC5 真机反馈与集中审批**。  
当前生产：RC5 `e2008bce-3192-4d52-9d6d-418a7028b741`（构建号 `c9802927`）。

## 一、正式域名版本更新（P0）

### 现场结论

- Cloudflare API 显示正式域名、项目别名和固定部署地址都指向同一 Production
  `e2008bce-3192-4d52-9d6d-418a7028b741`。
- 匿名响应显示 `cf-cache-status=DYNAMIC/BYPASS`、`cache-control=no-store`，不是 CDN 返回旧 HTML。
- RC3 Worker 的导航始终返回内嵌旧 HTML，预缓存 `cache.addAll` 失败会阻止新 Worker 安装，且没有 `skipWaiting`。
- 受限站点使用 Basic Auth；iOS 主屏幕 PWA 可能没有共享 Safari 的 Basic Auth 凭据，导致新 Worker 预缓存/更新失败。
- 固定部署地址是不同 origin，没有旧 RC3 Worker，所以显示新界面；正式域名被旧 Worker 控制。

### 修复

- `/version.json`、`/offline-worker.js` 允许在 Basic Auth 之外读取，只含构建号、公开静态文件列表和静态 HTML 外壳。
- Worker 预缓存部分失败仍继续安装并 `skipWaiting`；激活时清旧缓存、`clients.claim()`、通知页面。
- 导航网络优先，401/403 不返回离线页；只有网络失败才回退静态首页。
- HTML `Cache-Control: no-store`；JS/CSS/manifest `no-cache`；HTML 中脚本与样式 URL 带构建号。
- Service Worker 注册 URL 带构建号。
- 所有受限响应增加 `X-Food-Passport-Build`，可在未登录 401 上核对构建号。
- 不调用 `Clear-Site-Data`，不删除 localStorage、IndexedDB、照片、收藏、打卡、护照、印章或云端数据。

### 验证

WebKit 旧 RC3 风格 Worker → RC6：

```text
OLD RC3 UI
controller: /old-worker.js
→ /offline-worker.js
→ 刷新后 Food Passport，新构建号
旧 UI 节点: 0
缓存: 新构建版本
localStorage probe: keep
IndexedDB probe: keep
```

另验证旧 Worker 部分预缓存 401 仍激活，错误清单不会缓存 API/Auth/private/version/worker。

## 二、我的主页

- 未登录：圆形默认头像 + “我的” + “登录 / 注册”。
- 已登录：首字母头像 + 昵称替换“我的” + 永久 UID + 齿轮设置按钮。
- 同一水平区域垂直居中；长昵称省略；底部导航仍显示“我的”。
- 个人主页保留到访、探索国家、地方料理、护照档案、收藏；数据来自真实用户档案。
- 账户备份、同步、密码和账户操作移入设置页；游客保留本机备份/恢复。

## 三、登录、注册与旧账户

- 密码功能启用时，登录页默认邮箱+密码，含显示/隐藏、忘记密码、注册和验证码备用入口。
- 普通验证码登录不再自动创建账户；注册使用独立注册入口。
- 注册链路：邮箱 → 验证码 → 密码+昵称 → 完成初始化 → 自动登录 → 游客合并/使用账户 → 主页。
- 注册状态保存在 Supabase `app_metadata`（仅服务端可写）：`pending`、`password_set`、`complete`；旧账户为 `legacy`。用户直接修改 `user_metadata` 不能改变注册状态或密码要求。
- 中断后可继续：未验证、已设密码但未完成昵称、已完成三种状态分别恢复；不重复创建用户或 UID。
- 旧账户继续使用验证码；设置密码需近期邮箱验证；不改变账户数据或 UID。
- 修改密码需要当前密码；忘记密码使用 recovery 验证码；重置后撤销现有会话并要求新密码登录。
- 密码最少 12 字符，支持密码管理器；不在本地、日志或 URL 保存密码。

## 四、账户设置

分组：个人资料（头像/昵称/邮箱/UID）、账户与安全（设置或修改密码/邮件语言）、数据与同步（同步状态、最近同步、立即同步、合并、导出）、账户操作（退出）、危险操作（删除账户）。

设置页从个人主页右侧齿轮进入，× 或“返回个人主页”返回；不叠加多个弹窗。

## 五、永久 UID

- `FP-XXXXXXXX`，服务端随机生成，数据库唯一约束，首次账户读取分配。
- 昵称/密码修改不影响 UID；不可修改；删除后保留退休注册表，不重新分配。
- 账户中心显示/复制；迁移未应用时隐藏，不影响旧数据。
- 保留并发、幂等、退休和 RPC 白名单测试。

## 六、Turnstile 与安全

- Pages OTP 发信、注册、密码重置发信经过 Turnstile；密码登录 token 交给 Supabase。
- 已核对 GoTrue：`/verify` 不在 CAPTCHA 中间件内，现有验证码登录不受影响。
- 受邀名单、RLS、RPC 白名单、Custom Access Token Hook、限流、同源校验、HttpOnly Cookie 保留。
- 旧 JWT 移出白名单后不能调用账户 RPC。
- 密码重置撤销会话；密码设置/修改要求当前密码或近期邮箱验证。
- 注册/重置/删除验证码用途分离，HMAC challenge 绑定账户、用途、时间和 OTP。

## 七、本地测试

```text
node --test                         136 pass / 0 fail
账户测试                            39 pass
PGlite 数据库测试                    9 pass
真实 PostgreSQL 并发                  1 pass
pnpm run test:workers                4 pass
pnpm run test:built                  3 pass
数据校验                             156 唯一稳定 ID；248 国家/地区；39 料理节点
WebKit 390×844                       密码登录、显示切换、注册、设置、UID、旧 Worker 升级、缓存/数据保留
Chromium 390×844                     页面、版本、密码/注册入口、无控制台错误
```

真实 Supabase、真实 iPhone 和远程配置仍未验证。

## 八、页面预览

实际运行代码截图：

`docs/previews/rc6/01-mine-guest.png` 至 `10-reset-verify.png`，清单见同目录 `README.md`。

## 九、RC6 候选包

```text
文件: food-passport-alpha01-rc6-dac453c.zip
SHA-256: 083D8741378AF98685BE409A76AFA38489C757F6EED103E943CBB6082FC65296
源码: dac453c
构建号: a975f3b1
_worker.js SHA-256: 7115E5821B6F0ABD9D46C8EEAE042D9E692D705E3F9AFB127BE628F9677B95BD
```

未部署。RC5/RC3/RC2 保留回滚。

## 十、远程审批清单

- Custom Access Token Hook；
- UID 数据库迁移与回填；
- RPC 白名单迁移；
- Turnstile Site/Secret 与 Supabase CAPTCHA；
- 密码策略、Secure password change、Auth 限流；
- Pages 环境变量（含 `ACCOUNT_PASSWORD_ENABLED`、`TURNSTILE_ENABLED`）；
- RC6 受限部署与真实账户验收；
- 安全回滚。

详见 [RC6 远程启用与回滚方案](./ALPHA01-RC6-REMOTE-ROLLOUT.md)、[最终远程操作清单](./ALPHA01-RC6-FINAL-REMOTE-CHECKLIST.md) 与 [远程配置清单](./ALPHA01-REMOTE-CONFIG-CHECKLIST.md)。
