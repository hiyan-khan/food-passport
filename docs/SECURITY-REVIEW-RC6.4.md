# RC6.4 账户与密码认证安全复核

日期：2026-12-09（日本时间）  
范围：`server/account.mjs`、`server/restricted-pages.mjs`、`app/account/controller.mjs`、`app/account/sync.mjs`、`supabase/migrations/`、账户测试。密码上线前的并发/重放/部分写入验证见 [PASSWORD-PRELAUNCH-VERIFICATION.md](./PASSWORD-PRELAUNCH-VERIFICATION.md)。  
限制：本轮未连接远程 Supabase，未修改数据库、Auth、Turnstile 或生产部署。

## 1. 已在本机修复

| 问题 | 修复 | 测试 |
| --- | --- | --- |
| 昵称可包含双向文本控制符和不可见格式字符，可能造成显示欺骗 | `server/account.mjs` 新增 `validNickname`，拒绝 C0/DEL、阿拉伯字母标记、蒙古文元音分隔符、零宽空格、双向控制符和隔离符；保留普通姓名和常见 emoji 连接符 | `tests/account.test.mjs` 新增 7 个断言 |
| 超长邮箱先截断再校验，可能把超长输入变成另一个有效地址 | `allowedEmail` 改为超过 255 字符直接返回空值，不再截断 | 现有账户回归 |

这两项只影响下一次构建；本轮未重新部署生产。

## 2. 已确认的安全控制

- 账户端点要求同源 `Origin`；读取接口依赖 `SameSite=Strict` 的 `__Host-` Cookie。
- 会话 Cookie 使用 `Secure; HttpOnly; SameSite=Strict; Path=/`，没有 `Domain`。
- 密码最小长度 12、最大 256；密码由 Supabase Auth 校验，Pages 不保存明文或自建哈希。
- 修改已有密码要求当前密码；忘记密码使用 recovery 验证码并吊销其他会话。
- 删除账户要求当前会话、删除用途验证码和 HMAC challenge，不能复用普通登录验证码。
- 注册、登录、重置、密码设置、删除都有服务端限流；邮箱和 IP 只以服务端密钥 HMAC 后的值存储。
- 未受邀邮箱统一返回 202/通用错误；用户查询使用精确邮箱复核，避免相似地址误匹配。
- 服务端密钥只出现在 `server/`；已检查 `app/` 和 `dist/app/`，没有 `SERVICE_ROLE`、`RESEND_API_KEY`、`ACCOUNT_RATE_SECRET` 或 `TURNSTILE_SECRET`。
- 错误日志只记录阶段、类别、异常名和上游状态，不记录邮箱、IP、验证码、Cookie、Token 或密钥。
- 上游重定向被拒绝；JSON body 限制大小并要求 `application/json`。
- 账户快照经过字段白名单和数据库函数二次校验；照片和精确位置不进入账户同步。

## 3. 仍未关闭的问题

| 严重度 | 问题 | 影响 | 建议 |
| --- | --- | --- | --- |
| 高（密码启用前必须关闭） | 正式库尚未应用 Custom Access Token Hook 和 RPC 白名单 | 被移出邀请名单但仍有 Auth 用户/刷新令牌的人，理论上可绕过 Pages 直接访问 Supabase Auth 并获得自己的 JWT；RLS 仍阻止跨账户读取 | 按顺序应用 `20261209003000_invited_access_token.sql`、`20261209005000_account_rpc_allowlist.sql`，并启用 Hook；完成后复验移除邀请后的 JWT |
| 中 | 密码策略目前只保证 12 字符；Free 套餐不启用泄漏密码保护（Pro 功能） | 弱密码可能通过 | 保持 Free；启用 12+ 字符、登录限流和 Turnstile，并在密码界面提示使用密码管理器；不调用付费密码检查服务 |
| 中 | `findAuthUser` 只取 `per_page=50` 的子串匹配结果 | 极端情况下合法用户可能被误判为不存在，验证码不发送 | 改为分页查询直到找到精确邮箱，或使用按邮箱精确查询的管理接口 |
| 低 | `verify_email` 限流桶可被知道受邀邮箱的人耗尽 | 可能造成该邮箱 10 分钟内无法验证 | 区分 IP 与邮箱预算，增加监控；保留人工解锁流程 |
| 低 | 限流 HMAC 和 challenge HMAC 共用 `ACCOUNT_RATE_SECRET` | 密钥用途未分离 | 后续派生 `rate` 与 `challenge` 子密钥，迁移时保持兼容 |
| 低 | 站点仍使用共享 Basic Auth 密码 | 无法按人审计，泄露影响所有受限用户 | 正式开放前改用 Cloudflare Access 或独立身份层；Alpha 阶段保留 |
| 低 | 密码登录未在调用 Supabase 前检查邀请名单 | 非受邀有效密码会先获得 Supabase 会话，再由 Pages 丢弃 | 在调用前增加 `config.users.has(email)`，减少无效上游请求；Hook 仍是最终边界 |

## 4. 远程启用密码/Turnstile 的前置条件

1. 完成数据库备份和隔离恢复验收。
2. 应用 UID、RPC 白名单、Custom Access Token Hook。
3. 配置 Send Email Hook，确认直发 OTP 被拒绝。
4. 启用 Supabase CAPTCHA（Turnstile）和密码策略/限流。
5. 设置 Pages `ACCOUNT_PASSWORD_ENABLED` 和 Turnstile 变量。
6. 用受邀账户完成注册、密码登录、重置、刷新、退出、删除；用未受邀邮箱验证拒绝路径。
7. 每个阶段后复验现有验证码登录和同步。

## 5. 复核命令

```text
node --test tests/account.test.mjs
node --test
node --test tests/security-*.test.mjs
node scripts/backup-restore-drill.mjs
```

本轮未执行任何远程写入。
