# 账户快照 v3 与同步契约（Android 对齐参考）

权威 Web 实现：`app/passport/model.mjs`、`app/account/sync.mjs`、`app/account/memorial-reconciliation.mjs`、`app/passport/collections.mjs`、`app/passport/store.mjs`、`server/account.mjs`、`supabase/migrations/*.sql`。本轮未修改 `server/`、`supabase/`、`functions/`、`app/account/sync.mjs`；用户状态 schema 仍为 **v3**，无数据库迁移。

## 1. 用户状态 / 账户快照 v3 顶层

`schemaVersion: 3`，字段：

| 字段 | 说明 / 投影白名单 |
| --- | --- |
| `passport` | `null` 或 `{ id, claimedAt, activeVolumeId, starterContinentId }` |
| `volumes[]` | `id, number, continentId, themeId, theme, themeStatus, pageCount, pageIds[], activePage, createdAt, unlockedAt, unlockReason, sourceVisitId` |
| `visits[]` | `id, restaurantId, visitedOn, note, createdAt`（照片只留在本机，不进入云端投影；投影白名单见 `app/account/sync.mjs` `fields`） |
| `awards[]` | `id, type, subjectId, continentId, title, titleKey, status, placementId, sourceVisitId, awardedAt`；`type` 允许 `journey / country / cuisine-region / geographic-region / continent-commemorative / world-commemorative / merchant`；`subjectId` 为字符串，**允许历史归档值 `hk`/`mo`** |
| `placements[]` | `id, awardId, volumeId, pageId, pageIndex, x, y, placedAt, reprintId, reprintedAt`；`x/y` 为 0..1 归一化；`reprintId` 与 `reprintedAt` 成对出现（reprintId 1..100 字符，reprintedAt ISO 时间） |
| `favorites[]` | `restaurantId, addedAt, legacyName?` |
| `settings` | `reminders: boolean`、`dietaryPreferences: { halal, vegetarian }`（保持原语义） |
| `favoriteTombstones[]` | 已删除/取消收藏的稳定餐厅 ID 字符串数组（去重、排序） |
| `visitTombstones[]` | 已删除访问 ID 字符串数组（去重、排序） |
| `memorialRevocations[]` | 可选；纪念章撤销记录，必须匹配 `visitTombstones` 内访问（见 `app/passport/memorial-revocations.mjs` 与 schema/SQL） |
| `locale` | `zh-CN / ja-JP / en-US` |

JSON Schema 副本见本目录 `user-data-v0.3.schema.json`；`additionalProperties` 顶层为 false，award/placement 等定义允许扩展字段但同步投影只发送白名单字段。快照中不得包含照片数据 `photoData`、GPS 坐标、邮箱等个人敏感字段（服务端写入会拒绝）。

## 2. 归档奖励/重印兼容要求

1. **历史归档奖励**：`country:hk` / `country:mo` 允许存在，状态可为 `pending` 或 `placed`，并保留 `placementId`、`sourceVisitId`、`continentId`（历史迁移可为 `asia`）。Android 本地模型、备份、JSON 合并、云端读取/回写都必须接受并原样保留；不得因本地现役国家表无 `hk`/`mo` 而过滤、删除或重写 subjectId。
2. **盖章与重印**：`placements` 中对应历史归档章的 `volumeId`、`pageId`、`pageIndex`、`x`、`y`、`placedAt` 保持；带 `reprintId`/`reprintedAt` 的记录不得覆盖/清除。重印规则：一个 placement 只能重印一次，已有 `reprintId` 不再可重印；冲突时保留云端/已接受位置，不恢复已被替换的旧坐标。
3. **新发放阻断**：Android 奖励引擎不得为 `hk`/`mo`/`tw` 创建新的 `country` 奖励；未来 `country_id: "cn"` + `cn.hong-kong`/`cn.macao`/`cn.taiwan` 仅按现有逻辑发 `country:cn`，`cuisine-region` 奖励仍受 `localCuisineStampsEnabled: false` 开关控制；三项纪念章开关也保持关闭（不为历史兼容开启发放）。
4. **删除访问与纪念章重算**：
   - `removeVisit` 使用现役+归档地图映射判断 `completeMemorialCatalog`；归档国家奖励（非本次删除访问直接来源）作为历史记录保护，不被无关访问删除误清除；若删除访问正是该归档奖励 `sourceVisitId` 才按既有规则撤销；
   - `commemorativeEligibility` 与 `reconcileMemorialEligibility` 使用 `geographicCountryMappings + archivedGeographicCountryMappings` 合并映射；归档 `hk`/`mo` 的 `regionIds: ["east-asia"]` 参与历史地区纪念章判定，且不得因未知国家使重算提前返回；
   - `visitTombstones`/`memorialRevocations` 语义保持；不得复活已撤销的纪念章生成。
5. **合并/冲突语义（与 Web `sync.mjs` 对齐）**：
   - 以 `accountBaseline`（上次同步快照）为三方基线合并 local/remote；按稳定 ID 去重；删除通过 tombstone 传播，不能仅因旧设备缺少记录就删除；
   - 访客合并（`mergeGuestIntoAccount`）：相同报名/位置冲突必须报冲突；已重印位置冲突保留云端并提示，不覆盖已消耗重印；
   - 访客替换（`replaceAccountWithGuest`）：保留远端特殊奖励、普通 `country`/`cuisine-region` 奖励（无对应 tombstone 时）及其 placement；
   - `accountSnapshot` 投影字段白名单一致；如 Android 使用独立原生实现，必须用 Web 仓库 `tests/archive-compatibility.test.mjs` 的合成 fixture 作为跨端测试向量：同一快照在两端经过同步/备份往返后字段逐项一致；不得修改/删除真实生产账号数据做测试。

## 3. 现有 Web 服务端 API 参考（只读参考，不在本轮修改）

来源 `server/restricted-pages.mjs` + `server/account.mjs`（Cloudflare Pages Worker / 同源接口）：

- `GET /api/account/status`：公开，返回功能开关/可用状态；
- `GET /api/account/session`：当前会话（未登录 `{authenticated:false}`）；
- `GET /api/account/state`：已登录读取 `{nickname, uid, snapshot, revision}`；匿名 401；
- `POST /api/account/state`：写入 `{ expectedRevision, snapshot }`；乐观并发，冲突返回 `{conflict:true, revision}`，成功 revision+1；要求同源 `Origin`；
- 其他账户动作（现有实现）：`otp`、`verify`、`register`、`reset`、`reset-verify`、`password-login`、`password-code`、`password-set`、`oauth-start`、`nickname`、`locale`、`logout`、`delete-code`、`delete`、`review`；`GET /api/account/oauth-callback` 为 OAuth 回调；
- Cookie/会话/CSRF/限流与 Supabase Auth 细节属于 Web 现有安全边界；Android 若通过原生方式接入，必须先与后端负责人确认账户传输/认证方案，不能自行新增未评审的绕过路径、不能更改生产 Auth/RLS/环境变量，也不能把浏览器 Cookie 假设直接当原生契约。**必须对齐的是快照结构/修订并发/合并语义，而非绕过服务端校验。**

## 4. 历史兼容测试向量（合成，不含真实用户数据）

Web 仓库已有测试可直接作为契约向量：

- `tests/archive-compatibility.test.mjs`：8 项，覆盖归档旧奖励放置/重印/备份/同步/替换/迁移/访问删除/纪念章重算/未来 L4 校验/归档清单篡改拒绝；
- `tests/geographic-directory.test.mjs`、`tests/multi-device-passport.test.mjs`、`tests/memorial-sync-integration.test.mjs`、`tests/account.test.mjs`、`tests/visit-removal.test.mjs`、`tests/v0.3-passports.test.mjs`：快照合并、tombstone、纪念章撤销、备份、重印冲突等；
- `tests/rc626-screenshots.mjs` 中 `historicalStampSnapshot()` / `emptyStampSnapshot()` 为合成 RC6.26 预览用快照样例（`country:hk` 已重印、`country:mo` 已放置）；Android 可据此建立本地 fixture。

Android 需补充自己的等价测试并输出结果；在此之前 Android 状态保持「待同步 / 未验收」。
