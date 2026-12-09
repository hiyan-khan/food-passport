# RC6 手机页面预览

这些截图来自实际运行的 RC6 本地构建（`ece7864d`，WebKit 1.58.2，390 × 844，设备像素比 2），不是独立设计稿。账户 API 使用本地测试服务模拟，未连接生产 Supabase。

| 文件 | 页面 |
| --- | --- |
| `01-mine-guest.png` | 未登录个人主页 |
| `02-mine-account.png` | 已登录个人主页（默认头像、昵称、UID、设置按钮） |
| `03-login-password.png` | 邮箱密码登录页（密码显示/隐藏） |
| `04-login-email-code.png` | 邮箱验证码登录页 |
| `05-register.png` | 注册页（邮箱） |
| `06-register-verify.png` | 注册邮箱验证页 |
| `07-register-complete.png` | 设置密码及昵称页 |
| `08-account-settings.png` | 账户设置页 |
| `09-reset-request.png` | 忘记密码 / 发送重置验证码 |
| `10-reset-verify.png` | 重置验证码页 |

说明：

- 测试账户昵称和 UID 为本地测试值；真实远程 UID 需应用 UID 迁移后显示。
- 密码登录、注册和重置入口在 `ACCOUNT_PASSWORD_ENABLED=false` 时不会显示。
- 正式域名仍为 RC5，未包含本轮页面。


