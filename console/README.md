# Culipassia Admin Console V1.0

V1.1 的真实数据接入、审计结果和上线边界见 [V1.1 验收资料](../docs/ADMIN-V11-ACCEPTANCE.md)。下文保留 V1.0 历史说明。

## 隔离预览

基线为 RC6.26 R2 正式验收记录所在提交 46593f0。地图归属及 PWA 热修复已在该版本验收。开发分支为 development/admin-console-v1，未合并统一账户 API。

在仓库根目录运行 `node console/local.mjs`，访问 http://localhost:4178。可通过 CONSOLE_PORT 修改端口。服务只监听 127.0.0.1，使用 console/.local 下的隔离数据。邮件写入本地测试收件箱，状态“服务商已受理”表示测试投递成功。此模式无真实身份认证，禁止公开部署。

邀请支持批量解析、查重、搜索、撤销与发送状态。当前隔离邀请记录不影响网站登录资格。正式启用前须经批准接入既有邀请 RPC 并核对撤销语义。现有生产账户和数据库均未改动。

餐厅支持结构化录入、完整 JSON 字段、三语简介、分区、多分店标识、来源核验、草稿、预览和审核。提交调用既有目录及餐厅标准校验，审核后导出候选，目录构建仍由原发布流程负责。完整字段区可补充逐字段 provenance。现有 ID 导入后保护字段不可变更。审核结果无法直接发布。

## Google OAuth 核查

[Google Audience 文档](https://support.google.com/cloud/answer/15549945?hl=en)说明在 Google Auth Platform 的 Audience 管理测试用户。本次未找到可验证的公开受支持名单写入 API，因此保留人工维护。邀请资格与 Google 测试用户名单分别维护。未调用私有接口。

## 正式部署方案，等待批准

1. 先在独立 Supabase 测试项目审阅并执行 isolated-store.sql。禁止使用现有生产项目。生产用户接入与正式目录变更须另行审批。
2. 使用独立 Cloudflare Worker 和独立域名，例如 admin.culipassia.com。复制 wrangler.example.jsonc 为部署配置，绑定 public 静态资源，启用 run_worker_first。配置 Cloudflare Access 自托管应用，仅允许批准的个人 Gmail，并设置会话有效期。禁用 workers.dev 与公开预览路由，确保域名受 Access 保护。
3. 配置下表变量与 Secrets。核对 Access issuer 和 audience，先在隔离环境验证登录、未授权、过期、跨站写入和邮件测试收件人限制。Worker 的所有资源和 API 均验证 Access JWT，写请求另验来源与 CSRF。
4. 接入经批准的目录只读快照后再开放既有门店导入及全目录查重。当前 Worker 默认参考目录为空，预览仅含合成测试门店。正式邀请 RPC、邮件投递回执和目录发布交接需在验收后单独联调。现有服务未被修改。
5. 经负责人批准后运行 Wrangler 部署独立 Worker。验证 Access 策略、日志、缓存头和回滚版本。正式网站、Android 和原有 Service Worker 不需重新部署。后台不添加公开导航入口。

|变量|用途|
|---|---|
|ACCESS_ISSUER|https://团队名.cloudflareaccess.com|
|ACCESS_AUD|Access 应用 audience|
|ADMIN_EMAILS|逗号分隔的授权个人 Gmail|
|ADMIN_SECRET|独立随机服务端签名密钥，至少 32 字符，使用 Secret|
|CONSOLE_ISOLATED|仅隔离项目设为 true|
|CONSOLE_STORE_URL|独立 Supabase 项目 HTTPS URL|
|CONSOLE_STORE_KEY|隔离项目服务端密钥，使用 Secret|
|RESEND_API_KEY|可选，已有邮件服务密钥，使用 Secret|
|CONSOLE_MAIL_FROM|已验证的发件地址|
|CONSOLE_TEST_RECIPIENTS|邮件测试收件人精确白名单|

邮件未配置时发送关闭。服务商受理不等于投递成功，接入经过签名验证的投递回执仍需单独实现。当前 Worker 存储使用单行版本比较更新，适用于小规模隔离验证。正式长期运行前须评估事务存储、审计保留、备份和并发容量。

## 验证

`node --test console/security.test.mjs` 运行安全与流程测试。

`node console/browser-check.mjs` 运行真实 Edge 浏览器操作并保存 evidence 截图。需安装项目 Playwright，或用 PLAYWRIGHT_MODULE 指向其安装目录。测试启动独立端口及独立数据目录。

测试结果与限制见 SECURITY-REPORT.md。
