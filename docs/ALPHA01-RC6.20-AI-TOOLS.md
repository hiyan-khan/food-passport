# RC6.20 AI 工具接入与授权

状态：已实现并本地测试；**未部署**。

## 1. 授权模型

| 令牌 | Scope | 能力 |
|---|---|---|
| `INVITE_AGENT_TOKEN` | `preview`, `add`, `send`, `result` | 预览、新增、发邀请邮件、查询本次结果 |
| `INVITE_OPS_TOKEN` | 全部 | 列表、导出、撤销、审计、队列 |
| `INVITE_SCHEDULER_TOKEN` | `queue` | 仅 drain 队列 |
| Basic Auth | 全部 | 人工管理后台 |

Agent 令牌：

- 不能导出完整邮箱列表；
- 不能撤销邀请；
- 不能读取全量审计；
- 不能查询其他管理员的任务（`result` 需要请求 id）；
- **不能 GET 队列或 drain 全局队列**（本轮已从 Agent scope 移除）。

令牌 ≥32 字符，服务端常数时间比较；不得写入聊天、仓库、前端或日志。

## 2. ChatGPT 接入（Actions / 受控 API）

OpenAPI 文件：`docs/ai/food-passport-invites.openapi.json`

包含 3 个 operation：

| operationId | 方法 | 路径 |
|---|---|---|
| `preview_invites` | POST | `/api/admin/invites/preview` |
| `create_invites` | POST | `/api/admin/invites` |
| `get_invite_result` | GET | `/api/admin/invites/result` |

在 ChatGPT 中：

1. 新建自定义 GPT / Action。
2. 导入上述 OpenAPI。
3. Authentication 选择 API Key / Bearer，填入 Agent 令牌（由用户在自己的 GPT 配置中保存）。
4. 不需要也不允许填写 Supabase service role key 或 Resend key。

调用约定：

- `create_invites` 必须带 `Idempotency-Key`；ChatGPT 每次调用生成一个，重试复用。
- 自然语言直接传给 `text`；服务端负责提取、去重、校验。
- 返回逐条 `outcome`、`emailStatus`、`locale`。
- 不能把 200/202 当作邮件已送达；只依据 `emailStatus`。

## 3. MCP Server（Claude / Codex / 本地 AI）

实现：`scripts/mcp-invite-server.mjs`（stdio JSON-RPC，无额外依赖）。

配置示例：

```json
{
  "mcpServers": {
    "food-passport-invites": {
      "command": "node",
      "args": ["scripts/mcp-invite-server.mjs"],
      "env": {
        "FOOD_PASSPORT_ADMIN_URL": "https://foodpassport.net",
        "FOOD_PASSPORT_INVITE_TOKEN": "<agent token>"
      }
    }
  }
}
```

工具定义：

### `preview_invites`

- 输入：`text` 或 `items[{email, locale}]`，可选 `locale`。
- 输出：`valid`、`invalid`、`duplicates`、`items`。
- 只读，不写库、不发信。

### `create_invites`

- 输入：`text` 或 `items`，可选 `locale`、`sendEmail`、`idempotencyKey`。
- 输出：`requestId`、`summary`、`results`。
- 自动写入邀请资格；`sendEmail` 默认 true。
- 相同 `idempotencyKey` 重试不会重复发信。

### `get_invite_result`

- 输入：`requestId`。
- 输出：`{ state, response }`。

## 4. 自然语言示例

用户：

> 邀请以下三个邮箱加入 Food Passport A 测：a@x.com、b@y.com、c@z.com

AI：

1. 调用 `preview_invites`（可选）。
2. 调用 `create_invites`，`text` 原样传入，`locale=zh-CN`，生成幂等键。
3. 读取 `results`：
   - 新增 3、已存在 0、无效 0；
   - 邮件已受理/排队/失败数量；
   - 失败项提示可重试，不自行重复调用导致重发。

## 5. 安全边界

- Agent 工具不暴露列表、导出、撤销、审计、队列控制。
- 所有请求经 Pages 服务端鉴权、IP 限流、预算与幂等检查。
- 管理 API 不返回 service role key、Resend key 或完整令牌。
- MCP/ChatGPT 只持有 scoped token；令牌轮换只需更新调用方配置与 Pages secret。
- 不要把令牌粘贴到聊天；在工具的 secret 配置中保存。

## 6. 测试

- `tests/invite-admin.test.mjs`：Agent/Ops/Scheduler scope、幂等、逐地址语言、撤销取消邮件。
- `tests/mcp-invite.test.mjs`：真实 stdio MCP 握手、工具列表、preview/create/result、Authorization 与 Idempotency-Key。
- `tests/admin-ui/run.mjs`：浏览器端权限与交互。
