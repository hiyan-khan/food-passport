# RC6.20.1 发布前检查与停止报告

日期：2026-12-11。状态：**前置门禁未通过，已停止生产迁移与部署**。

## 1. 门禁结论

| 检查项 | 结果 | 证据 |
|---|---|---|
| RC6.19 的 `shulunfu@163.com` 真实注册 | **未通过** | `auth.users` 无该邮箱；`fp_account.profiles` 无记录；全库仍为 users 1 / profiles 1 |
| 最近 OTP 请求 | 停在白名单修复前 | 最后一次 `otp_ip` 06:44:35Z、`otp_email` 06:47:11Z；修复后无新请求 |
| 候选构建一致性 | 通过 | `verify rc6.20.1` PASS |
| Codex 餐厅/美术工作 | 未触碰 | 分支仅改账户/邀请、管理后台、版本元数据与文档 |
| Resend 实际额度 | **未确认** | 无 Resend 只读凭据；套餐日/月额度未知 |
| `feedback@foodpassport.net` 实际收件 | **未确认** | 域名 MX/SPF 已配置；Email Routing API 403；需负责人实际收信 |
| Cloudflare Worker 免费额度/Cron | 条件满足 | Workers 免费计划含 Cron 与 100k 请求/天 |
| CI | `decfea3` 的 Data and code checks 成功；`648594a` 待跑 | GitHub Actions |

**决定**：按批准条件，163 真实注册未通过，停止生产迁移、部署与 Cron 创建。

## 2. 本轮修订

- 服务端默认禁用撤销：`INVITE_REVOKE_ENABLED` 未设置时返回 `403 revoke_disabled`。
- 管理后台隐藏撤销按钮并显示提示。
- 版本升至 RC6.20.1，重新构建，未复用旧 Build ID。

## 3. 候选

| 项目 | 值 |
|---|---|
| Commit | `648594a` |
| Build | `de950ded1d9d1c1e6113` |
| Manifest | `2026-12-11-alpha-0.1-rc6.20.1` |
| ZIP | `food-passport-alpha01-rc6.20.1-648594a.zip` |
| ZIP SHA-256 | `13BBC5DEB9083C6948C837983E6E3891311E31C978B1C378F646BD760B7450A2` |
| Worker SHA-256 | `FC918CE9F98725A1CF3B8BE0AD22A66162C9DB0F9BE4C91D17B69888B5C44CA6` |
| 生产 | 未部署，仍为 RC6.19 `8a76575b` |

## 4. 未执行

- 未备份/迁移生产数据库。
- 未部署 RC6.20.1。
- 未创建 Cron Worker，未配置 Scheduler 令牌。
- 未修改生产 Auth Hook。
- 未发送真实邀请邮件。
- 未开放公众注册。

## 5. 解除门禁所需

1. 用 `shulunfu@163.com` 完成真实注册：收码、首次设密、昵称、自动登录、UID、刷新、退出重登。
2. 确认 Resend 套餐额度（建议至少 200 封/天用于 100 人场景）。
3. 实际向 `feedback@foodpassport.net` 发信并确认收件。
4. 确认后重新执行迁移前备份、迁移、验证与部署清单。
