# Alpha 0.1 RC6.19 · 首次注册会话衔接修复候选

日期：2026-12-11（日本时间）
状态：**已部署**为 `db8cabe5-76b3-4ea0-8018-4af8510b09bd`。RC6.18 `72df4112`、RC6.17 `c88b977a` 保留为回滚基线。
构建：`803d1622fcf66ea36b80`；manifest
`2026-12-11-alpha-0.1-rc6.19`；`_worker.js` SHA-256
`0D277960AC2C75C565CCE33B3C202BEAE16D96012D76DD16E8384FAE13669AE6`。

## 1. 实际根因

真实注册中密码已由 Supabase admin 写入成功，但首次设密使用 admin 更新密码后，
原来的 access/refresh 会话不再能被 `session` 确认为
`authenticated + hasPassword + !passwordRequired`。客户端 `confirmedSession()`
只反复回查旧会话，没有重新认证，于是提示“未能确认密码已保存”；用户退出后
用新密码可以登录，说明密码本身已保存。随后 registration 仍为 pending，登录后
还需补昵称。根因是**首次设密后的旧会话失效 + 缺少用新密码重新签发会话的
恢复路径**，不是密码写入失败。

## 2. 修复

- 新增 `passwordLoginSession(email, password)`：用用户刚输入的密码调用现有
  `password-login`，由 Pages 重新签发 HttpOnly 会话 Cookie；密码只在内存中
  使用，不持久化、不记录。
- `confirmOrReauthenticate(password)`：先执行并保留原有 `session` 回查；仅当
  回查失败时，使用新密码重新认证，并再次确认
  `authenticated/hasPassword/passwordRequired`。不取消服务端回查。
- 注册完成：密码保存后重新认证成功，直接保存昵称并自动进入账户；若昵称保存
  失败，保留表单与已保存密码状态，可安全重试，不重复建号或发码。
- 服务端 `password-set` 的 metadata 更新增加一次重试；昵称流程在
  `hasPassword=true` 且 registration 非 complete 时先补写 complete。
- 已登录但处于 `register-complete`、`password-set`、`nickname` 时，打开设置
  不再强制跳回 active。
- 新增脱敏诊断 `account_flow`：仅记录阶段、HTTP 类别和
  authenticated/hasPassword/passwordRequired 等布尔标记，不含密码、验证码、
  Token、邮箱或密钥。

## 3. 回归

```text
node --test              201 passed / 0 failed
workerd runtime          6 passed / 0 failed
built-artifact smoke     2 passed / 0 failed
Playwright               11 scenarios passed
data:validate            valid（238 条）
```

Playwright 1.56.1：桌面 Edge + iPhone 13 WebKit，新增“首次设密后旧会话失效”
场景：password-set 后旧 session 返回未认证，客户端用新密码重新认证，随后保存
昵称并自动进入账户；另覆盖首次设密、注册恢复、密码实时校验、云端/本地/合并
及冲突逐项选择。全部 0 条 `pageerror`/`console.error`。

## 4. 真实测试与边界

本轮未取得可收件的邀请邮箱或官方 Auth Admin key，未执行真实邮箱注册与真实
iPhone 验收；该部分由负责人手动完成，不能用模拟测试替代。已确认 GoTrue
`/auth/v1/settings` 200；未新增管理令牌、未直接操作认证表、未修改数据库结构
或 RC6.18 同步/合并逻辑。保留 RC6.18、RC6.17 回滚基线，Turnstile 关闭，
未修改餐厅目录或美术素材。

## 5. 部署与线上验证

- CI：`.github/workflows/test.yml` 补齐 pnpm 12.26.0 安装后，`8663ebf` 的
  “Data and code checks” 成功；此前失败为 CI 未安装依赖，非产品测试失败。
- 首次部署：`db8cabe5-76b3-4ea0-8018-4af8510b09bd`（保留为配置变更前记录）。
- 当前部署：`8a76575b-b5bc-4251-8f41-ee8f724fb4ef`，源码 `dc438bb`，构建
  `803d1622fcf66ea36b80`，ZIP 与 `_worker.js` 哈希未变；固定地址
  `https://8a76575b.food-passport-dyk.pages.dev/`。本次仅为
  `ACCOUNT_PILOT_EMAILS` 邀请名单配置修复后的同构建重部署，无代码变更。
- 线上：`version.json` 返回上述构建与 RC6.19；首页 200、`no-store`、
  `noindex`；`/api/account/status` 200、`passwordEnabled=true`、
  `captchaRequired=false`；`/api/diagnostic` 401；目录 233 条。
- 账户数据库：UID 仍为 10 位数字；profiles 1、auth.users 1，未执行迁移。
- 回滚：RC6.18 `72df4112`、RC6.17 `c88b977a`、RC6.16 `6e8f1c4f` 均在
  Cloudflare 历史中。Turnstile 关闭。
## 6. 邀请白名单配置修复（2026-12-11）

- 症状：`shulunfu@163.com` 注册时页面显示已发送，但未收到验证码。
- 根因：数据库 `fp_account.invited_emails` 已加入该邮箱，但 Pages Production
  的 `ACCOUNT_PILOT_EMAILS` 未同步。Worker 在 `issueOtp` 白名单检查处短路，
  固定返回 `202 {accepted:true}`，既不生成 OTP，也不调用 Resend。
- 证据：`fp_account.attempts` 中 `otp_ip`（06:44:35Z，count 2）与
  `otp_email`（06:47:11Z，count 1）被消耗，而 `otp_hour`/`otp_day` 停在
  12-10 未变化；`auth.users` 无该邮箱，说明未执行 `generate_link`。
  未把接口 202/200 当作发信成功。
- 修复：仅更新 Production secret `ACCOUNT_PILOT_EMAILS` 为
  `foodpassport.net@gmail.com,shulunfu@gmail.com,shulunfu@163.com`，随后用
  原 RC6.19 ZIP 重新部署；代码、构建号与 `_worker.js` 哈希不变。
- 验证：`version.json` 仍为 `803d1622fcf66ea36b80` / RC6.19；首页 200、
  `no-store`/`noindex`；账户状态 200、`captchaRequired=false`；管理接口 401；
  邀请表 3 条；该邮箱 Auth 用户、UID、Profile 均为 0。
- 未验证：Pages secret 为只写，无法回读实际值；白名单是否生效需用户真实
  请求后，以 `otp_hour` 变化和 Resend 发送记录确认。Resend 投递日志当前
  无只读凭据，无法验证送达。
- 后续技术待办：见 `DEVELOPMENT-BACKLOG.md` A01-047 至 A01-051。