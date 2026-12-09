# 密码认证上线前验证清单

日期：2026-12-09（日本时间）  
状态：**本地验证已补充；远程密码功能仍未启用**。密码、Turnstile、CAPTCHA 和正式 Auth 策略需另行批准。

## 1. 验证矩阵

| 项目 | 当前实现 | 本机证据 | 远程上线前仍需 |
| --- | --- | --- | --- |
| 验证码一次性 | Supabase `/auth/v1/verify` 负责一次性；Pages 不缓存 OTP | `reset codes can be used once...`、`OTP proxy ... handles expiry and replay` | 真实 Supabase 重复提交同一 OTP |
| 密码设置挑战 | 删除/密码用途 challenge 使用 HMAC，含用户、邮箱、OTP、签发时间；10 分钟有效 | `password, deletion and registration challenges cannot be used across purposes` | 真实邮件 OTP + 真实会话 |
| 重置 challenge 一次性 | `reset_consume` 使用数据库限流表原子消费，10 分钟 1 次 | 新增 `a consumed reset challenge cannot be replayed concurrently` | 真实 PostgreSQL 两个并发请求 |
| 并发重放 | `fp_account_take_limit` 以 `ON CONFLICT` 原子更新；reset consume 先于密码写入 | 新增并发单元测试；真实 PG UID 并发测试 | 真实 Supabase 两台设备并发重置 |
| 旧会话权限 | 重置成功后先 `logout?scope=others`，再 `logout?scope=global`；清除 Cookie | `password reset revokes existing sessions and clears cookies` | 真实旧 refresh token 重新使用应失败 |
| 部分写入失败 | 密码写入成功但 metadata 失败时返回 503；同一 `password_set` 状态可重试 | 新增 `password metadata failure can be retried without losing the password setup` | 真实 Supabase 人为失败/重试 |
| 全局登出失败 | 返回 503，不报告成功 | `password metadata and global logout failures are not reported as success` | 真实全局登出失败注入 |
| 跨用途 challenge | delete/password/registration challenge 不能互换 | 现有测试通过 | 真实 Cookie 跨用途尝试 |
| 限流 | 邮件、验证码、密码登录、密码设置、重置消费 | 账户测试覆盖；真实 PG 限流函数未并发压测 | 真实 Supabase 压测 |
| Turnstile | OTP 和密码登录 token 分离；未启用 | 本地 token 路径测试 | 真实 Turnstile Site/Secret |
| 日志脱敏 | 只记录 stage/category/exception/status | `failure diagnostics ... without identifiers` | 线上日志抽样 |

## 2. 本机新增测试

```text
tests/account.test.mjs
  ✔ a consumed reset challenge cannot be replayed concurrently
  ✔ password metadata failure can be retried without losing the password setup
```

当前账户测试 45 项通过；全量 160 项通过。

## 3. 部分写入恢复说明

`password-set` 的实际顺序：

1. 校验会话、challenge 和重置消费；
2. 需要时吊销其他会话；
3. 调用 Supabase 设置密码；
4. 更新 `app_metadata.food_passport_password_set`；
5. 重置流程再执行全局登出。

如果第 4 步失败：

- 响应为 503，不宣称成功；
- `/auth/v1/user` 的密码已经改变；
- `app_metadata` 仍为 `password_set`（或旧状态），用户可以再次提交 `password-set`，通过现有会话完成 metadata 补写；
- 不删除用户、不清理同步数据；
- 不自动把状态标记为完成。

如果第 5 步失败：

- 密码和 metadata 已写入，但其他会话可能尚未全部吊销；
- 响应为 503；
- 需要重新执行重置或由服务端重试全局登出；
- 在远程验收中必须记录该状态，不能当作成功。

## 4. 上线前必须实测

- 两台设备使用同一 recovery OTP 并发提交，只有一台成功；
- 两台设备使用同一 reset challenge 并发设置密码，只有一台成功；
- 旧 refresh token 在重置后无法换取新会话；
- 人为使 metadata 更新失败，确认重试可恢复；
- 人为使全局登出失败，确认 UI 不显示成功且可再次处理；
- 邀请名单移除后，Custom Access Token Hook 拒绝新 JWT；
- 密码登录、验证码登录、Turnstile 三条路径都复验同步和删除。

在这些远程项完成前，保持 `ACCOUNT_PASSWORD_ENABLED=false`。
