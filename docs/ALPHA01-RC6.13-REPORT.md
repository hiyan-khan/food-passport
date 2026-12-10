# Alpha 0.1 RC6.13「我的」统计卡片候选报告

日期：2026-12-09（日本时间）  
状态：**本地候选，未部署**。线上 RC6.12 部署 `8eaa71a0-51a6-4fe5-9e4a-f1a6fbd3bea0`。

## 1. 变更

- 「我的」顶部三卡顺序改为：到访记录、已探索分区、已探索国家。
- 分区使用 `data/global/geography.json` 现有 `culturalRegions`，通过打卡餐厅的国家
  `regionId`/`primaryRegionId` 映射；只计已映射的分区，当前数据实际提供 25 个
  可用分区，不写死 35、不虚构未完成映射的分区。
- 国家与分区均按有效 `visits` 去重；删除打卡后 `removeVisit` 更新状态，
  `explorationSummary` 实时重算。
- 移除地方料理统计的界面卡片；`cuisineRegions`、历史 awards 和地方料理数据仍保留，
  不删除任何既有记录。
- 中/日/英标签改为「已探索分区 / 訪問した分区 / Regions explored」；沿用现有卡片样式。

## 2. 测试

```text
node --test                  185 通过 / 0 失败
tests/mine-stats.test.mjs    2 通过 / 0 失败
workerd 运行时                 4 通过 / 0 失败
构建产物 workerd 冒烟          2 通过 / 0 失败
build: 79dccbcd00ba5a895cc6
```

新增覆盖：同一国家/分区多次打卡去重；同一分区多国去重；未映射国家只计国家不计
分区；删除打卡后三项统计同步更新。历史地方料理 awards 未删除。

## 3. 边界

保留公开访问、邀请制、三个 Auth Hook、账户安全、同步、管理路径 Basic Auth、
noindex、邮件限流；密码与 Turnstile 关闭。RC6.12 回滚基线保留；暂不部署。
