# Alpha 0.1 RC6.6 热修候选报告

日期：2026-12-09（日本时间）  
状态：**已推送到 release/alpha01-account-email-security，未打包、未部署**。RC6.5 `cb80fb6c` 仍为线上版本。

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
- 未验证邮箱不签发 Pages 会话；注册完成前拒绝账户状态写入。
- 密码功能仍保持关闭。候选原有的首次密码管理员更新路径因缺少一次性身份
  授权已移除；未来开启密码功能前，需先补齐该授权并验证 Secure Password Change。

## 3. 回归

```text
tests/account.test.mjs       50 通过 / 0 失败
node --test                 165 通过 / 0 失败
workerd 运行时测试            4 通过 / 0 失败
构建产物 workerd 冒烟        3 通过 / 0 失败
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
- pending 与 password_set 状态不能写入账户状态；
- pending 注册路径不通过管理员接口写入密码。

## 4. 边界

未修改数据库、邀请名单、Auth Hook、密码/Turnstile 配置；未修改已有账户密码；
未打包、未部署。需产品负责人批准后再构建 RC6.6 发布包并执行远程验收。
本候选只针对注册验证码故障；密码功能开启前还需单独完成首次密码设置的
一次性身份授权与端到端验证。
