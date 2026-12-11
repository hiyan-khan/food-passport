# RC6.20.1 最终候选报告

状态：**RC6.20.1 候选已构建、已本地验收；未部署、未执行生产迁移**。生产仍为 RC6.19 `8a76575b`。

> 修订：按发布决定禁用邀请撤销（服务端默认关闭，管理界面隐藏按钮），版本升至 RC6.20.1；原 RC6.20 候选保留。

## 1.1 发布门禁

- `shulunfu@163.com` 真实注册验收：**未通过**（账户与密码已创建，但首次云端状态写入 503；见 `ALPHA01-RC6.19.1-ROOT-CAUSE.md`）。
- 因门禁未通过，本轮**未执行**生产迁移、未部署、未创建 Cron Worker。
- Resend 实际额度与 `feedback@foodpassport.net` 收件仍需负责人确认。

## 1. 候选信息

| 项目 | 值 |
|---|---|
| 分支 | `feature/rc6.20-invite-management` |
| 实现提交 | `7f83e88`、`7ac5fd0`、`dec0f51`、`3f69d7c`、`648594a` |
| 文档提交 | `cdd173f`、`7b17caa` |
| Build ID | `de950ded1d9d1c1e6113` |
| Manifest | `2026-12-11-alpha-0.1-rc6.20.1` |
| ZIP | `food-passport-alpha01-rc6.20.1-648594a.zip` |
| ZIP SHA-256 | `13BBC5DEB9083C6948C837983E6E3891311E31C978B1C378F646BD760B7450A2` |
| 文件数 | 123 |
| `_worker.js` SHA-256 | `FC918CE9F98725A1CF3B8BE0AD22A66162C9DB0F9BE4C91D17B69888B5C44CA6` |
| 发布校验 | `deploy-cloudflare.mjs verify rc6.20` PASS |
| 生产 | 未部署，仍为 RC6.19 `8a76575b` |
| 迁移 | 未执行 |

## 2. 本轮新增

### 2.1 自动队列调度

- 新增独立 Cron Worker：`workers/invite-scheduler/`。
- 每 5 分钟调用 Pages `POST /api/admin/invites/queue/drain`，令牌仅有 `queue` scope。
- 指数退避 1m/5m/30m/120m，最多 10 次；超过进入 `failed`。
- `sending` 超 10 分钟自动回收；Resend `Idempotency-Key` 防止重复。
- 撤销邀请立即取消未发送邮件。
- 积压 1000 时拒绝新任务。
- 调度器每次 drain 前执行 reconcile。
- 成本：Workers 免费额度内，无 Queues/D1/R2。
- 详细：`ALPHA01-RC6.20-QUEUE-SCHEDULER.md`。

### 2.2 并发安全

- 真实 PostgreSQL 双连接测试复现“注册与撤销”窗口。
- reconcile 恢复并发注册的邀请；令牌 Hook 随后允许签发。
- 已注册账户撤销被拒绝；正常撤销不会被误恢复。
- 注销后重新邀请可正常注册。
- 撤销会取消未发送邮件；重新邀请使用新幂等键。
- 未修改生产 Auth Hook；advisory lock 方案单独提交。
- 详细：`ALPHA01-RC6.20-CONCURRENCY.md`。

### 2.3 AI 接入

- 新增 OpenAPI：`docs/ai/food-passport-invites.openapi.json`。
- 新增 MCP stdio Server：`scripts/mcp-invite-server.mjs`。
- 工具：`preview_invites`、`create_invites`、`get_invite_result`。
- Agent 仅保留预览、新增、发信、查询本次结果；**不能**列表、导出、撤销、审计或 drain 队列。
- Scheduler 令牌只能 drain。
- 详细：`ALPHA01-RC6.20-AI-TOOLS.md`。

### 2.4 管理后台

- 支持逐邮箱指定语言：`email | ja-JP`。
- CSV 导入（email,locale）与导出。
- 队列积压/最早排队时间、取消状态。
- 失败重试、撤销、审计、已注册保护。
- 桌面与 iPhone 布局。

### 2.5 撤销禁用

- 服务端 `POST /invites/revoke` 默认返回 `403 revoke_disabled`；仅当 `INVITE_REVOKE_ENABLED=true` 时开放。
- 管理后台隐藏撤销按钮并显示“Alpha 初期暂停”提示。
- 数据库 RPC、审计与邮件取消逻辑保留，供事务锁方案落地后启用。

### 2.6 容量

- `scripts/capacity-sim.mjs` 模拟 10/30/100 人。
- 结论：10 人通过；30 人首小时受 20 限制；100 人受 90/天 OTP 与 Resend 日额度限制。
- 未放宽任何限流。
- 详细：`ALPHA01-RC6.20-CAPACITY.md`。

## 3. 测试结果

| 层次 | 结果 |
|---|---|
| Node `node --test` | **233 通过 / 0 失败** |
| 邀请 API 单元 | 16 通过 |
| 迁移/DB（PGlite） | 9 通过 |
| 真实 PostgreSQL 并发 | 1 通过 |
| Scheduler | 3 通过 |
| MCP stdio | 1 通过 |
| workerd | 10 通过 / 3 文件 |
| 构建产物冒烟 | 2 通过 |
| 浏览器 E2E | **14 项通过**（桌面 + iPhone 视口） |
| CI | `7b17caa` 的 Data and code checks 成功 |
| 附注 | `Cloudflare Pages` 自动预览集成（`food-passport-preview`）失败，非生产部署链路 |

浏览器验收覆盖：

- Basic Auth 通过/拒绝；API 未授权 401。
- 批量输入、解析预览、逐地址语言。
- 重复邀请与重复提交。
- CSV 导入/导出。
- 重发、撤销、已注册保护。
- 队列处理、审计记录。
- iPhone 390×844 无横向溢出，完整添加流程。
- 无 pageerror。

截图：`docs/screenshots/rc6.20/`（含 `mobile-add.png`）。

## 4. 迁移与回滚

- 迁移：`supabase/migrations/20261215000000_invite_management.sql`。
- 验证 SQL：`docs/sql/verify-invite-management.sql`。
- 回滚 SQL：`docs/sql/rollback-invite-management.sql`。
- 回滚前导出名单：`scripts/invite-allowlist-export.mjs`。
- 详细：`ALPHA01-RC6.20-MIGRATION.md`。

回滚清单：

1. 暂停新增邀请。
2. 导出当前 `invited_emails`。
3. 写入 `ACCOUNT_PILOT_EMAILS`，核对所有已注册用户。
4. 部署 RC6.19 构建。
5. 验证老账户登录、UID、昵称、同步。
6. 可选执行回滚 SQL；队列对象惰性。
7. 已撤销邮箱不会因回滚恢复资格。

## 5. 剩余阻塞项

1. **生产迁移未执行**；需批准。
2. **RC6.20 未部署**；需批准。
3. **Cron Worker 未创建**、`INVITE_SCHEDULER_TOKEN` 未配置；需批准。
4. **Auth Hook advisory lock 未实施**；需单独批准。
5. `feedback@foodpassport.net` 需实际收件确认。
6. Resend 实际日/月额度未确认；100 人可能超限。
7. 真实邀请邮件与真实注册尚未执行（红线）。
8. 管理后台仍为共享 Basic Auth，无独立管理员身份。
9. Resend webhook 暂缓，状态按需查询。
10. 版本号已更新为 RC6.20，但未部署验证。

## 6. 正式迁移与部署清单

1. 批准迁移与候选构建。
2. 备份 `fp_account`/`auth.users`，记录 SHA。
3. 应用迁移，运行验证 SQL。
4. 部署 RC6.20 ZIP（`deploy-cloudflare.mjs deploy rc6.20 --yes`）。
5. 配置 `INVITE_AGENT_TOKEN`、`INVITE_OPS_TOKEN`、`INVITE_SCHEDULER_TOKEN`。
6. 创建/部署 Cron Worker。
7. 验证：三个现有邮箱、老账户、UID、昵称、数据、队列、邀请邮件。
8. 小批量邀请并完成真实注册。
9. 监控 outbox、restore 审计、账户状态接口。
10. 保留 RC6.19 `8a76575b`、RC6.18 `72df4112`、RC6.17 `c88b977a` 回滚。

## 7. 未执行

- 未执行生产迁移。
- 未部署 RC6.20。
- 未创建/部署 Cron Worker。
- 未修改生产 Auth Hook。
- 未批量发送真实邀请邮件。
- 未开放公众注册。
- 未修改餐厅资料、护照、收藏、打卡、同步或美术素材。
