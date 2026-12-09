# Alpha 0.1 账户 UI 浏览器验收记录

日期：2026-12-09（日本时间）  
源码基线：`62cbe14`（账户弹窗语言刷新与暂缓合并修复）  
环境：本地受限构建 `dist/`，浏览器内测试服务器模拟 `/api/account/*`；未使用生产账户、未发送真实邮件、未修改远程数据。

## 测试 1：账户弹窗语言刷新

步骤：

1. 打开「我的」→「登录」。
2. 在邮箱输入框填入测试地址。
3. 在弹窗保持打开时，将全局语言切换为日语。
4. 确认弹窗标题、字段、按钮变为日语，邮箱输入值保留。
5. 点击「確認コードをリクエスト」。
6. 检查测试服务器收到的 OTP 请求体。

结果：通过。

- 弹窗标题变为「ログイン」。
- 邮箱字段变为「メールアドレス」，按钮变为「確認コードをリクエスト」。
- 输入值 `browser-test@example.invalid` 保留。
- OTP 请求体为 `{"email":"browser-test@example.invalid","locale":"ja-JP"}`，说明使用弹窗显示语言。

## 测试 2：暂缓合并游客档案

步骤：

1. 清空测试账户命名空间的 IndexedDB 与本地键。
2. 模拟已登录会话，打开账户弹窗。
3. 出现「合并本机游客档案 / 暂缓合并，使用账户」。
4. 点击「暂缓合并，使用账户」。

结果：通过。

- 弹窗进入「已同步」状态。
- 反馈为空，无错误提示。
- 无控制台异常。
- 账户读取/写入使用账号命名空间，不再复用游客库。

## 测试 3：合并游客档案

步骤：

1. 在游客库写入一条测试收藏。
2. 清空测试账户命名空间。
3. 模拟已登录会话，打开账户弹窗，点击「合并本机游客档案」。

结果：通过。

- 弹窗进入「已同步」。
- 账户状态写入请求包含游客收藏 `browser-merge-test`。
- 无错误提示，无控制台异常。

## 测试 4：退出登录

步骤：

1. 模拟已登录会话，打开账户弹窗。
2. 点击「退出到游客模式」。

结果：通过。

- 弹窗回到登录页。
- 账户按钮恢复为「登录」。
- 反馈为「已退出。未同步的账户副本留在此设备，下次登录可重试。」
- 测试服务器收到 `POST /api/account/logout`。
- 无控制台异常。

## 测试 5：会话恢复

步骤：

1. 退出后重新模拟已登录会话。
2. 刷新页面，进入「我的」。

结果：通过。

- 账户按钮恢复为「Browser Test」。
- 打开账户弹窗直接进入「已同步」。
- 测试服务器收到 status、session、locale、state 请求。
- 无控制台异常。

## 修复前诊断

浏览器在「暂缓合并」时实际抛出：

```text
TypeError: Cannot read properties of undefined (reading 'halal')
at applyShellLanguage
at displayProfile
at joinAccount
```

根因：

- 新账户库没有既有记录时，`createUserStore().getState()` 直接返回 `createUserState()`，其 `settings` 只有 `reminders`，缺少 `dietaryPreferences`。
- 切换到新账户后，`applyShellLanguage()` 读取 `user.settings.dietaryPreferences.halal` 崩溃。

修复：

- `app/passport/store.mjs`：空状态也经过 `migrateUserState` 归一化。
- `app/shell.mjs`：`adoptUser` 统一补齐 `reminders` 与 `dietaryPreferences`。
- `app/account/controller.mjs`：账户存储按 `food-passport-account-<uid>` 命名空间选择，绝不复用游客库。
- 新增 Node 回归：新账户状态必须包含 `dietaryPreferences`；账户存储选择不得复用游客库。

## 当前状态

- 浏览器验证通过：语言刷新、暂缓合并、合并游客档案、退出登录、会话恢复。
- 代码已提交 `62cbe14`；退出/刷新另有 Node 自动化覆盖。
- 尚未部署到受限生产；不能写成线上已验收。
- iPhone Safari 真机仍需复验，尤其是「暂缓合并」和语言切换。
