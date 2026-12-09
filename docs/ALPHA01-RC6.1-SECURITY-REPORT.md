# RC6.1 安全修订报告

日期：2026-12-09（日本时间）  
状态：**RC6.1 已部署为受限生产 `90c1ad75`；未执行远程迁移、未修改 Auth 配置、未启用密码功能**。

## 一、P0-1 注册状态改为服务端控制

- 注册状态只存 Supabase **`app_metadata`**，仅 Pages 服务端使用 service role 写入。
- 删除客户端可提交的 `registration-step` 接口；直接调用返回 405。
- 状态推进：
  - `generate_link` 确认新建 Auth 用户后，服务端写 `pending`；
  - `password-set` 成功后服务端写 `password_set` 和 `food_passport_password_set`；
  - `nickname` 保存成功后，只有服务端已确认 `password_set` 且 `hasPassword` 才写 `complete`。
- 客户端不能跳转、回退或伪造状态；直接修改 `user_metadata` 不影响服务端判断。
- 测试：伪造 `user_metadata=complete` 仍返回 `pending`；直接 `registration-step` 405；未设密码时直接改昵称不会完成注册。

## 二、P0-2 密码重置使用一次性服务端挑战

- `reset-verify` 验证 recovery OTP 后签发 `__Host-fp-reset`：
  - HMAC 绑定账户 ID、邮箱、随机 nonce、签发时间；
  - 10 分钟有效；HttpOnly、Secure、SameSite。
- `password-set` 不再信任客户端 `revokeSessions` 布尔值；必须提交 `reset:true` 且持有有效 reset cookie。
- reset nonce 通过 `fp_account_take_limit` 以“10 分钟最多 1 次”原子消费；重放返回 403。
- 普通登录会话不能伪造 reset 授权。
- 测试：无 cookie 拒绝、重放拒绝、跨用途拒绝。

## 三、P0-3 验证码登录不创建用户

- `otp` / `reset` 在调用 `admin/generate_link` 前查询 Auth 用户：
  - `GET /auth/v1/admin/users?filter=<email>`，并在服务端做精确邮箱比对；
  - 未找到时不生成 magiclink、不发信，返回统一 202。
- 覆盖“受邀但未注册邮箱”测试：无用户、无 generate_link、无 Resend。
- 旧账户仍能正常收到验证码。

## 四、P0-4 失败不再伪装成功

- 密码设置后的 `app_metadata` 写入必须 2xx；失败返回 503，不返回 `passwordSet`。
- 重置流程：
  - 设置密码前 `logout?scope=others` 撤销其他会话；失败则中止；
  - 设置密码后 `logout?scope=global`；失败返回 503，不返回成功。
- 清理密码/重置挑战 Cookie。
- 测试：元数据写入 500、global logout 500 都返回 503。

## 五、P0-5 验证码用途与重放

- 登录、注册、密码设置、密码重置、删除分别使用不同 HMAC 用途。
- 测试：
  - 密码验证码不能用于删除；
  - 删除验证码不能设置密码；
  - 重置挑战重放失败；
  - 直接调用 `registration-step` 失败；
  - 普通 OTP 不能为未注册邮箱创建用户。
- 真实 Supabase 的旧 access/refresh token 边界仍需远程验收；本地测试验证服务端调用 `others/global` logout 的路径与失败处理。

## 六、P0-6 公开 Worker 与离线缓存

- `/offline-worker.js` 不再内嵌 HTML；只含公开文件清单与缓存逻辑。
- `/version.json` 只含构建号和清单版本。
- 离线回退只读取已认证预缓存的 index；未授权 PWA 无法取得受保护 HTML。
- 退出登录发送 `FOOD_PASSPORT_SIGNED_OUT`，Service Worker 删除同源构建缓存；IndexedDB 游客档案和照片不删除。
- 401/403 导航不返回缓存 HTML。
- 构建测试检查 Worker 不含 `<html`、测试邮箱或服务端密钥。

## 七、测试结果

```text
node --test                    140 通过 / 0 失败
账户测试                        42 通过
PGlite 数据库测试                9 通过
真实 PostgreSQL 并发             1 通过
pnpm run test:workers            4 通过
pnpm run test:built              3 通过
数据校验                        156 唯一稳定 ID；248 国家/地区；39 料理节点
WebKit 390×844                  旧 Worker→RC6、缓存/数据保留、UI/注册/密码流程
Chromium 390×844                页面、版本、密码/注册入口
```

## 八、RC6.1 部署发现

- 正式域名与固定地址均返回构建 `49e790d3`，`version.json` 为 `no-store`、`cf-cache-status=DYNAMIC`。
- 正式域名 `/offline-worker.js` 仍被 zone 级缓存标为 `max-age=14400`，固定地址为 `no-cache`；现有 Token 无权读取/修改 zone 缓存规则。
- 已通过 Worker 注册 URL 的构建号查询和 `updateViaCache:none` 缓解；最终应增加 Cache Rule bypass 或授权清缓存。
- 受限模式不再预缓存 HTML；离线导航在授权失效/网络失败时返回 503，不返回受保护 HTML；IndexedDB 游客档案和照片不受影响。

## 九、RC6.1 候选包

```text
文件: food-passport-alpha01-rc6.1-7047298.zip
SHA-256: 565F61C454FF60149CC99A5ADFD8877DBF77FC83BC41BA7AE7FA1EEDEF20CD31
源码: 7047298
构建号: 49e790d3
_worker.js SHA-256: DB1800E3D0116311289FFC38BA02FDA28ACA89A3ED3DB6450D77AA29562E5EDF
```

未部署前记录已更新为：**Deployment `90c1ad75-b2cf-40d7-a8e2-6048ad1852d6`，固定地址 `https://90c1ad75.food-passport-dyk.pages.dev/`。** 保留 RC6 `dac453c`、RC5 `e2008bce`、RC3、RC2 记录。

## 十、未执行

- 远程数据库迁移；
- Supabase Auth/Hook/CAPTCHA/密码策略；
- Pages 环境变量中的密码/Turnstile 启用；
- 真实 iPhone/真实账户验收；
- Cloudflare Token 轮换。

最终操作清单见 [RC6 最终远程操作清单](./ALPHA01-RC6-FINAL-REMOTE-CHECKLIST.md)。

