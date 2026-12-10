# Alpha 0.1 RC6.16 · iPhone 账户弹窗黑屏紧急修复

日期：2026-12-11（日本时间）
状态：**已部署**为 `6e8f1c4f-701a-421f-bc0e-1ecef54f8d6b`，源码 `c2afdbb`，
构建 `ee8106376a5efe768bec`。固定地址
`https://6e8f1c4f.food-passport-dyk.pages.dev/`。RC6.15 `b3bd932d` 与
RC6.14 `7f20331c` 保留为回滚基线。

## 1. 根因

`app/account/controller.mjs` 的 `passwordForm()` 引用了未定义的 `id` 变量。
`id` 只在同级的 `form()` 内声明，密码表单一旦渲染（登录、注册、首次设密、
修改密码、找回密码）就抛出 `ReferenceError`，`render()` 中断，`<dialog>`
已打开但没有内容，iPhone Safari 表现为全屏黑屏且无法关闭。

## 2. 修复

- `passwordForm(formName, fields, submit)` 现在使用
  `account-${screen}-${formName}-${field.name}` 生成字段 ID，保证同一页面内
  唯一；每个 `<label for>` 与对应 `<input id>` 一致。
- `render()` 增加异常兜底：任一屏幕渲染失败时记录
  `account_render_error`（只含异常类型），并渲染带标题、错误提示和关闭按钮的
  安全内容；即使文案对象异常，也使用内置中英文兜底标签，绝不留空白弹窗。
- 未修改账户协议、密码逻辑、数据库、餐厅目录或美术素材。

## 3. 真实浏览器验证

使用 Playwright 1.56.1：

- 桌面：Microsoft Edge（`channel=msedge`），1280×900。
- 移动端：WebKit 26.0，iPhone 13 设备仿真。

覆盖场景：

1. 登录页（邮箱 + 密码）、注册页、找回密码页。
2. 首次设密页（验证码 + 新密码 + 确认密码）。
3. 修改密码页（原密码 + 新密码 + 确认密码）。
4. 每个表单检查字段 ID 存在、页面内唯一、`label for` 与 `input id` 对应，
   并验证关闭按钮可关闭对话框。
5. 监听 `pageerror` 与 `console.error`，全部场景均为 0 条。

截图保存在私有的 `.private-catalog/screens/`，不进入仓库。

## 4. 回归

```text
node --test              190 passed / 0 failed
workerd runtime          6 passed / 0 failed
built-artifact smoke     2 passed / 0 failed
data:validate            valid（238 条，232 可搜索 + 1 纪念）
Playwright               4/4 scenarios passed（Edge + iPhone WebKit）
```

构建：`ee8106376a5efe768bec`，manifest
`2026-12-11-alpha-0.1-rc6.16`，`_worker.js` SHA-256
`81373BFE049BB549E63C9550700E3E3A96E6CB33EB4A70BC37DF50A525BA610D`。

## 5. 线上验证

- 正式域名和固定部署均返回构建 `ee8106376a5efe768bec`，manifest
  `2026-12-11-alpha-0.1-rc6.16`；`/api/account/status` 为
  `passwordEnabled: true`、`captchaRequired: false`、`googleEnabled: true`。
- 在正式站用桌面 Edge 与 iPhone 13 WebKit 重新执行登录、注册、找回密码
  渲染与关闭检查，控制台 `pageerror` / `console.error` 均为 0。
- 公开目录仍为 233 条（232 可搜索、1 纪念）；管理诊断路径 401；餐厅数据、
  账户数据和 10 位数字 UID 未变。

## 6. 边界

保留 RC6.15 `b3bd932d` 与 RC6.14 `7f20331c` 回滚基线；账户数据、密码功能、
10 位数字 UID、游客访问、邀请制、安全配置均不变。未执行数据库迁移，未修改
`data/cities/**` 或 `assets/**`。
