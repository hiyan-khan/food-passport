# Food Passport 受限发布与账户验收

## 站点访问

- 正式 Pages 项目为 `food-passport`，部署别名为 `food-passport-dyk.pages.dev`。正式验收地址为 `https://foodpassport.net/`。部署包以 `pnpm run build:restricted` 制作，必须包含根目录的 `_worker.js`。开发项目 `food-passport-preview` 单独维护。
- 浏览器中的 Cloudflare 项目 **Settings → Variables and Secrets → Production** 中添加类型为 **Secret** 的 `RESTRICTED_SITE_PASSWORD`。值由负责人在密码管理器生成，使用 32–128 个字母、数字、短横线或下划线。验收浏览器输入用户名 `foodpassport` 和该密码。仅通过负责人选择的安全渠道将密码告知验收者。
- 未配置密码时拒绝所有页面、静态资源和 API。设置后，匿名访问必须返回 401。验收前分别检查根域名、Pages 别名、部署别名、Service Worker 和账户 API 的匿名响应。已认证静态页面仍携带 `X-Robots-Tag: noindex, nofollow, noarchive`。
- 正式项目 **Settings → Runtime → Fail open/closed** 应为 **Fail closed**。这样免费 Functions 额度用尽时仍拒绝访问。受限包覆盖所有路由。
- `www.foodpassport.net` 的区域规则以 301 跳向主域名，保留原始路径与查询参数。绑定和修改记录限于网站主机名。

## 隔离的 Supabase 账户项目

1. 在 Supabase 的 Food Passport 组织创建一个仍在 Free 额度内的账户项目，例如 `food-passport-accounts`，选 Tokyo（若该区域可用），由负责人在 Supabase 页面设置数据库密码。将项目 Reference ID 发给部署人员。目录开发库 `food-passport-dev` 继续用于开发。
2. 确认该项目为预期环境并且 `fp_account` 尚未安装后，通过项目的 SQL Editor 或已授权的迁移连接应用 [20261208002000_account_pilot.sql](../supabase/migrations/20261208002000_account_pilot.sql)。用两个受邀账户验收 RLS、会话和同步隔离。
3. 在 Resend **API Keys → Create API Key** 新建仅有 **Sending access**、且仅限 `foodpassport.net` 的密钥。在目标 Supabase 项目 **Authentication → Email / SMTP Settings** 启用 Custom SMTP。填写发件名 `Food Passport`、邮箱 `noreply@foodpassport.net`、主机 `smtp.resend.com`、端口 `465`、用户名 `resend`。密码栏直接填 Resend API Key。
4. 在 Supabase **Authentication → Emails** 的 **Confirm signup** 与 **Magic link** 使用 [Food Passport 三语验证码模板](./auth-otp-email.html)。主题使用 `Food Passport | 驗證碼・確認コード・Verification code`。将 Email OTP expiry 设为 600 秒、OTP length 设为 6、最短重新发送间隔设为 60 秒。将邮件发送项目限额设为 20 封/小时。Pages 试点另有每邮箱和 IP 的限流及全局每日请求上限。
5. 将 **Authentication → URL Configuration → Site URL** 设为 `https://foodpassport.net`。通过专用项目的连接信息取 API URL 和 publishable key，为账户边缘函数提供同项目的 secret key。Cloudflare 正式项目需要 `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、至少 32 字符的独立随机 `ACCOUNT_RATE_SECRET`、逗号分隔的受邀邮箱列表 `ACCOUNT_PILOT_EMAILS`。私密值全部填入 Cloudflare 的 Secret。确认防滥用和真实发送设置后设 `ACCOUNT_ENABLED=true`。

账户端点要求同源请求。会话 Cookie 使用 Secure、HttpOnly 和 SameSite。同步包含护照、印章、收藏、打卡和备注，照片保留在设备端。游客原档保留在独立本机命名空间。合并冲突时可继续使用账户，或分别导出两份档案。删除页面要求用新验证码确认，删除本人 Auth 用户及关联云端档案。保留策略和隐私请求由负责人通过 `privacy@foodpassport.net` 处理。

## iPhone 实机

1. Safari 打开 `https://foodpassport.net/`，输入验收凭据。确认可探索、检索目录、打开最新的护照与盖章页，并检查「我的」中的 JSON 导出和导入。
2. 在线等待 Service Worker 安装完成，Safari 分享菜单选择「添加到主屏幕」。从图标在线打开一次，建立游客护照或收藏。完全退出后开飞行模式，从图标重新打开，检查目录、护照内页、印章和收藏。验收应分别记录 Safari 与主屏幕 App 的结果。
3. 恢复网络，用受邀邮箱请求真实验证码。验证到信的发件人、一次性使用、过期、频率限制、昵称、会话恢复、退出，再用第二个浏览器核对同步与账户隔离。只在明确标记为可删除的测试账户上验收账号删除。

## 更新与回滚

部署记录、代码提交号和 ZIP 的 SHA-256 一起保存。Service Worker 绑定每次构建产物，等已打开页面关闭后再激活更新。更新验收需要先打开旧构建，再发布新构建、关闭旧页并重开，确认目录和护照仍可用。用 Pages Deployments 回滚到已验证的受限构建，或回到仅含访问控制的空部署。回滚不执行逆向数据库迁移，不改官方收件 DNS。
