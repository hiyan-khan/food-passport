# Alpha 0.1 RC6.17 · 账户登录体验与 8 位密码候选

日期：2026-12-11（日本时间）
状态：**已部署**为 `c88b977a-3b75-4c5a-a9f1-6af2081df896`。RC6.16 `6e8f1c4f` 保留为回滚基线。
构建：`96fd261f0a37b3764de8`；manifest
`2026-12-11-alpha-0.1-rc6.17`；`_worker.js` SHA-256
`9E084DE68DCE1DB8BEB8926BDC152706F966D09538F93711319CBAA9E0D58A00`。

## 1. 首次设密只需一次邮箱验证

- OTP `verify` 成功且账户为邮箱、未设真实密码、非 Google 时，Pages 新增
  `__Host-fp-setup` 授权 Cookie。它绑定账户、当前会话、`setup` 用途和
  10 分钟有效期，服务端用独立 HMAC 校验。
- 首次 `password-set` 优先使用该授权；授权 nonce 通过
  `fp_account_take_limit` 原子消费，只能使用一次；成功后清除 Cookie。
- 不再调用 `password-code` 发送第二封邮件；原有 60 秒邮件冷却和每小时/每日
  限额保持不变。只有“已有会话但缺少有效授权”时，才回退到 `password-code`
  重新验证邮箱。
- Google 账户和已有密码的账户不会获得该授权。新注册也只需一次验证码。
- 回归覆盖：10 分钟过期后拒绝、授权 nonce 重放拒绝、两个并发请求只允许一个写入、
  登出/删除/重置清除 `__Host-fp-setup`、弱密码失败后授权未被消耗可重试。

## 2. 保存后确认与自动登录

- 设置/修改密码成功后重新请求 `/api/account/session`，只有
  `hasPassword=true` 且 `passwordRequired=false` 才提示“密码设置成功”并
  进入账户；否则留在表单并提示“未能确认密码已保存”，不会静默跳转。
- 首次设密成功后自动加载账户；重置密码成功后用新密码自动登录，失败才回到
  登录页并提示旧会话已退出。

## 3. 登录注册界面

- 深蓝黑与金色品牌风格，移动端卡片布局。
- 密码登录 / 验证码登录双标签；密码输入框右侧眼睛图标；忘记密码位于密码框
  右下方；全宽金色登录按钮；全宽白色 Google 按钮与标准四色 G 图标。
- 底部立即注册、隐私政策、服务条款；注册、设密、找回密码共用同一视觉组件。
- 中日英三语文案已补齐；密码提示统一为“至少 8 个字符”。

## 4. 密码策略

- 前端和服务端最小长度从 12 改为 8，最长 256；不要求大小写、数字或符号
  组合。已有密码哈希和登录不受影响。
- 优先在 Supabase Dashboard → Authentication → Password Security 手动设置
  Minimum password length = 8、Required characters = 空（不允许组合要求），
  Leaked Password Protection 关闭。可选脚本
  `scripts/apply-supabase-auth-policy.mjs` 已改为使用空字符串，需
  `SUPABASE_ACCESS_TOKEN` 才能执行；当前环境没有管理令牌，未运行脚本。

## 5. 测试

```text
node --test              193 passed / 0 failed
workerd runtime          6 passed / 0 failed
built-artifact smoke     2 passed / 0 failed
Playwright               8 scenarios passed
data:validate            valid（238 条）
```

Playwright 1.56.1：桌面 Microsoft Edge + iPhone 13 WebKit 26.0，覆盖登录、
注册、找回密码、首次设密（有/无授权）、修改密码、密码登录成功、首次设密保存
成功与保存未确认。逐项检查 ID/label、眼睛按钮、Google 按钮、法律链接、关闭
按钮及控制台异常，全部 0 条 `pageerror`/`console.error`。

## 6. 线上验证

- 正式域名与固定部署返回构建 `96fd261f0a37b3764de8`，manifest
  `2026-12-11-alpha-0.1-rc6.17`；`passwordEnabled=true`、
  `captchaRequired=false`、`googleEnabled=true`。
- 正式站桌面 Edge 与 iPhone 13 WebKit 重新执行登录/注册/找回密码渲染与
  关闭检查，控制台 0 异常；公开目录仍为 233 条，管理诊断 401。
- 账户 UID 仍为 10 位数字；RC6.16、RC6.15、RC6.14 部署仍在 Cloudflare
  历史中。未执行数据库迁移，未修改餐厅目录或美术素材。

## 7. 边界

未部署；未修改数据库、餐厅目录或美术素材；10 位数字 UID、游客访问、邀请制、
密码登录限流、防暴力破解、RC6.16 回滚基线均保留。Turnstile 仍关闭。
