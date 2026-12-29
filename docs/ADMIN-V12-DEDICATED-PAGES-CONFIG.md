# Culipassia Admin Preview 独立 Pages 配置

## 项目参数

| 项目 | 值 |
| --- | --- |
| Pages 项目 | culipassia-admin-preview |
| Git 仓库 | hiyan-khan/food-passport |
| Production branch | development/admin-console-v1 |
| Preview branch deployments | None |
| Framework preset | None |
| Root directory | 仓库根目录 |
| Build command | pnpm run build:admin-preview |
| Output directory | dist |
| Node.js | 22 |
| 允许的管理主机 | culipassia-admin-preview.pages.dev |

独立项目的 Production 环境仅承载预览。关闭其他分支自动部署，限制直接上传权限，并保护指定 Git 分支。项目创建过程可能触发首次部署，请在获准部署后执行创建和部署步骤。现阶段只记录参数。

构建脚本要求 Pages 自动提供的 CF_PAGES_BRANCH 精确匹配指定分支。Cloudflare 构建还核查 CF_PAGES_URL 属于独立项目。随机部署域名可用于构建识别，运行时一律拒绝访问。构建关闭账户客户端及离线 Worker，所有路径均由 Pages Worker 处理。

## 环境配置

在独立项目的 Production 环境设置以下变量。Preview 环境不存管理 Secret。

| 名称 | 类型 | 来源或初始值 |
| --- | --- | --- |
| NODE_VERSION | Text | 22 |
| ADMIN_ENABLED | Text | false |
| ADMIN_STORE_ENABLED | Text | false，验证时由负责人启用 |
| ADMIN_EMAILS | Text | 指定个人 Gmail，逗号分隔 |
| ACCESS_ISSUER | Text | Access 团队 HTTPS 域名 |
| ACCESS_AUD | Text | 独立 Access 应用的 Application Audience |
| ADMIN_PASSWORD | Secret | 独立随机密码，12–256 字符 |
| ADMIN_SECRET | Secret | 独立随机签名密钥，至少 32 字符 |
| ADMIN_STORE_KEY | Secret | food-passport-dev 的独立 Supabase Secret |
| ADMIN_INVITE_WRITES_ENABLED | Text | false |
| ADMIN_MAIL_ENABLED | Text | false |
| INVITE_REVOKE_ENABLED | Text | false |

本项目不需要正式账户服务密钥、Resend 密钥或 OAuth 凭据。开发库地址由服务端固定，密钥只通过服务端请求使用。不要将 Secret 放入构建命令、仓库或日志。

## Access

创建独立 Self-hosted 应用，保护整个 culipassia-admin-preview.pages.dev，不限制路径。使用 Allow 策略逐个填写指定 Gmail，移除 Everyone 和 Bypass，建议会话期限 1 小时。复制该应用的 AUD 并核对团队域名。可额外保护 *.culipassia-admin-preview.pages.dev，运行时仍拒绝所有非主域名。

Worker 对主机全部请求验证 Access JWT 的签名、发行者、AUD、过期和邮箱白名单。仅设置隐藏路径或仅配置代码中的主机名无法替代 Access 策略。首次部署前核查控制台应用策略，部署后实测授权和未授权账户。

## 验收

1. 本地运行 node --test console/preview-security.test.mjs console/security.test.mjs scripts/admin-preview-build-policy.test.mjs。
2. 核查错误分支与其他项目域名构建失败，正确分支生成 dist/_worker.js 和全路径 dist/_routes.json。
3. 保持管理功能关闭，确认 Access 策略生效后，经授权部署独立项目。
4. 在负责人批准的隔离验证窗口启用管理存储及后台，检查真实 Secret 的服务端只读访问、管理会话和审计。新格式密钥使用 apikey，旧 JWT 密钥另带 Bearer。验证时只记录结果，不输出密钥。
5. 检查未登录、非白名单、过期 JWT、错误密码锁定、CSRF、注销、随机域名和账户 API 均被拒绝。验证无 PWA 缓存和无业务写入。失败时关闭 ADMIN_ENABLED。

现有共享预览项目及正式站保持不变。独立项目不提供账户、邮件或正式目录发布接口。
