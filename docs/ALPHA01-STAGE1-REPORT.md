# Alpha 0.1 阶段一交付报告

日期：2026-12-09（日本时间）  
阶段：项目管理体系 + 账户语言刷新 + 暂缓合并修复  
状态：**代码已提交、测试通过、候选未部署**

## 交付内容

### 1. 项目任务管理体系

新增：

- `docs/PRODUCT-ROADMAP.md`：Alpha 0.1 至 Beta 后期路线图与版本门槛。
- `docs/DEVELOPMENT-BACKLOG.md`：带唯一编号、版本、优先级、依赖、状态、验收标准、提交和已知问题的任务清单。
- `docs/FEATURE-STATUS.md`：当前功能实现/验收/部署状态。
- `docs/ALPHA01-ACCOUNT-UI-BROWSER-TEST.md`：本轮浏览器验收记录。
- `docs/ALPHA01-PASSWORD-UID-PROPOSAL.md`：密码登录与永久 UID 的安全/迁移方案，待批准。

状态严格区分：

- 未开发
- 开发中
- 已实现待验收
- 已验收
- 已部署

模拟测试通过不写成线上验收通过。

### 2. 账户弹窗语言刷新

修复：

- 切换语言时账户弹窗重新渲染。
- 保留已输入的邮箱/昵称/验证码。
- OTP 请求使用弹窗实际显示语言。
- 已登录时继续更新账户邮件语言偏好。

浏览器验证：

- 弹窗从中文切换为日语，标题、字段和按钮更新。
- 测试邮箱输入值保留。
- OTP 请求体 locale 为 `ja-JP`。

### 3. 暂缓合并游客档案失败

根因：

- 新账户库为空时返回的初始状态缺少 `settings.dietaryPreferences`。
- 切换到账户后 `applyShellLanguage()` 读取 `halal` 抛出 TypeError。
- 同时，账户控制器可能复用游客库，导致 `saveAccountState` 不可用。

修复：

- `app/passport/store.mjs`：空状态也经过 `migrateUserState` 归一化。
- `app/shell.mjs`：`adoptUser` 统一补齐饮食偏好。
- `app/account/controller.mjs`：按 `food-passport-account-<uid>` 选择账户库，绝不复用游客库。
- 新增回归测试：新账户状态包含饮食偏好；账户库选择不复用游客库。

浏览器验证：

- 暂缓合并：进入「已同步」，无错误、无控制台异常。
- 合并游客档案：游客收藏写入账户，进入「已同步」。

## 提交

```text
62cbe14b7ca56eeb39e2bbafcdfeead66fa1e678
Fix account locale refresh and deferred guest merge
```

## 测试结果

```text
node --test
105 pass / 0 fail

pnpm run test:workers
4 pass / 0 fail

node scripts/validate-data.mjs
156 unique stable IDs / 156 records
248 countries, 39 local cuisine nodes

node scripts/build-restricted.mjs
passed; dist 115 files
```

浏览器：5 项通过（语言刷新、暂缓合并、合并游客档案、退出登录、会话恢复）。

## 验收候选包

```text
food-passport-alpha01-rc3-62cbe14.zip
SHA-256: 5B69340713F589894EA6403235E0BF9D41A68C8E2B6AD356D70164759326709E
```

- 源码提交：`62cbe14`
- 构建产物：`dist/` 115 个文件，ZIP 116 entries
- 状态：已构建，未部署
- 保留 RC1/RC2，不覆盖既有包

## 未完成

- 日语登录邮件真实验收
- Gmail 垃圾箱原因调查
- 退出登录与会话恢复
- 账户删除真实验收
- iPhone Safari 真机，尤其暂缓合并
- 密码登录、永久 UID、密码重置（需安全方案/远程迁移批准）
- 新候选包部署（需负责人批准或按流程执行）

## 结论

阶段一代码和文档已完成，可作为下一受限候选包的基础。当前生产仍是 `9a4d8126`，本阶段修复尚未部署。
