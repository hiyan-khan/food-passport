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
| Node | **204 通过 / 0 失败** |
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
| 最新提交 | `0e2be0b` |
| CI | `0e2be0b` 的 `test` 成功；Cloudflare Pages 自动预览集成仍失败（独立项目） |
| Build | `4b39cd71a999bf9e9ae8` |
| Manifest | `2026-12-12-alpha-0.1-rc6.19.1` |
| ZIP | `food-passport-alpha01-rc6.19.1-67d565e.zip` |
| ZIP SHA-256 | `D212ABEE91003D1B3DFC7F713683070C907BDDBC14A9ECB55DF02D046E17282A` |
| 文件数 | 120 |
| `_worker.js` SHA-256 | `F69AED2AF2228421D45F456F0A3A230194EC6DD80E33C06C52E3AB11EE534A10` |
| 发布校验 | `verify rc6.19.1` PASS |
| Deployment ID | `bdd985f7-c9d3-461c-9e49-b855242847c9` |
| 固定地址 | `https://bdd985f7.food-passport-dyk.pages.dev/` |
| 生产 | 已部署 RC6.19.1；RC6.19 `8a76575b` 保留回滚 |

## 5. 163 账户恢复

账户保留不动：

- 密码、昵称 `hiyan`、UID `4865484397` 不变。
- 迁移后、旧客户端在 `2026-12-11T16:50:33Z` 完成首次同步：revision 1、snapshot 已写入、7 个历史墓碑；visits 0、favorites 0、awards 1、placements 1、volumes 1。
- 不删除、不重建、不手工写入昵称/UID。

## 6. 生产迁移与部署

- 备份目录与 SHA-256：见 `ALPHA01-RC6.19.1-MIGRATION.md`。
- 迁移 `20261212010000_first_write_tombstones.sql` 已执行；仅 `fp_account_write` 墓碑校验变化。
- Deployment `bdd985f7-c9d3-461c-9e49-b855242847c9`；Build `4b39cd71a999bf9e9ae8`。
- 163 账户首次同步已完成（7 个历史墓碑），验证根因修复。
- **回滚兼容性**：不要恢复旧版 `fp_account_write`；新 snapshot 含历史墓碑，旧函数会再次拒绝后续写入。应用可回滚，数据库函数必须保留新版。

## 7. 未执行

- 未修改生产 Auth Hook。
- 未发送邀请邮件。
- 未修改餐厅/护照/收藏/打卡/同步/美术。
- 未部署 RC6.20.1。
