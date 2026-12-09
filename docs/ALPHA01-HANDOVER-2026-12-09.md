# Alpha 0.1 开发现场交接记录

日期：2026-12-09（日本时间）  
交接原因：Codex 使用额度耗尽，由接管工程师继续。

## Git 现场

- 工作目录：`food-passport-auth-candidate`
- 分支：`release/alpha01-account-email-security`
- 本地 HEAD：`c4115cd092dac015ecd0ee6526d7df0f2fa9873b`
- 远程 HEAD：同一提交
- 已跟踪文件：仅 `app/account/controller.mjs` 有未提交修改
- 未跟踪文件：无
- 未执行 `git reset --hard`、`git clean`、强制覆盖或任何丢弃操作

## 未提交的 Codex 工作

文件：`app/account/controller.mjs`

修改内容：

- 账户弹窗增加 `displayedLocale`，渲染时同步当前界面语言。
- “重新发送验证码”倒计时文案使用账户弹窗实际显示语言。
- OTP 请求使用弹窗实际显示语言，而不是在请求瞬间重新读取站点语言。
- 站点语言变化时，如果账户弹窗打开，重新渲染并保留已输入内容；已登录时继续更新账户邮件语言偏好。

完成程度判断：

- 代码逻辑完整，能解释“切换语言后账户弹窗仍停留旧语言”的问题。
- 无新增自动化测试；现有 Node 与 workerd 测试不覆盖该 DOM 交互。
- 使用该未提交修改运行：Node 101 项通过、workerd 4 项通过、数据校验通过、受限构建通过。
- 未在真实浏览器中复验语言切换与输入保留，因此暂不并入已验收范围。

现场保护：

```text
C:\Users\Administrator\Documents\ChatGPT\美食护照\food-passport-auth-candidate-uncommitted-20261209.patch
```

该 patch 仅用于防丢失，不代表已批准提交。是否纳入下一候选包由负责人确认。

## 当前生产状态

- Cloudflare Pages 项目：`food-passport`
- 当前 Production 部署：`9a4d8126-a1ea-404b-bfd0-de75f07f3900`
- RC2 运行时源提交：`9d9bf9a`
- RC2 ZIP：`food-passport-alpha01-rc2-otpfix.zip`
- SHA-256：`FDD6A0B2E89BF87889AC0FE94BECDEC24FE0569F28322C39E6042D54053B0E13`
- 公开固定部署 `https://9a4d8126.food-passport-dyk.pages.dev/` 匿名返回 401
- 主域名与 `/api/account/status` 匿名返回 401，带 Basic challenge 与 `noindex`
- 访问保护、Auth Hook、数据库和邮件配置均未由本轮修改

## 验收状态

已通过：

- 真实验证码发送、到信、首次登录
- 跨设备同步
- 双账户隔离
- 简体中文与英文邮件主题、正文、安全提示
- RC2 生产部署与匿名访问保护

待完成：

1. 日语验证码邮件
2. Gmail 部分邮件进入垃圾箱的持续观察
3. 退出登录与会话恢复
4. 账户删除
5. iPhone Safari / 主屏幕 App，尤其是“暂缓合并游客档案”失败
6. 三语法律文本、运营主体与保留期限审核，及最终开放决策

## 风险与边界

- 不重复安装迁移，不关闭安全 Hook，不修改远程数据库。
- 不解除 `RESTRICTED_SITE_PASSWORD`。
- 不把 Resend `Delivered` 等同于用户收件箱可见。
- 不把统一 `202` 应答当作发信成功。
- 未提交的账户弹窗语言修复在纳入候选包前需浏览器复验。
