# Alpha 0.1 原生密码登录本地实现说明

日期：2026-12-09（日本时间）  
状态：**本地代码与自动化测试完成，默认关闭；未部署、未修改远程 Supabase Auth/数据库**。

## 一、范围与开关

新增能力全部由环境变量控制，未配置时现有验证码登录完全不变：

| 变量 | 作用 |
| --- | --- |
| `ACCOUNT_PASSWORD_ENABLED=true` | 启用密码登录、设置/修改密码、忘记密码接口与界面 |
| `TURNSTILE_ENABLED=true` | 启用 Turnstile；必须同时提供 Site Key 与 Secret |
| `TURNSTILE_SITE_KEY` | 公开 Site Key，仅经 `/api/account/status` 下发 |
| `TURNSTILE_SECRET_KEY` | 仅服务端使用；缺失时账户服务 fail closed |

RC5 已部署构建不包含本轮密码 UI/接口；需要下一次候选构建才能上线。

## 二、接口

### 密码登录

`POST /api/account/password-login`

- 仅允许受邀邮箱；Pages 先做邮箱/IP 限流，再调用 Supabase 原生
  `POST /auth/v1/token?grant_type=password`。
- 不保存、不哈希、不记录密码；浏览器不直接请求 Supabase。
- Turnstile 开启时，token 通过 `gotrue_meta_security.captcha_token` 交给 Supabase 校验。
- 上游 400/401 统一返回 `invalid_credentials`，不泄露账户是否存在。
- 成功后使用与 OTP 相同的 HttpOnly 会话 Cookie，并再次核对受邀名单。

### 设置/修改密码

`POST /api/account/password-set`（需登录会话）

- 密码 12–256 字符；允许密码管理器与长密码。
- 首次设置密码（含 pending 注册账户）必须先请求并输入邮箱 OTP；
  `__Host-fp-password` 挑战绑定 UID、邮箱、会话、用途、随机 nonce 和 10 分钟有效期，
  服务端以 `password_consume` 原子消费，只能使用一次。
- 仅首次设置密码使用服务端 `PUT /auth/v1/admin/users/{id}`；该请求由上述
  一次性挑战严格授权。已有密码账户仍调用 `PUT /auth/v1/user` 并传入
  `current_password`，不会走管理员改密。
- 密码写入成功但 metadata 失败时返回 503 并清除挑战 Cookie；旧挑战已消费，
  用户必须重新获取 OTP，不能用同一挑战重试。
- 上游 422 的弱密码/策略错误映射为 `weak_password` 或 `password_rejected`。
- 每账户 10 分钟最多 10 次。

### 忘记密码

1. `POST /api/account/reset`：验证码与 Turnstile 校验后，用
   `admin/generate_link` 的 `recovery` 类型生成 OTP，经 Resend 发送三语重置邮件。
2. `POST /api/account/reset-verify`：用 `type: recovery` 验证，建立会话。
3. 随后调用 `password-set` 设置新密码。

`delete-code` / `delete` 仍使用独立删除挑战，密码不能替代删除确认。

### 永久 UID

- `session` 和 `fp_account_read` 返回 `uid`；账户中心显示并支持复制。
- 迁移未应用时 `uid` 为 `null`，界面隐藏，不影响现有功能。
- UID 生成、唯一性、不可变、删除保留与禁止重新绑定已在
  `tests/security-uid.test.mjs`、`tests/postgres-concurrency.test.mjs` 验证。

## 三、界面

- 欢迎页：验证码登录 + “使用密码登录”“忘记密码”（仅 `passwordEnabled` 时显示）。
- 密码登录页、重置邮箱页、重置验证码页、设置/修改密码页。
- 账户中心：显示 UID、复制 UID、设置或修改密码。
- Turnstile 组件仅在服务端声明启用时加载；验证码登录、注册、重置、密码登录及
  `password-code` 发信均带 token。服务端在调用 Turnstile 前原子消费 token，
  同一 token 不能用于第二次请求。
- 三语文案已补齐：中、日、英。

## 四、安全边界

- 不启用自建密码哈希，不使用付费 Password Verification Attempt Hook。
- 默认关闭；远程启用前必须完成受邀名单、Custom Access Token Hook、CAPTCHA、
  限流和 Secure password change 配置。
- 直接 Supabase password grant 仍由 Supabase CAPTCHA + 受邀 Hook 保护；
  Pages 不是唯一防线。
- Google OAuth 用户免密；普通邮箱无密码用户在密码功能开启时由服务端
  `passwordRequired` 强制设密。OAuth 细节见 `ALPHA01-GOOGLE-OAUTH.md`。
- 失败日志只记录阶段与异常类型，不含邮箱、密码、token、Cookie 或 IP。

## 五、本地验证

```text
node --test
175 pass / 0 fail

账户测试
60 pass / 0 fail
  - 密码登录成功/失败/未启用/限流路径
  - 首次密码 OTP 绑定、过期、跨账户/会话、并发与重放
  - 首次密码 admin 写入、已有密码 current_password 路径
  - metadata 失败后旧挑战失效、新挑战恢复
  - password-code Turnstile 原子单次消费
  - recovery 发信与验证、一次性重置码
  - 日志脱敏、UID、CAPTCHA 与 OTP 兼容

WebKit 1.58.2（390×844，触摸）
  - 密码登录
  - 账户中心显示/复制 UID
  - 设置/修改密码（含当前密码）
  - 忘记密码 → 重置验证码 → 设置新密码
  - 无控制台错误

pnpm run test:workers
4 pass

pnpm run test:built
2 pass
```

## 六、远程启用顺序（待统一审批）

1. 备份并核对 `fp_account.profiles`；应用 UID 迁移 `20261209004000`，验证回填与唯一约束。
2. 应用 RPC 白名单迁移 `20261209005000`，确认 `fp_account_read/write/nickname` 签名不变。
3. 确认 `20261209001000`、`20261209002000` 已应用，并同步 `fp_account.invited_emails` 与 Pages 受邀名单。
4. 应用 `20261209003000` Custom Access Token Hook；在 Dashboard 启用该 Hook、
   Before User Created 与 Send Email Hook。
5. Supabase Auth：启用 Email provider、Confirm Email、密码最少 12 字符、
   Secure password change、CAPTCHA（Turnstile）；配置 Site URL 与限流。
6. 创建 Turnstile widget，取得 Site/Secret Key；Pages 设置
   `TURNSTILE_ENABLED=true`、`TURNSTILE_SITE_KEY`、`TURNSTILE_SECRET_KEY`、
   `ACCOUNT_PASSWORD_ENABLED=true`。
7. 重新构建候选（RC5 之后的新包）并以独立预览验收：
   - 直接 password grant 无 CAPTCHA 失败；
   - 受邀用户密码登录成功，非受邀用户即使密码正确也被 Hook 拒绝；
   - 设置/修改/重置密码、验证码登录、同步、退出、删除不回归；
   - 移出白名单后旧 JWT 无法调用 RPC；
   - iPhone Safari 与主屏幕 App 实测。
8. 验收通过后才申请生产部署。

## 七、回滚

- 密码功能异常：`ACCOUNT_PASSWORD_ENABLED=false` 并重新部署上一已验证候选；
  OTP 流程继续可用。
- 不删除 UID 注册表、不逆向删除迁移、不关闭 Send Email Hook。
- 不因密码回滚删除已设置密码的 Supabase 用户；密码仅停止使用。
- 保留 RC5 `e2008bce`、RC3 `3741a025`、RC2 `9a4d8126` 作为应用回滚基线。

## 八、离线缓存与未授权访问

- 离线缓存只接收构建时显式列出的公开静态资源：`app/`、`data/`、护照美术、图标和首页。
- 运行时再次过滤 `api/`、`auth/`、`private/`、`backups/`、`staging/`、`version.json`、`offline-worker.js` 和 `..` 路径。
- `/api/account/*`、`/auth/v1/*` 不进入 Service Worker 缓存；带 `Authorization` 的请求直接放行。
- 导航网络优先；401/403 保留认证挑战，只有真实网络失败才返回静态离线首页。
- 缓存按来源和构建版本隔离，固定部署地址与正式域名互不共享；旧版本缓存在激活时删除。
- 缓存内容是目录与公开美术，不含账户 API 响应、密码、会话 Cookie、照片或同步记录。
- 设备被他人直接使用时，本机 IndexedDB 记录仍可能被读取；这是设备访问风险，需通过设备锁屏和退出登录控制。

测试：`tests/final-qa.test.mjs` 2 项覆盖仅公开资源、恶意构建清单不缓存 API/Auth/version/private，以及离线首页不含账户状态。

## 九、仍待确认

- 远程迁移与 Auth 配置审批。
- Turnstile Site/Secret 的实际值。
- 是否启用“修改密码需当前密码”以及 Supabase 的密码策略细节。
- 真实 iPhone 验收。
