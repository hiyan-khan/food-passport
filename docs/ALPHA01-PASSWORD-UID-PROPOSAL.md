# Alpha 0.1 密码登录与永久 UID 方案（待批准）

日期：2026-12-09（日本时间）  
状态：**历史方案归档；密码与 UID 已在本地实现，默认关闭，未部署、未应用远程迁移**。  
涉及安全架构变更与远程数据库迁移，必须单独获得负责人批准；本轮不执行任何远程 SQL、不修改 Auth 配置。

> 2026-12-09 更新：负责人确认 Supabase 原生邮箱密码认证在 Free 套餐可用，且不采用自建密码系统。密码认证的免费安全方案以 [原生密码认证免费安全方案](./ALPHA01-PASSWORD-FREE-SECURITY.md) 为准；本文的“Pages-only 密码验证”不再是主方案。本文的 UID 注册表方案继续有效。  
> 2026-12-09 进一步更新：原生密码登录、设置/修改/忘记密码、Turnstile token 路径和 UID 展示已在本地实现，默认关闭；详见 [本地实现说明](./ALPHA01-PASSWORD-LOCAL-IMPLEMENTATION.md)。

## 一、密码登录

### 目标

在保留邮箱验证码登录的前提下，为账户增加可选的邮箱 + 密码登录，不改变现有受邀名单、会话 Cookie、同步和删除流程。

### 直接 Supabase Auth 密码端点核查

2026-12-09 核查结论：

- 直接请求 `POST /auth/v1/token?grant_type=password` 时，Supabase Auth 会对**既有用户**校验密码并签发会话；Before User Created 只负责创建用户，Send Email 只负责邮件，两者都不是密码验证 Hook。
- Supabase 的 Password Verification Attempt Hook 仅在 Teams / Enterprise 提供；本项目 Free 计划不能依赖该功能。
- 因此，一旦启用 Supabase 原生密码 provider，密码登录会绕过 Pages 的限流、受邀名单、同源校验和访问保护；得到的 JWT 还可在允许的 Data API RPC 上读写该用户账户。
- 结论：**不在当前 Free 计划启用 Supabase password grant。** 密码登录改为 Pages-only 密码凭据 + OTP/会话签发，或推迟到存在免费可用的密码验证 Hook。

### 约束

- 继续只允许受邀邮箱创建账户；Before User Created Hook 不撤销。
- 继续拒绝 Supabase Auth 直接发信；Send Email Hook 不关闭。
- 不启用 Supabase Email password provider；直接密码授权保持不可用。
- 密码只通过 Pages 同源代理提交；浏览器不直接调用 Supabase Auth 密码端点。
- 密码哈希只保存在私有 schema，Pages 服务端验证后通过 `admin/generate_link` + 现有 OTP 验证换取会话；不在客户端或日志中出现明文。
- 不引入外部密码检查 API，不增加付费服务。
- 密码登录不能绕过 Pages 限流、受邀名单和 `actor()` 白名单复查。

### 建议流程

1. 用户先用邮箱验证码完成登录。
2. 设置密码需要当前会话 + 近期 OTP 挑战；Pages 校验后写入 `fp_account.credentials`。
3. 修改密码需要当前会话 + 近期 OTP；不能只凭旧 Cookie。
4. 密码登录：Pages 验证密码哈希 → 限流/白名单检查 → `admin/generate_link` 生成一次性 OTP → `/auth/v1/verify` 建立会话。
5. 忘记密码：Pages 向受邀邮箱发送单语言重置码；挑战 Cookie 绑定账户、用途、签发时间和一次性 OTP。
6. Supabase 原生密码登录保持禁用；部署前用直连检查确认 `/token?grant_type=password` 不可用。

### 密码与挑战要求

- 最少 12 字符；允许密码管理器、粘贴和长密码，不设置不合理的最大长度（建议上限 256）。
- 不做强制字符组合；使用本地弱密码/常见密码字典拒绝明显弱密码。
- 哈希建议 PBKDF2-HMAC-SHA256 + 每用户随机盐；迭代次数须在 Workers CPU 限制内实测后确定，并使用常量时间比较。若后续采用 Argon2id，需单独安全评审和依赖评估。
- 设置/修改/重置验证码绑定：账户 ID、操作用途（set/change/reset）、签发时间、一次性 OTP；600 秒有效；HMAC 挑战 Cookie 使用 `__Host-`、Secure、HttpOnly、SameSite=Strict。
- 每邮箱/每 IP 密码登录与重置限流；失败响应统一，避免枚举。
- 账户删除仍需新验证码，不能用密码替代删除确认。

### 需要负责人/平台确认

- 批准新增 `fp_account.credentials` 私有表及本地迁移草案。
- 批准 Pages-only 密码验证 + OTP 会话签发方案；不启用 Supabase password provider。
- 确认 PBKDF2 迭代次数与 Workers CPU 预算。
- 安全方案批准后，才修改远程数据库或部署密码登录。

### 验收标准

- 直接 Supabase 密码授权保持不可用；不能绕过 Pages。
- 受邀用户可设置、修改、重置密码；非受邀邮箱不能创建用户。
- 弱密码、错误密码、过期/重放/跨用途验证码、限流均失败且不泄露账户存在性。
- 密码登录与 OTP 登录得到相同会话和同步权限。
- 退出、刷新、刷新令牌轮换、账户删除行为不回归。

## 二、永久 UID

### 目标

为每个账户分配稳定、不可变、可公开显示的 UID，用于账户中心、分享和未来社区查找；不复用邮箱、Supabase UUID 或昵称。

### 建议模型

使用独立 UID 注册表，确保账户删除后也不会主动重新分配：

```sql
create table fp_account.uid_registry (
  uid text primary key,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  retired_at timestamptz
);

alter table fp_account.profiles add column uid text unique references fp_account.uid_registry(uid);
```

- 格式：`FP-XXXXXXXX`，`X` 来自 32 字符大写字母数字表，排除 `0/O/1/I`。
- 随机生成，数据库主键唯一；冲突重试。
- 账户创建时分配 UID；`profiles.uid` 唯一且不可修改。
- 删除 Auth 用户时 `profiles` 级联删除，但 `uid_registry` 行保留，`user_id` 置空并记录 `retired_at`。
- 生成器必须查询/插入注册表；不能仅依赖 `profiles` 唯一约束，否则删除后可能重新生成同一 UID。
- 仅通过 `fp_account_read` 和 `session` 返回本人 UID；不提供公开枚举接口。
- 未来社区 UID 查找必须另行设计隐私开关、限流和防枚举。

### 本地迁移草案与测试

- 迁移文件：`supabase/migrations/20261209004000_public_uid.sql`
- 未应用远程数据库。
- PGlite 测试：`tests/security-uid.test.mjs`，4 项通过。
  - 首次认证读取即创建 profile 并分配 `FP-XXXXXXXX`，不依赖昵称或同步。
  - `INSERT ... ON CONFLICT` 与重复写入不会留下未绑定的 UID 注册记录。
  - 两个账户 UID 唯一；UID 更新被数据库触发器拒绝。
  - 删除 Auth 用户后 profile 消失，`uid_registry` 保留，`user_id` 置空并记录 `retired_at`。
  - `anon`、`authenticated`、`service_role` 无 UID 生成/触发器函数 EXECUTE 权限。

### 迁移顺序（需批准）

1. 只读核对现有 `profiles` 行数、主键和 RLS，确认无异常。
2. 新增 `uid_registry`，启用 RLS，撤销 `anon/authenticated/service_role` 直接表权限。
3. 新增 `profiles.uid` nullable 列与唯一索引。
4. 创建 UID 生成函数：随机 `FP-XXXXXXXX`，插入注册表，冲突重试。
5. 为既有 profile 分配 UID，回填 `profiles.uid`；分批提交，失败可重试。
6. 将 `profiles.uid` 设为 `not null`；更新 `fp_account_read` 等函数返回 UID。
7. 在本地 PostgreSQL/PGlite 测试唯一性、冲突、删除后保留注册表、禁止复用。
8. 预发布验证后才申请生产迁移；生产前备份并记录回滚点。

### 删除后不复用

- `uid_registry` 是永久注册表，不能随账户删除而删除。
- 账户删除只把 `user_id` 置空并记录 `retired_at`。
- UID 生成器只从注册表未占用的值中选择；即使随机碰撞到已注销 UID，唯一约束也会拒绝并重试。
- 不提供“回收 UID”功能；如未来需要保留期策略，另行安全评审。

### 回滚

- 代码回滚后，`uid` 列和注册表可保留但不再返回；不要删除已分配 UID。
- 如必须删除，先确认没有前端/外部引用，再在批准窗口执行。
- 不执行逆向数据迁移，不重置既有 UID。

### 验收标准

- 每个账户有且仅有一个 `FP-XXXXXXXX` UID，跨设备、刷新、重新登录不变。
- 唯一约束和冲突重试有效。
- 非本人无法通过现有 API 枚举他人 UID。
- 删除账户后 `profiles` 消失，但 `uid_registry` 保留；原 UID 不会被主动重新分配。
- 账户中心可显示/复制 UID，三语友好。

## 三、审批点

以下操作必须暂停并等待负责人批准：

- 远程数据库迁移或回填 UID。
- 修改 Supabase Auth provider、密码策略、邮件模板或 Hook。
- 正式部署包含密码登录或 UID 的候选包。
- 启用任何付费服务或外部密码检查 API。

在批准前，可以继续完成不依赖远程配置的本地实现、测试、UI 和文档。
