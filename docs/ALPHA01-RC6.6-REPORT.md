# Alpha 0.1 RC6.6 热修候选报告

日期：2026-12-09（日本时间）  
状态：**本地候选，未打包、未部署**。RC6.5 `cb80fb6c` 仍为线上版本。

## 1. 根因

RC6.5 的注册分支调用 `admin/generate_link` 时使用 `type=signup`，但未提供 `password`。
GoTrue 在用户不存在时先执行 `SignupParams` 校验，空密码直接返回
`HTTP 400 / validation_failed`，早于 Before User Created Hook、建用户和发信；
Pages 将该错误统一包装为 `503 / account_unavailable`。

只读核查：两个邀请邮箱经 Hook 模拟均返回 `{}`，实际邮箱未取得；故障与 Hook 拒绝无关。

## 2. 修复

- `server/account.mjs` 为每次 `generate_link type=signup` 生成 32 字符
  CSPRNG 随机密码，含大小写、数字和符号。
- 随机密码仅用于该次上游请求，不保存明文、不写日志、不返回客户端，
  每个新账户独立生成；不会更新已有账户密码。
- 注册仍设置 `food_passport_registration=pending`、
  `food_passport_passwordless=true`，昵称完成前 `hasPassword=false`，
  用户继续使用邮件验证码登录。
- 未验证邮箱不签发 Pages 会话；注册完成前仍受待完成状态约束。
- 未来开启密码功能时，首次设置真实密码改用
  `PUT /auth/v1/admin/users/{id}`，避免 Auth 中未知的占位密码在
  Secure Password Change 下要求 `current_password`；已有密码的修改路径不变。

## 3. 回归

```text
tests/account.test.mjs       51 通过 / 0 失败
node --test                 166 通过 / 0 失败
node scripts/validate-data.mjs
  tokyo: 156 stable IDs / 156 records
  valid manifest, 248 countries, 39 local cuisine nodes
```

新增覆盖：

- 每个新账户的占位密码长度、字符类别与随机独立性；
- 密码不进入响应、Set-Cookie 或失败日志；
- 重复注册回退 magiclink，且不改写已有账户密码；
- 未受邀邮箱不调用 `generate_link`、不发信、不能验证；
- 注册响应不签发会话；pending 状态 `hasPassword=false`；
- passwordless 账户首次设置真实密码走 admin 且不要求未知占位密码。

## 4. 边界

未修改数据库、邀请名单、Auth Hook、密码/Turnstile 配置；未修改已有账户密码；
未打包、未部署。需产品负责人批准后再构建 RC6.6 发布包并执行远程验收。
