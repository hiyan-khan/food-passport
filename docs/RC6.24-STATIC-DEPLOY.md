# RC6.24 静态候选部署与回滚

> 2026-12-27 负责人已授权最终检查通过后上线。本地重建 ZIP、检查结果及现行发布状态见 [本地发布验收](RC6.24-LOCAL-RELEASE.md) 和 release/releases.json；下文暂停状态是云端交接时的历史状态。

**此候选尚未批准上线。** 在确认 PR #21 的发布阻断项关闭、iPhone 验收完成并获得正式上线批准后，再执行生产命令。

## 已核对的发布路径

GitHub 当前工作流运行检查并打包。PR 的 Pages 状态对应独立项目 `food-passport-preview`，发布到 `*.food-passport-preview.pages.dev`。正式域名 `culipassia.com` 对应项目 `food-passport`，使用已登记 ZIP 和预构建 `_worker.js` 的 Direct Upload 流程。合并 PR 不等于生产部署。

## 发布人员操作

1. 用已有授权账号进入 Cloudflare Dashboard → Workers & Pages → **food-passport** → Deployments。确认 Production 和当前构建 `324c0b618c65d7fa5bc1`，保留旧部署 `2cd6d77b-2f89-48ae-8aa7-dcf3e02c20ca`。在 Custom domains 核对 `culipassia.com`。不要选择 `food-passport-preview`。
2. 在已有部署授权的工作站检出已批准的 PR 提交，运行 `pnpm install --frozen-lockfile`。将本报告对应的候选 ZIP 放在该仓库的上一级，文件名、SHA256 和源提交以 `release/releases.json` 的 `rc6.24` 条目为准。
3. 复用工作站现有授权文件或环境变量。部署脚本只读取本地凭据。当前云环境未配置生产授权，本次未新增密钥。若无已授权的工作站，由负责人按现有最小权限流程配置账户限定的 Pages 授权。令牌和其他密钥只保存在受控环境。
4. 在该工作站核对并上传。预检任何一项不通过就停止。

```sh
node scripts/deploy-cloudflare.mjs auth-check
node scripts/deploy-cloudflare.mjs verify rc6.24
node scripts/deploy-cloudflare.mjs deploy rc6.24
# 仅在发布门槛关闭后执行
node scripts/deploy-cloudflare.mjs deploy rc6.24 --yes
```

部署脚本从独立临时目录上传已校验文件，使用 `--no-bundle`，保留现有 Pages 配置。按项目规范，Dashboard 用于核对部署与回滚，生产上传仍走上述已登记产物流程。

## 部署后及回滚

在 Dashboard → **food-passport** → Deployments 核对新的 Production 部署 ID。访问 `https://culipassia.com/version.json`，核对与 ZIP 登记一致的 build，再检查匿名首页、静态品牌、PWA、旧域 301 及管理权限边界。完成 [iPhone 验收清单](RC6.24-IPHONE-ACCEPTANCE.md)。发现严重异常时，在 Deployments 找到旧部署 `2cd6d77b-2f89-48ae-8aa7-dcf3e02c20ca`，打开该行菜单并选择 **Rollback to this deployment**，确认 Production 的 build 回到 `324c0b618c65d7fa5bc1`。回滚只切换 Pages 部署，不清设备网站数据，不改生产数据库、权限或 Access。
