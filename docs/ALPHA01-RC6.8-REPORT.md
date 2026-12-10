# Alpha 0.1 RC6.8 账户系统候选报告

日期：2026-12-09（日本时间）  
状态：**本地候选，已构建与测试，未部署**。线上仍为 RC6.6 构建 `79ccb4355d055c001b1e`。

## 1. 新增 Google OAuth

- `POST /api/account/oauth-start`：256-bit state + PKCE S256；state 放在
  `redirect_to` 的查询参数中（Supabase 自己占用 OAuth state）；HttpOnly、
  Secure、SameSite=Lax、10 分钟 `__Host-fp-oauth` Cookie 保存 state+verifier。
- `GET /api/account/oauth-callback`：仅此精确路径绕过 Basic Auth；验证 state
  与 PKCE Cookie，使用 `oauth_state` 原子单次消费，再以 `grant_type=pkce`
  交换 `auth_code` + `code_verifier`。
- 只信任 Supabase `/auth/v1/user` 返回的已验证邮箱、Google identity 和
  `email_confirmed_at`；邀请名单不通过则撤销会话。
- 同邮箱由 Supabase 自动关联原 `auth.users.id`；不修改既有昵称、快照或 UID。
  无昵称时才用 Google name 初始化；`fp_account_read` 创建 UID。
- Google 用户免密；普通邮箱无密码用户在密码功能开启时由服务端返回
  `passwordRequired`，阻断 state/nickname 写入。
- 成功/失败均清除 OAuth Cookie；非 Google、未受邀、未确认邮箱均拒绝。

## 2. 界面

- 欢迎页与密码登录页增加 Google 按钮，中/日/英三语。
- 复用现有响应式账户弹窗和按钮样式，无新页面。

## 3. 回归

```text
tests/account.test.mjs        60 通过 / 0 失败
node --test                  175 通过 / 0 失败
workerd 运行时                 4 通过 / 0 失败
构建产物 workerd 冒烟          3 通过 / 0 失败
数据校验：156 稳定 ID；248 国家/地区；39 料理节点
build: 5546fe3b511dfebe4398
```

新增覆盖：OAuth start 的 PKCE/redirect_to 参数、state 一次性消费、
同用户关联、昵称不覆盖、非 Google/未受邀拒绝、精确路径 Basic Auth 豁免。

## 4. 人工后台配置

见 [Google OAuth 实施与配置](./ALPHA01-GOOGLE-OAUTH.md)，摘要：

1. Google Cloud OAuth Web client，redirect URI 为
   `https://ntlovpzuiurbhfnxgbql.supabase.co/auth/v1/callback`。
2. Supabase 启用 Google provider；Redirect URLs 加入
   `https://foodpassport.net/api/account/oauth-callback*` 和预览域名。
3. Pages 设置 `ACCOUNT_GOOGLE_ENABLED=true`；Google Client Secret 只放 Supabase。
4. 保持 Before User Created、Custom Access Token、Send Email 三个 Hook 与邀请名单。
5. 确认 UID/账户 RPC 迁移已应用。

## 5. 边界

未修改生产数据库、Hook、功能开关、服务器配置；未部署。Apple 与付费服务未接入。
