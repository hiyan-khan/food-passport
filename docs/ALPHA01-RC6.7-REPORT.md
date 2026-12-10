# Alpha 0.1 RC6.7 账户安全候选报告

日期：2026-12-09（日本时间）  
状态：**本地候选，已构建与测试，未部署**。线上仍为 RC6.6 构建 `79ccb4355d055c001b1e`。

## 1. 修复范围

- 首次设置真实密码（含 pending 注册、legacy 无密码和重置无密码账户）必须先完成
  邮箱 OTP 验证，pending 状态不再绕过。
- `__Host-fp-password` 挑战新增随机 nonce，HMAC 绑定 UID、邮箱、会话 access token、
  用途、nonce 和 10 分钟有效期；服务端以 `password_consume` 原子消费。
- 仅 `!hasPassword` 的首次设置使用 `PUT /auth/v1/admin/users/{id}`；已有密码账户
  继续使用 `PUT /auth/v1/user` 和 `current_password`，不会走管理员改密。
- 密码写入成功但 metadata 失败时返回 503，清除密码/重置挑战 Cookie；旧挑战已经
  消费，用户必须重新获取 OTP，不能用同一挑战重试。
- `password-code` 发信补齐 Turnstile；Pages 在调用 siteverify 前以
  `captcha_consume` 原子消费 token，同一 token 的第二个请求直接拒绝。
- 注册完成界面增加“发送验证码”和验证码输入；账户中心首次设密同样要求验证码。
- 同步系统、RC6.6 邮箱注册/登录流程未重写。

## 2. take() 时间窗口核查

`fp_account_take_limit` 使用 `insert ... on conflict (bucket) do update`，单条 SQL
原子更新；并发请求中只有一个能将计数保持为 1，另一个会得到 2 并失败。

它采用固定窗口：窗口从该 bucket 第一次计数开始；窗口过期会重新计数。若消费窗口
短于挑战有效期，旧 nonce 可能在窗口重置后被再次接受。因此：

- 挑战本身有效期 `DELETE_CODE_AGE=600s`；
- `password_consume` / `reset_consume` 使用 15 分钟窗口，长于挑战 TTL；
- 挑战过期后 HMAC 年龄校验先拒绝，窗口即使重置也无法复活旧挑战；
- 同一窗口内第二次消费计数为 2，被原子拒绝。

## 3. 回归

```text
tests/account.test.mjs       54 通过 / 0 失败
node --test                 169 通过 / 0 失败
workerd 运行时                4 通过 / 0 失败
构建产物 workerd 冒烟         3 通过 / 0 失败
node scripts/validate-data.mjs
  tokyo: 156 stable IDs / 156 records
  valid manifest, 248 countries, 39 local cuisine nodes
build: a81754b0502397759165
```

新增覆盖：首次设密缺少 OTP 被拒、挑战跨账户/跨会话/过期被拒、并发原子消费、
旧挑战重放、metadata 失败后新挑战恢复、password-code CAPTCHA token 重放、
已有密码仅走 `current_password`。

## 4. 边界

未修改生产数据库、Auth Hook、功能开关或服务器配置；未部署。密码功能仍默认关闭。
远程启用前仍需按 `PASSWORD-PRELAUNCH-VERIFICATION.md` 完成真实 Supabase 并发、
Secure Password Change、Turnstile 实际密钥和 iPhone 验收。
