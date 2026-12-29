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

# 检查正式域名和固定部署地址的公开 200/noindex，以及管理路径 401
node scripts/deploy-cloudflare.mjs check <deployment-id>

# 查看部署日志
node scripts/deploy-cloudflare.mjs logs <deployment-id>

# 回滚到已知包（例如 RC2）
node scripts/deploy-cloudflare.mjs rollback rc2 --yes
```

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
