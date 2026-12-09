# Food Passport 开发维护规范

本文件是 Codex 与人工开发者的长期仓库约定。README 是入口；具体产品需求见 #3、#4、#5，发生冲突时采用最新用户验收意见。旧 Issue 保留追溯，不重复实现。

## 1. 骨架与血肉分离

- 唯一源码仓库：hiyan-khan/tokyo-food-globe；发布仓库只接收构建产物。
- 地球仪、地理与料理树、三语、护照、印章、收藏及个人状态属于全球共享能力。城市目录仅承载本地餐厅与开放状态。不得为每个城市复制页面、脚本或分类树。
- data/manifest.json 是城市发现和版本入口；data/global/ 是全球字典；data/cities/<city-id>/restaurants.json 是公开目录的唯一维护源。
- 审核库由内容侧维护；当前在 data/tokyo-catalog-2026-12-06 分支的 data/staging/tokyo-catalog.json。不得另建手工同步副本。审核状态、营业核验状态、发布状态独立；审核源不能直接出现在发布站点。
- V0.2 通过 scripts/generate-data.mjs 生成 dist/。根目录的兼容数据及旧入口由历史 Git 提交和现有正式部署提供回滚；不要重新添加到当前发布包。
- 新增城市仅增加同 schema 的目录和 manifest 项，保持稳定 ID 和既有用户数据。全球国家/地理层级不随城市变动。

## 2. 代码清理目标（下一次工程改动实施）

目标是职责清楚、单一实现，而非机械搬文件。建议最终归类为 app/（入口、UI、globe、passport、catalog、i18n、state）、assets/、data/、scripts/、tests/、docs/ 和 .github/；实际模块名按现有代码合理选择，不增加空目录或无意义抽象。根入口可保留必要薄壳。

- 先清点实际文件、静态/动态 import、HTML script、CSS、资源 URL、构建、测试及 Pages workflow 的引用。app/catalog/validation.mjs 同时用于浏览器和构建；scripts/ 存放维护工具。
- 先统一当前 V0.2 的业务逻辑：公开资格、餐厅聚合、搜索、随机、地理层级、语言、城市状态、用户持久化均各保留一个权威实现；复用现有正确逻辑，不重写已验收功能。
- 旧版本、旧试验、临时调试、重复实现确认不再被引用后，在同一提交删除；不得用 old、backup、final2、copy 等文件留在活动源码内。不要为了清理而物理删除歇业、迁址、纪念、用户状态或数据历史。
- 保留正式 V0.1/r20 回滚基线与可复现的发布记录；已发布预览不随源码清理失效。用 Git 历史、明确版本/构建产物维护回滚，而非在 V0.2 反复维护整套旧 UI。
- 像素/矢量 A/B 共享地图组件和地理数据，不复制产品代码；最终视觉验收后删除无用试验实现，未验收前保留对照。测试 fixture 明确隔离，不能被误加载为真实城市。
- 禁止临时绕过校验、硬编码餐厅数量、通过历史备注关键词永久控制已复核记录、吞掉异常并静默回退到旧示例数据。

## 3. 数据发布

最新审核快照应逐条核验、稳定 ID 映射、料理归类、生成公开数据；不能看到 review_required 就全部放弃，也不能批量伪造核验通过。缺少独立官网、评分、价格、座位或图片不应阻塞合格餐厅；无证据不猜测。保留特殊收录规则：Smachnogo 明示歇业、期待重返，不进入随机/打卡/营业统计；FP-159 马达加斯加预约套餐待核。参见 #5 与 DATA_POLICY.md。

## 4. 交付门槛

- 先检查当前分支、已有提交和工作状态；不要覆盖 Codex 尚未合并的工作。以可回滚的小提交进行整理。
- 提交实际的文件迁移/删除清单、依赖检查、构建和回归结果；npm test、npm run data:validate、npm run data:build 必须通过。同步 CI/部署路径，检查资源/模块无404，兼容正式入口和旧用户状态。
- 发布验收必须同时包含三层测试，不能只依赖 Node.js 模拟：Node.js 回归（`node --test`）、Cloudflare Workers 真实运行时测试（`pnpm run test:workers`，workerd）、以及实际构建产物冒烟（在 workerd 中加载 `dist/_worker.js`，核对匿名 401、Basic Auth 后状态接口和关键账户路径）。测试结果、构建源提交、ZIP SHA-256 与回滚基线一并记录。
- 正式发布通过 `scripts/deploy-cloudflare.mjs` 和 Cloudflare 官方 Wrangler CLI 执行，唯一目标为 Pages 项目 `food-passport`、域名 `foodpassport.net`；每次仍需负责人明确批准候选版本。部署前必须校验 ZIP/文件清单、从独立临时目录解压、使用 `--no-bundle`，禁止手动上传或从仓库根目录部署。授权、日志、回滚步骤见 `docs/CLOUDFLARE-DEPLOYMENT.md`。
- 用独立预览验证手机和桌面：地图层级与缩放可逆、三语、护照右页自由盖章、列表/地图/搜索/随机一致、加载失败与缓存更新。真实手机未测如实说明。
- 不直接合并 main、不覆盖正式站，等待产品负责人验收；不将待审核数量宣称为上线数量。

## 5. 全球品牌及仓库名称迁移

用户要求两个仓库移除 Tokyo 品牌限定。拟定源码仓库 hiyan-khan/food-passport，发布仓库 hiyan1118/food-passport（名称可用性及管理员权限须实际检查）。产品名、包名、Docker 项目名、文档标题、PWA 名称等全球通用字段采用 Food Passport。东京只用于真实城市名称、cityId、城市目录及历史版本说明；不能全局替换 tokyo，更不能改变稳定门店ID、旧存储键或已发印章。
- GitHub 仓库改名应使用管理员设置或有授权的 GitHub CLI；不新建两套源码仓库来代替改名，不擅自删除原仓库或重写历史。
- 先完成发布迁移方案并检查所有 Actions checkout/push 目标、Pages base path、PWA scope/start_url、相对资源、远程地址、README 与预览入口。GitHub 项目站点旧 URL 不自动重定向；改名发布仓库之前需确保新路径和回滚可用，并明确旧分享链接的处理方案；必要时保留旧路径至迁移验收。不要在当前 r13 验收中突然切断旧预览。
- 当前整理分支先采用全球化包名；仓库真实名称仍未修改。名称迁移完成后更新文档引用并验证新地址、原始用户本地数据及 CI。
