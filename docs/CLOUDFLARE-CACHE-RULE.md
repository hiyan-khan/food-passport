# Cloudflare 缓存规则修复记录

日期：2026-12-09（日本时间）  
Zone：`foodpassport.net` / `6ec04bb763aebb1e2cf28c0c1209d6ac`  
状态：**已完成并验收；其他资源缓存策略未修改**。

## 规则

```text
Entrypoint ruleset: e12d455e24fa4186afc45cdbe6eb38c3
Name:               Food Passport build metadata bypass
Phase:              http_request_cache_settings
Rule ID:            63f4c0fa903846e7a6f2b2d4d786af0d
Expression:
  (http.request.uri.path eq "/offline-worker.js") or
  (http.request.uri.path eq "/version.json")
Action:             set_cache_settings
Action parameters:
  cache: false
  browser_ttl: respect_origin
```

只匹配这两个精确路径；不包含前缀/通配符，不影响其他静态资源。

## 验收结果

```text
/offline-worker.js  200  Cache-Control: no-cache   cf-cache-status: DYNAMIC
/version.json       200  Cache-Control: no-store   cf-cache-status: DYNAMIC
正式域名构建号      b17ccac0d57791264f29
Worker 内容构建号   包含 b17ccac0d57791264f29
```

- `max-age=14400` 已消失；
- 带缓存破坏参数和不带参数均返回 `no-cache`/`no-store`；
- 未清除浏览器本地存储、IndexedDB、照片、收藏、打卡或护照；
- Basic Auth、访问保护和 RC6.4 未改变。

## Browser Cache TTL

当前 Token 没有 Zone Settings:Read，无法读取 zone 级 Browser Cache TTL 设置。规则内已显式设置 `browser_ttl: respect_origin`，实际响应头也确认源站 `no-cache`/`no-store` 被保留。若后续需要核对 zone 级数值，可单独增加 Zone Settings:Read。

## 回滚

删除 Cache Rules entrypoint 或仅删除该 rule：

```text
DELETE /zones/{zone_id}/rulesets/e12d455e24fa4186afc45cdbe6eb38c3
```

回滚后恢复此前无 Cache Rules 的状态；不会修改其他资源。

## 2026-12-29 RC6.26.1 核对（未修改 zone）

RC6.26.1 起构建输出按构建号唯一的 `/offline-worker-<build>.js`（及同内容兼容入口 `/offline-worker.js`）。`_worker.js` 对两者都返回 `Cache-Control: no-cache` 且不加 `Vary: Authorization`；`/version.json` 仍为 `no-store`。

对生产做只读核对时发现：

```text
GET https://culipassia.com/offline-worker.js
200  Cache-Control: max-age=14400  cf-cache-status: REVALIDATED

GET https://culipassia.com/version.json
200  Cache-Control: no-store
```

即上述 2026-12-09 的精确路径规则在正式域名上表现与记录不一致（疑似被覆盖/漂移）。现有 Token 仅有 Pages Edit 权限，无法读取或修改 zone cache settings，本轮未越权处理。

正式发布 RC6.26.1 前建议负责人在 Cloudflare 后台核对并恢复/扩展规则，使其覆盖：

```text
(http.request.uri.path eq "/version.json") or
starts_with(http.request.uri.path, "/offline-worker-")
```

（或至少同时精确匹配 `/offline-worker.js` 与 `/offline-worker-<build>.js`），继续使用 `cache: false`、`browser_ttl: respect_origin`，不影响其他静态资源。由于每个构建的版本化 Worker 文件名唯一，旧字节不会跨构建混入新 HTML；但 `/offline-worker.js` 漂移会拖慢旧页面发现新版本，仍应在正式发布前修复。

## 2026-12-31 最终收尾只读复核（仍未修改 zone / Access）

正式站当前 `https://culipassia.com/version.json`：`build = 46ed68eac36d587d7a5a`、`sourceCommit = 3fb92cd47dc2f8f55f5485658d19005f21f77f4a`（Admin V2.0.7，`rc6.26-admin-v2.0.7`，部署 `fed4586f-de75-4c63-a1c3-a9460223644e`）。只读复核结果（约 2026-12-31 01:06 JST）：

```text
GET https://culipassia.com/offline-worker.js
200  Cache-Control: max-age=14400   cf-cache-status: REVALIDATED（本轮另见 EXPIRED）
GET https://culipassia.com/version.json
200  Cache-Control: no-store
GET https://foodpassport.net/offline-worker.js
200  Cache-Control: no-cache        cf-cache-status: DYNAMIC
GET https://foodpassport.net/
301  Location: https://culipassia.com/
```

复核结论：

1. 2026-12-09 记录的精确路径规则仍未在 `culipassia.com` 生效：`/offline-worker.js` 仍被边缘缓存为 `max-age=14400`。发布 RC6.26.1 版本化 Worker 前需由负责人用具备 Zone 权限的账号修复 `/version.json` 与 `/offline-worker-*` 的 `cache: false` / `browser_ttl: respect_origin` 规则，并复核响应头为 `no-cache` / `DYNAMIC`。
2. **新增阻塞发现**：当前匿名请求 `https://culipassia.com/offline-worker-<build>.js`（如 `offline-worker-6ab0852150fefd204489.js`）返回 `302` 跳转到 Cloudflare Access 登录页（`tight-poetry-e14f.cloudflareaccess.com`）。当前生产尚未包含版本化 Worker 路径；如果不在 Cloudflare Access 中为该新公开路径放行（如精确匹配当前构建文件名，或按上线策略放行 `/offline-worker-*.js`），RC6.26.1 客户端的版本化 Service Worker 注册/更新会被 Access 拦截。此项与缓存规则一并列为正式发布前必须由负责人完成的 Cloudflare 配置，并需在真实匿名与已登录浏览器中复核。
3. 上述复核未修改任何 Cloudflare zone、Access、部署或生产数据；Token 仍无 Zone 修改权限，本轮未越权处理。

## 2026-12-31 Web First 阶段一修复准备（未修改 zone / Access）

对当前本机 `C:\Users\Administrator\.food-passport\cloudflare.env` 的只读 API 复核补充：

- 当前 Token 的 `/zones` 列表**仅能看到 `foodpassport.net`**（可读取其既有 Cache Rules entrypoint，规则表达式仍仅精确匹配 `/offline-worker.js` 与 `/version.json`）；查询 `culipassia.com` 返回 0 个 zone。因此无法用当前凭据读取或修改 `culipassia.com` 的 Zone Cache Rule，也不应把规则误写到旧 Zone 上。
- 负责人需在包含 `culipassia.com` 的 Cloudflare 账号/Zone 应用下列规则（若已有其他规则请合并/新增，不要删除无关规则）：

```json
{
  "description": "Culipassia build metadata and versioned worker bypass",
  "enabled": true,
  "expression": "(http.request.uri.path eq \"/version.json\") or (http.request.uri.path eq \"/offline-worker.js\") or starts_with(http.request.uri.path, \"/offline-worker-\")",
  "action": "set_cache_settings",
  "action_parameters": {
    "cache": false,
    "browser_ttl": { "mode": "respect_origin" }
  }
}
```

- Cache Rule 生效后应立即验证：`culipassia.com/offline-worker.js` 返回 `no-cache`/`DYNAMIC`，`version.json` 返回 `no-store`/`DYNAMIC`。
- Access 放行前注意：当前生产（`rc6.26-admin-v2.0.7`，build `46ed68eac36d587d7a5a`）尚未包含版本化 Worker 文件。放行 `/offline-worker-*.js` 后，部署候选前匿名请求 `/offline-worker-46ed68eac36d587d7a5a.js` 预期由 302 变为 Pages 的 404（而非 200）；部署包含 RC6.26.1 的新版本后才应为 200/`no-cache`/`DYNAMIC`。
- 分支自动预览 `food-passport-preview`（部署 `3a2cb910-f724-447b-a4b6-cdd5b4c00ff1`）整体受 Access 保护（匿名 302），不属于公开路径例外范围。完整阶段一门禁见 `docs/RC6.26.1-PRE-RELEASE-ACCEPTANCE.md`。

## 2026-12-31 真机验收整改后只读复核（仍未修改 zone / Access）

真机验收后完成全局菜单对齐 Android 与外观主题整改，并重新登记候选：源提交 `3f1522b`、构建 **`17157b84aed46a16f37a`**、ZIP `culipassia-alpha01-rc6.26.1-unified-3f1522b.zip`（SHA-256 `DE79659430DB11DB76B6D2E572009EB85BF3B4A9F11918D7932E272CBAC1807A`）。分支自动预览新部署 `62111625-7467-4102-bf50-91e7c2c890ed`（提交 `3f1522b`）各阶段成功，且 Preview 四个 `ACCOUNT_*` 开关保持 `false`。

只读复核结果（约 2026-12-31 20:15 JST）：

```text
GET https://culipassia.com/version.json
200  Cache-Control: no-store   cf-cache-status: DYNAMIC   build = 46ed68eac36d587d7a5a（生产未变）
GET https://culipassia.com/offline-worker.js
较早一次探测：200  Cache-Control: max-age=14400  cf-cache-status: REVALIDATED
随后三次带 ?probe= 的探测：200  Cache-Control: no-cache  cf-cache-status: DYNAMIC
GET https://culipassia.com/offline-worker-bde05ae90d2829349538.js
200  （负责人已放行的旧候选精确路径；仅覆盖旧构建）
GET https://culipassia.com/offline-worker-17157b84aed46a16f37a.js
302  Location: Cloudflare Access 登录页（新候选精确路径尚未放行）
GET https://development-unified-account.food-passport-preview.pages.dev/version.json
302  Location: Cloudflare Access 登录页
GET https://development-unified-account.food-passport-preview.pages.dev/offline-worker-17157b84aed46a16f37a.js
302  Location: Cloudflare Access 登录页
```

结论：`culipassia.com` 的 `/offline-worker.js` 与 `/version.json` 最终多次只读探测已符合 `no-cache` / `no-store` + `DYNAMIC`（较早探测曾见 `max-age=14400`，疑似负责人随后已使缓存规则生效）；但当前 Token 仍看不到 `culipassia.com` zone，发布前/放行 Access 后仍需复核版本化 Worker 路径。负责人此前保存的 Access 规则放行了旧候选精确路径 `/offline-worker-bde05ae90d2829349538.js`，但**不覆盖新候选**；正式发布前仍需在 Access 中放行 `/offline-worker-17157b84aed46a16f37a.js`（推荐前缀 `/offline-worker-*.js`）。本轮未修改 Cloudflare zone、Access、部署或生产数据。

## 2026-12-31 账户图标整改后只读复核（仍未修改 zone / Access）

账户界面旧 FP 占位图标整改完成后重新登记候选：源提交 `d5f6fa7a3c90466fa568c1d92875b1dee1a96afe`、构建 **`ad515367bb90950d150b`**、命名空间 `a10691221ea0`、ZIP `culipassia-alpha01-rc6.26.1-unified-d5f6fa7.zip`（SHA-256 `85FF1404AAF5B608EDFC93C1AE6CBDEED373C42A7AE72855314BB49CA9D89618`）。分支自动预览部署 `c70d9620-847f-4617-9e27-27c24d1ddf06`（提交 `d5f6fa7`）各阶段成功，Preview 四个 `ACCOUNT_*` 开关保持 `false`。

只读复核结果（约 2026-12-31 21:40 JST）：

```text
GET https://culipassia.com/version.json
200  application/json  Cache-Control: no-store   cf-cache-status: DYNAMIC   build = 46ed68eac36d587d7a5a（生产未变）
GET https://culipassia.com/offline-worker.js
200  application/javascript  Cache-Control: no-cache  cf-cache-status: DYNAMIC
GET https://culipassia.com/offline-worker-ad515367bb90950d150b.js
200  text/html  Cache-Control: private, max-age=0, must-revalidate  cf-cache-status: DYNAMIC  （SPA 回退 HTML，非 Worker）
GET https://culipassia.com/offline-worker-17157b84aed46a16f37a.js
200  text/html  Cache-Control: private, max-age=0, must-revalidate  cf-cache-status: DYNAMIC  （SPA 回退 HTML）
GET https://culipassia.com/offline-worker-bde05ae90d2829349538.js
200  text/html  Cache-Control: private, max-age=0, must-revalidate  cf-cache-status: DYNAMIC  （SPA 回退 HTML；生产从未部署该候选 Worker）
GET https://culipassia.com/offline-worker-deadbeef.js
200  text/html  Cache-Control: private, max-age=0, must-revalidate  cf-cache-status: DYNAMIC  （不存在的路径同样为 SPA 回退）
GET https://development-unified-account.food-passport-preview.pages.dev/version.json
302  Location: Cloudflare Access 登录页
GET https://development-unified-account.food-passport-preview.pages.dev/offline-worker-ad515367bb90950d150b.js
302  Location: Cloudflare Access 登录页
```

复核结论与更正：

1. `/offline-worker.js`（`no-cache` / `DYNAMIC`）与 `/version.json`（`no-store` / `DYNAMIC`）符合要求；但当前 Token 仍看不到 `culipassia.com` zone，无法直接核验版本化路径的 Cache Rule。
2. 最新匿名探测中所有 `/offline-worker-*.js`（含不存在的 `deadbeef`）均不再 302，而是返回 `200 text/html` 的 SPA 回退 HTML，因此此前记录的 bde05 路径 `200` 不能视为“已部署 Worker 字节”，应更正为 SPA 回退；这也说明版本化前缀目前不再被 Access 直接拦截（较上轮 302 已改善）。
3. 正式部署 `ad515367bb90950d150b` 后必须匿名核验 `/offline-worker-ad515367bb90950d150b.js` 返回 `application/javascript`、`no-cache` / `DYNAMIC`，而非 SPA HTML；发布前仍需保持对 `/offline-worker-*.js` 的公开规则，不扩大其他受保护路径。
4. 本轮未修改 Cloudflare zone、Access、部署或生产数据。

## 2026-12-31 发布尝试后 Access 阻断与回滚（已执行回滚）

随后负责人批准正式发布。部署尝试 `09c5c583-bb73-4db6-9497-b0ccc50c1fc5` 上线后：

```text
GET https://culipassia.com/offline-worker-ad515367bb90950d150b.js
200  application/javascript  Cache-Control: no-cache  cf-cache-status: DYNAMIC  （真实 JS）
GET https://culipassia.com/app-a10691221ea0/theme-boot.js
302  Location: Cloudflare Access 登录页
GET https://culipassia.com/assets-a10691221ea0/brand/v1.0/01_Standard_Logo/culipassia_icon_transparent.svg
302  Location: Cloudflare Access 登录页
GET https://culipassia.com/data-a10691221ea0/manifest.json
302  Location: Cloudflare Access 登录页
GET https://culipassia.com/manifest-a10691221ea0.webmanifest
302  Location: Cloudflare Access 登录页
GET https://foodpassport.net/offline-worker-ad515367bb90950d150b.js
302  Location: Cloudflare Access 登录页
```

即主域版本化 Worker 已公开且内容/缓存正确，但生产 Cloudflare Access 仅放行旧 canonical `/app/*`、`/assets/*`、`/data/*`、`/manifest.webmanifest`，未放行新的内容寻址静态路径；同时旧域版本化 Worker 仍被 302。正式站新 HTML 无法加载脚本与样式，已立即执行回滚，当前生产为 `rc6.26-admin-v2.0.7` 内容（canonical Deployment `18092c1c-044d-473e-b2ec-e1b3b2c4beef`，原 `fed4586f-de75-4c63-a1c3-a9460223644e` 保留）。需负责人在 Access 中为两域放行受限的公开内容寻址静态路径与 `/offline-worker-*.js` 后，使用同一已登记 ZIP 重试；详见 `docs/RC6.26.1-RELEASE-BLOCKED-ROLLBACK.md`。
