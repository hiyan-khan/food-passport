# 本轮追加交付 · 2026-12-13

- **iPhone 测试入口：** https://monetary-spot-spectacular-member.trycloudflare.com/review/
- **完整映射：** [35分区分组表](mapping-35.html) / [Markdown](mapping-35.md) / [248条逐国明细](countries-248.tsv)。全部原目录条目均列出；241条有候选关系、7条未分配，待审核与跨区关系有明确标记。
- **实际渲染总览：** [欢迎章 + 35枚地区章](stamps-overview.png)。从应用收藏抽屉的实际 DOM 排版截图，使用正式资源与渲染样式，无额外边框。

## RC6.19.2 兼容核对

|检查|结果|
|---|---|
|独立分支|`codex/geography-35-rc6192-preview`|
|合并提交|`79eda66`|
|Google 登录基线|`feature/google-first-account` / `39493b3`（代码 `cbb4963`，版本 `9752a89`）|
|远端核对|GitHub 最新该分支说明文件 blob `4f7722a958b2421b10ff4645c916c7252a9b4832` 与本地一致|
|合并冲突|无|
|账户、邀请、数据库源码|`app/account`、`server`、`supabase` 与 Google 基线完全一致|
|Node / Workers / 构建冒烟|210 / 6 / 2 项通过|
|地区奖励快照|保留 `continentId`，新增账户分支兼容测试与原地理兼容测试共同通过|

真实 Google 账户授权回调与跨设备云同步未在本次静态预览执行；此站使用独立本地存储，不连接生产账户。

## 测试站范围

预览构建 `6dc55e55940b44dd54a6`，命名空间 `food-passport-acceptance-geography35-rc6192`。地区奖励开关仍为 `false`。入口中可选“载入36枚测试样本”仅重置这个测试站的本地测试记录，不调用奖励发放或生产同步。

用户已明确授权临时公共 HTTPS 地址。映射、总览和预览入口 HTTPS 检查均为200。移动 WebKit 通过样本载入与欢迎章盖章检查；真实 iPhone 请从上方入口验收。运行证据见 [preview-check.json](preview-check.json)。

此临时隧道依赖电脑及后台服务保持在线；重启隧道可能更换地址。正式站未部署。运行日志与进程记录存放于工作区 `private-delivery/geography35-preview-runtime`，不在公开目录。
