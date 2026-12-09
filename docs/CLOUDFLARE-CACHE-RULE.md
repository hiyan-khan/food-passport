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
