# Culipassia｜Phase 4.1 真机验收：自主打卡页面异常修复报告

> **日期**：2027-01-03（JST）  
> **分支**：`development/food-travel-postcards-v1`  
> **运行代码提交**：`64f33d8`（`Keep check-in menu, drafts and scroll stable across account sync`）  
> **测试站部署**：`86590c2d-b624-46cb-b0e4-ca7e2e96020b` · https://86590c2d.food-passport-postcards-test.pages.dev （别名 https://food-passport-postcards-test.pages.dev ）  
> **新构建号**：`dist/version.json.build = 319102da7ffc5cc48931`，`sourceCommit = 64f33d821284ac6adaa97b093cd11dd0972b8027`  
> **范围**：仅修复打卡菜单/草稿/滚动稳定性与账户同步打断问题；**未改**明信片美术、其他正常 UI、正式站、生产数据库及 Android/iOS；未消耗真实 Gemini 额度（`used_today` 仍 10 / `daily_limit` 20，估算预算仍 ¥34.74 / 剩余 ¥65.26）。

---

## 一、问题现象（负责人真机验收）

1. 自主打卡菜单打开后，静置一段时间会自动收起。
2. 上传照片时菜单可能自动关闭，导致无法正常选择/保留照片。
3. 页面在没有用户操作的情况下自动滚动回顶部。

## 二、根因说明

1. **账户后台同步每次都做破坏性全局刷新**
   - `app/account/controller.mjs` 的 `runSync()` 由 30 秒定时器、`visibilitychange`（含手机从文件选择器/后台返回）、`online` 与本地写入（`localChanged`）触发。
   - 每次同步（即使云端与本地没有任何变化）都会调用 `useAccount(target, saved)` → `app/shell.mjs` 的 `displayProfile()`；旧实现无条件：
     - `q("#v02-detail-tools")?.remove()` 删除整个打卡工具区（含已展开的 `<details class="v02-checkin">`、表单控件与照片闭包）；
     - 重新 `addDetailTools()` 生成一个**关闭、空白**的打卡菜单（默认日期为今天、感想为空、照片为空）；
     - 调用 `applyShellLanguage()`。
2. **`applyShellLanguage()` 每次同步都触发详情页整体重建**
   - 旧实现无条件调用 `window.foodPassportExplore?.setLocale?.()`；`explore.mjs` 的 `setLocale()` 无条件执行 `if (state.detail) renderDetail(state.detail)`。
   - `renderDetail()` 直接重写 `#detail-content.innerHTML`，抹掉 `#v02-detail-tools` 与用户正在填写的表单；随后 `MutationObserver` 再补回一个关闭的空菜单。
   - `#detail-overlay` 自身是滚动容器（`position:absolute; overflow:auto`）；内容被清空/换短时浏览器会把 `scrollTop` 向小值钳制，菜单重挂后高度虽恢复但滚动位置未恢复 → 表现为**无故跳回顶部/向上跳动**。
   - 同一路径还调用 `explore.setDietaryFilters()` → `renderPanel()` / `renderDirectory()`；旧版目录选中 chip 的 `scrollIntoView({block:"nearest"})` 还会滚动祖先滚动容器，进一步造成页面跳动。
3. **文件选择器/切换前后台触发 `visibilitychange`**
   - 手机打开文件选择器、切到后台再返回时，浏览器触发 `visibilitychange`（部分浏览器伴随 `focus`/页面冻结恢复）；`controller.mjs` 立即 `scheduleSync(450ms)`。
   - 恰在 `change` 事件读取 `FileReader` 或用户刚多选完照片时，旧同步重建 DOM 删除 `input[type=file]` 与照片列表，导致菜单关闭、已选照片丢失；取消选择返回时同样被重建打断。
4. **打卡草稿只存在于 DOM 闭包**
   - 日期、感想、待提交照片只存在 `addDetailTools()` 的局部变量和表单值里；任何 `renderDetail` / 工具区重建都会丢失，且没有跨重新渲染恢复机制。

## 三、修复内容（一次性修复，不关闭同步）

| 文件 | 修复 |
| :--- | :--- |
| `app/account/controller.mjs` | `runSync()` 调用 `useAccount(target, saved, { source: "sync" })`，区分**后台同步刷新**与账户切换/合并等全量切换；30 秒定时、`visibilitychange`、`online` 同步全部保留。 |
| `app/shell.mjs` | `displayProfile(target, profile, options)` 对 `source === "sync"` 走非破坏路径：仅更新内存用户/探索奖励、仅当偏好实际变化才更新筛选、仅刷新收藏按钮文案、仅当用户数据签名确实变化时才刷新「我的/护照」（并保留滚动与打开的访问历史 dialog）；**不再移除/重建 `#v02-detail-tools`**，不改写打卡 DOM，不重建详情页。语言未变时不调用 `applyShellLanguage()`。`onHeaderChange`、`syncCloudPostcards`、收藏回调改用保留滚动位置的 `refreshMineSafely()`。 |
| `app/shell.mjs` | `applyShellLanguage()` 增加 `appliedExploreLocale` 守卫，仅在语言实际变化或首次可用时调用 `explore.setLocale()`，避免同语言同步触发大范围重渲染。 |
| `app/shell.mjs` | 新增模块级 `checkinDrafts`（按餐厅 ID 保存 `open / visitedOn / note / photos`），在详情工具重建（如切换语言）或用户关闭后重新打开详情时恢复展开状态、日期、感想与最多 4 张照片；`toggle/input/change/summary` 实时保存草稿；提交成功后清空草稿并重置照片/感想（当前菜单保持展开以显示解锁提示；重新进入详情为空白关闭态）；切换账户/重置 Demo 清空草稿。 |
| `app/explore.mjs` | `renderDetail()` 在重渲染前记录 `#detail-overlay.scrollTop`，在 `MutationObserver` 补回工具区后的 `requestAnimationFrame` 恢复滚动位置；`openDetail/reroll` 显式重置到顶部；`setLocale()` 仅在语言变化时重渲染详情；目录 chip 选中滚动改为仅横向滚动 `host.scrollTo`，不再调用可能滚动祖先容器的 `scrollIntoView`。 |
| `tests/checkin-stability-ui.mjs` + `package.json` | 新增自动化回归 `npm run test:checkin-stability-ui`（本地构建 + mock 账户云端 + mock 生图 Provider，零真实 AI 调用）。 |
| `tests/explore.test.mjs` | 更新随机重选函数的源码守卫断言以匹配滚动保留参数。 |

**行为约束确认**：自主打卡菜单仅在用户点击摘要主动收起、提交成功后的草稿重置/账户切换等允许场景关闭；后台同步（定时/前后台/网络恢复/远端数据变化）与文件选择器取消/返回都不会关闭菜单或丢失草稿；已填日期、感想、分批选择的照片（上限 4 张）完整保留；页面不再自动滚动。

## 四、测试结果

### 4.1 新增自动化回归（`node scripts/build-restricted.mjs && node tests/checkin-stability-ui.mjs`）

将账户同步定时器在测试中缩短为 **900ms**（比线上 30 秒更激进），每个环境完整执行：
静置多轮同步 → 文件选择器取消 → 文件选择器返回触发 `visibilitychange` 同步 → 分批选择 2+2（第 5 张被上限拒绝并提示）→ 删除 1 张/补选 1 张 → 模拟远端云端数据变化触发同步 → 用户主动关闭/重开 → 带 3 张草稿照片提交成功（mock Provider 仅 1 次）→ 校验提交后草稿清空。

| 环境 | 结果 |
| :--- | :--- |
| Chromium 桌面（1366×900，zh-CN） | **PASS**：菜单保持打开、草稿/照片/滚动位置不变、提交成功、0 浏览器错误 |
| WebKit / Safari 引擎 桌面（1366×900，zh-CN） | **PASS** |
| Chromium Pixel 7 移动端（zh-CN） | **PASS** |
| WebKit iPhone 13 移动端（ja-JP） | **PASS** |

### 4.2 线上测试站真机环境浸泡验证（`build 319102da7ffc5cc48931` / 部署 `86590c2d`）

使用测试站真实门禁与真实 30 秒账户同步（未提交打卡，不产生明信片任务、不消耗 AI 额度；仅打开菜单填写草稿、选 3 张本地照片并滚动到 `scrollTop=260`）：

| 环境 | 时长 | 实测同步 GET 次数 | 结果 |
| :--- | ---: | ---: | :--- |
| WebKit iPhone 13（移动 Safari 引擎，ja-JP） | **190 秒**（>3 分钟） | **6 次** `/api/account/state` GET | **PASS**：菜单保持打开、同一 DOM 节点标记未重建、日期 `2027-01-01`、三行中英日/Emoji 感想、3/4 照片与 `scrollTop=260` 全程不变；主动收起再展开草稿仍在；0 页面/控制台错误 |
| Chromium 桌面（zh-CN） | 45 秒 | 1 次 | **PASS**：同上 |
| Chromium Pixel 7（移动端，zh-CN） | 45 秒 | 1 次 | **PASS**：同上 |

### 4.3 既有回归

| 检查 | 结果 |
| :--- | :--- |
| `node --test tests/*.test.mjs console/*.test.mjs`（`npm test`） | **423 / 423 通过** |
| `npm run test:workers` | **7 文件 / 22 / 22 通过** |
| `npm run test:built`（非 Demo 构建冒烟，直接 vitest 复核） | **4 / 4 通过** |
| `tests/postcards-phase3-ui.mjs` | **PASS**（zh-CN 图文/收藏/跨设备；ja-JP 移动纯图；en-US 纯文字；mock Provider 调用 2 次） |
| Demo 构建 `tests/postcards-ui.mjs` | **5 项 PASS**（含重复进入同一餐厅打卡仍从 0/4 开始） |
| Demo 构建 `tests/demo-mode-ui.mjs` | **2 项 PASS** |
| `npm run test:postgres` | **1 / 1 通过** |

### 4.4 线上状态核对

- 测试站 `used_today: 10`、`daily_limit: 20`、`budget_spent_jpy: 34.74`、`budget_remaining_jpy: 65.26`、`jobs: 8`、收藏 1、`test_state.revision: 7`（`visits: 0`）——与修复前一致，**本轮未新增任何真实 Gemini 调用或任务**。
- 测试站密码与访问方式不变（仍为仓库外本机安全文件 `%USERPROFILE%\.food-passport\postcards-test-station.env`）。

## 五、边界与回滚

- 未修改明信片提示词/渲染/品牌落版、其他正常 UI、正式站 `food-passport`、生产数据库 `ntlovpzuiurbhfnxgbql`、Demo 站点与 Android/iOS 仓库。
- 本次仅修改前端 `app/` 三处逻辑与回归测试/脚本；如测试站需回滚，可在 Cloudflare Pages 回退至上一部署 `0ea35505-e2b8-4ecf-b4bf-691906ad7ec2`（提交 `07db686`），无数据库变更。
- 真实 iPhone Safari 的最终触控/文件选择体验仍建议负责人在真机复验；自动化已覆盖 WebKit（Safari 引擎）iPhone 13 与桌面环境及 Chromium 桌面/Pixel 7，但 WebKit 模拟不等同真实设备硬件。
