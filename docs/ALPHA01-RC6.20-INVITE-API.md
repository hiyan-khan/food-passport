# RC6.20 邀请管理 API 与 AI 接入规范

状态：开发分支实现，**未部署**。本文描述已实现并本地测试的接口契约。

## 1. 基础信息

- 站点：`https://foodpassport.net`
- 管理页：`https://foodpassport.net/admin/`
- API 前缀：`/api/admin/invites`
- 认证：Basic Auth（人工后台）或 Bearer 邀请令牌（AI / CLI）
- 所有响应 `Cache-Control: no-store`、`X-Robots-Tag: noindex, nofollow, noarchive`

## 2. 认证与权限

### 2.1 凭据

| 调用方 | 凭据 | 权限 |
|---|---|---|
| 管理后台浏览器 | Basic Auth `foodpassport:<RESTRICTED_SITE_PASSWORD>` | 全部 |
| AI / 自动化 | `Authorization: Bearer <INVITE_AGENT_TOKEN>` | 预览、新增、发信、查询本次结果 |
| 运维 CLI | `Authorization: Bearer <INVITE_OPS_TOKEN>` | 全部（含列表、导出、撤销、审计） |
| 自动调度 | `Authorization: Bearer <INVITE_SCHEDULER_TOKEN>` | 仅队列 drain |

- 令牌必须 ≥32 字符；服务端常数时间比较。
- 浏览器 POST 必须与站点同源（`Origin` 校验）。
- 未认证返回 `401` 与 Basic challenge。
- 令牌缺失或格式不足时，Bearer 认证失败（fail closed）。

### 2.2 Scope 对照

| 能力 | Agent 令牌 | Ops 令牌 / Basic |
|---|---|---|
| `POST /preview` | ✅ | ✅ |
| `POST /`（新增邀请） | ✅ | ✅ |
| `POST /resend` | ✅ | ✅ |
| `GET /result` | ✅ | ✅ |
| `POST /queue/drain` | ❌（仅 Scheduler） | ✅ |
| `GET /`（完整列表） | ❌ | ✅ |
| `GET /export.csv` | ❌ | ✅ |
| `POST /revoke` | ❌ | ✅ |
| `GET /audit` | ❌ | ✅ |

Agent 令牌不能读取完整邮箱列表、导出 CSV、撤销邀请或查询全量审计。

## 3. 接口

### 3.1 解析预览

`POST /api/admin/invites/preview`

```json
{ "text": "邀请以下邮箱加入 Food Passport A 测：a@x.com；b@y.com\nA@X.COM" }
```

```json
{
  "valid": ["a@x.com", "b@y.com"],
  "invalid": [],
  "duplicates": ["a@x.com"],
  "total": 3
}
```

- 只读，不写库、不发信。
- 支持逗号、分号、中文标点、换行、`mailto:` 与混合文本。
- 单次有效邮箱上限 100。

### 3.2 新增邀请

`POST /api/admin/invites`

请求头：`Idempotency-Key: <8-128 字符>`（**必填**；网络重试必须复用）。

```json
{
  "text": "a@x.com\nb@y.com",
  "locale": "zh-CN",
  "sendEmail": true,
  "source": "api"
}
```

也接受 `{ "emails": ["a@x.com"] }` 或 `{ "items": [{ "email": "a@x.com", "locale": "ja-JP" }] }`。

文本中每一行可用 `邮箱 | ja-JP` 指定该邮箱语言；未指定时使用批次 `locale`。

```json
{
  "requestId": "6f2d…",
  "dryRun": false,
  "summary": { "total": 2, "added": 2, "existing": 0, "invalid": 0,
    "emailSent": 2, "emailQueued": 0, "emailFailed": 0 },
  "results": [
    { "email": "a@x.com", "outcome": "added", "emailStatus": "accepted", "reason": null, "locale": "zh-CN" },
    { "email": "b@x.com", "outcome": "added", "emailStatus": "accepted", "reason": null, "locale": "ja-JP" }
  ]
}
```

语义：

- 邀请先写入数据库，再创建邮件任务；发信失败不回滚邀请。
- 重复添加返回 `existing`，不重复发信；只有显式 `resend` 才重发。
- `sendEmail: false` 只加资格；`emailStatus` 为 `skipped`。
- `dryRun: true` 等价于预览。
- 同一个 `Idempotency-Key` 重试返回首次响应，不重复写库/发信。
- 并发相同 key：一个成功，另一个返回 `409 duplicate_in_progress`，稍后用 same key 重试即可拿到结果。
- 单次上限 100；每日 300（`invite_add_day`）。

### 3.3 查询本次请求结果

`GET /api/admin/invites/result?key=<requestId>`

返回 `{ state, response }`，其中 `response.body` 为新增接口的完整响应。Agent 令牌只能查询自己创建的请求。

### 3.4 重发邀请邮件

`POST /api/admin/invites/resend`

```json
{ "email": "a@x.com", "locale": "ja-JP" }
```

- 仅允许已受邀邮箱。
- 必须带 `Idempotency-Key`，重复重试不会重复发信。
- 受 60 封/小时预算限制；超限返回 `429`。

### 3.5 撤销邀请（Alpha 初期禁用）

`POST /api/admin/invites/revoke`（仅 Ops / Basic）

- 默认返回 `403 { "error": "revoke_disabled" }`。
- 只有设置 `INVITE_REVOKE_ENABLED=true` 才会执行撤销；事务锁方案落地前保持关闭。

```json
{ "email": "a@x.com" }
```

- 未注册：删除邀请资格，立即生效，审计保留。
- 已注册：`409 { "error": "registered_account" }`，不删除、不封禁。
- 不存在：`404`。

### 3.6 列表与概览

`GET /api/admin/invites?query=&status=&limit=&offset=`（仅 Ops / Basic）

`status`：`all` / `pending` / `registered` / `queued` / `email_failed`。

```json
{
  "total": 3,
  "overview": { "total": 3, "pending": 2, "registered": 1, "emailFailed": 0 },
  "stats": { "queued": 0, "accepted": 1, "delivered": 2 },
  "rows": [{
    "email": "a@x.com", "invitedAt": "2026-12-11T06:42:13Z", "invitedBy": "basic",
    "source": "manual", "note": null, "registered": false, "registeredAt": null,
    "emailStatus": "accepted", "emailSentAt": "2026-12-11T06:42:15Z",
    "emailId": 12, "queued": false
  }]
}
```

### 3.7 邮件状态刷新

`POST /api/admin/invites/status`（Ops / Basic）

```json
{ "id": 12 }
```

按需调用 Resend `GET /emails/{id}`，更新为 `delivered / bounced / complained / unknown`。

### 3.8 队列

- `GET /api/admin/invites/queue`（Ops）：各状态计数、`backlog`、`oldestQueuedAt`。
- `POST /api/admin/invites/queue/drain`（Scheduler / Ops）：处理最多 10 封排队邮件。
- 自动调度由独立 Cron Worker 每 5 分钟调用；详见 `ALPHA01-RC6.20-QUEUE-SCHEDULER.md`。

发送预算耗尽时，任务保留为 `queued` 并设置下次尝试时间，不会丢失。

### 3.9 CSV

`GET /api/admin/invites/export.csv?query=&status=`（仅 Ops）

- UTF-8 BOM，Excel 兼容。
- 防公式注入：以 `= + - @` 开头的单元格前加 `'`。
- 最多导出 2000 行。

### 3.10 审计

`GET /api/admin/invites/audit?limit=&offset=`（仅 Ops）

返回时间、邮箱、动作、执行者、结果；不含令牌、验证码、密钥或明文 IP。

## 4. 错误码

| HTTP | error | 含义 |
|---|---|---|
| 400 | `invalid_body` / `invalid_json` / `invalid_email` / `too_many_emails` | 输入问题 |
| 401 | `unauthorized` | 缺少/错误凭据 |
| 403 | `invalid_origin` / `forbidden` | 跨源或 scope 不足 |
| 404 | `not_found` / `not_invited` | 记录不存在 |
| 409 | `registered_account` | 已注册，禁止撤销 |
| 409 | `duplicate_in_progress` | 相同幂等键正在处理 |
| 429 | `rate_limited` | 频率/预算限制，含 `retryAfter` |
| 502 | `upstream_failed` | Supabase 或 Resend 失败 |
| 503 | `unavailable` | 服务端配置缺失（fail closed） |

## 5. AI 接入指南

### 5.1 推荐方式

1. 在调用方的 secret store 中配置：
   - `FOOD_PASSPORT_ADMIN_URL=https://foodpassport.net`
   - `FOOD_PASSPORT_INVITE_TOKEN=<INVITE_AGENT_TOKEN>`
2. 使用 `scripts/invite-admin.mjs` 或等价 HTTP 调用。
3. 每次批量操作生成一个 `Idempotency-Key`；重试复用同一个 key。
4. 先 `--dry-run` 预览，再执行正式添加。
5. 只向调用方返回逐条结果，不返回完整邮箱列表或生产密钥。

### 5.2 自然语言到操作

管理员输入：

> 邀请以下三个邮箱加入 Food Passport A 测：a@x.com、b@y.com、c@z.com

AI 应：

1. 原样把文本传给 `add`（服务端负责提取、规范化、去重、校验）。
2. 使用一个固定幂等键调用一次。
3. 按 `results` 汇总：新增、已存在、无效、邮件已受理/排队/失败。
4. 若出现 `emailQueued`，提示稍后处理队列；若 `emailFailed`，提示可重试。
5. 不自行重试发信；失败重试由显式 `resend` 或队列处理完成。

### 5.3 禁止事项

- 不得在对话、代码仓库、前端资源或日志中写入 `SUPABASE_SERVICE_ROLE_KEY`、`RESEND_API_KEY`、`RESTRICTED_SITE_PASSWORD`。
- 不得把 `INVITE_AGENT_TOKEN` 提供给未授权的第三方。
- 不得绕过管理 API 直接写 Supabase 表。
- 不得用接口 200/202 宣称邮件已送达；只能依据 `emailStatus` 与 Resend 状态。

### 5.4 CLI 示例

```bash
export FOOD_PASSPORT_ADMIN_URL="https://foodpassport.net"
export FOOD_PASSPORT_INVITE_TOKEN="<agent token>"

node scripts/invite-admin.mjs add "邀请以下邮箱加入 Food Passport A 测：a@x.com, b@y.com" --dry-run
node scripts/invite-admin.mjs add --file emails.txt --no-send
node scripts/invite-admin.mjs list --status pending
node scripts/invite-admin.mjs resend a@x.com --locale ja-JP
node scripts/invite-admin.mjs queue
node scripts/invite-admin.mjs drain
```

## 6. 限制

| 项目 | 值 |
|---|---|
| 单次新增 | 100 |
| 每日新增 | 300 |
| 邀请邮件 | 60 / 小时 |
| 单次 CSV 导出 | 2000 行 |
| 队列单次处理 | 10 封 |
| 管理 IP 限流 | 120 / 10 分钟 |
| 请求体 | 64 KB |
