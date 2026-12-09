# Alpha 0.1 账户上线验收记录

日期：2026-12-09（日本时间）。状态：**RC2 受限候选版已手动部署；只读安全审计通过；真实验证码仍返回 503，已定位到 Resend 发件域名归属问题；真实账户流程与最终对外开放尚未验收**。审计记录见 [Alpha 0.1 只读安全审计与登录方式检查](./ALPHA01-SECURITY-AUDIT.md)；故障与修复见 [验证码 503 根因与修复候选](./ALPHA01-OTP-REDIRECT-FIX.md)；构建包与回滚见 [构建包与回滚记录](./ALPHA01-RELEASE-ROLLBACK.md)。

> 2026-12-09 补充：RC1 的 Workers `redirect` 故障已由 RC2 修复；RC2 线上请求到达 Supabase 并成功生成链接，但 Resend 因 `foodpassport.net` 未在当前 API Key 所属团队验证而返回 403。当前 Production 部署 ID 为 `232a6dcd-fc15-4abc-8b76-456a79c97a73`。不得直接认领域名，以免撤销原 Resend 团队的访问。

## 版本与部署

- 独立源分支：`release/alpha01-account-email-security`；候选构建源提交：`2990316`。未合并 `main`。
- Cloudflare Pages 项目：`food-passport`，Production 部署 ID `61662bb2-b372-4629-bd90-69f245576ab3`。
- 受限验收地址：`https://foodpassport.net/`；固定版本地址：`https://61662bb2.food-passport-dyk.pages.dev/`。手机 Safari 可使用任一地址，建议主域名；仍需负责人单独提供现有 Basic Auth 凭据。
- 构建 ZIP：`food-passport-alpha01-rc1-2990316.zip`，SHA-256 `E15A0384F57AA9F1FC463133AD5A2AAC98ABE1757748000EE67DAD5530FA7E73`。Cloudflare 显示 115/115 个文件上传成功、113 个静态文件及 `_worker.js`、`_headers` 特殊文件。
- 匿名 GET 主域名、Pages 别名、固定版本地址、`/app/boot.mjs`、`/api/account/status` 均返回 401，包含 Basic challenge 与 `noindex, nofollow, noarchive`。Production Runtime 为 fail closed；访问保护未解除。
- 部署时 `ACCOUNT_AUTH_MAIL_HOOK_READY=false`、`ACCOUNT_ENABLED=false`，因此当前候选版仍不提供账户接口。两个开关由负责人在只读权限审计通过后手动设置，随后须重新部署同一受限包使 Production 配置生效。

## 已核验

- 唯一 Supabase 目标为 `ntlovpzuiurbhfnxgbql`；未访问旧 `food-passport-dev`。
- Dashboard 显示 `fp_account` 三张表：`profiles`、`attempts`、`invited_emails`；白名单有 2 条记录，三张表均启用 RLS，内部 schema 不通过 Data API 暴露。`public` 中有原账户四个函数和两个安全 Hook 函数；发信 Hook 显示 Invoker，受邀创建 Hook 显示 Definer。
- Dashboard 显示两个 Postgres Auth Hook 已启用；Email 和 magic link/OTP 已启用、Confirm Email 已启用；匿名、电话、SAML、Web3、第三方 OAuth 均禁用。OTP 为 6 位、600 秒，邮件限额 20/小时、同一用户最短间隔 60 秒。
- 用目标项目公开 publishable key 进行实际直连测试：非受邀 `/signup` 为 403，非受邀 `/otp` 为 403，均返回受邀创建 Hook 拒绝信息；受邀测试邮箱的直连 `/otp` 为 403，返回拒绝发信 Hook 信息。未发送真实验证码邮件。
- Cloudflare Production 配置包含规定的 10 个变量/密钥；敏感值未查看。目标 `SUPABASE_URL` 和公开 key 与目标项目匹配，访问保护 Secret 保留，Runtime fail closed。
- Cloudflare Email Routing 中 `privacy@foodpassport.net` 与 `feedback@foodpassport.net` 均处于活跃状态。
- 本地 `node --test` 99 项通过、数据校验通过；受限 Worker 构建成功。Pages→Resend 路径增加独立全局 20 次/小时预算，因为 Supabase 的邮件限额不覆盖直接调用 Resend API。

## 待负责人和实机验收

1. 仅在目标项目运行 `docs/ALPHA01-READONLY-AUDIT.sql`，核对两个 Hook 的 EXECUTE 权限、三张表权限、精确 Auth 用户数、非受邀既有用户数、密码身份和有效 refresh token。Auth 用户列表显示无行，但页脚曾显示「估计 10 用户」，需以只读 SQL 消除矛盾。**不要重复安装迁移。**
2. 确认数据库白名单与 Cloudflare `ACCOUNT_PILOT_EMAILS` 恰好一致。Cloudflare Secret 值被加密，无法通过只读界面核对。
3. 权限及用户审计通过后，负责人将 `ACCOUNT_AUTH_MAIL_HOOK_READY=true`、`ACCOUNT_ENABLED=true`，保留 `RESTRICTED_SITE_PASSWORD`，重新部署此受限候选包。先检查匿名仍为 401，登录后 `/api/account/status` 应为 `available:true`。
4. 两个受邀邮箱分别测试注册和已有用户登录，简中、日、英网站语言对应单语言主题/正文/安全提示；切换语言后再次登录、并发请求分别到信、英语回退。核实发件人、真实六位 OTP、600 秒过期、60 秒重发和限流。
5. 两浏览器验收昵称、护照/收藏/备注云同步、账户隔离、退出与会话恢复。只对明确可删除的测试账户验收删除码与当前账户/用途/近期验证绑定；普通登录码不得删除。检查删除后 Auth 用户及云端资料。
6. iPhone Safari 和主屏幕 App 分别验收访问保护、注册、验证码、离线游客功能、恢复网络后的同步。负责人审核三语隐私与使用条款草案、运营主体及保留期限后，才可进入正式开放决策。

## 回滚

如候选部署异常，先保持 Basic Auth，立即将 `ACCOUNT_ENABLED=false` 并重新部署受限包；在 Cloudflare Pages Deployments 将 Production 回滚到先前受限部署 `629e254e-8e52-4d49-aa2c-3362be351d35`。切勿单独关闭 Send Email Hook：关闭后 Supabase Custom SMTP 会恢复，直连 Auth 可能发信。需要关闭任一 Hook 时，先关闭账户接口并确认匿名保护仍为 401。不要执行逆向数据库迁移，也不要解除网站访问保护。最终开放须负责人另行确认。
