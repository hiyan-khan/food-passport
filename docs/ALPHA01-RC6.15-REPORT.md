# Alpha 0.1 RC6.15 · 账户安全收尾候选

日期：2026-12-10（日本时间）
状态：**已部署**为 `b3bd932d-0e4a-41da-b632-00fd002d31ec`，源码 `445b503`，
构建 `1d8965d467d92431bce7`。固定地址
`https://b3bd932d.food-passport-dyk.pages.dev/`。生产已开启
`ACCOUNT_PASSWORD_ENABLED=true`，Turnstile 保持关闭。RC6.14
`7f20331c-803d-48b3-a8dc-57f2b3301d5f` 保留为回滚基线。

构建：`1d8965d467d92431bce7`，manifest
`2026-12-10-alpha-0.1-rc6.15`，`_worker.js` SHA-256
`48C80353E7FC38CCDE91D0D641AF1C5F72C2A0E59DECB03F88B50C012EF457AB`。
发布 ZIP：`food-passport-alpha01-rc6.15-445b503.zip`，SHA-256
`5734A28A3AE277E2C71DD8BBD04FA6B72CB2B7DCC95A8FB4E31482781AC3F5DF`，
120 个文件。

## 1. 密码系统验收

- 普通邮箱用户通过 OTP 登录后，`syncPasswordGate` 会在
  `ACCOUNT_PASSWORD_ENABLED=true` 时给非 Google、未设真实密码的账户写入
  `food_passport_password_required`。`/api/account/session` 返回
  `passwordRequired: true`，界面进入 `password-set`。
- RC6.15 修复了强制设密的一个缺口：此前只拦截写状态的 `POST state`，
  `GET state` 仍可读取。现在注册未完成或 `passwordRequired` 时，读/写
  `state` 和 `nickname` 都返回 `403 registration_incomplete`；`session`
  仍可读，用于显示设密界面。
- 已登录的旧会话不经过 OTP 验证：`session` 读取现在会调用
  `syncPasswordGate`，把缺失的 `food_passport_password_required` 写入
  app_metadata。`scripts/backfill-password-gate.mjs` 提供一次性 dry-run /
  `--apply` 回填，开启密码功能后对全部非 Google、未设真实密码的账户写入
  required=true，确保直接调用 Supabase RPC 也受同一标记约束。
- Supabase RPC：`fp_account_can_write` 在 `password_required=true` 或注册未
  完成时拒绝 `fp_account_write`、`fp_account_nickname`、
  `fp_account_public_id`；`fp_account_read` 保留为账户初始化读取。
  `fp_account_can_write` 本身不对 API 角色开放。
- 首次设密必须提供邮箱验证码（`password-code`）或一次性恢复凭据；仅凭会话
  无法设置密码。首个真实密码才允许使用 Supabase admin API，已有密码的账户
  只能走普通用户接口。
- 修改密码只要求登录会话和原密码：Supabase `/auth/v1/user` 以
  `current_password` 校验原密码，不发送邮箱验证码；失败统一返回
  `invalid_credentials`，并受 10 次/10 分钟限制。
- 忘记密码走邮箱：`reset` → 邮件验证码 → `reset-verify` 建立一次性 reset
  challenge → 设置新密码 → 撤销其他会话并全局注销。challenge 绑定账户、
  会话和 10 分钟有效期，消费后不可重放。
- Google 用户：OAuth 回调写入 `food_passport_passwordless` 并清除
  `password_required`；即使存在旧的 required 标记，`session` 仍返回
  `passwordRequired: false`，不强制设密。
- 保留 10 位数字 UID、游客公开访问、邀请名单和三个 Auth Hook。没有接入
  HIBP、Pwned Passwords 或其他付费泄露密码检测，也没有相关环境变量或外部
  请求。

## 2. Supabase 原密码验证与安全配置

- 密码哈希：核对生产 `auth.users`，现有账户的 `encrypted_password` 为
  bcrypt（`$2…`），没有明文或可逆存储；本次不读取、不记录哈希值。
- 原密码校验：修改密码调用 GoTrue `/auth/v1/user` 并提交
  `current_password`；错误原密码返回 401，Pages 统一转成
  `invalid_credentials`。首次设密才使用 admin 接口，且必须先通过邮箱验证码
  或 recovery challenge。
- 应用密码策略：12–256 字符；GoTrue 侧最小长度应同步设为 12（Dashboard →
  Authentication → Password Security），避免绕过 Pages 直接调用 Auth 时设置
  过短密码。本次没有 Management API Token，无法代改该后台设置。
- 泄露密码检测：代码、依赖和环境变量中均无 HIBP / Pwned Passwords 调用；
  Supabase 后台的 Leaked Password Protection 应保持关闭，符合“不接入付费
  泄露密码检测”。
- 邮件确认：`/auth/v1/settings` 显示 `mailer_autoconfirm=false`；邀请制由
  Pages 白名单、Auth Hook 与数据库 `fp_account_is_invited` 共同约束。
- 现有账户同时具有 email 与 Google 身份时，按 Google 免密处理；本次回填
  脚本也以 identities 中的 Google 身份为准，不清除密码或用户数据。

## 3. Turnstile 代码核对与手动配置

代码现状：

- 前端只在 `/api/account/status` 返回 `captchaRequired=true` 且带
  `captchaSiteKey` 时加载
  `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit`，
  显式渲染并读取 token；未启用时完全跳过。
- 服务端 `liveConfig` 要求 `TURNSTILE_ENABLED=true` 时同时具备
  `TURNSTILE_SITE_KEY` 与 `TURNSTILE_SECRET_KEY`，否则账户接口返回 503
  （半配置 fail closed）。
- `verifyCaptcha` 调 `siteverify`，带 secret、token 和 `remoteip`，并先用
  `fp_account_take_limit` 原子消费 token；网络错误返回 503，校验失败返回
  403。它保护 OTP、注册、找回密码和 `password-code` 这些发信入口。
- 密码登录不经过 Pages 的 `verifyCaptcha`，而是把 token 作为
  `gotrue_meta_security.captcha_token` 传给 Supabase 的密码登录接口。
  因此**必须同时在 Supabase Auth 开启 CAPTCHA**，否则密码登录只检查
  “token 非空”，不会真正校验。

需要负责人在后台手动配置：

1. Cloudflare Turnstile：新建站点，域名至少包含 `foodpassport.net`，按需加
   `food-passport-dyk.pages.dev` 和固定部署预览域名；模式选 Managed；取得
   Site Key 与 Secret Key。
2. Cloudflare Pages → Production 环境变量：
   `TURNSTILE_ENABLED=true`、`TURNSTILE_SITE_KEY=<站点公钥>`、
   `TURNSTILE_SECRET_KEY=<私钥>`。三项必须同时设置；未准备好前不要开启。
3. Supabase Dashboard → Authentication → Attack Protection / CAPTCHA：
   启用 Turnstile，填入同一 Secret；这是密码登录校验 token 的实际执行点。
4. 如后续新增 CSP，需允许 `https://challenges.cloudflare.com` 的脚本、
   连接和 iframe。
5. 保留现有三个 Auth Hook、邀请名单、Resend 配置和 `ACCOUNT_ENABLED=true`；
   本候选不修改这些配置。
6. 不接入付费泄露密码检测，不新增 HIBP/Pwned Passwords 依赖或密钥。

## 4. 测试结果

```text
node --test                 190 passed / 0 failed
workerd runtime             6 passed / 0 failed（新增 2 个密码流程用例）
built-artifact smoke        2 passed / 0 failed
data:validate               valid
data:build                  valid（232 searchable + 1 memorial）
```

新增 `workers-tests/account-password.spec.mjs` 在 Cloudflare Workers 运行时
覆盖：OTP 登录 → 强制设密 → 读取状态被拦截 → 修改密码只校验原密码 →
邮件找回密码 → 新密码登录 → 退出 → 邮箱验证后删除账户；另一个用例验证
Google 账户免密。Node 回归继续覆盖注册、邀请制、OTP 重放、Turnstile、
跨设备同步、旧设备复活防护、打卡删除与奖励撤销。

说明：以上使用受控的 Supabase/Resend 替身验证协议、Cookie、状态机与错误
路径；生产验证另见下一节。

## 5. 生产验证与测试入口

- `version.json` 返回构建 `1d8965d467d92431bce7`；`/api/account/status`
  返回 `passwordEnabled: true`、`captchaRequired: false`、
  `googleEnabled: true`，游客访问保持开放。
- 公开目录仍为 233 条（232 可搜索、1 纪念），餐厅与美术素材未变。
- 管理/诊断路径仍为 401 Basic Auth；匿名直接调用
  `fp_account_read` / `fp_account_write` 均返回 401（42501）。
- 现有账户保持 10 位数字 UID；其 Google 身份被识别为免密，回填后
  `food_passport_password_required=false`。邀请名单 2 个邮箱保持不变。
- 回填脚本已执行：1 个账户，Google 免密，无邮箱账户需要强制设密。
- 测试入口：`https://foodpassport.net/` → 「我的」→「登录/注册」，使用
  邀请邮箱走邮箱验证码；设置 12 位以上密码后，可验证登录、改密、找回密码、
  退出与账户删除。
- Cloudflare 历史中 RC6.14 `7f20331c` 仍在，可回滚。

## 6. 边界

- 仅开启 `ACCOUNT_PASSWORD_ENABLED=true`；`TURNSTILE_*` 未配置，Turnstile
  保持关闭。其他 Cloudflare/Supabase/Resend 变量未改。
- 未新增目录数据库，未执行 schema 迁移；仅对 app_metadata 做密码门禁回填。
- 未修改 `data/cities/**` 餐厅目录或 `assets/**` 美术素材。
- 10 位数字 UID、游客公开访问、邀请制、三个 Auth Hook 与现有安全机制保持。

