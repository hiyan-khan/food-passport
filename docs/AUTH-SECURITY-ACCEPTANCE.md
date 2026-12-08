# Alpha 0.1 账户安全验收

唯一目标项目：`ntlovpzuiurbhfnxgbql`（`food-passport-auth`，Tokyo）。本文是负责人手动操作清单；仓库提交不应用远程 SQL，也不改变 Cloudflare 正式站。

## Hook 权限与启用顺序

1. 在目标项目 SQL Editor 手动执行 `20261209001000_deny_direct_auth_email.sql` 和 `20261209002000_invited_auth_users.sql`。第二个迁移新增 1 张启用 RLS 的内部表和 1 个函数，故完成后应是 3 张 `fp_account` 表、2 个 Hook 函数及原有 4 个账户函数。
2. 在 SQL Editor 手动插入确切受邀邮箱，例如 `insert into fp_account.invited_emails(email) values ('<第一个受邀邮箱>'), ('<第二个受邀邮箱>');`。实际邮箱须与 Cloudflare `ACCOUNT_PILOT_EMAILS` 一致，不要复制占位符执行。
3. 以只读 SQL 检查 `pg_proc.prosecdef` 与 `pg_get_function_identity_arguments`：拒绝发信函数应为 `SECURITY INVOKER`，受邀用户函数为 `SECURITY DEFINER` 且 `search_path=''`。用 `has_function_privilege` 确认仅 `supabase_auth_admin` 有 EXECUTE；`anon`、`authenticated`、`service_role` 无 EXECUTE。检查 `fp_account.invited_emails` 的 RLS 已开启，且上述 API 角色无表权限。
4. 在 Authentication → Auth Hooks 分别选 `public.fp_account_deny_direct_auth_email` 作为 Send Email，`public.fp_account_allow_invited_user` 作为 Before User Created。保持 Email provider 启用、Confirm Email 启用；禁用匿名、电话、OAuth、SSO、密码等 Alpha 0.1 未使用的入口。检查已有 Auth 用户全部在受邀名单内；Before User Created 不追溯已有用户。
5. 在不使用服务端密钥的条件下，用目标项目 publishable key 对一个非受邀、可删除的测试邮箱尝试直连 `/auth/v1/signup`，确认 403 且 Auth 用户列表无新增；对非受邀地址尝试 `/auth/v1/otp`，确认未收到邮件且无可验证 OTP。确认已受邀地址通过 Pages 才收到一封单语言邮件。不得使用真实第三方邮箱做破坏性测试。

Send Email Hook 只返回带 403 的错误 JSON，不读取用户资料、不发送网络请求、不修改表。`SECURITY INVOKER` 和独立 EXECUTE 授权限制调用面。Before User Created Hook 以 Auth 提供的 `user.email` 查询受邀表；浏览器可控的 `data`/metadata 不参与决定。其 `SECURITY DEFINER` 仅读取内部表，固定空 `search_path`，仅 Auth 管理角色可执行。两者均需在项目真实 Auth 版本上验收，代码审查不能代替直连验收。

## 直连 Auth 检查范围

- `/signup`、OAuth/SSO、匿名、电话可能创建用户：Before User Created 应挡住非受邀邮箱；匿名无邮箱应被拒。禁用未使用的 provider 和密码注册，Confirm Email 保持启用。
- `/otp`、magic link、邮箱修改、恢复密码等 Auth 邮件：Send Email Hook 应拒绝原生发信，避免绕过 Pages 邮箱名单和语言；`admin/generate_link` 由 Pages 服务端调用，本身不发邮件。
- `/verify` 可用**已发给受邀邮箱**的真实 OTP 换取会话；这是预期 Auth 能力。未知 OTP、过期 OTP、重复使用 OTP 均须失败。publishable key 是公开值，不是访问控制。
- `/token?grant_type=password`、refresh token、OAuth callback 可为**既有用户**取得会话：两个 Hook 不撤销已存在的密码、refresh token 或会话。核对目标项目 Auth 用户、provider、会话与 Refresh Token，清理不符合受邀范围的既有用户或凭证；必要时在验收前轮换 JWT/撤销会话。未完成审计不得声称直连 Auth 完全封闭。
- 即使有人绕过 Pages 获得非受邀 JWT，Pages 的 `actor()` 会再查服务器白名单；但直接调用 Supabase REST RPC 不经过 Pages。因此已有非受邀用户审计是安全上线门槛。

## 删除验证码

用户先以有效会话请求 `delete-code`。Pages 仅向该账户邮箱生成 Supabase 六位 OTP，并在成功交给 Resend 后设置 600 秒 HttpOnly、Secure、SameSite=Strict 的签名删除挑战 Cookie。签名包含该账户 ID、邮箱、验证码和签发时间，且固定用途 `delete`。删除时先验证同一浏览器挑战，再由 Supabase 验证真实 OTP，确认新会话的用户 ID 等于当前账户 ID，最后只删除该 ID。普通登录验证码没有删除挑战，无法触发删除。OTP 的实际有效期仍由 Supabase 的 600 秒设置决定；邮箱/IP 限流由 `fp_account_take_limit` 控制。

内部验收分别覆盖：普通登录码尝试删除失败；另一账户挑战不能删除本账户；错误码失败；超过 600 秒失败；同一码二次使用失败；删除确认后会话 Cookie 清除，Auth 用户及关联账户数据消失。测试仅使用明确标记可删除的账户。

## 回滚

如邮件 Hook 出错，**先将 `ACCOUNT_ENABLED=false` 并重新部署受限 Worker**，保持网站访问保护；然后在 Supabase 关闭 Send Email Hook。关闭后原生 SMTP 会恢复，直连 `/otp` 可能再次发信，故不能在账户接口或网站开放时单独关闭 Hook。Before User Created Hook 出错也先关闭账户接口，再排查；关闭它会重新允许非受邀注册，不可作为开放状态下的回滚。确认无依赖后，可在 SQL Editor 手动 `drop function public.fp_account_deny_direct_auth_email(jsonb);` 和 `drop function public.fp_account_allow_invited_user(jsonb);`；受邀表保留以便审计，不建议删除。恢复使用上一个已验证的受限 Pages 部署，不执行逆向账户数据迁移。
