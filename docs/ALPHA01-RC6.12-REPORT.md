# Alpha 0.1 RC6.12 UID 最终调整候选报告

日期：2026-12-09（日本时间）  
状态：**已部署 RC6.12**（构建 `f151877c2ff415dda5bd`，部署
`8eaa71a0-51a6-4fe5-9e4a-f1a6fbd3bea0`）。RC6.11 `1dce3207` 保留为回滚基线。

## 1. 账户 ID

- 删除可编辑 public ID 的 UI、`/api/account/public-id` 动作、session `publicId`
  与服务端 Google 初始化逻辑；个人主页只显示昵称和数字 UID。
- UID 改为 10 位纯数字、首位 1–9；使用 PostgreSQL `gen_random_uuid()` 字节生成，
  写入 `uid_registry` 唯一键，冲突自动重试；注销后 registry 行保留并标记
  `retired_at`，永不复用。
- 迁移 `20261212000000_uid_numeric.sql` 在事务内临时移除 protect trigger，
  为每个现有 profile 原子分配新 UID、更新 registry，再恢复不可变 trigger；
  `auth.users.id`、昵称、护照、印章、收藏、访问记录和 public ID 以外的数据不变。
  该迁移**未应用到生产**。

## 2. 个人页与兼容

- 账户中心只有昵称编辑和 UID 复制；昵称仍可自由修改。
- 同步、邀请名单、三个 Auth Hook、管理路径 Basic Auth、noindex、邮件限流不变。
- 密码与 Turnstile 仍关闭。

## 3. 测试

```text
node --test                  183 通过 / 0 失败
tests/security-uid.test.mjs  5 通过 / 0 失败
tests/visit-removal.test.mjs 2 通过 / 0 失败
tests/security-rpc-write-gate.test.mjs 3 通过 / 0 失败
workerd 运行时                 4 通过 / 0 失败
构建产物 workerd 冒烟          2 通过 / 0 失败
build: f151877c2ff415dda5bd
```

覆盖：10 位数字格式/首位非零、唯一约束/碰撞重试、注销退休不复用、现有
FP UID 迁移后数据指纹保持；Edge 及 390×844 触摸验证 UID 数字显示、复制按钮、
公开 ID 表单不存在、无横向溢出。真实 iPhone 未测。

## 4. 数据库与部署

- 完整备份：`C:\Users\Administrator\.food-passport\backups\rc6.12-final-20261210-155034\database.dump`
  （SHA-256 `60AAF20643FF0C51A856FE8FDD94E09C5F4D521C281FF4D93048ADDEF7679442`）。
- 已应用 `20261212000000_uid_numeric.sql`；旧 UID 一次性转为 10 位数字，重复执行
  不重新分配。迁移前 profile 数据指纹 `6d7a34e1…` 与迁移后一致：昵称、护照、
  印章、收藏、打卡 snapshot 未变；auth users `1`、invited `2` 不变。
- 已部署 `8eaa71a0-51a6-4fe5-9e4a-f1a6fbd3bea0`；正式域名/固定地址 200+noindex，
  管理路径 401；Google=true，密码/Turnstile=false；public ID UI/API 不存在。
- RC6.11 回滚基线保留；RC6.11 Google 回调在 `is_new` 缺失时不再调用已移除的
  public ID RPC，契约测试通过。
