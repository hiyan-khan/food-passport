# Alpha 0.1 RC6.18 · 真实账户测试问题修复候选

日期：2026-12-11（日本时间）
状态：**已部署**为 `72df4112-308f-426a-8663-312ad75cded4`。RC6.17 `c88b977a` 保留为回滚基线。
构建：`a405dff55945d4df3d18`；manifest
`2026-12-11-alpha-0.1-rc6.18`；`_worker.js` SHA-256
`12A9B1462EEB46835BD92CE148D34303FAE9ED340F998C93C44F31575C836049`。

## 1. 注册流程根因

真实注册中密码已写入 Auth，但注册完成判断仍按 `pending` 处理：
`password-set` 先写密码，再写 `food_passport_password_set/required` 与
`food_passport_registration`。客户端回查会话后 `hasPassword=true`，直接进入
昵称提交；若 registration 仍是 `pending`，服务端昵称分支只接受
`password_set`，随后数据库 `fp_account_can_write` 拒绝 pending，页面显示
“账户服务不可用/未能确认”，重新登录后才补昵称。根因是**密码状态与注册状态
两段 metadata 更新之间缺少一致的完成/恢复路径**，不是密码未保存。

修复：

- 服务端昵称分支在 `hasPassword=true` 且 registration 不是 `complete` 时，
  先写 `food_passport_registration=complete` 再调用昵称 RPC。
- 客户端使用 `confirmedSession()` 最多重试 3 次（150ms 间隔），确认
  `hasPassword=true` 且 `passwordRequired=false` 后才继续；失败明确提示。
- `register-complete` 在已有密码时只要求昵称；中断后重新登录不会重复设置
  密码、重复创建账户或重复发码。
- 保留原有回查、密码策略与数据库门禁。

## 2. 密码实时校验与 8 位规则

- 服务端 `validPassword` 与前端统一为 8–256 字符，不要求大小写/数字/符号组合。
- 注册、首次设密、修改密码、找回密码统一显示实时红色/绿色状态；长度不足、
  两次不一致、缺少原密码或验证码未满 6 位时禁用提交按钮；提交期间按钮禁用。
- 请求失败保留邮箱、昵称等非密码输入；密码字段不写入 localStorage、日志或
  错误上报。
- Supabase Auth 目标仍为 `password_min_length=8`、
  `password_required_characters=""`、`password_hibp_enabled=false`；Dashboard
  需同步确认。现有密码不受影响。

## 3. 云端/本地冲突

有效数据只包括打卡、收藏、备注、印章、实际护照收藏和墓碑；空白护照、默认设置、
UID、昵称、初始化字段及待定 journey 奖励不计。登录后按五种情况处理：

1. 双方为空：直接登录。
2. 仅云端有数据：自动加载云端。
3. 仅本地有数据：先保存双方备份，再自动迁移到云端。
4. 双方相同：自动去重，不弹窗。
5. 双方均有差异：显示云端/本地/合并三个选项。

- 使用云端：以云端为准，保留游客备份。
- 使用本地：`replaceAccountWithGuest` 用本地打卡/收藏替换云端普通数据，生成
  visit/favorite 墓碑，撤销受影响的普通奖励；保留特殊奖励及其印章和无法安全
  撤销的旧普通奖励，满足 `fp_account_write` 的奖励/印章校验。
- 合并双方：稳定 ID 去重，保留双方有效记录；冲突逐项选择“保留云端/使用本地”。
  印章位置选择本地时，以同 id/volume/placedAt 的补发记录满足数据库校验。
- 本地覆盖保留云端 visit/favorite 墓碑，旧设备的同名记录不会复活；特殊奖励
  及其印章始终以云端为准，同 ID 游客奖励不会覆盖。
- 不同护照 ID 下的印章位置冲突按 continent/number/pageCount 映射到云端护照；
  用户选择本地时写入同 id/volume/placedAt 的补发记录，位置真正生效。
- 已重印印章的冲突锁定为保留云端，绝不因本地选择造成 `invalid stamp reconciliation`。
- 五类自动判定已抽为 `accountMergePlan` 并逐项测试。
- 所有操作先保存双方备份；写入使用 revision 并发控制；失败不修改本地档案。

## 4. 测试

```text
node --test              201 passed / 0 failed
workerd runtime          6 passed / 0 failed
built-artifact smoke     2 passed / 0 failed
Playwright               10 scenarios passed
data:validate            valid（238 条）
```

Playwright 1.56.1：桌面 Edge + iPhone 13 WebKit，覆盖登录、注册、找回密码、
首次设密、修改密码、首次设密成功/失败、云端/本地选择、冲突逐项选择；控制台
0 条 `pageerror`/`console.error`。PGlite 加载真实迁移验证了本地替换、普通合并
和逐项冲突合并的写入；数据库校验未取消。

真实 Auth 端到端测试需要官方 Admin service key 或可收件邀请邮箱，当前环境
不具备，未执行正常注册流程。GoTrue `/auth/v1/settings` 返回 200、错误密码
`/auth/v1/token` 返回 400，确认生产认证服务正常；此前的直接插入探针返回 500
`Database error querying schema`，属于绕过 GoTrue 正常建户路径，探针已清理，
现有账户数据未改动。

## 5. 线上验证

- `version.json` 返回构建 `a405dff55945d4df3d18`、manifest
  `2026-12-11-alpha-0.1-rc6.18`；`/api/account/status` 为
  `passwordEnabled=true`、`captchaRequired=false`、`googleEnabled=true`。
- 正式域名与固定地址 no-store/noindex；游客首页 200；管理诊断 401；公开目录
  233 条（232 可搜索、1 纪念）。账户 UID 仍为 10 位数字，profiles/auth.users
  数量未变。
- RC6.17 `c88b977a`、RC6.16 `6e8f1c4f` 均在 Cloudflare 历史中；Turnstile 关闭。
- 真实邮箱注册、首次设密、昵称与三种合并操作按批准由负责人在正式域名手动
  验收；本次未使用受限预览，未新增管理令牌，未直接操作认证表。

## 6. 边界

未部署；保留 RC6.17、RC6.16 回滚基线、邀请制、UID、账户数据和安全机制；
Turnstile 仍关闭；未修改餐厅目录或美术素材。
受限预览：Cloudflare Pages 的 preview 环境变量为空，没有账户服务密钥；为避免
新增管理令牌或改动生产配置，本次未部署受限预览，生产仍为 RC6.17。真实邮箱
注册还需要可收件的邀请邮箱，当前环境不具备，故未宣称真实验收通过。