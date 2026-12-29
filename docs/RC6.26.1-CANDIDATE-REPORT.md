# Culipassia Alpha 0.1 RC6.26.1 候选报告（旧 PWA 缓存隔离热修复）

日期：2026-12-29
分支：`fix/rc6.26.1-globe-ownership`（独立热修复分支，基线 `origin/main` = `46593f0` RC6.26 正式发布合并提交）
状态：**候选预览已部署到独立预览项目；未部署生产、未修改生产数据库/账户配置/真实用户数据/印章规则；等待负责人验收。**
根因与复现详见 [RC6.26.1-ROOT-CAUSE.md](RC6.26.1-ROOT-CAUSE.md)。

## 一、范围与约束核对

- 实现提交：`4841c0f`（核心修复与测试）；`1487658`（真实旧缓存升级回归、截图脚本与截图）；本报告及候选记录在后续文档提交。
- 未混入 `development/unified-account-api`；未合并 `main`；未改 `data/cities/**`、`assets/maps/**`、地图归属算法、Android 源码、`app/account/sync.mjs`、`app/passport/config.json`、`server/account*.mjs`、`supabase/**`、`functions/**`。
- 唯一源码改动涉及：构建版本化命名空间与 Worker（`scripts/generate-data.mjs`、`scripts/offline-worker.js`、`scripts/release-version-check.mjs`）、PWA 更新状态机（`app/pwa-update.mjs`）、诊断访问器（`app/explore.mjs` 仅增加 `window.foodPassportExplore.globeDiagnostics` 暴露）、受限 Pages 缓存头（`server/restricted-pages.mjs`）及相关测试。
- 旧 dev 约束保持：仅 `food-passport-dev`/`cvamoknezejnuqloxpat`；四个 `ACCOUNT_*` 开关保持 `false`；未开放 Access 例外、未做真实账户联调、未泄露凭据、未升级付费服务。

## 二、候选构建与产物

- 源码基线（LF 干净 worktree）：`4841c0f0a05b34b2ffca3e95131012f3baf72891`
- 构建时分支提交：`14876588e112aedf70e62cc61ac5d4cf014904c9`（核心修复 `4841c0f` 之后仅增加测试/截图；本报告与候选记录为后续文档提交，不改变构建产物）
- 构建命令：`node scripts/build-restricted.mjs`
- 构建号：**`f9a9045153f50b16539c`**
- 内容命名空间：**`84e165e28b54`**（版本化 `app-84e165e28b54/`、`data-84e165e28b54/`、`assets-84e165e28b54/`、`manifest-84e165e28b54.webmanifest`）
- `manifestVersion`：`2026-12-28-alpha-0.1-rc6.26-preview`（数据版本字符串保持不变）
- 版本化 manifest 地理数据：`global/geography-c3dd6e37cf82c042.json`（`contentVersion = c3dd6e37cf82c042`，资源 URL 指向 `assets-84e165e28b54/maps/...`）；canonical 仍为 `global/geography-b5d7287952837eab.json`。
- 版本化 Worker：`/offline-worker-f9a9045153f50b16539c.js` 与 `/offline-worker.js` 字节一致；`PUBLIC_FILES` 422 项，全部为版本化路径（canonical 0 项）。
- 候选文件：**884 个**，解压大小 111,838,231 字节（含保留的 canonical 副本）；`release/rc6.26.1-candidate-files.json` 记录逐文件 SHA-256。
- 候选 ZIP：`..\culipassia-alpha01-rc6.26.1-4841c0f.zip`，106,549,410 字节，SHA-256 **`6B56C9350A53C0B44523246BEF99DEE53DB34A8E15E4693F0411246B78013A6D`**；已在独立临时目录解压校验 884/884 文件哈希与清单一致，无 `functions/`、`wrangler.*`。

| 关键文件 | SHA-256 |
| --- | --- |
| `offline-worker.js` / `offline-worker-f9a9045153f50b16539c.js` | `8A8ABB9E41737B3A101E38105635C66B80C95E8EAB580383DA6B00A6BC8CE201` |
| `_worker.js` | `06B515FE1136F6EC231A264342CA9F07C96D3E38F3A3226916A061FA15EE94C4` |
| `index.html` | `3BDAFB0F106D8DFCDCDC1376B9B423169267C098F0AFDE8D188EFDABAB0997A4` |
| `data/manifest.json`（canonical） | `698B2615310CEB68DA0CF1D322600EB380BC3F187AB93EFAC42538720C316ADC` |
| `data-84e165e28b54/manifest.json` | `A7D418A1A36F5D57F6C2D6C0026D89ECA2DA12396AFFEE1AABE4E823916B809C` |

## 三、验证结果（最终 LF 构建 `f9a9045153f50b16539c`）

| 项目 | 命令 / 方式 | 结果 |
| --- | --- | --- |
| Node.js 全量回归 | `node --test` | **318/318 通过**（含新增版本化 Worker 缓存隔离单测） |
| 数据校验 | `npm run data:validate` | 通过：238 unique stable IDs / 238 records；246 active + 2 archived countries；42 local cuisine nodes |
| 数据构建 | `npm run data:build` | 通过：232 searchable stores，1 memorial entry，`tokyo-2026-12-27-rc6.25` |
| workerd 真实运行时 | `vitest run --config vitest.workers.config.mjs` | 4 文件 / **13/13 通过** |
| workerd 构建产物冒烟 | `vitest run --config vitest.built.config.mjs` | 1 文件 / **3/3 通过**（版本化 HTML/manifest/资源/Worker/geography、缓存头） |
| 依赖检查 | `npm ls --depth=0` | 通过，`package.json`/锁文件零变更 |
| 地图归属 UI | `node tests/map-ownership-ui.mjs` | 通过：桌面/移动 × dark/light 统一高亮、取消恢复、地方层级、单击台湾进入中国 L3、未来 L4 三语 |
| 真实老缓存升级专项 | `node tests/rc6261-upgrade-ui.mjs`（旧包 RC6.23/6.25/6.26 × Chromium/WebKit） | **6/6 通过**：404/420/422 条旧缓存、legacy waiting 竞态、自动版本化 Worker 修复、无横幅/无额外刷新、无 canonical 混用、仅当前版本化缓存、IndexedDB/localStorage/cookie 保留、地图/拾取/高亮/缩放/详情正确 |
| 品牌与 PWA | `node tests/brand-ui.mjs`（基线 RC6.26） | 5 环境视觉 + legacy auto-repair + versioned 下一构建 consent/稍后/三语/账户弹窗/多标签保护/旧标签页缓存隔离/controller 新版本重载提示 + 冷启动性能全部通过 |
| 探索 UI | `node tests/exploration-ui.mjs` | 8 组通过（desktop/android/firefox/webkit/iphone + denied/timeout/restricted） |
| Edge 与游客 | `node tests/alpha-ui.mjs` | 通过 |
| 移动账户护照 | `node tests/stamp-drawer-ui.mjs` | 通过 |
| 旧域迁移 | `node tests/legacy-migration-ui.mjs` | 通过 |
| 归档兼容预览 | acceptance 构建 `food-passport-acceptance-rc625-hkmotw-local` + `node tests/archive-compatibility-ui.mjs` | **3/3 通过**（桌面、Pixel 7、加载失败回退/缓存刷新） |
| 升级截图 | `node tests/rc6261-screenshots.mjs` | 生成 32 张 WebP（4 视角 × 前/后 × 桌面 Chromium/移动 WebKit × dark/light），脚本通过 |

说明：以上浏览器测试为 Playwright Chromium/WebKit（Safari 引擎）设备模拟，**不是真实 iPhone 真机**；负责人实测的 iPhone Safari 普通模式问题需在受控预览由负责人真机复核。WebKit 的 Playwright `setOffline` 会阻止 Worker 缓存响应（缓存条目本身存在），离线读取断言仅在 Chromium 执行；缓存内容在 WebKit 中已逐项验证。

## 四、受控预览部署

- 项目：`food-passport-preview`（Cloudflare Pages 独立预览项目，与生产项目 `food-passport` 分离）
- 环境：`preview`；分支：`fix/rc6.26.1-globe-ownership`；源提交：`14876588e112aedf70e62cc61ac5d4cf014904c9`
- 部署 ID：**`b1ce6727-2af8-4f54-9715-9e5ba5c64384`**；创建时间 `2026-12-29T11:54:06.739991Z`；阶段 `deploy` / `success`（`11:54:34Z` 完成）
- 固定地址：`https://b1ce6727.food-passport-preview.pages.dev/`
- 分支别名：`https://fix-rc6-26-1-globe-ownership.food-passport-preview.pages.dev/`
- 访问保护：未携带既有 Cloudflare Access 会话访问固定地址/别名 `/version.json` 均返回 `302` 到 `tight-poetry-e14f.cloudflareaccess.com` 登录页；负责人使用既有授权登录验收。
- 预览项目构建命令为 `node scripts/build-restricted.mjs`；源码 LF 环境本地同命令复现构建 `f9a9045153f50b16539c`。
- 生产未改动核验（只读）：Cloudflare API 确认生产项目 canonical deployment 仍为 `1925cba4-f1ed-4e46-9fc2-aedc085cd1c5`（commit `db2f900`、branch `main`、stage success）；`https://culipassia.com/version.json` 仍返回 `51c8e9ba56d68d28f851` / `2026-12-28-alpha-0.1-rc6.26-preview`；生产 ZIP/`release/releases.json` 未改。

## 五、截图材料

路径：`docs/previews/rc6.26.1/`（32 张 WebP + `README.md`，约 2.7 MB）。说明见该目录 `README.md`。

- `upgrade-{before,after}-{desktop,mobile}-{dark,light}-{01-world,02-east-asia,03-china-selected,04-china-local}.webp`
- 升级前：官方 RC6.25 旧包，旧 Service Worker 缓存已预热；升级后：同一上下文切到候选并自动切换到版本化 Worker。
- 关键对比 `03-china-selected` / `04-china-local`：升级前台湾为未选中亮蓝色，升级后台湾与大陆、港澳统一选中高亮色。
- 桌面 Chromium 1366×900；移动 WebKit iPhone 13（390×844）；dark/light 均以 `colorScheme` 设置生成（应用地球仪为深色优先，浅色模式仅影响更新横幅等少量组件，因此地球仪截图像素一致）。

## 六、发布前仍需负责人/人工处理

1. **负责人真机验收**：使用受控预览在真实 iPhone Safari 普通模式（保留旧 RC6.26/RC6.25 缓存）、无痕模式、主屏幕 PWA 验证自动升级与港澳台高亮；本轮仅完成 WebKit 引擎自动化与本地候选验证，不宣称真机通过。
2. **Cloudflare 缓存规则漂移与版本化 Worker 路径**：生产实测 `/offline-worker.js` 仍返回 `Cache-Control: max-age=14400` / `REVALIDATED`（与 `docs/CLOUDFLARE-CACHE-RULE.md` 的 2026-12-09 记录不一致）；且现有规则只精确匹配 `/offline-worker.js` 与 `/version.json`，未覆盖新 `/offline-worker-<build>.js`。正式发布前请在 Cloudflare 后台修复规则并建议扩展为 `/offline-worker-` 前缀 + `/version.json`；现有授权 Token 无 Zone 权限，本轮未修改。版本化 Worker 文件名随构建唯一，即使被缓存也不会跨构建混用，但 metadata 仍应为 `no-cache`/`DYNAMIC`。
3. **正式发布**：需负责人明确批准后才登记生产 `release/releases.json`、更新发布报告/CHANGELOG，并通过 `scripts/deploy-cloudflare.mjs` 从校验 ZIP 独立临时目录 `--no-bundle` 部署；本轮未执行任何生产部署或数据库/账户操作。
4. **回滚准备**：候选未触及生产；生产现有 RC6.26 部署 `1925cba4-f1ed-4e46-9fc2-aedc085cd1c5` 与 RC6.25 部署 `f6bd7389-de0e-4697-9561-11c0e4652a75` 均保留。若需回退源码，按顺序 revert 本轮提交即可（未改地图素材/数据库/账户）；预览部署独立，不影响正式域名。

## 七、候选记录与回滚

- 结构化记录：`release/rc6.26.1-candidate.json`
- 文件清单：`release/rc6.26.1-candidate-files.json`
- 根因报告：`docs/RC6.26.1-ROOT-CAUSE.md`
- 截图：`docs/previews/rc6.26.1/`
- ZIP：`..\culipassia-alpha01-rc6.26.1-4841c0f.zip`（SHA-256 `6B56C9350A53C0B44523246BEF99DEE53DB34A8E15E4693F0411246B78013A6D`）
- 回滚基线：RC6.26 生产构建 `51c8e9ba56d68d28f851` / 部署 `1925cba4-f1ed-4e46-9fc2-aedc085cd1c5`；更早 RC6.25 构建 `3eac4deead7ae5df6c32` / 部署 `f6bd7389-de0e-4697-9561-11c0e4652a75` 均保持可用。
