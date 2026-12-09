# Alpha 0.1 账户上线验收记录

日期：2026-12-09（日本时间）。状态：**RC3 已通过 Wrangler CLI 部署为当前 Production `3741a025`；首个受邀账户真实发码、到信、登录及跨设备同步已通过，第二账户隔离、中/英文邮件、语言刷新与暂缓合并已通过；日语、账户删除、Gmail 垃圾箱与 iPhone 流程尚未完成；最终对外开放尚未批准**。审计记录见 [Alpha 0.1 只读安全审计与登录方式检查](./ALPHA01-SECURITY-AUDIT.md)；故障与修复见 [验证码 503 根因与修复候选](./ALPHA01-OTP-REDIRECT-FIX.md)；构建包与回滚见 [构建包与回滚记录](./ALPHA01-RELEASE-ROLLBACK.md)；开发现场见 [交接记录](./ALPHA01-HANDOVER-2026-12-09.md)。

> 2026-12-09 补充：旧部署 `232a6dcd-fc15-4abc-8b76-456a79c97a73` 的发信被 Resend 拒绝。负责人在原 `foodpassport.net` 团队创建限定域名的 Sending access Key，更新 Production Secret；原 RC2 ZIP 重新部署为 `9a4d8126-a1ea-404b-bfd0-de75f07f3900`。首个受邀账户已完成真实验证码登录。未变更 DNS、Auth Hook 或数据库配置。

> 项目管理：长期路线见 [产品路线图](./PRODUCT-ROADMAP.md)，任务与依赖见 [开发任务清单](./DEVELOPMENT-BACKLOG.md)，功能状态见 [功能状态](./FEATURE-STATUS.md)，阶段一交付见 [阶段一报告](./ALPHA01-STAGE1-REPORT.md)，阶段二见 [阶段二报告](./ALPHA01-STAGE2-REPORT.md)。

> 2026-12-09 部署：RC3（源码 `62cbe14`）已通过 `scripts/deploy-cloudflare.mjs` + Wrangler CLI 部署为 Production `3741a025-c3b8-43e0-a4df-860d4ca79ee8`；匿名主域名、固定地址、项目别名和 `/api/account/status` 均返回 401 + `noindex`。RC2 `9a4d8126` 保留为回滚基线。

> 2026-12-09 RC5：全站缓存/版本、Safari 回退、账户错误可见性、可选 Turnstile、UID/RPC 安全修订及 RC2/RC3 迁移兼容已完成本地验证；候选 `food-passport-alpha01-rc5-4ccc767.zip`，SHA-256 `001FCE781FC180B0EFF06D5338B7D36290E3524910FFA2E07878518C7F688F42`，未部署。详见 [RC5 报告](./ALPHA01-RC5-REPORT.md)。

## RC2 真实发码与首次登录（11:30 日本时间）

- 负责人确认受邀邮箱收到验证码并成功登录；Cloudflare 当前部署实时日志记录 11:30:50 的 `POST /api/account/otp`、11:31:09 的 `POST /api/account/verify`，均无 Worker 异常或 `account_failure`。
- 原 Resend 团队的新限定域名 Sending access Key 记录一次实际使用；其 API 日志 `/emails` 返回 200，邮件列表状态为 delivered。邮件主题显示英文登录码；邮件正文与其他两种语言仍待逐一验收。
- 目标 Supabase 项目 API Gateway 显示 11:31 后的 `/auth/v1/user`、`fp_account_read`、`fp_account_write`、`fp_account_nickname` 请求均返回 200。记录仅确认接口执行，不代替跨设备数据一致性或双账户隔离验收。
- 匿名访问主域名、Pages 别名及当前固定部署账户接口均返回 401、Basic challenge 和 `noindex`。网站访问保护仍保持开启。

## 跨设备同步

- 负责人确认同一受邀账户在另一设备或独立浏览器登录后，昵称及一项护照/收藏/备注数据已同步。此为真实设备/浏览器的用户验收结果；未记录账户内容。
- 负责人确认第二个受邀测试账户在独立浏览器登录后看不到首个账户的昵称及已同步数据，双账户隔离通过。退出与会话恢复仍需分别验收。

## 真实邮件语言与收件箱

- 简体中文登录码邮件在 Resend 显示 Delivered，主题为中文；负责人从测试 Gmail 的垃圾箱找到后，确认主题、正文及安全提示均为简体中文。此项语言验收通过，验证码及邮件正文未记录。
- Gmail 只读检查显示今天最新几封相关邮件位于垃圾箱，较早的相关邮件位于收件箱；该账户没有设置过滤器或屏蔽地址。邮件进入垃圾箱的动作来源尚未确定，不能把 Resend 的 Delivered 等同于用户在收件箱直接可见。未改动邮箱设置或邮件标签。
- 负责人确认先前英文登录码邮件的主题、正文及安全提示均为英文；英文通过。
- 日语界面一次“重新发送”实际发生在账户删除页，Resend 显示英文删除码邮件；已提醒负责人不要输入该删除码。随后从日语登录入口请求时页面显示“已发送”，但 Resend 未出现新邮件。服务端在限流/白名单拒绝时使用统一 `202` 应答，故这次页面提示不能视为发信成功。待限流窗口恢复后以一次新的登录邮件完成日语验收。

## 版本与部署

- 独立源分支：`release/alpha01-account-email-security`；RC2 运行时源提交：`9d9bf9a`；RC3 候选源码：`62cbe14`（见阶段一报告）。未合并 `main`。
- Cloudflare Pages 项目：`food-passport`，当前 Production 部署 ID `9a4d8126-a1ea-404b-bfd0-de75f07f3900`（2026-12-09 11:27 日本时间）。固定版本地址：`https://9a4d8126.food-passport-dyk.pages.dev/`。
- 受限验收地址：`https://foodpassport.net/`。匿名主域名、Pages 别名、固定部署和 `/api/account/status` 均返回 401，包含 Basic challenge 与 `noindex, nofollow, noarchive`；访问保护未解除。
- RC2 构建 ZIP：`food-passport-alpha01-rc2-otpfix.zip`，SHA-256 `FDD6A0B2E89BF87889AC0FE94BECDEC24FE0569F28322C39E6042D54053B0E13`。当前生产由该 ZIP 重新上传部署，未重新构建。
- Production 已启用 `ACCOUNT_AUTH_MAIL_HOOK_READY=true`、`ACCOUNT_ENABLED=true`；两个 Auth Hook 保持启用。未变更 DNS、数据库或访问保护。

## 已核验

- 唯一 Supabase 目标为 `ntlovpzuiurbhfnxgbql`；未访问旧 `food-passport-dev`。
- Dashboard 显示 `fp_account` 三张表：`profiles`、`attempts`、`invited_emails`；白名单有 2 条记录，三张表均启用 RLS，内部 schema 不通过 Data API 暴露。`public` 中有原账户四个函数和两个安全 Hook 函数；发信 Hook 显示 Invoker，受邀创建 Hook 显示 Definer。
- Dashboard 显示两个 Postgres Auth Hook 已启用；Email 和 magic link/OTP 已启用、Confirm Email 已启用；匿名、电话、SAML、Web3、第三方 OAuth 均禁用。OTP 为 6 位、600 秒，邮件限额 20/小时、同一用户最短间隔 60 秒。
- 用目标项目公开 publishable key 进行实际直连测试：非受邀 `/signup` 为 403，非受邀 `/otp` 为 403，均返回受邀创建 Hook 拒绝信息；受邀测试邮箱的直连 `/otp` 为 403，返回拒绝发信 Hook 信息。未发送真实验证码邮件。
- Cloudflare Production 配置包含规定的 10 个变量/密钥；敏感值未查看。目标 `SUPABASE_URL` 和公开 key 与目标项目匹配，访问保护 Secret 保留，Runtime fail closed。
- Cloudflare Email Routing 中 `privacy@foodpassport.net` 与 `feedback@foodpassport.net` 均处于活跃状态。
- 本地 `node --test` 101 项通过、`pnpm run test:workers` 4 项 workerd 运行时测试通过、数据校验和受限 Worker 构建通过；构建产物已在 workerd 中冒烟。Pages→Resend 路径保留独立全局 20 次/小时预算，因为 Supabase 的邮件限额不覆盖直接调用 Resend API。

## 待负责人和实机验收

1. 日语验证码：待限流窗口恢复后，从日语登录入口请求一次新的登录码，不要在删除页重发；确认 Resend 出现新邮件且主题、正文、安全提示均为日语。
2. Gmail 垃圾箱：最新几封相关邮件进入垃圾箱，账户未设置过滤器或屏蔽地址。继续观察并记录，未获批准不要修改邮箱设置、DNS 或邮件标签。
3. 退出登录与会话恢复：两个浏览器分别验收退出、刷新后会话恢复、第二设备会话和未同步修改的重试。
4. 账户删除：只对明确可删除的测试账户验收删除码用途/当前账户/近期验证绑定；普通登录码不得删除，错误、过期、重放均须失败；删除后 Auth 用户与云端资料消失，Cookie 清除。
5. iPhone Safari 与主屏幕 App：重点复验“暂缓合并游客档案”失败；同时验收访问保护、注册、验证码、离线游客功能、恢复网络后的同步。
6. 负责人审核三语隐私与使用条款草案、运营主体及保留期限后，才可进入正式开放决策。

## 回滚

如 RC2 异常，先保持 Basic Auth，将 `ACCOUNT_ENABLED=false` 并重新部署受限包；必要时在 Cloudflare Pages Deployments 回滚到当前已验证部署 `9a4d8126-a1ea-404b-bfd0-de75f07f3900`，或回到 RC1/初始受限部署。RC1/RC2 ZIP、SHA-256 与部署顺序见 [构建包与回滚记录](./ALPHA01-RELEASE-ROLLBACK.md)。切勿单独关闭 Send Email Hook：关闭后 Supabase Custom SMTP 会恢复，直连 Auth 可能发信。需要关闭任一 Hook 时，先关闭账户接口并确认匿名保护仍为 401。不要执行逆向数据库迁移，也不要解除网站访问保护。最终开放须负责人另行确认。
