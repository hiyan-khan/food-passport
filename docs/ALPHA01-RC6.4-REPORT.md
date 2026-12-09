# Alpha 0.1 RC6.4 印章分类纠正候选

日期：2026-12-09（日本时间）  
状态：**已通过 Cloudflare CLI 部署为受限生产 `50e8e19a-9b21-4966-b3d1-c4b86d4791ad`；RC6.3 `69051053` 保留为回滚基线**。

## 一、四类收藏对象已分开

详细规则见 [STAMP-SYSTEM.md](./STAMP-SYSTEM.md)。

| 收藏对象 | 类型 | 稳定 ID | 当前状态 |
| --- | --- | --- | --- |
| 国家及地区章 | `country` | `country:<ISO>` | 正常发放 |
| 地方特色料理章 | `cuisine-region` | `cuisine-region:<id>` | 暂停发放、补发和收藏入口 |
| 地理分区纪念章 | `geographic-region` | `geo-region:<id>` | 独立接口，未启用、未设门槛 |
| 大洲纪念章 | `continent-commemorative` | `continent-stamp:<id>` | 独立接口，与大洲护照册分离 |

地理分区纪念章和大洲纪念章使用独立素材目录：

- `assets/passports/commemorative/regions/<id>.webp`
- `assets/passports/commemorative/continents/<id>.webp`

## 二、地方特色料理章暂停

新增独立开关 `awards.localCuisineStampsEnabled`，默认 `false`。

关闭时：

- 停止新的地方料理章发放；
- 停止历史打卡补发；
- 印章收藏抽屉、护照待领取区隐藏地方料理章入口；
- 已获得的奖励、已盖入护照的位置继续保留；
- 护照内已盖地方料理章继续渲染；
- 料理分类、餐厅关联和探索统计不删除。

打开时恢复原有算法。自动化测试同时覆盖开启和关闭两种模式。

## 三、地理分区与大洲纪念章规划

已登记：

- 示例：东亚、西欧、北非、加勒比海、南锥体；
- 南美五分区：北部南美、安第斯、东部南美、圭亚那地区、南锥体；
- 大洋洲四分区：澳新、美拉尼西亚、密克罗尼西亚、波利尼西亚；
- 亚洲补充：高加索。

南美国家列表仅为美术规划草稿，`approved: false`，不参与餐厅解析、国家归属或地图。亚洲、非洲、欧洲、北美洲已完成的 25 枚中央图案仍需负责人提供最终分区 ID；未登记的分区没有自行补名。

奖励规则接口为 `evaluateCommemorativeAwards(state, { config, rules })`。当前没有注册任何规则，开关也关闭，所以不会发章；没有预设门槛。

## 四、实际运行验证

WebKit 390×844，使用真实伊朗料理餐厅（单一地方料理分区）：

```text
打卡结果                 打卡成功，仍停留在餐厅详情页
解锁                    已解锁 亚洲 护照
护照                   首次解锁后直接打开亚洲护照
底部控制                 ‹ / 盖章 / ›
待领取印章              仅 1 枚国家章
印章抽屉                只显示国家章；不显示“波斯料理”
已盖地方料理章          预置位置仍渲染在护照第 3 页
收藏抽屉                不显示该已盖地方料理章
控制台错误              无
```

截图：`docs/previews/rc6.4/01-local-cuisine-paused.png`

## 五、测试

```text
node --test                    157 通过 / 0 失败
真实 PostgreSQL 并发             1 通过
workerd 运行时                   4 通过
构建产物冒烟                     3 通过
数据校验                        156 唯一稳定 ID；248 国家/地区；39 料理节点
隔离逻辑恢复演练                通过
WebKit 390×844                  国家章、护照解锁、底部盖章、地方料理隐藏/保留
```

新增/更新：

- `tests/collection-stamps.test.mjs`：四类 ID 独立、素材路径、规划草稿、规则接口、schema。
- `tests/passport-rewards.test.mjs`：地方料理开关开启/关闭、历史补发暂停、已有印章与位置保留、探索统计保留。
- `tests/multi-device-passport.test.mjs`：在开启模式下保持双设备并发覆盖。
- 旧测试已按新产品决策更新，不因旧断言撤销隐藏决定。

## 六、候选包

```text
源码提交:      529d897
构建号:        b17ccac0d57791264f29
ZIP:           food-passport-alpha01-rc6.4-529d897.zip
ZIP SHA-256:   FA61D8CF2B04FC0B543AE0484B114AC8A93394543E7D6E94664A2BBD7E4F67F7
部署 ID:       50e8e19a-9b21-4966-b3d1-c4b86d4791ad
固定地址:      https://50e8e19a.food-passport-dyk.pages.dev/
文件数:        118
_worker.js:    1F643AE178D745154C0D7C50CDE0007A1AFBDDF416DB7D74F48ACAD5BB1B922B
```

`node scripts/deploy-cloudflare.mjs verify rc6.4` 与正式部署均已通过。RC6.3 `69051053` 保留为回滚基线。

## 七、下一步

远程授权、获取方式和操作入口已集中到 [NEXT-REMOTE-ACTIONS.md](./NEXT-REMOTE-ACTIONS.md)。RC6.4 已部署；远程迁移和 Auth 配置仍需分别批准。  
本机后续的昵称/邮箱加固、法律文案和备份手册尚未进入生产包，见 [SECURITY-REVIEW-RC6.4.md](./SECURITY-REVIEW-RC6.4.md) 与 [SUPABASE-BACKUP-RESTORE.md](./SUPABASE-BACKUP-RESTORE.md)。
