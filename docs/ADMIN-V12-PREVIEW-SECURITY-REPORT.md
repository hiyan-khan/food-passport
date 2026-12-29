# V1.2 预览安全核查及验收报告

## 结论

**暂未部署 V1.2 预览。** 已构建隔离候选并完成本地安全测试。当前 Cloudflare 配置存在下列待确认项，尚不满足上线门槛。

- Preview 的 ADMIN_ENABLED 为 false。管理相关变量均存在，三个管理密钥均为 secret_text。密钥内容、长度、相互独立性无法通过 Pages 配置读取验证。
- ACCESS_ISSUER 与未登录跳转团队域名一致。多个预览路径的跳转 kid 与配置的 ACCESS_AUD 不一致。需在 Access 应用详情核对实际 Application Audience。跳转参数仅供排查，不能作为身份凭据。
- 当前 API 凭据列出的 Access 应用数为 0，组织查询返回 403。无法独立验证管理员 Gmail 策略、应用归属及会话期限。
- Pages Preview 变量供同项目各预览部署使用。当前分支构建规则为 all，其他分支代码和构建也可能读取 Preview Secret。候选代码已限定指定域名，但无法隔离其他分支的环境变量。
- ADMIN_STORE_KEY 的新格式请求实现已通过模拟测试。Pages API 不返回 Secret 内容，故尚未验证实际 sb_secret_ 密钥能访问隔离管理表。

正式站只读核查为 RC6.26，build 51c8e9ba56d68d28f851。没有部署正式站、修改账户开关、发送邮件、修改业务数据或执行目录发布回滚。

## 已验证

- Preview 管理变量存在。ADMIN_STORE_ENABLED 为 true，邀请写入、邮件、撤销开关均为 false。
- 现有 ACCOUNT_ENABLED、ACCOUNT_NATIVE_ENABLED、ACCOUNT_GOOGLE_ENABLED 均未启用。候选预览构建禁用账户客户端及 /api/account 路由。
- 预览别名、项目域名及两个已有预览地址的 /admin、/admin/、/admin/api/bootstrap、/admin/api/login 均返回 302，跳转至配置的团队域名。检查了额外未知管理 API。详见 [跳转检查](ADMIN-V12-ACCESS-REDIRECT-CHECK.json)。
- 使用开发库 publishable key 只读访问 culi_console_state 返回 401，未暴露记录。没有使用真实 ADMIN_STORE_KEY 读取数据。
- Node 安全测试 14 项通过，涵盖模拟签名 JWT、白名单、过期、跨域及 CSRF、五次密码失败锁定、会话 Cookie、注销、审计、写入关闭和 sb_secret_ 请求头。
- 预览候选构建成功，build 8a64ab299139fe6a3224。构建中账户客户端关闭，后台限定在指定分支别名。此 build 尚未上传。
- [项目配置摘要](ADMIN-V12-PREVIEW-CLOUDFLARE-AUDIT.json)、[配置探测](ADMIN-V12-PREVIEW-PROBES.json)、[分支与权限检查](ADMIN-V12-PREVIEW-SCOPE.json)。

## 待负责人配置

1. 打开 Cloudflare Zero Trust → Access → Applications。核对应用覆盖 development-admin-console-v1.food-passport-preview.pages.dev 的 /admin 和 /admin/*。核对应用详情中的 Application Audience，填入 food-passport-preview → Settings → Variables and Secrets → Preview 的 ACCESS_AUD。ACCESS_ISSUER 填该应用所属团队的 HTTPS 域名。应用策略仅允许指定个人 Gmail，检查不存在 Bypass 或 Everyone 放行策略。不要在聊天中提供密钥。
2. 在 Pages 项目 Settings → Builds & deployments → Branch control 核对分支规则。当前为 All non-production branches。若该项目可专用于此次验收，选择 Custom branches，仅包含 development/admin-console-v1，排除其他分支，并限制可执行直接上传的人员。此操作会停止其他分支自动预览，请先与账户联调负责人协调。
3. 若其他团队仍需共用项目，优先将管理 Secret 从共享 Preview 移除，另建独立的受控 Pages 项目并仅授权本分支。分支构建规则无法限制具有直接上传权限的人，也无法保护已获得 Secret 的旧部署。核查已有部署访问权限，必要时为管理后台生成独立的新 Supabase Secret 并撤销旧的专用密钥。共享密钥需先核对依赖。
4. 在受控 Preview 中确认 ADMIN_PASSWORD、ADMIN_SECRET、ADMIN_STORE_KEY 均为 Secret。密码至少 12 字符，签名密钥至少 32 字符且独立。ADMIN_STORE_KEY 使用 food-passport-dev 的专用服务端 Secret。SUPABASE_URL 应指向开发项目。ADMIN_EMAILS 仅填指定 Gmail。保持 ADMIN_INVITE_WRITES_ENABLED、ADMIN_MAIL_ENABLED、INVITE_REVOKE_ENABLED 和全部账户开关关闭。
5. 核对上述配置与分支隔离后，将 ADMIN_ENABLED、ADMIN_STORE_ENABLED 设为 true。由执行者部署隔离候选，随后通过本人 Gmail 登录，验证真实 JWT、密码、管理表读取、会话和审计。用未授权账户验证拒绝访问，检查 API 和 PWA 缓存。测试未通过时关闭 ADMIN_ENABLED。

## 后续部署

仅使用 food-passport-preview 的非生产分支 development/admin-console-v1。构建设置 FOOD_PASSPORT_ADMIN_PREVIEW=1，确保 accountPilot=false。该构建只接受固定分支别名，随机部署地址不能直接访问后台。其他域名默认拒绝。实际验收链接须在部署后以部署记录为准。

参考 [Cloudflare Preview 配置](https://developers.cloudflare.com/pages/configuration/preview-deployments/)、[分支控制](https://developers.cloudflare.com/pages/configuration/branch-build-controls/)、[环境变量](https://developers.cloudflare.com/pages/configuration/build-configuration/) 和 [Supabase API 密钥](https://supabase.com/docs/guides/getting-started/api-keys)。
