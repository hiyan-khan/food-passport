# Alpha 0.1 RC6.2 综合候选报告

日期：2026-12-09（日本时间）  
状态：**已部署为受限生产 `b48c88e5-cfa4-4f15-843d-acd6f58f9f50`；远程数据库/Auth 配置等待集中审批**。  
当前生产：RC6.2 `b48c88e5-cfa4-4f15-843d-acd6f58f9f50`（构建 `89c984a4`）。

## 一、账户体验调整

- 移除账户设置中的独立邮件语言选择器；邮件语言跟随当前网站语言，服务端继续保存 `email_locale` 偏好。
- 删除账户设置中重复展示的邮箱；顶部身份区保留一次。
- 账户与安全根据 `hasPassword` 显示“设置密码”或“修改密码”。
- 个人主页继续使用头像 + 昵称 + UID + 设置按钮。
- 三语隐私政策、用户协议、数据用途、删除与保留草案保留，待负责人/法务审核。

## 二、护照大洲解锁（P0）

- 修复混合料理餐厅只有多个 `cuisine_country_ids` 时不发国家印章的问题：
  - 以 `country_id` 作为主国家优先；
  - 仍保留 `passport_award_country_id` 的显式覆盖。
- 历史打卡补发：
  - 按历史 `visits` 重新计算国家/地方料理候选；
  - 缺失印章以 pending 状态补发；
  - 缺失大洲护照自动解锁；
  - 已有印章、位置、访问记录不重复、不删除；
  - 重复调用幂等。
- 地理分区纪念章与南极解锁规则保持既有条件，未改条件。
- 全部 156 条东京记录、248 国家/地区、39 地方料理节点的国家映射测试通过（未分类的混合亚洲记录不伪造国家）。

## 三、地理分区/收藏纪念章审计

当前代码实际发放的奖励类型：

- `journey:begins`（首次护照）；
- `country:<ISO>`（首次国家料理）；
- `cuisine-region:<id>`（首次有单一可核实地方料理）；
- 南极洲纪念册是护照册解锁，不是独立印章。

**地理分区纪念章和收藏纪念章当前没有实际发放逻辑**。仓库的 `config.json` 只有 `journeyBegins`、`firstCountryVisit`、`firstVerifiedLocalCuisineVisit`，没有已批准的地理分区/收藏条件。本轮只建立素材路径，不伪造新规则、不把路径预留当作已实现。需要负责人确认具体收藏条件后再实现。

## 四、手动盖章（P0）

护照打开后新增明显的“盖章”按钮，打开印章收藏抽屉：

- 当前护照对应的已获得未盖章印章；
- 已盖章印章及页码；
- “尚未获得”折叠列表；
- 无可用印章提示；
- 选择印章 → 选择页面 → 点选位置 → 确认；
- 已获得印章不会自动盖入；
- 保留一次重印，重印仍受服务端/状态约束；
- 支持自然叠加和自由翻页。
- 打卡成功只显示“打卡成功”，不强制立即盖章。

## 五、美术素材接入

- 新增 `app/passport/artwork.mjs` 作为素材路径唯一入口。
- 大洲徽章、内页水印、印章外框、纪念章中央图预留独立路径。
- 稳定 ID：`country:<code>`、`cuisine-region:<id>`、大洲 ID。
- 正式素材未提供前使用占位视觉；不自动生成、修改或替换已审核素材。
- 替换图片不改变用户印章/位置记录。

## 六、服务器与远程配置准备

- 已整理 Supabase CLI/Management API、Cloudflare API 的最小权限和操作顺序。
- 数据库备份覆盖 `auth.users`、`fp_account`、迁移记录；照片仍只在本机。
- UID、RPC 白名单、Custom Access Token Hook 迁移文件保留；未远程执行。
- Turnstile/Supabase CAPTCHA/密码策略/限流/Pages 环境变量仍待集中审批。
- 正式域名 `/offline-worker.js` 仍观察到 zone 级 `max-age=14400`；已用构建号查询与 `updateViaCache:none` 缓解，仍需 Cache Rule bypass 或清缓存权限。

## 七、测试

```text
node --test                    144 通过 / 0 失败
账户测试                        42 通过
PGlite 数据库测试                9 通过
真实 PostgreSQL 并发             1 通过
pnpm run test:workers            4 通过
pnpm run test:built              3 通过
数据校验                        156 唯一稳定 ID；248 国家/地区；39 料理节点
WebKit 390×844                  账户 UI、护照解锁、手动盖印、旧 Worker 升级、数据保留
Chromium 390×844                页面、版本、账户入口
```

真实 iPhone、远程数据库迁移、Auth 配置与实际账户验收仍未完成。

## 八、候选包

```text
文件: food-passport-alpha01-rc6.2-b43eaa3.zip
SHA-256: 0F61EDE33FE9ABBC2F4A1A8625909CBD384E74DAC8D7DA8662F7E5B01597EA4A
源码: b43eaa3
构建号: 89c984a4
_worker.js SHA-256: 0B908D99007D2B7E91A013D2468172426A126E5F97CD4F9768004C5ABD72D747
```

已部署为 `b48c88e5-cfa4-4f15-843d-acd6f58f9f50`。RC6.1 `90c1ad75` 保留为回滚基线。

## 九、远程清单

- [RC6 最终远程操作清单](./ALPHA01-RC6-FINAL-REMOTE-CHECKLIST.md)
- [RC6 远程启用与回滚方案](./ALPHA01-RC6-REMOTE-ROLLOUT.md)
- [美术素材规范](./ARTWORK-PIPELINE.md)

