# Alpha 0.1 RC6.11 本地候选报告

日期：2026-12-09（日本时间）  
状态：**已部署 RC6.11**（构建 `664592b0d8513797c281`，部署
`1dce3207-9c79-4e62-83cc-a5073f6dcd33`）。RC6.10 `360791b1` 保留为回滚基线。

## 1. 云端/本地数据选择

- 合并页改为三个动作：使用云端、使用本地、合并双方。
- 每次动作前把 cloud 记录与 local guest state 写入本机
  `food-passport-merge-backup:*` 备份；备份失败则中止。
- 使用云端/本地均显示覆盖确认；使用本地以当前 revision 做一次条件写入，
  云端已变化时停止并重新选择，不重试覆盖。
- 合并继续使用去重逻辑；无法自动处理的访问/收藏/印章冲突进入
  `merge-conflict` 页面，必须选择云端或本地。`mergeInFlight` 与
  `accountGuestMerged` 防止重复合并。

## 2. 公开 ID 保存

根因有两个：按钮使用了不存在的 `t.save`（空标签导致可点击区域消失），
以及昵称/公开 ID 两个表单共用同一 `id`，标签指向错误。已增加
`publicIdSave` 三语文案、唯一表单 ID，保存后更新 `profile.publicId` 并立即刷新
个人主页；刷新/重新登录从 session 重新读取。

## 3. 打卡删除与奖励联动

- 新增 `removeVisit`：删除访问、写入 `visitTombstones`，只撤销由该访问产生且
  已无其他有效访问支持的 country/cuisine-region 印章；初始、特殊纪念和测试章保留。
- 同时移除对应 placement；不再被任何记录需要的大洲护照收回，active volume
  自动切换；后续有效访问可重新解锁。
- 历史页提供删除按钮，确认框显示将收回的印章/护照数量及名称。
- `sync.mjs` 已合并 `visitTombstones` 并过滤已删除访问，跨设备不会复活。
- 新增迁移 `20261211000000_visit_revocation.sql`：placement 只能在对应 award
  同时消失时删除；任意修改/重印校验仍由数据库执行。**该迁移尚未应用到生产**。

## 4. 测试

```text
node --test                  186 通过 / 0 失败
tests/account.test.mjs       63 通过 / 0 失败
tests/visit-removal.test.mjs 2 通过 / 0 失败
tests/security-rpc-write-gate.test.mjs 3 通过 / 0 失败
workerd 运行时                 4 通过 / 0 失败
构建产物 workerd 冒烟          2 通过 / 0 失败
build: 664592b0d8513797c281
```

Edge 实测：公开 ID 按钮文字/保存/刷新后保持；云端/本地/合并按钮与覆盖确认；
390×844 触摸视口无横向溢出。真实 iPhone 尚未执行。

## 5. 数据库与部署

- 已完整备份：`C:\Users\Administrator\.food-passport\backups\rc6.11-final-20261210-150858\database.dump`
  （SHA-256 `9926E603A0F02C133525F485358AF08D36A913C91FFBE6FDF63FE434341F3813`）。
- 已应用 `20261211000000_visit_revocation.sql`；迁移前后 profile 指纹一致，
  UID、昵称、护照、收藏和 public ID 未变；现有 RC6.10 用户 `can_write=true`。
- 已部署构建 `664592b0d8513797c281` / 部署 `1dce3207-9c79-4e62-83cc-a5073f6dcd33`；
  匿名首页/status/privacy/terms 200+noindex，管理路径与 `_worker.js` 401。
- 保留公开访问、邀请名单、三个 Auth Hook、管理路径 Basic Auth、noindex、
  邮件限流；密码与 Turnstile 仍关闭；RC6.10 回滚基线保留。
