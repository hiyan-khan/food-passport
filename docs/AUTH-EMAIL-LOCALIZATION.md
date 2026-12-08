# Alpha 0.1 验证码邮件本地化规范

## 文案与语言

一封邮件只显示一种语言。支持 `zh-CN`、`ja-JP`、`en-US`；任何不支持、缺失或异常值回退 `en-US`。选择顺序为本次请求的网站语言、已保存账户邮件语言偏好、英语。主题、正文、有效期与安全提示都遵循同一选择。站点语言与邮件语言偏好分别保存，避免旧设备档案覆盖邮件偏好。`user_metadata` 只供文案选择，绝不用于授权。

每种语言独立维护 [简体中文](email-locales/zh-CN.json)、[日语](email-locales/ja-JP.json)、[英语](email-locales/en-US.json) 的 `signup`、`login`、`delete`、`generic` 主题与说明，以及有效期和安全提示。扩展到 12 种语言时，只增加语言文件、审核记录与白名单映射，发送逻辑保持一份。OTP 必须来自 Supabase Auth，服务端插入前对内容做 HTML 转义；不得在客户端生成或记录 OTP，也不得放入 URL 或日志。

## 先评估现有 SMTP

Supabase Auth 的 Go 模板实现会分别渲染 Subject 和 Body；可通过 `.Data.email_locale` 选择单语言。[Subject](auth-otp-subject.txt) 与 [Body](auth-otp-email.html) 可复制到 **Confirm sign up** 和 **Magic link**，未知语言回退英语。已通过源码确认渲染机制，**尚未通过目标项目的真实邮件验收**。

现已接入：网站的注册/登录请求携带语言；新账户的 `/otp` 请求传 `data.email_locale`；验证成功后及已登录时切换语言，通过本人 JWT 更新 Auth `user_metadata.email_locale`；删除验证码在发送前更新该偏好。不支持的语言回退英语。已有用户未登录时，OTP 请求的 `data` 不会更新其元数据，因此跨设备登录邮件无法确保本次网站语言优先。同一账户并发更新元数据也可能选错语言。删除账户复用 Magic link / OTP 类型，通用 SMTP 模板无法辨识删除用途。

Pages 的受邀名单只保护 Pages 代理；Supabase Auth 的直接 `/auth/v1/otp` 调用不会读取它。Publishable key 不是秘密，不能作为防绕过依据。因此现有 SMTP 方案不能作为 Alpha 0.1 账户开放的最终安全边界。

## 上线发送路径与直接调用防护

Pages 账户接口现已实现替代路径：受邀名单与限流通过后，用服务端密钥调用 Supabase Auth `admin/generate_link`，取得由 Supabase 生成的 `email_otp`，按该次请求语言和用途从独立语言文件生成主题、HTML 与纯文本，再调用现有 Resend 账户发送。`generate_link` 本身不发送邮件；注册、已有用户登录和删除验证码均使用本次请求语言，不依赖可能发生竞态的用户元数据。`ACCOUNT_EMAIL_DELIVERY=resend-api`、`ACCOUNT_AUTH_MAIL_HOOK_READY=true` 与服务端 `RESEND_API_KEY` 缺一不可，账户接口因此默认关闭。

新增 [拒绝直接 Auth 邮件的迁移](../supabase/migrations/20261209001000_deny_direct_auth_email.sql)。负责人批准并应用后，在目标项目 **Authentication → Auth Hooks → Send Email** 选择 Postgres 函数 `public.fp_account_deny_direct_auth_email`。Hook 拒绝所有直接由 Supabase Auth 发出的邮件，包括绕过 Pages 的 `/auth/v1/otp`；Pages 使用 `admin/generate_link` 生成 OTP 后自行发信，不调用 Hook。此 Hook 也会阻止未通过 Pages 的其他 Auth 邮件类型，启用前须确认 Alpha 0.1 没有依赖这些邮件的流程。不要把只存于服务端的管理员密钥或 Resend key 放进客户端。

邮件 Hook 并不是创建用户的安全边界。还须应用 [受邀用户创建迁移](../supabase/migrations/20261209002000_invited_auth_users.sql)，先手动填入与 Cloudflare `ACCOUNT_PILOT_EMAILS` 完全一致的邮箱，再在 **Authentication → Auth Hooks → Before User Created** 选择 `public.fp_account_allow_invited_user`。它读取 Auth 提供的 `user.email`，不信任浏览器传来的 metadata；不存在于白名单的邮箱创建用户时返回 403。两个 Hook 都是 Free 计划支持的 Postgres Hook。

两个 Hook 目前只在仓库中准备，**未应用到远程项目、未启用、未实测直接调用拦截**。上线前须以明确可删除的测试账户验证直接 `/auth/v1/otp` 不发信、非受邀 `/auth/v1/signup` 不创建用户、Pages 路径按语言成功发信、无双发，以及限制与过期仍生效。还须核对项目中既有 Auth 用户；Before User Created 不会追溯拦截已存在用户。未经负责人批准，不执行远程 SQL 或开启正式账户流量。

## 保留的安全与上线条件

继续使用真实 6 位 OTP、600 秒有效期、一次性核销、至少 60 秒重发间隔、每邮箱/IP 限流、受邀名单和每日额度。`admin/generate_link` 不发送邮件，因此原 SMTP 发送频率限制不再是此路径的保护；Pages 的数据库限流函数负责发送冷却和每日额度，必须在真实验收中验证。删除账户必须重新发送验证码，且只删除验证后的本人账户。真实发送、过期、重放、限流及异常响应未验收前，不开启正式账户流量。未经负责人批准，不执行数据库迁移或写入，也不解除正式网站访问保护。

## 负责人在目标 Supabase 后台的步骤

1. 仅进入 `food-passport-auth`，核对项目 Reference ID `ntlovpzuiurbhfnxgbql` 和东京区域。不要操作旧目录开发库。
2. **Authentication → Sign In / Providers → Email**：确认邮件确认开启。若需单独验收 SMTP 条件模板，**Authentication → Emails → Confirm sign up** 和 **Magic link** 分别粘贴 [Subject](auth-otp-subject.txt) 与 [Body](auth-otp-email.html)，保留 `{{ .Token }}`，不使用 `{{ .ConfirmationURL }}`。已确认 GoTrue 可渲染主题和正文，仍须实测目标项目收到的邮件。
3. **Authentication → Emails / Rate Limits**：核对 OTP 长度 6、有效期 600 秒、重发间隔至少 60 秒及已批准的邮件小时限额。不要因语言测试放宽现有限流。
4. **Authentication → URL Configuration**：保持 Site URL `https://foodpassport.net`。**Authentication → SMTP Settings**：保留现有 Resend Custom SMTP，先用受邀测试邮箱验收真实邮件。不要在 Hook 未通过前关闭 SMTP。
5. 负责人批准并应用两个安全迁移后，填入数据库受邀邮箱，再分别启用 **Send Email** 和 **Before User Created** Hook。先用直连 Auth 的无副作用测试确认拦截，再把 Cloudflare `ACCOUNT_AUTH_MAIL_HOOK_READY` 设为 `true`。`ACCOUNT_ENABLED=true` 可在正式站访问保护仍开启时供内部验收；它不代表对外开放。真实邮件、删除及所有受限站点验收完成后，负责人再单独决定是否解除网站访问保护。

## 验收矩阵

使用明确可删除的受邀测试账户，在三种语言和未知语言英语兜底下分别检查：首次注册、已有用户登录、语言切换后再次登录、第二设备登录、账户删除新验证码。逐封记录主题、正文、安全提示、发件人、语言、OTP 位数、到达时间、10 分钟过期、一次性使用、冷却、限流、错误响应和无重复发送。删除测试仅针对明确标记可删除的账户。
