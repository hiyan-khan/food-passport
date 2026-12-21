# RC6.20 邀请邮件自动调度

状态：**已实现，未部署**。生产仍为 RC6.19。

## 1. 方案选择

Cloudflare Pages 不支持 Cron Trigger 或 Scheduled Events。可选方案：

| 方案 | 成本 | 结论 |
|---|---|---|
| Pages 请求内顺带 drain | 0 | 不可靠，管理员不访问就不处理 |
| GitHub Actions 定时调用 | 免费额度 | 延迟不稳定，令牌放 GitHub |
| **独立 Worker + Cron Trigger 调用 Pages drain** | **Workers 免费额度内** | **采用** |
| Cloudflare Queues | 需付费/额外配置 | 本轮不采用 |
| D1/R2 队列 | 额外资源 | 不需要，Supabase outbox 已是持久队列 |

## 2. 架构

```text
Cloudflare Cron (*/5 * * * *)
        │
        ▼
food-passport-invite-scheduler (Worker)
        │  POST /api/admin/invites/queue/drain
        │  Authorization: Bearer <INVITE_SCHEDULER_TOKEN>
        ▼
Pages /api/admin/invites/queue/drain
        │  只允许 queue scope
        ▼
Supabase outbox → Resend
```

- Worker 不接触 Supabase service role key 或 Resend key。
- 调度令牌只授予 `queue` scope，不能新增/撤销/导出/审计。
- 每次 Cron 最多调用 3 批，每批最多 10 封；预算上限仍为 60 封/小时。

## 3. 可靠性

| 场景 | 行为 |
|---|---|
| 预算耗尽 | 任务保持 `queued`，1 小时后重试 |
| 临时网络/5xx/429 | 指数退避 1m / 5m / 30m / 120m |
| 最大尝试 | 10 次后进入 `failed` |
| Worker 中断 | `sending` 超过 10 分钟自动回收，凭同一 Resend Idempotency-Key 重试 |
| 撤销邀请 | 该邮箱的 `queued/sending` 任务标记 `cancelled` |
| 积压保护 | `queued + sending` 达到 1000 时拒绝新任务 |
| 重复发送 | outbox `dedupe_key` 唯一 + Resend `Idempotency-Key` |
| 验证码预算 | 使用独立的 `invite_mail_hour`，不占用 OTP 的 20/小时 |

## 4. 成本

Workers 免费计划包含 Cron Trigger 与 100,000 请求/天：

- 每 5 分钟一次 = 288 次/天。
- 每次最多 3 个 subrequest ≈ 864 次/天。
- 无 Queues、D1、R2 费用。

无需购买资源；部署 Worker 与 Cron 属于新增 Cloudflare 资源，**需批准后执行**。

## 5. 配置

1. Pages Production 新增 secret：`INVITE_SCHEDULER_TOKEN`（≥32 字符，与 Worker 相同）。
2. 部署 Worker：

```bash
wrangler deploy --config workers/invite-scheduler/wrangler.scheduler.toml
wrangler secret put INVITE_SCHEDULER_TOKEN --config workers/invite-scheduler/wrangler.scheduler.toml
```

3. 验证：

```bash
# 管理 API（Ops token）
curl -X POST https://foodpassport.net/api/admin/invites/queue/drain \
  -H "Authorization: Bearer <scheduler token>" -H "Content-Type: application/json" -d '{}'
```

预期：只返回 `sent/queued/failed/cancelled`，不能访问列表、撤销或审计。

## 6. 未部署原因

- 需要你批准创建 Worker 与 Cron Trigger。
- 生产 Pages 尚未配置 `INVITE_SCHEDULER_TOKEN`。
- 迁移未执行，`fp_account_invite_outbox` 尚不存在。

## 7. 回滚

1. 删除/停用 Cron Worker（`wrangler delete`）。
2. 移除 Pages 的 `INVITE_SCHEDULER_TOKEN`。
3. 队列数据保留在 Supabase，不影响邀请资格。
4. 可继续用 Ops 手动 drain。

## 8. 监控

- `GET /api/admin/invites/queue`（Ops）：状态计数、`backlog`、`oldestQueuedAt`。
- 邀请列表包含每封邮件的最新状态。
- 人工 drain 仍保留，作为应急入口。
