# Culipassia Admin Console V1.2 上线记录

## 当前状态

**尚未部署正式站。** 已完成本地实现、真实数据只读审计、隔离管理表权限验证和本地浏览器验证。Cloudflare 生产配置中尚未发现管理密码、签名密钥或 Access AUD。现有令牌无法读取适用 Access 应用策略。正式域名返回 Access 登录跳转，仅能证明存在边缘拦截，无法证明 Gmail 白名单或 JWT 配置正确。

现有正式部署为 RC6.26，Pages 部署 ID 为 1925cba4-f1ed-4e46-9fc2-aedc085cd1c5，构建提交 db2f900d3c42dd75ddef4edb4bd8a5dbd4a1bec2。此 ID 仅供回滚参考。GitHub main 为 46593f0，开发分支基于该提交。未合并统一账户分支，未修改 Android、正式用户数据、目录或生产变量。

## 数据审计

见 [完整差异](ADMIN-V12-DATABASE-AUDIT.json)。审计事务使用 READ ONLY，结果不包含邮箱或密码。

| 统计口径 | 数量 |
| --- | --- |
| 正式源全部记录 | 238 |
| 正式展示餐厅 | 233（232 verified + 1 memorial） |
| 暂缓记录 | 5 |
| 开发库旧记录 | 156（150 published + 1 memorial + 5 held） |
| 正式源中开发库缺失的 ID | 82 |
| 已有开发记录字段不同 | 151 |
| 开发库无 catalog 的 held | 5 |
| 有效邀请 / 注册 / 未注册 | 5 / 2 / 3 |

目录版本 tokyo-2026-12-27-rc6.25，开发库 head tokyo-2026-12-07-content-r2。RC6.26 的正式站版本与目录版本不同。字段比较包含表示形式差异，不能直接视为需要覆盖的内容。未导入或覆盖任何餐厅。

开发项目新增独立 public.culi_console_state 表，保留原有账户联调表和配置。RLS 已开启，anon 不可读，authenticated 不可更新，service_role 可读写。CAS 更新在事务内验证后回滚。表用于管理草稿、审计、会话撤销及限流，需关注容量与备份。未变更 Auth Hooks 或 OAuth。

## 安全验证

- Node 管理安全测试 12 项通过。覆盖签名、JWT audience/过期/白名单、密码五次锁定 15 分钟、Secure/HttpOnly/SameSite Cookie、CSRF、来源检查、会话注销、限流、审核和稳定 ID。
- 账户及相关管理测试共 96 项通过。旧 /api/admin 路由拒绝访问，防止旧 Basic 或 Bearer 方式绕过新后台。
- 构建成功，Cloudflare 本地运行时构建冒烟测试 3 项通过。
- Cloudflare Workers 专项测试 13 项通过。
- Edge 桌面及触摸测试通过。验证 9 次不打开、第 10 次打开、取消、错误密码和回车导航。测试使用临时本地密码和模拟登录。
- [真实读取截图](../console/evidence-v12/) 来自本机只读业务连接。邀请标识已遮盖。截图不代表正式站已部署或 Cloudflare Access 已联调。
- 尚未验证正式租户有效和无效 JWT、真实浏览器 Access 策略、Pages 到 Supabase REST 的连接、线上缓存及生产邮件。未发送真实邮件。

全量 Node 测试运行遇到本机集成测试长时间未结束，已中止相关运行。具体通过范围以上述专项结果为准。

## 功能边界

真实邀请写入、邮件和撤销分别由开关控制。新增资格不会自动发信。发信及撤销需要确认并再次输入邮箱。撤销沿用既有注册竞态补偿机制，只有启用 INVITE_REVOKE_ENABLED 才展示操作。先在隔离环境验证竞态后再启用。真实业务写入尚未执行联调。

餐厅已接入正式源读取、稳定 ID、草稿、核验、审核、候选导出和发布预览。既有目录的最终发布与回滚执行尚未接通，预览明确显示发布关闭。现有私有 catalog 发布函数与静态站发布需要验证版本锁、批准摘要和发布包流程后才能开放。当前不能在后台正式发布。保留 AI 补全禁用接口。

## 负责人配置步骤

1. 在 Cloudflare Zero Trust 的 Access Applications 中核查现有应用。创建或调整 Self-hosted 应用，覆盖 culipassia.com/admin 和 /admin/*。同时覆盖可访问同一 Worker 的 Pages 域名及预览域名，或禁止其访问管理路径。策略仅 Allow 指定个人 Gmail，默认拒绝其他人。核对登录方式及会话期限。记录应用 AUD 和团队域名。不要将策略设为 Everyone 或 Bypass。
2. 在 Workers & Pages → food-passport → Settings → Variables and Secrets，先配置隔离预览环境。将 ADMIN_PASSWORD 配为 Secret，使用密码管理器生成至少 12 字符的独立密码。将 ADMIN_SECRET 配为独立随机 Secret，至少 32 字符。不要在聊天、代码或截图中粘贴密码。将 ADMIN_STORE_KEY 配为 food-passport-dev 的服务端 Secret。核查现有 SUPABASE_URL、SUPABASE_SERVICE_ROLE_KEY 及 ACCOUNT_RATE_SECRET。
3. 配置普通变量 ACCESS_ISSUER 为 https://团队名.cloudflareaccess.com，ACCESS_AUD 为该应用 AUD，ADMIN_EMAILS 为指定 Gmail。设置 ADMIN_ENABLED=true、ADMIN_STORE_ENABLED=true。初始保持 ADMIN_INVITE_WRITES_ENABLED=false、ADMIN_MAIL_ENABLED=false、INVITE_REVOKE_ENABLED=false。预览也须使用对应 Access AUD。所有值按环境分别设置，禁止把预览密钥写入生产构建。
4. 在隔离预览中验证允许的 Gmail、非白名单 Gmail、伪造及过期 JWT、错误密码锁定、Cookie、跨站请求、注销、过期、数据库读取及权限拒绝。验证 /admin、/admin/* 和 /admin/api/* 的 no-store、noindex、Service Worker 不缓存。检查 Pages 默认域名无法绕过。记录真实测试结果。
5. 验证通过后，由负责人在 Production 配置同名变量和 Secret。邀请写入、邮件、撤销应分别在隔离环境验证后启用。邮件只能由管理员逐封确认发送。真实数据写入测试不得触碰生产用户。
6. 从最新 main 核对差异，生成并校验新的版本包及 manifest。使用仓库既有 scripts/deploy-cloudflare.mjs 发布经验证的包，先核查其 release 记录与 SHA-256。不得跳过发布脚本检查或直接上传未验收的 dist。发布后核查版本、部署 ID、公开页面、Access、后台及 PWA。

## 回滚

发生异常时先将 ADMIN_ENABLED 设为 false 关闭后台，保留 Access 拦截。Cloudflare Pages 的 Deployments 中核对上一已验收生产部署，必要时恢复至上述 RC6.26 部署。恢复后验证正式站版本和账户读写健康状态。保留独立管理表和审计记录，不自动回滚业务数据。目录发布执行目前关闭，后续接通时须使用既有版本回滚流程。
