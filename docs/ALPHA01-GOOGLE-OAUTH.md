# Alpha 0.1 Google OAuth 实施与配置

日期：2026-12-09（日本时间）  
状态：**RC6.8 已受限部署；Google 开关已启用，密码与 Turnstile 仍关闭**。

## 1. 实现

- `POST /api/account/oauth-start` 生成 256-bit state 和 PKCE verifier/challenge（S256），
  将 `state.verifier` 放入 HttpOnly、Secure、SameSite=Lax、10 分钟有效的
  `__Host-fp-oauth` Cookie；`state` 放入 `redirect_to` 查询参数。
  Supabase 自己占用 OAuth `state`，因此不再向 `/auth/v1/authorize` 传 state。
- `GET /api/account/oauth-callback` 仅此精确路径绕过 Basic Auth；先校验 state 与
  PKCE Cookie，再用 `fp_account_take_limit` 的 `oauth_state` 原子消费 state。
- 用 `grant_type=pkce` 交换 `auth_code` + `code_verifier`；随后以新 token 调用
  `/auth/v1/user`，只接受 Supabase 返回的已验证邮箱、Google identity 和
  `email_confirmed_at`，不接受客户端传入的邮箱、UID 或昵称。
- 邀请名单在 Pages 和 Custom Access Token Hook 双重检查；失败时撤销会话并清除
  OAuth Cookie。成功和失败都清除临时 Cookie。
- 同邮箱由 Supabase Auth 自动关联到原 `auth.users.id`；不修改
  `user_metadata`、昵称、快照或 UID。若资料没有昵称，才用 Google name 初始化；
  已有昵称不覆盖。`fp_account_read` 负责首次创建 profile/UID。
- Google 身份在 session 中返回 `google: true`、`passwordRequired: false`；
  普通邮箱无密码账户在密码功能开启时由服务端强制设密，阻断 state/nickname 写入。
- 只申请 `openid email profile`，不接入 Apple、不接入付费服务。

## 2. 后台配置（需人工完成）

1. Google Cloud Console → APIs & Services → OAuth consent screen：
   外部/测试模式或发布；scopes 仅 `openid email profile`；添加测试用户。
2. Credentials → OAuth 2.0 Client ID（Web application）：
   Authorized redirect URI 填
   `https://ntlovpzuiurbhfnxgbql.supabase.co/auth/v1/callback`。
3. Supabase Dashboard → Authentication → Providers → Google：启用，填 Client ID/Secret。
4. Authentication → URL Configuration：
   - Site URL：`https://foodpassport.net`
   - Redirect URLs 加入
     `https://foodpassport.net/api/account/oauth-callback*`
     和预览域名
     `https://food-passport-dyk.pages.dev/api/account/oauth-callback*`
     （末尾 `*` 用于携带 state；不要放开任意路径）。
5. Cloudflare Pages 环境变量：`ACCOUNT_GOOGLE_ENABLED=true`。
   若启用密码：`ACCOUNT_PASSWORD_ENABLED=true`；Turnstile 变量保持现有配置。
   Google Client Secret 只放 Supabase，不放 Pages。
6. 确认 Before User Created、Custom Access Token、Send Email 三个 Hook 已启用；
   `fp_account.invited_emails` 与 Pages `ACCOUNT_PILOT_EMAILS` 同步。
7. 确认 UID 迁移 `20261209004000` 和账户 RPC 迁移已应用，否则新 Google 用户
   `uid` 为空。此项属数据库变更，需单独批准。

## 3. 验收

- start URL 含 PKCE S256、`openid email profile`、带 state 的 redirect_to；
  临时 Cookie 为 HttpOnly/Lax/10 分钟。
- 同一 callback 第二次提交被 `oauth_state` 拒绝；错误 state/verifier 失败。
- 新 Google 用户：免密、昵称取 Google name、获得 UID、可修改昵称。
- 已有同邮箱用户：沿用原 user id/UID/昵称/护照/收藏，不产生第二个 UID。
- 非 Google identity、非受邀邮箱、未确认邮箱、数据库不可用均失败且无会话。
- 普通邮箱无密码用户登录后被服务端强制设密；Google 用户不被强制。
- 回调路径外仍要求 Basic Auth；正式域名与预览域名分别验证。
- 中/日/英按钮和 390×844 移动端可点击；无控制台错误。
