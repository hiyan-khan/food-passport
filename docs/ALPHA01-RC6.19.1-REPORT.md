# RC6.19.1 首次写入墓碑修复报告

状态：**候选已构建、本地测试完成；未部署、未执行生产迁移**。

## 1. 故障结论

真实 163 账户已完整创建，密码、UID、昵称均已保存；失败发生在首次云端状态写入：

- `fp_account_write` 拒绝 guest 的 `visitTombstones`（旧 snapshot 为 null），SQLSTATE 22023。
- Worker 将 PostgREST 400 统一转换为 503 `account_unavailable`，界面显示“账户服务暂时不可用”。
- 昵称保存成功、密码登录成功，但两者之后的同步都因同一原因失败。

## 2. 修复内容

### 2.1 数据库

新增迁移 `supabase/migrations/20261212010000_first_write_tombstones.sql`：

- 首次写入（旧 snapshot 为 null）允许 `visitTombstones`。
- 已存在的 snapshot 允许匹配旧 visits 或旧墓碑的墓碑。
- 任意新墓碑、奖项删除缺少墓碑仍被拒绝。
- 不改 Auth Hook、账户 RPC 权限或现有数据。

回滚：`docs/sql/rollback-rc6.19.1.sql`（恢复 RC6.19 校验）。

### 2.2 客户端

`app/account/controller.mjs`：

- `enterSession` 中 locale 失败不再阻断登录。
- 同步/合并失败时保持已登录状态，进入 active 页面，显示昵称与 UID，保留本地数据。
- 自动安排安全重试；active 页面可手动“立即同步”。
- 新增 `syncFailed` 三语文案。

### 2.3 Worker

`server/account.mjs`：

- `fp_account_write` 返回 400 时返回 `400 invalid_snapshot`，不再伪装成 503 账户故障。
- 会话与 `session` 读取保持可用。

## 3. 测试

| 层次 | 结果 |
|---|---|
| Node | **203 通过 / 0 失败** |
| 真实 PostgreSQL（`npm run test:postgres`） | 1 通过（首次写入/历史墓碑/任意新墓碑拒绝） |
| workerd | 6 通过 |
| 构建冒烟 | 2 通过 |
| 浏览器（Edge + WebKit iPhone） | **13 场景通过** |

浏览器新增场景：

- `edge-sync-failure`
- `webkit-iphone-sync-failure`

验证：首次同步 400 后仍显示 Alice / UID，反馈为“云端同步暂时失败”，点击“立即同步”后成功。

## 4. 候选

| 项目 | 值 |
|---|---|
| 分支 | `fix/rc6.19.1-registration` |
| 代码提交 | `67d565e` |
| 最新提交 | `62c8406` |
| CI | `62c8406` 的 `test` 成功；Cloudflare Pages 自动预览集成仍失败（独立项目） |
| Build | `4b39cd71a999bf9e9ae8` |
| Manifest | `2026-12-12-alpha-0.1-rc6.19.1` |
| ZIP | `food-passport-alpha01-rc6.19.1-67d565e.zip` |
| ZIP SHA-256 | `D212ABEE91003D1B3DFC7F713683070C907BDDBC14A9ECB55DF02D046E17282A` |
| 文件数 | 120 |
| `_worker.js` SHA-256 | `F69AED2AF2228421D45F456F0A3A230194EC6DD80E33C06C52E3AB11EE534A10` |
| 发布校验 | `verify rc6.19.1` PASS |
| 生产 | 未部署，仍为 RC6.19 `8a76575b` |

## 5. 163 账户恢复

账户保留不动：

- 密码、昵称 `hiyan`、UID `4865484397` 不变。
- 修复部署后，用户用现有密码登录；首次同步写入成功，snapshot 从 null 变为实际数据，revision 变为 1。
- 不删除、不重建、不手工写入昵称/UID。

## 6. 未执行

- 未执行生产迁移。
- 未部署 RC6.19.1。
- 未修改生产 Auth Hook。
- 未发送邀请邮件。
- 未修改餐厅/护照/收藏/打卡/同步/美术。

## 7. 下一步

1. 审批 RC6.19.1 迁移与部署。
2. 备份 `fp_account`/`auth.users` 并记录 SHA-256。
3. 应用迁移，运行验证。
4. 部署 RC6.19.1。
5. 用现有 163 账户复验登录、昵称、UID、首次同步。
6. 通过后再合并 RC6.20 邀请系统，生成 RC6.21。
