# Alpha 0.1 RC6.15 · 账户安全收尾候选

日期：2026-12-10（日本时间）
状态：**RC6.14 基础上的候选，未部署**。生产仍为 RC6.14
`7f20331c-803d-48b3-a8dc-57f2b3301d5f`。本候选不修改餐厅数据、美术素材或
生产环境变量，不开启 `ACCOUNT_PASSWORD_ENABLED` / `TURNSTILE_ENABLED`。

构建：`1d8965d467d92431bce7`，manifest
`2026-12-10-alpha-0.1-rc6.15`，`_worker.js` SHA-256
`25930D08560557CE4CE6265CCF7EE33800EA4C7BA121055962EAFF5107C1937A`。

## 1. 密码系统验收

- 普通邮箱用户通过 OTP 登录后，`syncPasswordGate` 会在
  `ACCOUNT_PASSWORD_ENABLED=true` 时给非 Google、未设真实密码的账户写入
  `food_passport_password_required`。`/api/account/session` 返回
  `passwordRequired: true`，界面进入 `password-set`。
- RC6.15 修复了强制设密的一个缺口：此前只拦截写状态的 `POST state`，
  `GET state` 仍可读取。现在注册未完成或 `passwordRequired` 时，读/写
  `state` 和 `nickname` 都返回 `403 registration_incomplete`；`session`
  仍可读，用于显示设密界面。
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

## 2. Turnstile 代码核对与手动配置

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

## 3. 测试结果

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
路径；未开启生产开关、未部署，也未发送真实邮件或写入生产账户数据。

## 4. 边界

- 未部署，生产仍为 RC6.14；未修改 Cloudflare/Supabase/Resend 配置。
- 未新增目录数据库，未执行迁移。
- 未修改 `data/cities/**` 餐厅目录或 `assets/**` 美术素材。
- 10 位数字 UID、游客公开访问、邀请制、三个 Auth Hook 与现有安全机制保持。
