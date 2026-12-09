# RC6 正式域名版本更新修复记录

日期：2026-12-09（日本时间）  
状态：**修复已进入 RC6 本地候选；RC6 尚未部署**。当前生产仍为 RC5 `e2008bce`。

## 一、现场证据

通过 Cloudflare API 只读核对：

```text
project: food-passport
production branch: main
custom domain: foodpassport.net (active)
canonical deployment: e2008bce-3192-4d52-9d6d-418a7028b741
latest deployment:    e2008bce-3192-4d52-9d6d-418a7028b741
fixed URL:           https://e2008bce.food-passport-dyk.pages.dev/
```

正式域名与固定部署地址指向**同一个 Production 部署**，不存在两个不同 release。

匿名响应头：

```text
https://foodpassport.net/            401  cf-cache-status=DYNAMIC  cache-control=no-store
https://foodpassport.net/version.json 401  cf-cache-status=DYNAMIC  cache-control=no-store
https://.../offline-worker.js         401  cf-cache-status=BYPASS   cache-control=no-store
```

因此不是 Cloudflare CDN 返回旧 HTML，也不是自定义域名指向旧部署。

## 二、高概率根因链

RC3 Worker（源码 `62cbe14`）的实际行为：

1. 导航请求直接返回内嵌的 `HOME_HTML`，不访问网络；
2. 安装阶段使用一次 `cache.addAll`，任一资源失败会使整个新 Worker 安装失败；
3. 安装后没有 `skipWaiting`，新 Worker 可能一直等待；
4. 受限站点需要 Basic Auth，iOS 主屏幕 PWA 可能不共享 Safari 的 Basic Auth 凭据；
5. 如果新 Worker 的预缓存请求收到 401，RC3 的旧 Worker 会继续控制页面并返回旧 HTML。

固定部署地址是不同 origin，没有旧 RC3 Worker，所以显示 RC5 新界面；正式域名带旧 Worker，因此仍显示旧界面。这与“同一台 iPhone、固定地址新、正式域名旧”的现象一致。

## 三、RC6 修复

### 1. 允许更新元数据在 Basic Auth 之外读取

- `/version.json`、`/offline-worker.js` 允许在 Basic Auth 之外读取；version 仅含构建号/清单版本，worker 仅含公开静态文件清单与缓存逻辑，**不再内嵌 HTML 外壳**。
- 离线导航回退只返回已认证预缓存中的 index；未授权 PWA 无法通过公开 worker 取得受保护 HTML。
- 这样已安装 PWA 即使暂未持有 Basic Auth 凭据，也能发现并安装新 Worker。
- HTML、目录、账户 API 仍返回 401，Basic Auth 保护范围没有解除。

### 2. Worker 安装不再被部分预缓存失败阻塞

- `cache.addAll` 失败时逐项获取并缓存可达资源；
- 无论预缓存是否完整，安装最后都会 `skipWaiting()`；
- 激活时清理旧版本缓存并 `clients.claim()`；
- 通过 `FOOD_PASSPORT_UPDATED` 消息提示已打开的页面。

### 3. 导航与资源版本一致性

- 导航网络优先；401/403 保留认证挑战，只有真实网络失败才回退静态离线首页。
- HTML 返回 `Cache-Control: no-store`。
- `.mjs`、`.css`、`manifest.webmanifest` 返回 `Cache-Control: no-cache`，必须重新验证。
- HTML 中的 `boot.mjs` 与 CSS URL 注入构建号 `?v=<build>`。
- Service Worker 注册 URL 也带构建号，确保新构建触发新的 Worker 脚本检查。
- 旧版本缓存按来源和构建版本隔离，激活时删除。

### 4. 保留用户数据

不调用 `Clear-Site-Data`，不删除 localStorage、IndexedDB、Cache Storage 中的用户记录，不改变存储键。更新只替换公开静态缓存和 Worker。

## 四、本地升级测试

已用 WebKit 1.58.2（390×844，触摸）模拟旧 RC3 风格 Worker：

```text
初始 controller: /old-worker.js
旧页面:          OLD RC3 UI
等待新 Worker:    /offline-worker.js
缓存:            food-passport-public:<origin>:<新构建号>
刷新后:          Food Passport，版本 <新构建号>
旧 UI 节点:       0
```

另验证：

- 旧 Worker 预缓存部分 401 时，新 Worker 仍激活；
- 恶意/错误构建清单不会缓存 `api/`、`auth/`、`version.json`、`offline-worker.js`、`private/`、`..`；
- 实际构建产物匿名 `/version.json` 返回 200，HTML 使用 no-store，JS/CSS 使用 no-cache；
- 构建产物匿名 HTML 仍为 401；
- 缓存升级后 localStorage/IndexedDB 未受影响。

## 五、正式域名验证工具

RC6 候选：`food-passport-alpha01-rc6-da13604.zip`，构建 `5e9f6c26`，源码 `da13604`，SHA-256 `9EF5B8FB8F0CBAA0D80F6B0A538B07DB0E6DAC37704FA07E85EDD5A43F17B4DF`。

新增：

```bash
node scripts/release-version-check.mjs
pnpm release:check-version
```

可比较：

- `https://foodpassport.net`
- `https://food-passport-dyk.pages.dev`
- 固定部署地址

读取 `/version.json` 和 `/offline-worker.js`，比对 `build` 与 Worker 内 `BUILD`，并检查缓存头。RC6 部署后应输出同一构建号；RC5 当前因 `/version.json` 仍受保护，不能无凭据比对。

## 六、回滚到 RC5 的更新安全

RC6 回滚 RC5 时，已安装 RC6 的客户端仍由 RC6 Worker 控制；RC6 Worker 的导航是网络优先，会直接读取 RC5 的新 HTML。若浏览器尝试安装 RC5 Worker：

- RC5 的 `/offline-worker.js` 仍受 Basic Auth 保护；PWA 无凭据时安装失败，但 RC6 Worker 继续工作，不会回到“永远旧 HTML”的 RC3 状态。
- 若 RC5 Worker 安装成功，RC5 已包含网络优先与 `skipWaiting`，仍可继续更新。
- 因此 RC5 是新的最低回滚基线；不要回滚到 RC3 作为长期状态。

部署回滚后仍需用 `release:check-version` 和真机确认正式域名/固定地址。

## 七、仍需真机确认

- RC6 尚未部署，正式域名仍为 RC5 旧行为。
- 部署后由负责人在同一台 iPhone 上分别验证 Safari 和主屏幕 PWA。
- 若 PWA 仍停在旧页，先确认是否收到 Basic Auth 挑战；不应通过清除网站数据解决。
- 保留 RC5/RC3/RC2 回滚记录。
