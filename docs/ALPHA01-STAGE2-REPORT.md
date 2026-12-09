# Alpha 0.1 阶段二交付报告

日期：2026-12-09（日本时间）  
阶段：RC3 构建核验 + 账户中心 UI 重构 + 部署 CLI + 密码/UID 安全方案  
状态：**RC3 已通过 Wrangler CLI 部署为当前生产 `3741a025`；RC4 已构建待批准**

## 一、RC3 构建包核验

详见 [RC3 构建包核验](./ALPHA01-RC3-VERIFICATION.md)。

- ZIP：`food-passport-alpha01-rc3-62cbe14.zip`
- SHA-256：`5B69340713F589894EA6403235E0BF9D41A68C8E2B6AD356D70164759326709E`
- 源码提交：`62cbe14`
- ZIP 115 个文件与 `dist/` 逐文件一致
- `_worker.js`：`1D751B2AE838EB53A0E78BC2F2709E3DFE229928E4F008BC7CDFF3F038957FC9`
- 实际 RC3 ZIP 解压后 workerd 冒烟：2 项通过
- 构建时 Node 测试 103 项；构建后新增的测试不计入 RC3 包内代码

## 二、账户中心与登录页 UI 重构

详见 [UI 重构记录](./ALPHA01-ACCOUNT-UI-REFACTOR.md)。

预览：

- [登录页](./previews/account-login.png)
- [账户中心](./previews/account-center.png)

改动：

- 登录页增加品牌标识、用途说明、隐私提示。
- 验证码页显示接收邮箱，支持更换邮箱。
- 账户中心显示头像占位、昵称、邮箱，按“账户信息 / 数据与备份 / 账户与安全 / 危险操作”分区。
- 删除页支持返回账户中心。
- 三语文案补齐。
- `/api/account/session` 返回本人邮箱，仅用于账户中心显示。

浏览器验证：

- 三语渲染、语言切换、输入保留。
- 更换邮箱、删除页返回。
- 暂缓合并、合并游客档案、退出登录、会话恢复。
- 无控制台错误。

## 三、Cloudflare CLI 部署

详见 [Cloudflare Pages 部署与回滚](./CLOUDFLARE-DEPLOYMENT.md)。

新增：

- `scripts/deploy-cloudflare.mjs`
- `release/releases.json`
- `release/rc1-files.json`、`rc2-files.json`、`rc3-files.json`、`rc4-files.json`
- `pnpm run deploy:cloudflare`

能力：

- `auth-check`：核对 Token、账户、项目、域名和 Production 分支
- `verify <release>`：校验 ZIP SHA、逐文件哈希、`_worker.js` 和源码 blob
- `deploy <release> --yes`：解压到独立临时目录，`--no-bundle` 部署，不重新构建
- `check <deployment-id>`：匿名 401、noindex、Basic challenge、固定地址
- `logs`：查看部署日志
- `rollback <release> --yes`：重新部署已知包

部署结果：

- 本机 Wrangler 4.172.0 已配置受限 Token。
- RC3 已部署为 Production `3741a025-c3b8-43e0-a4df-860d4ca79ee8`。
- 匿名主域名、固定地址、项目别名和账户状态接口均 401 + noindex。
- Token 曾在聊天中暴露，部署完成后必须轮换。

## 四、密码登录与 UID 安全方案

详见 [密码与 UID 方案](./ALPHA01-PASSWORD-UID-PROPOSAL.md)。

关键结论：

- 负责人确认 Supabase 原生邮箱密码在 Free 套餐可用，不采用自建密码系统。
- 免费安全组合调整为：Supabase 原生密码 + 内置限流 + Cloudflare Turnstile + Custom Access Token 受邀 Hook + RLS。
- Password Verification Attempt Hook 仅 Teams/Enterprise；改用 Custom Access Token Hook 在 JWT 签发前拒绝非受邀用户。
- 密码至少 12 字符，支持密码管理器，不使用外部密码检查 API，不增加付费服务。
- 公开 UID 采用 `FP-XXXXXXXX`；使用 `uid_registry` 永久注册表，删除账户后不主动重新分配。

最新安全方案见 [原生密码认证免费安全方案](./ALPHA01-PASSWORD-FREE-SECURITY.md)。

UID 本地迁移草案：`supabase/migrations/20261209004000_public_uid.sql`。PGlite 4 项通过：首次认证读取即分配 `FP-XXXXXXXX`、ON CONFLICT 与重复写入无孤儿记录、UID 不可变、删除后注册表保留且不复用、API 角色无生成函数权限。未应用远程。

RPC 白名单复查：`supabase/migrations/20261209005000_account_rpc_allowlist.sql`。PGlite 2 项通过：移出受邀名单后，旧 JWT 仍无法调用 `fp_account_read/write/nickname`；API 角色无 helper 执行权限。未应用远程。

## 五、测试与构建

```text
node --test
107 pass / 0 fail

pnpm run test:workers
4 pass / 0 fail

pnpm run test:built
2 pass / 0 fail
```

新增回归：

- 合并游客档案幂等、账户隔离
- 退出登录清理 Cookie
- refresh token 恢复会话并轮换 Cookie
- 新账户状态饮食偏好归一化
- 三语账户文案完整性

## 六、候选包

RC3（已部署为 `3741a025-c3b8-43e0-a4df-860d4ca79ee8`）：

```text
food-passport-alpha01-rc3-62cbe14.zip
SHA-256: 5B69340713F589894EA6403235E0BF9D41A68C8E2B6AD356D70164759326709E
```

RC4（UI 重构候选，待批准）：

```text
food-passport-alpha01-rc4-9f83961.zip
SHA-256: 888F75480C9C72BA984A4B9B7C97BF16AC6964991EC8D4D6495124CD8614A482
```

RC4 源码：`9f83961`；未部署。

## 七、下一步

1. 负责人创建最小权限 Cloudflare Pages API Token，配置本机安全文件。
2. 运行 `auth-check`，确认项目 `food-passport`、域名 `foodpassport.net` 和 Production 分支。
3. 部署 RC3，记录 Deployment ID，验证匿名 401/noindex。
4. RC4 UI 重构待负责人预览和批准后部署。
5. 日语邮件、Gmail、iPhone、账户删除继续按验收计划执行。
