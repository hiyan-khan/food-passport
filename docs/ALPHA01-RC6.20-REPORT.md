# RC6.20 邀请管理系统开发报告

状态：**独立分支开发完成，未部署、未执行生产迁移**。RC6.19 仍是生产版本。

## 1. 交付信息

| 项目 | 值 |
|---|---|
| 分支 | `feature/rc6.20-invite-management` |
| 代码提交 | `7f83e88` |
| 基线 | `release/alpha01-account-email-security` @ `11de35d` |
| 本地构建 | `npm run build:restricted` |
| `_worker.js` SHA-256 | `D7E99CC793649267EEE8EC4829E1AD2CB11AF2AA69B90E491E2C0BA03AB6EE6D` |
| 构建文件数 | 123（含 `admin/` 3 个文件） |
| 构建版本 | 仍为 `803d1622fcf66ea36b80` / RC6.19（未升级版本号，未部署） |
| 生产部署 | 无（仍为 RC6.19 `8a76575b`） |

## 2. 已实现范围

### 2.1 统一数据源

- 新增 `fp_account.invite_check` 查询；`server/account.mjs` 的 OTP/注册/验证/密码登录改为实时查询 Supabase。
- 查询失败一律拒绝，返回统一 `202`，不自动开放。
- `ACCOUNT_PILOT_EMAILS` 不再参与 RC6.20 正常业务逻辑，仅保留用于回滚。
- 已有会话读取不再增加数据库依赖；已注册账户的访问由令牌 Hook 与账户 RPC 的邀请检查保护。

### 2.2 管理 API

- 新增 `server/invites.mjs`，路由 `/api/admin/invites/*`。
- Basic Auth（浏览器）与两个 scoped Bearer 令牌（Agent / Ops）。
- 预览、新增、批量、去重、格式校验、发信、重发、撤销、列表、概览、邮件状态、队列、CSV、审计。
- 管理接口全部服务端鉴权，不依赖前端隐藏。

### 2.3 管理后台

- 新增 `/admin/` 静态后台，沿用 Basic Auth。
- 模块：邀请概览、列表/搜索/筛选、批量新增与解析预览、多语言发信、邮件状态、失败重试、撤销、队列、CSV、审计。
- 预留后续模块导航位置（本轮未开发）。
- 截图：`docs/screenshots/rc6.20/{invites,add,queue,audit}.png`。

### 2.4 邮件

- 新增 `server/invite-email.mjs` 与中/日/英邀请模板，复用 `noreply@foodpassport.net` 与 Resend。
- 与验证码邮件模板、限流桶、状态记录完全独立；不生成 OTP、不创建用户。
- 预览：`docs/email-previews/rc6.20/{zh-CN,ja-JP,en-US}.html`。
- 邮件状态：`queued / sending / accepted / delivered / bounced / complained / failed / unknown`；按需查询 Resend。

### 2.5 可靠投递

- 持久化 outbox：先写任务后发信；`dedupe_key` 唯一；Resend 请求携带 `Idempotency-Key`。
- 幂等请求表：同一 `Idempotency-Key` 重试返回首次结果；并发返回 `409`。
- 预算耗尽：任务保留 `queued`，不静默丢失；管理请求/手动按钮可继续处理。
- 发信失败：邀请资格保留，状态可重试。
- 队列抢占使用 `FOR UPDATE SKIP LOCKED`，多请求不会重复发送。

### 2.6 并发注册补偿

- 撤销仅允许未注册邮箱；已注册返回 `409`。
- 撤销后延迟 reconcile；若窗口内注册成功，自动恢复邀请并审计，避免锁死新账户。
- 未修改现有 Auth Hook；彻底消除窗口的 advisory lock 方案见迁移文档，需单独批准。

## 3. 权限与安全

| 能力 | 游客/用户 | Agent 令牌 | Ops 令牌 / Basic |
|---|---|---|---|
| 预览/新增/发信/结果 | ❌ | ✅ | ✅ |
| 完整列表/导出/撤销/审计 | ❌ | ❌ | ✅ |
| 读取 service role / Resend key | ❌ | ❌ | ❌ |

- 管理 API 120 请求/10 分钟/IP；新增 300/天；邮件 60/小时；单次 100。
- 浏览器 POST 同源校验；Bearer 令牌常数时间比较。
- 审计记录操作者、动作、结果；不记录令牌、验证码、密钥或明文 IP。
- CSV 防公式注入；导出上限 2000 行。

## 4. 测试结果

| 层次 | 结果 |
|---|---|
| Node（`node --test`） | **223 通过 / 0 失败** |
| 其中邀请 API 单元测试 | 12 通过 |
| 其中迁移/DB 测试（PGlite） | 8 通过 |
| workerd（`test:workers`） | 10 通过 / 3 文件 |
| 构建产物冒烟 | 2 通过 |
| 管理后台截图 | 4 张（Edge headless） |

覆盖重点：

- 未认证/错误令牌/跨源/scope 不足。
- 混合文本提取、规范化、去重、无效识别。
- 同一幂等键重复提交：不重复写库、不重复发信。
- 重复添加：`existing` + 不发信。
- 邮件失败：邀请保留，队列可恢复。
- 预算/频率限制：`429` 且不写库。
- 撤销未注册、拒绝已注册。
- 并发注册补偿恢复。
- 回滚后邀请行保留、新增对象移除。
- OTP 邀请查询失败：`202` 且不生成 OTP。

## 5. 需要人工确认

1. **feedback@foodpassport.net 收件**：DNS/Email Routing 已配置；需负责人实际发信确认收件后，再作为正式反馈地址。
2. **真实邀请邮件**：本轮未向真实用户批量发送；需批准后用测试邮箱验证送达与三语渲染。
3. **Auth Hook 事务边界**：本环境无 GoTrue 日志权限；按最坏情况设计并采用 reconcile 补偿。彻底方案需批准修改 Hook。
4. **管理员身份**：当前为共享 Basic Auth + scoped token；未来独立管理员账户与角色权限未实现。
5. **Resend Webhook**：首版按需查询；webhook 暂缓。
6. **无 Cron**：队列依赖管理请求或手动处理；如需要定时排空，可后续增加独立定时 Worker。
7. **版本号**：RC6.20 尚未写入 `data/manifest.json`；正式发布时统一升级。
8. **Pages 预览环境**：当前 Production 之外没有配置预览变量，本地用 workerd/静态 mock 验证。

## 6. 正式迁移与部署计划

1. 批准迁移方案；备份并记录 SHA-256。
2. 应用迁移（仅新增对象；现有 Hook/RPC 不变）。
3. 部署 RC6.20 代码（新构建号），配置 `INVITE_AGENT_TOKEN` / `INVITE_OPS_TOKEN`。
4. 验证：三个现有邮箱、老账户登录、UID/昵称/数据不变；新增一个测试邀请并完成真实注册；撤销一个未注册邀请。
5. 观察 outbox 与账户状态接口；确认无异常后再邀请志愿者。
6. 回滚：先导出当前邀请名单并写入 `ACCOUNT_PILOT_EMAILS`，再部署 RC6.19；禁止直接复用旧名单。

## 7. 回滚兼容

- 迁移是增量的，RC6.19 不依赖新对象。
- RC6.20 期间新增的邀请必须通过导出脚本同步到旧环境变量，否则回滚后会失去资格。
- 撤销是硬删除，导出结果不含已撤销邮箱，回滚不会恢复其资格。
- 已注册用户因撤销被阻止，名单中始终保留。
- 详细步骤见 `ALPHA01-RC6.20-MIGRATION.md`。

## 8. 本轮未做

- 未执行生产数据库迁移。
- 未部署 RC6.20。
- 未向真实用户批量发信。
- 未修改 Auth Hook、账户同步、餐厅目录、护照、收藏、打卡或美术素材。
- 未合并到发布分支，未覆盖 Codex 工作。
