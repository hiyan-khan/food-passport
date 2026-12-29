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
