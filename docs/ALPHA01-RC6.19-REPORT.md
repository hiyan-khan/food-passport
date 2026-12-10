# Alpha 0.1 RC6.19 · 首次注册会话衔接修复候选

日期：2026-12-11（日本时间）
状态：**候选，未部署**。生产仍为 RC6.18 `72df4112`。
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
