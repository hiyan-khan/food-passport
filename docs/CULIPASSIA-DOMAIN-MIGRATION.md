# Culipassia 域名迁移

## 2026-12-25 RC6.23 公开访问与邀请制注册候选（未部署）

- 代码与本地回归完成：候选提交 `1c5dfe42bee43ec7a3e8dc81b6b62720685787c0`（分支 `feature/rc6.23-public-access-invite`），构建 `4d7c43783b31405e94a3`。
- 目标：`culipassia.com` 公开页面与 `/api/account/*` 不再被 Cloudflare Access 拦截；游客可浏览并看到站内登录提示；`foodpassport.net` 公开入口恢复 301 到 `culipassia.com`（保留路径/查询参数）且旧域 `/legacy-migration` 导出可用；`food-passport-dyk.pages.dev`、固定部署/预览和管理敏感路径继续受 Access/Basic Auth 保护。
- **当前阻塞**：现有 Cloudflare Token 无 Zero Trust Access 及 `culipassia.com` Zone 权限，尚未修改生产 Access 配置，因此未部署。完整根因、手动配置路径、权限矩阵、测试结果与回滚方案见 `docs/ALPHA01-RC6.23-REPORT.md`。
- 游客本机旧备份导入只写入本机 pending local data，不写云端；登录后沿用已有合并流程。旧域公开路径需在 Access 中 Bypass，否则 301 会被 Access 302 抢先拦截。

## 2026-12-21 正式收尾

- 唯一正式内测网址：https://culipassia.com/，版本 Alpha 0.1 RC6.22。生产部署 e214af73-ba6c-483a-9a0c-e84453897006，构建 a03e121497523d374f30。
- 旧域 Cloudflare 单一重定向规则 7feb68da7f794f128c895ae699c98d43，将 GET/HEAD 的首页、index.html、privacy、privacy.html、terms、terms.html 以 301 跳转到新域同路径，保留查询字符串。旧域移动端游客导出 https://foodpassport.net/legacy-migration 保留原域、Access 保护及本机数据；API、OAuth 回调、PWA 资源保留。
- 同一个 Cloudflare Pages food-passport 项目是唯一生产发布渠道。默认 Pages、固定部署、独立 Git 预览继续受 Access 保护，保留作为测试和回滚来源。旧 GitHub Pages 采用冻结分支 archive/legacy-pages-redirect，首页提供迁移提示及浏览器跳转，旧收藏导出路径保留。GitHub Pages 本身无法配置 HTTP 301。
- 回滚：停用上述单一重定向规则；使用 Cloudflare Pages 原生产部署 4368ca4f-fcf9-45b4-adf5-2af6dc91ab79 或经过校验的 rc6.22 ZIP；数据库备份、原 UID、素材、旧 DNS 和证书保留。不得恢复覆盖生产数据库。

## 历史验收记录

2026-12-17 外部探测在 food-passport-dyk.pages.dev/version.json 读到现网 RC6.19.2，构建号 24956c8c81595755e894。仓库发布记录对应部署 054e18a4-dcba-4052-adab-0cca11c6ac92。候选分支基于 feature/google-first-account 的 39493b3。RC6.20/RC6.20.1 邀请自动化、邮件外发和其他未合并分支保持独立。

## 独立验收

1. 在现有 Pages 项目 food-passport 使用独立 Preview 部署。先启用 Preview 的 Cloudflare Access，授予内测名单访问权限，再上传经过校验的构建包。验收匿名访问预览别名与固定部署 URL 均会触发 Access。真实登录验收仅使用已受邀的测试账号。继续使用现有 Supabase 实例、Google OAuth 客户端和邮件发送域。保持 ACCOUNT_EMAIL_UI_ENABLED=false、邀请名单及 Supabase 邀请 Hook 生效。地理区、大洲及地方料理纪念章开关维持关闭。
2. 在 Supabase Auth Redirect URLs 保留 `https://foodpassport.net/api/account/oauth-callback*`，添加 `https://culipassia.com/api/account/oauth-callback*` 和实际验收所用预览主机的同一路径。尾部通配符用于携带 state。验收期间 Site URL 维持 `https://foodpassport.net`。将 `MIGRATION_PREVIEW_ORIGIN` 设为实际用于登录验收的 HTTPS 预览源，再运行 `REMOTE_STRICT=true node scripts/remote-preflight.mjs --migration-preview`。预检会核对三个源的回调。Google 的 Authorized redirect URI 继续用 `https://ntlovpzuiurbhfnxgbql.supabase.co/auth/v1/callback`。如 Google 的应用名称、主页、隐私政策或条款要改为新域，先完成域名验证和授权域名配置。
3. 在旧站用现有受邀 Google 测试账号记录 Auth user ID、应用 UID、昵称、同步版本和收藏、打卡、护照及印章摘要。用同一账号在独立预览重新登录，比较字段和记录，并核对非受邀账号无法开户。新域需要重新登录、重新安装 PWA。账户照片仅保存在原设备浏览器。若需迁移照片，先在旧站账户中心导出账户备份，在新站以游客身份导入，再登录同一账号并确认合并。核对照片、备注和记录后再移除旧设备副本。
4. 游客从原设备、原浏览器打开 [旧站](https://foodpassport.net/)，在「我的」导出 JSON，在新站「我的」导入。文件只在浏览器读取，可能含照片和备注。重复导入不应产生重复记录。冲突时保留两端资料及备份文件，解决冲突后继续。保持旧站可访问，给游客及旧 PWA 用户留出迁移时间。
5. 核对新域和预览的 offline-worker.js 为 no-cache、version.json 和 HTML 为 no-store，构建号一致，PWA 缓存无账户接口响应。新域部署时在 Cloudflare 复制旧区的两条元数据缓存路径规则并尊重源站 TTL，确认缓存规则避开 HTML、账户接口和 Access。

## 域名接入与正式切换

1. 保留原 DNS、Access、规则和部署记录。公开 DNS 中两主域均由 Cloudflare 权威解析，www.culipassia.com 另行委派给 dns1.onamae.com 和 dns2.onamae.com。先核实委派区的现用途，再移除对应 NS 委派，为 www 设置代理记录及独立的 HTTPS 302 规则，目标为 `https://culipassia.com`，保留路径和查询参数。
2. 先为新主域配置 Cloudflare Access，再通过现有 Pages 项目的 Custom domains 接入新主域并检查证书状态。验证两个域的匿名入口、静态资产和账户 API。检查 pages.dev 生产别名和候选固定部署 URL 的保护，防止通过 Pages 入口绕过内测限制。正式候选部署前，核对新旧域都在 Pages 项目中。用 `node scripts/cloudflare-config-check.mjs --migration` 检查。
3. 独立验收通过后申请发布。获批后按既有已校验 ZIP 流程更新 Production，调整 Supabase Site URL 至 `https://culipassia.com`，两条站点回调继续保留。对两个主机做前后对照，用 `node scripts/remote-preflight.mjs --migration-live` 检查。两区 Access、域名、HTTPS、www 跳转和游客/PWA 测试通过后，另行确认旧站导出窗口和 301 启用时间。
4. 回滚时撤下新设跳转规则，恢复旧站原有指向和 Access。在 Pages 回滚到已记录的生产部署，在 Supabase 恢复旧 Site URL 并保留两个域的回调。保留同一个 Supabase 实例与发布后产生的记录。

## 整合候选的运行条件

原账户 hiyan（UID 1796157129）在新域真实 Google 登录后，与迁移前备份一致，已同步。备份及线上快照均为空，非空账户数据及原设备游客备份仍需实际验收。

地理目录、247 国家、35 地区、Welcome、6 Epic、1 Legendary 素材和餐厅标准 V1 已合入候选。纪念章及地方料理奖励保持关闭。RC6.20 邀请管理代码与迁移保留，生产数据库当前缺少 `fp_account_invite_check`，所以 `ACCOUNT_INVITE_DB_ENABLED` 默认为关闭，继续按原服务器邀请名单检查登录。仅在数据库迁移、权限、发信额度及真实登录独立验收后方可为指定环境启用。邀请管理 API 在该开关关闭时仍受一般管理边界约束，调度器未部署。

## 印章修复及域名收尾验收

- 盖章面板显示全部已获得和未获得印章，已获得印章可放置在任意已解锁护照。已盖印章保留一次重印机会，也可重印到另一护照。国家章资格及纪念章开关维持既定规则。
- 连续打卡、收藏、页面切换与盖章写入采用最新本机状态；跨设备同步保持稳定印章 ID、已盖位置与墓碑。生产写入函数更新 20261221000000_cross_passport_reprint.sql，隔离 PostgreSQL 核验及用户批准后应用，原 UID、账户快照和权限检查保持一致。
- 新修复构建 de8c7eb1d473de52198a，回滚应用部署 e214af73-ba6c-483a-9a0c-e84453897006。必要时原写入函数可由 20261220000000_memorial_revocation.sql 恢复，现有数据保持。
- Supabase Site URL 已更新至 https://culipassia.com，原有 7 条 OAuth 回调允许项保留。历史组织发布仓库 hiyan1118/tokyofoodpassport.github.io 的发布工作流已归档并停更，旧上线工件已过期且包含多个历史验收路径，因此原静态历史快照保留。

- 最终 PWA 迁移热修复构建 f4858305cf35dcd32ad0，生产部署 b88a29f9-5bb1-4da6-9a38-eb99a687c993。旧版 PWA 曾将跨源 301 识别成离线，现有 Service Worker 透传旧域导航、正式域认证跳转，旧域导出页自动请求更新。实际旧浏览器跳转后查询参数保持，原账户已同步。已有旧版离线组件如暂时未更新，请访问旧域游客数据导出页后重开旧网址。
- 283/283 Node 回归、10/10 Worker、2/2 构建冒烟、真实 PostgreSQL、手机盖章及游客数据跨域导入通过。发布包 SHA-256 81C952040D4B5B44C660744A008497C8C615C5C405A854AA38257EC19526DD26，431 文件。可回滚到 d5263ff3-f165-401f-9a91-8d47d86e7a28。旧生产原函数及最新数据库归档留存。
