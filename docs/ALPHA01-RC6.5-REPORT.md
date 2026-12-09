# Alpha 0.1 RC6.5 P0 热修报告

日期：2026-12-09（日本时间）  
状态：**已部署为受限生产 `cb80fb6c-8aaf-418b-89e8-6de254153729`**。  
RC6.4 `50e8e19a` 保留为回滚基线。

## 1. 修复内容

删除账户后，受邀邮箱无法通过登录 OTP 重新注册。

根因：登录 OTP 对不存在的 Auth 用户直接返回 202，未调用 `generate_link`/Resend；密码关闭时也没有注册入口。

修复：

- 密码关闭时，受邀邮箱通过普通登录入口请求 OTP，如果 Auth 用户不存在，自动使用 `signup` 创建用户并发送验证码；
- 新账户设置 `food_passport_registration=pending`、`food_passport_passwordless=true`；
- 注册完成页只要求昵称，不要求密码；
- 昵称完成后标记注册完成，`hasPassword=false`；
- 未受邀邮箱仍不会调用 `generate_link` 或 Resend；
- 密码开启时的原注册/密码流程保留。

## 2. 回归

```text
node --test                    161 通过 / 0 失败
workerd 运行时                   4 通过
构建产物冒烟                     3 通过
数据校验                        156 稳定 ID；248 国家/地区；39 料理节点
```

新增回归覆盖：

- 删除后受邀邮箱通过登录 OTP 自动创建账户；
- 验证码发送、昵称完成、`hasPassword=false`；
- 未受邀邮箱不发送、不创建；
- 密码开启时保持原有“不自动注册”行为。

## 3. 构建包

```text
源码提交:      8d06f51
构建号:        f8badb6dc25109dc64e4
ZIP:           food-passport-alpha01-rc6.5-8d06f51.zip
ZIP SHA-256:   CD208670C8E1C971F635782B8BEAE2FC295F2A578BCE26EFAE4B969E9F296A12
文件数:        118
_worker.js:    6F1BE289CCDC5B5A3AAE93974EF442977F654BBAC131019CB3054C02F6ECF37B
```

## 4. 部署

```text
Deployment ID: cb80fb6c-8aaf-418b-89e8-6de254153729
固定地址:      https://cb80fb6c.food-passport-dyk.pages.dev/
正式域名:      https://foodpassport.net/
```

正式域名、项目别名、固定地址均为构建 `f8badb6dc25109dc64e4`；匿名 401/noindex 通过；`/offline-worker.js` 为 `no-cache`。

未修改 Supabase 数据库、邀请名单、Auth Hook、密码、Turnstile 或 CAPTCHA。

## 5. 待真实账户验收

1. 原受邀邮箱请求验证码；
2. 实际收到邮件；
3. 验证并设置昵称；
4. 进入新账户；
5. 新 UID 与旧 UID 不同；
6. 旧云端数据/旧会话未恢复；
7. 新账户同步；
8. 退出后重新登录；
9. 令牌刷新；
10. 未受邀邮箱仍被拒绝；
11. 未完成注册不能绕过；
12. 重复验证码请求不产生重复账户/UID；
13. 并发验证不产生重复身份。

验收通过后才继续 003 最终验收和 Turnstile 配置。
