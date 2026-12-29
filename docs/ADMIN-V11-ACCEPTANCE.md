# Culipassia Admin Console V1.1 验收资料

## 范围

继续 development/admin-console-v1。保留 V1.0 视觉布局。真实账户与开发库仅执行只读事务。草稿、审核与导出存于本机隔离目录。没有发送真实邮件、修改生产数据库、Auth Hooks、OAuth、环境变量或发布目录。

## 数据核查

GitHub main 的东京目录 blob 为 33b0d52e66af7347a3ccadf4c5675917a2d76911，与本地 RC6.26 基线一致。正式发布记录见 RC6.26 RELEASE REPORT。该版本地图修复不改变目录版本。

|项目|读取结果|
|---|---|
|正式源目录|238 条，232 verified、1 memorial、5 held|
|正式目录版本|tokyo-2026-12-27-rc6.25|
|开发库目录|156 条，150 published、1 memorial、5 held|
|开发库 head|tokyo-2026-12-07-content-r2|
|有效邀请|5|
|已注册用户|2|
|未注册邀请|3|
|可识别已撤销邀请|0|

逐 ID 比较发现 82 条正式源记录在开发库缺失，5 条 held 没有开发库 catalog，151 条有 catalog 的记录均存在字段差异。常见差异包括 status、checked、营业历史、坐标及来源证据。开发库与正式源采用不同的数据表示和历史版本，字段差异不等同于每项均需覆盖。开发库没有独有 ID。禁止以开发库覆盖正式源。

逐 ID 差异、字段名、表结构、函数签名与安全属性见 [数据库审计](ADMIN-V11-DATABASE-AUDIT.json)。未输出用户邮箱、昵称、密钥或密码。真实截图见 ../console/evidence-v11/，邀请截图已遮盖个人标识。

## 复用与限制

- 本机预览通过只读事务调用现有邀请列表、账户目录和邀请审计函数。额外只读查询用于补充邀请行的昵称、UID 和历史撤销状态。旧管理 API 的 GET 会执行 reconcile 和限流写入，因此本阶段没有直接调用该入口。
- Worker 适配器通过现有只读 RPC 读取账户，并读取开发库目录。写入路由只允许独立草稿存储。真实邀请、撤销、重邀、邮件发送与发布路由均关闭。
- 已有邀请增删和邮件机制保留在 server/invites.mjs，正式启用须单独批准，且需为管理写入补齐独立权限、二次确认和审计接线。撤销现有函数会拒绝已注册账户。
- 既有目录流程使用 fp_internal.catalog_submit、catalog_approve、catalog_import、catalog_publish、catalog_rollback。当前后台复用候选和目录校验，提供草稿核验、审核、候选导出及发布确认预览。完整发布包组装、批准摘要核对、发布及回滚操作尚未接入执行，需负责人批准后联调。现有发布函数保持关闭。
- AI 补全保留禁用的 provider 接口。未接入食べログ评分，历史字段仅随源目录保留。

## 本机预览

真实数据预览 http://localhost:4193/ 仅监听回环地址。该预览无 Cloudflare Access，禁止公开。数据库连接只在服务进程内，预览使用独立本地草稿目录。服务进程重启后须重新提供连接。审计脚本需要 PG_MODULE、ACCOUNT_DB_URL、DEV_DB_URL。连接项目标识固定，事务强制 READ ONLY，TLS 使用 Supabase 公共根证书验证。

## 安全与上线方案

1. 保持 main 和正式站不变。先在独立预览环境验证 Worker 与 Cloudflare Access 的个人 Gmail 策略，验证 issuer、audience、JWT、会话过期、注销、CSRF、限流及缓存响应。
2. 为草稿和审计选用单独批准的隔离存储。不得写入 food-passport-dev 的账户联调数据。现有隔离存储 SQL 仅供审阅，不自动执行。存储配置会拒绝已知账户及开发项目。
3. Worker 路由计划为 culipassia.com/admin/*，并为 /admin 配置重定向。必须保证 Access 覆盖整个路径及所有 API，且 Worker 优先处理。公开页面不添加入口。需与当前 Pages Worker 的路由配置核对后再批准发布。
4. 配置 ADMIN_SECRET、ADMIN_EMAILS、ACCESS_ISSUER、ACCESS_AUD、BUSINESS_READ_ENABLED、ACCOUNT_SUPABASE_URL、ACCOUNT_READ_KEY、DEV_SUPABASE_URL、DEV_READ_KEY、CONSOLE_ISOLATED、CONSOLE_STORE_URL、CONSOLE_STORE_KEY。密钥一律使用服务端 Secret。账户和开发读取密钥应限制权限，现有服务角色密钥须单独评估风险。
5. 保持 /admin/ 与管理 API 的 Cache-Control: no-store。公开站 Service Worker 必须显式绕过 /admin 和 /admin/*，并清理可能的旧缓存。独立 Worker 不注册 Service Worker。正式部署需批准后验证旧 PWA 升级和回滚。
6. 发布、真实邮件及生产邀请写入继续禁用。后续接线必须复用现有幂等键、邮件队列、审核摘要和基线版本锁，并提供人工二次确认。回滚使用既有 catalog_rollback 的 expected/target/reason 校验，须单独批准。

## 验证

独立安全报告见 [Admin V1.1 安全测试报告](ADMIN-V11-SECURITY.md)。

运行 node --test console/security.test.mjs。覆盖身份与 JWT、会话、CSRF、注销、限流、审核和邀请隔离逻辑。真实数据读取已在两个项目的只读事务中验证。Cloudflare 实际租户、Worker REST 连接、PWA 线上行为和正式域名尚未联调。
