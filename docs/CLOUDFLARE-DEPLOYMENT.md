# Cloudflare Pages 部署与回滚

更新日期：2026-12-29（日本时间）
> RC6.26.1 旧 PWA 缓存隔离候选（2026-12-29）：候选见 `docs/RC6.26.1-CANDIDATE-REPORT.md` 与 `docs/RC6.26.1-ROOT-CAUSE.md`，仅部署独立预览项目，未部署生产。发布前需确认 Cloudflare zone cache rule 覆盖 `/version.json`、`/offline-worker.js` 与 `/offline-worker-*.js`（见 `docs/CLOUDFLARE-CACHE-RULE.md`）。
> RC6.23 公开访问候选（2026-12-25）：代码与本地回归已完成，但 Cloudflare Access/Zone 权限不足，尚未修改生产 Access 或部署。手动配置步骤、验收与回滚见 `docs/ALPHA01-RC6.23-REPORT.md`。

唯一生产目标：

- Cloudflare Pages 项目：`food-passport`
- 唯一正式域名：`culipassia.com`
- 旧域：`foodpassport.net`，仅已验证导航入口执行 301，游客导出页保留原域；不要删除 DNS、邮件、证书、旧 OAuth 回调或历史部署。
- Pages 别名：`food-passport-dyk.pages.dev`
- 生产环境：Production（直传；Git 预览仅测试）

每次发布仍需负责人明确批准候选版本；批准后由开发方通过本机 Wrangler CLI 执行部署。

## 环境

- Node.js 20+（本机使用 Codex 自带 Node 24 运行时）
- Wrangler 4.172.0，已加入 `devDependencies`
- 通过 `pnpm exec wrangler` 或部署脚本调用
- 部署脚本：`scripts/deploy-cloudflare.mjs`

## 一次性授权

优先使用最小权限 Cloudflare Pages API Token，不使用全局 API Key。

1. 登录 Cloudflare Dashboard → My Profile → API Tokens → Create Token → Custom token。
2. 权限仅添加：
   - **Account → Cloudflare Pages → Edit**
   - Account Resources 只选择 Food Passport 所在账户
   - 不需要 Zone、DNS、Workers、Supabase 或 Resend 权限
3. 从 Cloudflare Dashboard 复制 Account ID。
4. 在本机创建授权文件，不要放进 Git、聊天或日志：

```text
C:\Users\Administrator\.food-passport\cloudflare.env
```

内容：

```text
CLOUDFLARE_API_TOKEN=...
CLOUDFLARE_ACCOUNT_ID=...
```

5. 限制文件权限：

```powershell
icacls "C:\Users\Administrator\.food-passport\cloudflare.env" /inheritance:r /grant:r "$env:USERNAME:(R,W)"
```

6. 通过安全渠道告诉负责人“已配置”，不要发送 Token 明文。

脚本按以下顺序读取授权：

1. 当前 shell 的 `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`
2. `FOOD_PASSPORT_CLOUDFLARE_ENV` 指向的文件
3. 默认 `%USERPROFILE%\.food-passport\cloudflare.env`

## 命令

```sh
# 验证授权、账户、项目和正式域名
node scripts/deploy-cloudflare.mjs auth-check

# 列出已知构建包
node scripts/deploy-cloudflare.mjs list

# 验证 ZIP SHA-256、115 个文件、_worker.js 和源码 blob
node scripts/deploy-cloudflare.mjs verify rc3

# 只查看部署计划，不实际部署
node scripts/deploy-cloudflare.mjs deploy rc3

# 实际部署到 Production
node scripts/deploy-cloudflare.mjs deploy rc3 --yes

# 发布前遍历候选包全部公开资源，检查两个正式域名的 Access 放行情况
node scripts/release-access-audit.mjs <release-id>
node scripts/deploy-cloudflare.mjs access-audit <release-id>

# 检查正式域名和固定部署地址的公开 200/noindex，以及管理路径 401
node scripts/deploy-cloudflare.mjs check <deployment-id>

# 查看部署日志
node scripts/deploy-cloudflare.mjs logs <deployment-id>

# 回滚到已知包（例如 RC2）
node scripts/deploy-cloudflare.mjs rollback rc2 --yes
```

## 发布前版本化资源 Access 审计（长期门禁）

RC6.26.1 起，构建使用内容寻址的公开静态路径。每次新构建都会产生新的版本化目录与 Worker 文件名，因此**发布前必须遍历该候选包全部公开文件并核对两个正式域名的 Cloudflare Access 放行**，不能只检查首页、`/version.json` 或 `/offline-worker.js`。

- 审计范围：`release/releases.json` 指定条目的文件清单中，除 `admin/**`、`_worker.js`、`_headers`、`.nojekyll` 外的全部公开文件（含 `app-<ns>/**`、`assets-<ns>/**`、`data-<ns>/**`、`manifest-<ns>.webmanifest`、版本化 Worker、根入口/法律/迁移页、canonical 资源）。默认同时探测 `https://culipassia.com` 与 `https://foodpassport.net`。
- 判定：任何公开路径返回 Cloudflare Access 登录跳转（302 至 `*.cloudflareaccess.com/cdn-cgi/access/login`）或 401/403、网络错误、5xx 即失败。部署前路径尚不存在时由 Pages 返回 SPA HTML 或 404 不算失败。
- 已知既有例外：根路径 `/favicon.ico` 仍受既有 Access 规则保护，不被页面引用（页面使用版本化品牌图标），离线 Worker 对单个预缓存失败容错；审计会报告但不将其作为发布阻断项。其他任何公开资源均不得遗漏。
- 门禁：`deploy-cloudflare.mjs deploy <release-id>`（包括 dry-run）在调用 Wrangler 上传前自动执行同一审计并打印 `PASS access audit`；失败即停止，不生成新生产部署。`rollback` 为保障应急回滚不执行该前置审计。
- Access 放行清单生成规则（两个正式域名均需覆盖，新构建只需按新 `<ns>` / `<build>` 更新）：
  - `/app-<ns>/*`（含旧域 `/legacy-migration` 引用的 `/app-<ns>/legacy-migration.mjs`）
  - `/assets-<ns>/*`（品牌、地图、护照与印章素材）
  - `/data-<ns>/*`（manifest、地理、料理、城市目录）
  - `/manifest-<ns>.webmanifest`
  - `/offline-worker-<build>.js`（两个域名的旧 PWA/版本更新路径）
  - 公开根路径与 `/version.json`、`/offline-worker.js`、`/legacy-migration`、`/privacy`、`/terms`（沿用既有规则）
  - 不将 `/admin*`、`/api/admin/*`、`/api/internal/*`、`/api/account/*`、`/api/diagnostic/*` 或其他受保护路径加入公开例外；不修改管理员密码、隐藏入口或环境变量。
- 每次发布前可直接运行 `node scripts/release-access-audit.mjs <release-id>`（可加 `--base https://...`）保存日志；发布后仍需用真实浏览器验证资源内容、MIME、Service Worker、旧版本升级与全部冒烟测试，不能仅以 HTTP 200 代替。

## 预览 Demo Mode 门禁（仅预览分支）

`development/food-travel-postcards-v1` 分支的预览构建使用隔离的预览演示模式，详见 `docs/DEMO-MODE-PREVIEW.md`。构建门禁（`scripts/demo-mode-gate.mjs`）规则：

- 自动启用仅当 `CF_PAGES=1`、`CF_PAGES_BRANCH` 精确等于 `development/food-travel-postcards-v1`，且 `CF_PAGES_URL` 为 `https://<单级标签>.food-passport-preview.pages.dev`。裸域、其他项目域、`*.food-passport.pages.dev`、`main` 或正式域一律不启用。
- 仅允许在满足上述条件时显式设置 `FOOD_PASSPORT_DEMO_MODE=1`；在 `CF_PAGES=1` 的其他分支/域名上显式开启会直接抛错终止构建。本地可用 `FOOD_PASSPORT_DEMO_MODE=1` 手动构建验证。
- Demo Mode 只写入独立的 `food-passport-demo-preview` 命名空间；非 Demo 构建必须过滤 `app/demo/` 并在 `release-mode.mjs` 保持 `demoMode=false`、`demoModuleUrl=null`、`demoNamespace=null`。`npm run test:built` 的 built-smoke 同时确认正式结构产物中 `app-<ns>/demo/controller.mjs` 为 404。
- 该门禁不修改 Cloudflare 项目配置、Access、环境变量或生产部署；预览访问若被 Cloudflare Access 302 拦截，仍需负责人仅在 Zero Trust 中为对应 Demo 预览主机配置放行，不开放全部预览分支。
- 2027-01-02 起另有独立预览项目 `food-passport-demo-preview`（仅 `food-passport-demo-preview.pages.dev`，无自定义域名/环境变量/GitHub 自动构建），用于直传 Demo 构建（`FOOD_PASSPORT_DEMO_MODE=1 node scripts/build-restricted.mjs` 后在独立临时目录执行 `wrangler pages deploy . --project-name food-passport-demo-preview --no-bundle`），不经过生产部署脚本，也不得用于 `food-passport` 项目。它绕开受 Access 保护的 `food-passport-preview` 项目，仅承载演示构建；后续更新需重新验证 `version.json` 的 `demoMode=true` 与匿名访问。详见 `docs/DEMO-MODE-PREVIEW.md`。

## 部署安全措施

部署脚本会：

1. 读取 `release/releases.json`，只接受登记过的候选包。
2. 校验 ZIP SHA-256。
3. 解压到独立临时目录，不在仓库根目录部署，避免 `functions/` 或其他 Wrangler 配置参与。
4. 校验 115 个文件逐文件 SHA-256。
5. 拒绝临时目录中的 `functions/`、`wrangler.toml`、`wrangler.jsonc`、`wrangler.json`。
6. 校验 `_worker.js` 和关键源码 blob 对应登记提交。
7. 通过 Cloudflare API 核对账户、项目 `food-passport`、域名 `foodpassport.net` 和 Production 分支。
8. 使用 Wrangler `--no-bundle` 上传预构建 `_worker.js`，不重新构建。
9. 部署后自动检查正式域名、项目别名和固定部署地址的公开 200、`noindex` 与
   `no-store`；管理/诊断路径仍保留 Basic Auth。构建产物另含内容寻址路径
   `app-<ns>/`、`data-<ns>/`、`assets-<ns>/`、`manifest-<ns>.webmanifest` 与
   `/offline-worker-<build>.js`；源站对这些 HTML/清单/Worker 返回 `no-store`/`no-cache`，
   发布前后需用 `scripts/release-version-check.mjs` 核对 `version.json`、`/offline-worker.js`
   与版本化 Worker 字节/构建号一致。
10. 记录 Deployment ID 和固定地址。

## 禁止事项

- 不修改 Cloudflare 环境变量、DNS、Resend、Supabase、Auth Hook 或访问密码。
- 不部署未登记的 ZIP，不部署仓库根目录，不使用 `wrangler deploy` 部署 Worker。
- 不在聊天、代码、Git、日志或截图保存 Token 明文。
- 不解除管理/诊断路径的 `RESTRICTED_SITE_PASSWORD`，不关闭安全 Hook。
- 不执行远程数据库迁移或真实账户删除。

## 回滚

- RC3 当前生产：`3741a025-c3b8-43e0-a4df-860d4ca79ee8`（源码 `62cbe14`）
- RC2 回滚基线：`9a4d8126-a1ea-404b-bfd0-de75f07f3900`
- RC1/RC2/RC3/RC4 ZIP 与 SHA-256 见 `docs/ALPHA01-RELEASE-ROLLBACK.md` 和 `release/releases.json`。
- RC3 已获原则批准，等待 Cloudflare 授权后部署；RC4 是 UI 候选，需另行批准。
- 回滚使用同一部署脚本的 `rollback <release> --yes`，仍然解压、校验、从临时目录部署同一 ZIP。
- 如公开站点异常，保持管理/诊断路径 Basic Auth，必要时将 `ACCOUNT_ENABLED=false`
  并重新部署上一候选包。
- 不要单独关闭 Send Email Hook，不执行逆向数据库迁移。

## 限制

- 公开首页/状态接口的 200/noindex 可自动验证；管理/诊断路径的 401 需要保留
  Basic Auth，脚本不读取或保存访问密码。
- Wrangler 不支持直接上传 ZIP；本流程始终解压到独立临时目录后部署。
- Wrangler 输出中的 Deployment ID 用于日志和固定地址；Cloudflare Dashboard 仍是最终审计记录。
