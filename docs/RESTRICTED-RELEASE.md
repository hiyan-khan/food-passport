# Food Passport 受限发布与账户验收

## 站点访问

- 正式 Pages 项目为 `food-passport`，部署别名为 `food-passport-dyk.pages.dev`。正式验收地址为 `https://foodpassport.net/`。部署包以 `pnpm run build:restricted` 制作，必须包含根目录的 `_worker.js`。开发项目 `food-passport-preview` 单独维护。
- 浏览器中的 Cloudflare 项目 **Settings → Variables and Secrets → Production** 中添加类型为 **Secret** 的 `RESTRICTED_SITE_PASSWORD`。值由负责人在密码管理器生成，使用 32–128 个字母、数字、短横线或下划线。验收浏览器输入用户名 `foodpassport` 和该密码。仅通过负责人选择的安全渠道将密码告知验收者。
- 未配置密码时拒绝所有页面、静态资源和 API。设置后，匿名访问必须返回 401。验收前分别检查根域名、Pages 别名、部署别名、Service Worker 和账户 API 的匿名响应。已认证静态页面仍携带 `X-Robots-Tag: noindex, nofollow, noarchive`。
- 正式项目 **Settings → Runtime → Fail open/closed** 应为 **Fail closed**。这样免费 Functions 额度用尽时仍拒绝访问。受限包覆盖所有路由。
- `www.foodpassport.net` 的区域规则以 301 跳向主域名，保留原始路径与查询参数。绑定和修改记录限于网站主机名。

## 隔离的 Supabase 账户项目

1. 唯一目标账户项目 Reference ID 是 `ntlovpzuiurbhfnxgbql`（`food-passport-auth`，Tokyo）。严禁连接旧 `food-passport-dev`。负责人已在该项目完成账户迁移与结构核验。
2. 负责人已在目标项目应用 [账户迁移](../supabase/migrations/20261208002000_account_pilot.sql)，并核验 2 张账户表启用 RLS、4 个账户函数。上线发送前还需手动应用 [拒绝直接 Auth 发信迁移](../supabase/migrations/20261209001000_deny_direct_auth_email.sql) 和 [受邀用户创建迁移](../supabase/migrations/20261209002000_invited_auth_users.sql)。先将两个受邀邮箱写入 `fp_account.invited_emails`，再分别启用 Postgres Send Email 与 Before User Created Hook。用两个受邀账户验收 RLS、会话和同步隔离。
3. 在 Resend **API Keys → Create API Key** 新建仅有 **Sending access**、且仅限 `foodpassport.net` 的密钥。在目标 Supabase 项目 **Authentication → Email / SMTP Settings** 启用 Custom SMTP。填写发件名 `Food Passport`、邮箱 `noreply@foodpassport.net`、主机 `smtp.resend.com`、端口 `465`、用户名 `resend`。密码栏直接填 Resend API Key。
4. 按 [Alpha 0.1 验证码邮件本地化规范](./AUTH-EMAIL-LOCALIZATION.md) 配置单语言邮件。Custom SMTP 的 Subject 和 Body 均支持条件模板，但无法保证未登录已有用户的本次网站语言，也不能防止直接调用 Auth 绕过 Pages 受邀名单。上线发送路径使用 Supabase 生成 OTP、Pages 按本次语言经 Resend 发信，配合拒绝直接 Auth 邮件的 Send Email Hook。将 Email OTP expiry 设为 600 秒、OTP length 设为 6、最短重新发送间隔设为 60 秒。Supabase 邮件发送限额设为 20 封/小时；此限额不覆盖 Pages 直接调用 Resend，因此 Pages 另设全局每小时 20 次、每日 90 次、每邮箱每分钟 1 次和每 IP 每 10 分钟 12 次发码预算。
5. 将 **Authentication → URL Configuration → Site URL** 设为 `https://foodpassport.net`。Cloudflare 配置见下表。代码将 `SUPABASE_URL` 限定为 `https://ntlovpzuiurbhfnxgbql.supabase.co`。

| Cloudflare Pages → Settings → Variables and Secrets | 类型 | 值与用途 |
| --- | --- | --- |
| `RESTRICTED_SITE_PASSWORD` | Secret | 既有访问保护密码，32–128 字符；内部验收期间保留 |
| `SUPABASE_URL` | Variable | `https://ntlovpzuiurbhfnxgbql.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | Variable | **仅目标项目**的 publishable/anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | **仅目标项目**的 service role/secret key；不得出现在客户端 |
| `ACCOUNT_RATE_SECRET` | Secret | 独立随机值，至少 32 字符；限流哈希及删除挑战签名使用 |
| `ACCOUNT_PILOT_EMAILS` | Secret | 逗号分隔的受邀邮箱；必须与数据库 `fp_account.invited_emails` 一致 |
| `RESEND_API_KEY` | Secret | `foodpassport.net` Sending access API Key；供 Pages 直连 Resend API |
| `ACCOUNT_EMAIL_DELIVERY` | Variable | `resend-api` |
| `ACCOUNT_AUTH_MAIL_HOOK_READY` | Variable | 完成两个 Hook 和直连 Auth 拦截验收后才设 `true` |
| `ACCOUNT_ENABLED` | Variable | 内部账户验收时可设 `true`；正式网站访问保护仍保持开启 |

这些值填在正式 Pages 项目的 **Production** 环境；若另测 Preview，使用目标项目对应的独立 Preview 值，不继承生产密钥。变量变化需重新部署受限构建才能生效。`ACCOUNT_ENABLED` 只启用受邀账户 API 和界面；网站是否对外开放由 `RESTRICTED_SITE_PASSWORD` 与受限 Worker 单独控制。内部验收顺序是：保持访问保护 → 完成两个安全 Hook 与直连测试 → `ACCOUNT_AUTH_MAIL_HOOK_READY=true` → `ACCOUNT_ENABLED=true` → 受邀账户真实邮件验收。对外开放须另经负责人批准，才可解除访问保护。

账户端点要求同源请求。会话 Cookie 使用 Secure、HttpOnly 和 SameSite。同步包含护照、印章、收藏、打卡和备注，照片保留在设备端。游客原档保留在独立本机命名空间。合并冲突时可继续使用账户，或分别导出两份档案。删除页面要求用新验证码确认，删除本人 Auth 用户及关联云端档案。保留策略和隐私请求由负责人通过 `privacy@foodpassport.net` 处理。

## iPhone 实机

1. Safari 打开 `https://foodpassport.net/`，输入验收凭据。确认可探索、检索目录、打开最新的护照与盖章页，并检查「我的」中的 JSON 导出和导入。
2. 在线等待 Service Worker 安装完成，Safari 分享菜单选择「添加到主屏幕」。从图标在线打开一次，建立游客护照或收藏。完全退出后开飞行模式，从图标重新打开，检查目录、护照内页、印章和收藏。验收应分别记录 Safari 与主屏幕 App 的结果。
3. 恢复网络，用受邀邮箱请求真实验证码。验证到信的发件人、一次性使用、过期、频率限制、昵称、会话恢复、退出，再用第二个浏览器核对同步与账户隔离。只在明确标记为可删除的测试账户上验收账号删除。

## 更新与回滚

部署记录、代码提交号和 ZIP 的 SHA-256 一起保存。Alpha 0.1 的 RC1/RC2/RC3/RC4 包、部署 ID 与回滚顺序见 [构建包与回滚记录](./ALPHA01-RELEASE-ROLLBACK.md)。正式发布由 [Cloudflare CLI 部署流程](./CLOUDFLARE-DEPLOYMENT.md) 执行；Wrangler 不支持直接上传 ZIP，必须解压到独立临时目录、校验文件清单后使用 `--no-bundle` 部署。Service Worker 绑定每次构建产物，等已打开页面关闭后再激活更新。更新验收需要先打开旧构建，再发布新构建、关闭旧页并重开，确认目录和护照仍可用。用 Pages Deployments 回滚到已验证的受限构建，或回到仅含访问控制的空部署。回滚不执行逆向数据库迁移，不改官方收件 DNS。

发布前必须通过 Node.js 回归、workerd 运行时测试和实际构建产物冒烟；仅通过 Node.js 模拟不能作为上线依据。
