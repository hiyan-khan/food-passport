# P0：删除账户后无法重新注册的故障定位

日期：2026-12-09（日本时间）  
生产：RC6.4 `50e8e19a-9b21-4966-b3d1-c4b86d4791ad`  
状态：**根因已定位；修复已部署为 RC6.5 `cb80fb6c-8aaf-418b-89e8-6de254153729`；真实账户生命周期验收进行中。未改远程数据库/Auth 配置。**

## 1. 实际数据库状态

删除账户后的只读检查：

```text
auth.users                         0
auth.identities                    0
fp_account.profiles                0
auth.sessions                      0
auth.refresh_tokens                0
fp_account.uid_registry.total      1
fp_account.uid_registry.assigned   0
fp_account.uid_registry.retired    1
fp_account.invited_emails          2
invited_emails.without_auth_user   2
fp_account.attempts               14
```

结论：删除流程本身正常；旧用户、身份、资料、会话和 refresh token 已删除；旧 UID 已退休；邀请资格仍在。

## 2. 验证码请求结果

前端请求：

```text
POST /api/account/otp
```

服务端 `issueOtp` 在 `purpose = "login"` 时：

1. 先做 IP、邮箱和试点预算限流；
2. 调用 `findAuthUser(email)`；
3. 如果 Auth 用户不存在，直接返回：
   ```json
   { "accepted": true, "retryAfter": 60 }
   ```
4. 在该分支之后才调用 `admin/generate_link` 和 Resend。

因此删除账户后：

- 请求返回 202；
- `generate_link` 未调用；
- Resend 未调用；
- 没有生成 OTP；
- 前端显示“验证码已发送”，但邮件实际上没有发送。

这是账户枚举防护与注册入口缺失叠加造成的“假成功”，不是邮件投递失败。

## 3. 为什么没有注册入口

- `register` 动作此前被 `ACCOUNT_PASSWORD_ENABLED=true` 门控；
- 当前密码功能关闭，前端也不显示注册按钮；
- 登录 OTP 又只允许已有 Auth 用户，因此删除账户后没有可用的重新注册路径。

`Before User Created Hook` 本身允许受邀邮箱重新注册；`Send Email Hook` 不阻断网关的 `admin/generate_link` + Resend 路径；`Custom Access Token Hook` 只在令牌签发时运行，本次请求从未走到该阶段。003 不是此次“无邮件”的直接原因。

## 4. 本地修复

已修改：

- 密码关闭时，受邀邮箱在普通登录入口请求 OTP：
  - 若 Auth 用户不存在，自动改用 `signup` 生成验证码并发送邮件；
  - 设置 `food_passport_registration = pending` 和 `food_passport_passwordless = true`；
- 密码关闭时，注册完成页只要求昵称，不要求密码；
- `nickname` 动作可在 passwordless pending 状态下完成注册；
- `hasPassword` 不再把 passwordless complete 账户误判为已有密码；
- 保留密码开启时的原有“注册后设置密码”流程；
- 未受邀邮箱仍不会触发 `generate_link` 或 Resend。

构建号：`f8badb6dc25109dc64e4`（RC6.5）

## 5. 回归结果

```text
node --test                    161 通过 / 0 失败
构建产物冒烟                    3 通过
数据校验                        156 稳定 ID；248 国家/地区；39 料理节点
新增回归                        删除后受邀邮箱通过登录 OTP 自动注册、
                                昵称完成、hasPassword=false、
                                未受邀邮箱仍不发送
```

## 6. 是否需要远程修改

不需要修改数据库、Auth Hook、邀请名单或密码/Turnstile 配置。

需要一次新的 Pages 部署，因为修复位于 `server/account.mjs` 和 `app/account/controller.mjs`。当前 RC6.4 生产仍是故障版本。

## 7. 部署后的真实验收顺序

1. 同一受邀邮箱请求验证码；
2. 实际收到邮件并登录；
3. 设置昵称，进入新账户；
4. 验证生成全新 UID，旧 UID 仍退休；
5. 验证旧云端数据、旧会话和 refresh token 未恢复；
6. 验证新账户同步；
7. 验证未受邀邮箱仍被拒绝；
8. 才恢复 003 最终验收和 Turnstile 准备。

## 8. 结论

**P0 根因：登录 OTP 对不存在的受邀用户提前返回 202，且密码关闭时没有注册入口。**  
修复已部署为 RC6.5；下一步使用原受邀邮箱完成真实重新注册和生命周期验收。
