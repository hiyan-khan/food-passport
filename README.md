# Culipassia · 美食护照

按料理原产地探索世界，发现当前城市的餐厅，收集美食印章。东京首都圈覆盖东京、神奈川、埼玉和千叶。大阪目前只显示开放状态。

| 入口 | 用途 |
|---|---|
| [唯一正式内测站](https://culipassia.com/) | Alpha 0.1 RC6.22 · 邮箱白名单 |
| [旧域游客数据导出](https://foodpassport.net/legacy-migration) | 使用原浏览器导出本机 JSON，再到正式站导入 |
| [V0.3 r3 手机验收](https://hiyan1118.github.io/tokyofoodpassport.github.io/preview/v0.3-r3/) | [r2 整合与 r3 兼容修订报告](docs/V0.3-R2-ACCEPTANCE.md) |
| [V0.3 r2 历史预览](https://hiyan1118.github.io/tokyofoodpassport.github.io/preview/v0.3-r2/) | 首次整合发布 |
| [V0.3 r1 公开验收](https://hiyan1118.github.io/tokyofoodpassport.github.io/preview/v0.3-r1/) | [七洲护照验收与迁移报告](docs/V0.3-ACCEPTANCE.md) |
| [V0.2 r10 公开验收](https://hiyan1118.github.io/tokyofoodpassport.github.io/preview/v0.2-issue4-r10/) | [V0.2 最终收尾验收报告](docs/V0.2-R10-ACCEPTANCE.md) |
| [V0.2 内容预览](https://hiyan1118.github.io/tokyofoodpassport.github.io/preview/v0.2-pr7-r1/) | [PR #7 内容接入验收报告](docs/PR-7-ACCEPTANCE.md) |
| [V0.2 修正 9](https://hiyan1118.github.io/tokyofoodpassport.github.io/preview/v0.2-issue4-r9/) | [跨洲旋转与标签覆盖回归报告](docs/ISSUE-4-R9-ACCEPTANCE.md) |
| [V0.1 r20](https://hiyan1118.github.io/tokyofoodpassport.github.io/preview/v0.1-r20.html) | 界面回滚基线 |
| [V0.2 r13 A](https://hiyan1118.github.io/tokyofoodpassport.github.io/preview/v0.2-r13/a.html?globeStyle=pixel) / [B](https://hiyan1118.github.io/tokyofoodpassport.github.io/preview/v0.2-r13/b.html?globeStyle=vector) | 历史验收对照 |
| [交互要求 #4](https://github.com/hiyan-khan/tokyo-food-globe/issues/4) / [数据要求 #5](https://github.com/hiyan-khan/tokyo-food-globe/issues/5) | 产品验收 |
| [开发规范](AGENTS.md) / [数据与来源政策](DATA_POLICY.md) | 维护约定 |
| [迁移核验结果](docs/v0.2-tokyo-data.md) / [仓库与 Pages 改名方案](docs/repository-migration.md) | 本次整理 |

## 开发

Node.js 20+。

```sh
npm test
npm run data:validate
npm run data:build
python -m http.server 3000 --directory dist
```

从静态服务根路径访问默认像素地图，添加 `?globeStyle=vector` 查看共用数据的矢量对照。构建写入 `dist/`。CI 上的 `food-passport` 工件可用于独立验收，正式部署在产品验收后切换。

## 目录

- `index.html`、`app/` — 全球站点骨架、地图渲染、翻译、护照及本地存储。
- `data/manifest.json` — 城市、开放状态和发布版本。
- `data/global/` — 世界地理层级、地名、料理分类、地图资源引用及三语关于页面。
- `data/cities/<city-id>/restaurants.json` — 城市餐厅公开目录的维护源。
- `scripts/` — 导入计划、校验和构建。
- `assets/` — 品牌、应用图标、授权地图素材。
- `schema/`、`tests/`、`docs/` — 导入和用户数据定义、回归、迁移与历史记录。

[独立审核库](https://github.com/hiyan-khan/tokyo-food-globe/blob/data/tokyo-catalog-2026-12-06/data/staging/tokyo-catalog.json) 由内容侧维护。发布核验后才把符合条件的记录更新到城市目录。发布仓库使用该源码构建的静态文件。

使用 [现有护照标志](assets/branding/food-passport-logo.png) 或等比例透明版。代码为 MIT，第三方素材和数据按其来源授权使用。地图见[署名](assets/maps/ATTRIBUTION.md)。

- [Culipassia 域名迁移与回滚](docs/CULIPASSIA-DOMAIN-MIGRATION.md)
- [跨平台统一账户 API：契约、安全审计与人工配置](docs/UNIFIED-ACCOUNT-API.md)
- [统一账户 API 真实隔离联调配置教程](docs/ACCOUNT-API-REAL-INTEGRATION-SETUP.md)
- [统一账户 API 隔离联调前 8 项核查与历史 Preview 整改方案](docs/ACCOUNT-API-ISOLATION-REVIEW.md)
- [统一账户 API 受限范围隔离整改报告（2026-12-29）](docs/ACCOUNT-API-REMEDIATION-REPORT-2026-12-29.md)
- [Web ↔ Android 统一账户联调对齐契约](docs/ACCOUNT-API-ANDROID-ALIGNMENT.md)
- [RC6.26.1 最终收尾与冻结交付报告](docs/RC6.26.1-FINAL-CLOSEOUT-REPORT.md)
- [RC6.26.1 收尾与发布前验收记录（Web First 阶段一）](docs/RC6.26.1-PRE-RELEASE-ACCEPTANCE.md)
