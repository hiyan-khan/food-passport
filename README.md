# Food Passport · 美食护照

一个按世界地理与饮食文化探索当地餐厅、收集美食印章的静态网站。**骨架不变，只换血肉。**

## 从这里开始

| 入口 | 用途 |
|---|---|
| [正式网站](https://hiyan1118.github.io/tokyofoodpassport.github.io/) | 已验收版本 |
| [V0.2 r13 A 预览](https://hiyan1118.github.io/tokyofoodpassport.github.io/preview/v0.2-r13/a.html?globeStyle=pixel) | 像素地图验收，尚非正式发布 |
| [V0.2 r13 B 对照](https://hiyan1118.github.io/tokyofoodpassport.github.io/preview/v0.2-r13/b.html?globeStyle=vector) | 矢量地图比较，非第二套长期产品 |
| [开发任务 #4](https://github.com/hiyan-khan/tokyo-food-globe/issues/4) | 三语、地图与护照交互验收 |
| [数据任务 #5](https://github.com/hiyan-khan/tokyo-food-globe/issues/5) | 城市数据、发布审核与迁移 |
| [最新东京审核库](https://github.com/hiyan-khan/tokyo-food-globe/blob/data/tokyo-catalog-2026-12-06/data/staging/tokyo-catalog.json) | 内容侧审核原始记录，不能直接部署 |
| [开发维护规范](AGENTS.md) | Codex 与人工维护者共同遵守 |

## 唯一职责与数据流

- 本仓库是开发源码的唯一入口。发布仓库 `hiyan1118/tokyofoodpassport.github.io` 仅存经过构建、校验的发布产物；禁止在两个仓库各自维护源码。
- 全球共用骨架：探索、地球仪、三语、护照、收藏、搜索、随机选餐、个人中心。
- 全球地理/料理字典独立于城市；每个城市只提供自己的餐厅目录和开放状态。
- 审核数据 → 逐条核验和稳定 ID 映射 → 公开城市目录 → 自动构建和测试 → 独立预览 → 产品验收 → 正式发布。
- 餐厅内容更新不得要求修改前端代码。餐厅审核状态与正式公开状态分开。

## 当前实际目录（V0.2）

| 路径 | 职责 |
|---|---|
| `v0.2.html` / `v0.2.css` / `v0.2.mjs` / `v0.2-boot.mjs` | 当前 V0.2 页面与入口 |
| `v0.2-domain.mjs` / `catalog-runtime.mjs` / `restaurant-eligibility.mjs` | 公共业务、目录加载、公开资格 |
| `data/manifest.json` | 城市开放状态与数据版本 |
| `data/global/geography.json` | 全球地理层级、国家 |
| `data/global/cuisines.json` | 料理分类与菜品字典 |
| `data/cities/tokyo/restaurants.json` | 东京首都圈正式城市数据源（V0.2） |
| `scripts/` | 生成、校验、迁移工具；当前也有运行时引用，移动前需查依赖 |
| `tests/` | 自动回归测试 |
| `assets/` | 官方品牌及其他资源 |
| `docs/` | 维护及验收记录 |
| `restaurants.json` / `taxonomy.json` / `data.js` | 兼容生成产物，禁止手工维护第二套数据 |
| `index.html`、V0.1 相关文件 | 旧版兼容/正式回滚基线；仍有共享引用，不能盲删 |

东京覆盖东京、神奈川、埼玉、千叶；大阪暂未开放。后续新增城市沿用同一 schema，不复制网站。

## 开发与发布

Node.js 20+。在仓库根目录运行：

```sh
npm test
npm run data:validate
npm run data:build
```

构建后检查兼容生成产物是否可重现。实际发布流程与现存 CI 保持兼容，未确认的旧版入口不能直接删除。清理代码须在独立分支验证浏览器模块路径、静态资源、用户数据兼容及预览部署。

## 当前状态（2026-12-07）

据 r13 验收报告，底层数据架构已接入，公开预览 45 家、自动测试 61 项通过；尚未完成用户实际交互验收及最新数据迁移。最新审核库为 159 条记录，其中 152 条非纪念通过、1 条纪念通过、5 条不收录、1 条待补；审核通过不等于公开营业验证。此处是日期快照，动态数量以相应数据及验收报告为准。

## 品牌与许可

唯一官方 Logo：`assets/branding/food-passport-logo.png`（1254×1254）。使用原图或等比例 PNG，不重绘、裁切圆环、拉伸或用 Emoji 替代。代码 MIT 不代表第三方照片、评论、评分、地图等自动获得授权。详见 [数据与来源政策](DATA_POLICY.md) 与 [贡献方式](CONTRIBUTING.md)。


## 历史记录

旧核查快照统一归档至 [docs/history/](docs/history/)，不作为现行数据来源。工程名称统一 Food Passport；东京仅是一个城市 ID，不是品牌。仓库正式改名需协调 Pages 地址及部署配置。
