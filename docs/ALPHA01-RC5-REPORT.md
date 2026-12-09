# Alpha 0.1 RC5 全站综合更新报告

日期：2026-12-09（日本时间）  
状态：**RC5 已部署为受限生产 `e2008bce-3192-4d52-9d6d-418a7028b741`；真实 iPhone 仍需负责人验收**。  
当前生产：RC5 `e2008bce`（源码 `4ccc767`）；RC3 `3741a025` 与 RC2 `9a4d8126` 保留为回滚基线。

## 一、手机问题与系统性修复

RC3 已线上部署，但负责人手机仍无法正常使用。本轮按全站问题处理，不再发布单项修复。

### 已确认的代码级风险

1. **旧 Service Worker 可能长期提供旧 HTML/JS**
   - 旧 worker 未调用 `skipWaiting`，安装后可能一直等待。
   - 导航直接返回内嵌的旧 `HOME_HTML`，没有网络优先。
   - 已安装的 iOS 主屏幕 App 更容易长期保留旧 worker。
2. **版本不可见、无更新入口**
   - 页面没有构建版本号、版本查询接口或更新提示。
3. **Safari/iOS 兼容回退不足**
   - `Array.prototype.at`、`Object.hasOwn`、`crypto.randomUUID`、`HTMLDialogElement.showModal` 在旧 WebKit 可能缺失。
4. **账户错误被统一吞成“请求未完成”**
   - 401、403、429、网络失败、验证码错误无法区分，无法定位。
5. **Basic Auth 与主屏幕 App**
   - iOS 主屏幕 App 可能不共享 Safari 的 Basic Auth 凭据；这是平台行为，代码不能替代重新认证。

### 本轮修复

- 新增构建版本：
  - `meta[name="food-passport-build"]`
  - `/version.json`
  - 全局菜单显示当前版本
- 新增更新提示：
  - 检测 `version.json` 新构建
  - 显示“发现新版本，更新会保留本机数据”
  - 更新入口可安全刷新
- Service Worker：
  - 安装完成后 `skipWaiting`
  - `activate` 删除旧版本缓存并 `clients.claim()`
  - 导航改为**网络优先**
  - 401/403 保留认证挑战，不用离线 HTML 覆盖
  - 仅网络失败时回退离线首页
- Safari 兼容：
  - `at`、`Object.hasOwn`、`randomUUID`、`dialog.showModal/close` 回退。
- 账户错误：
  - 区分服务不可用、会话过期、Origin、限流、验证码、凭据、邮箱、昵称、网络错误。
- Turnstile（默认关闭，远程配置后启用）：
  - `/api/account/status` 仅返回 `captchaRequired` 与公开 site key。
  - 仅对发送登录邮件的 `otp` 动作校验 Turnstile，验证码校验、同步、删除等路径保持原有会话与限流。
  - 开启后缺少或无效 token 返回 `captcha_required`；siteverify 不可用返回 `captcha_unavailable`，不会静默跳过验证。
  - 开启但缺少 site key/secret 时账户服务整体 fail closed，不会以“未启用”状态继续发信。
  - 客户端仅在服务端声明启用时加载 Turnstile，并在发送及再次发送时附带 token；关闭时现有 OTP 流程完全不变。
- RC4 账户中心/登录页 UI 已并入 RC5。

## 二、UID 与数据库安全修订

### UID

- 首次认证读取 `fp_account_read()` 即创建 profile 并分配 `FP-XXXXXXXX`。
- `ON CONFLICT` / 重复写入不再产生未绑定 registry 行。
- 对同一账户使用事务级 advisory lock，防止并发分配多个 UID。
- 显式指定 UID 的 INSERT 直接拒绝 `uid_must_be_generated`，不能重新绑定已退休 UID。
- `BEFORE UPDATE` 触发器拒绝 UID 修改。
- 删除账户后 `uid_registry` 保留，`user_id` 置空并记录 `retired_at`。

### 账户 RPC 白名单

- `fp_account_read/write/nickname` 入口重新查询受邀名单。
- 移出白名单后，即使旧 JWT 未过期，直接 Supabase RPC 也会返回 `account not invited`。
- `fp_account_nickname` 恢复控制字符检查 `[[:cntrl:]]`。

### 迁移兼容

新增迁移均为向后兼容：

- 只增加 UID 列/注册表和内部函数。
- `fp_account_read/write/nickname` 签名不变。
- RC2/RC3 服务端代码即使不知道 UID 字段，也可继续调用这些函数。
- 回滚到 RC2/RC3 应用代码不需要删除新列/注册表；不要执行逆向迁移。
- 新增 PGlite 兼容测试：先应用 RC2 基线迁移并写入昵称/快照，再应用 RC5 UID 与白名单迁移，验证数据保留、RPC 签名与 `authenticated` 授权不变。

## 三、测试结果

### 自动化

```text
node --test
118 pass / 0 fail

PGlite 数据库测试
9 pass / 0 fail
  - 受邀 token Hook 2
  - UID 4
  - RPC 白名单 2
  - RC2/RC3 迁移兼容 1

真实 PostgreSQL（embedded-postgres）多连接
1 pass / 0 fail
  - 同一用户并发首次读取只分配一个 UID
  - 不同用户并发 UID 隔离
  - 删除后 UID 保留、不复用
  - 显式 UID 不能重新绑定已退休 UID

pnpm run test:workers
4 pass / 0 fail

pnpm run test:built
2 pass / 0 fail

node scripts/validate-data.mjs
156 unique stable IDs / 156 records
248 countries, 39 local cuisine nodes
```

### 浏览器

WebKit 1.58.2（390 × 844，触摸，iPhone UA）：

- 页面加载、5 个主页面入口、版本显示正常
- 账户弹窗、暂缓合并、进入账户中心通过
- Service Worker 注册、受控、离线首页通过
- 新版本 `version.json` 检测显示更新提示通过
- 切换 Service Worker 构建后旧缓存被删除、新缓存生效
- Turnstile 启用时：组件加载、登录发送与再次发送均携带 token；关闭时无组件且 OTP 请求不携带 token

Chromium（390 × 844，触摸）：

- 页面加载、版本显示、5 个主导航、账户中心、Service Worker 通过
- 无控制台错误

### 真机未验证

- **真实 iPhone Safari / 主屏幕 App 尚未由本轮验证**。
- 主屏幕 App 的 Basic Auth 凭据共享行为需负责人实测。
- 真实手机上的按钮、滚动、弹窗、离线更新仍需负责人验收。

## 四、RC5 生产部署

```text
Deployment: e2008bce-3192-4d52-9d6d-418a7028b741
固定地址: https://e2008bce.food-passport-dyk.pages.dev/
正式域名: https://foodpassport.net/
源码: 4ccc767
ZIP SHA-256: 001FCE781FC180B0EFF06D5338B7D36290E3524910FFA2E07878518C7F688F42
_worker.js SHA-256: 1ACE50FA9F8465919D176321871DDC33B64B76B1E0BBBBE9AB4AE6BBCD016CEB
```

- 2026-12-09 使用 `scripts/deploy-cloudflare.mjs deploy rc5 --yes` 部署，未重新构建。
- 匿名访问：正式域名、项目别名、固定部署地址及 `/api/account/status` 均返回 401 + `noindex`。
- RC3 `3741a025` 保留为当前回滚基线，RC2 `9a4d8126` 保留为更早基线。
- RC4 不单独部署。
- 已认证的 `version.json` / Service Worker 构建号核对需访问密码；部署直接来自已校验 ZIP，但线上逐项抓取仍需负责人用验收密码复核。

## 五、仍待审批/远程配置

- Supabase 原生密码登录、Turnstile、Custom Access Token Hook 的远程配置。
- UID、RPC 白名单迁移的远程执行。
- 密码 UI/接口尚未启用；当前完成安全方案、迁移草案、OTP/Turnstile 本地联调和数据库测试。密码路径启用时必须复用同一 Turnstile 校验与限流。
- 远程配置清单见 `docs/ALPHA01-REMOTE-CONFIG-CHECKLIST.md`。

## 六、回滚

- 新版本异常：先保持 Basic Auth，将 `ACCOUNT_ENABLED=false` 并重新部署受限包。
- 需要回滚应用代码：使用 RC3 `3741a025` 或 RC2 `9a4d8126`。
- 不删除 UID 注册表，不执行逆向迁移，不关闭 Send Email Hook，不解除访问保护。
