# Alpha 0.1 构建包与回滚记录

日期：2026-12-09（日本时间）  
状态：**RC6.5 已通过 Wrangler CLI 部署为当前生产 `cb80fb6c`；RC6.4 `50e8e19a`、RC6.3 `69051053` 保留为回滚基线；RC6.2 `b48c88e5` 保留为回滚基线；RC6.1 `90c1ad75`、RC5 `e2008bce`、RC3 `3741a025` 与 RC2 `9a4d8126` 保留为回滚基线；RC4 未单独部署**。部署流程见 [Cloudflare 部署](./CLOUDFLARE-DEPLOYMENT.md)。

## 构建包

| 版本 | 源码提交 | ZIP | SHA-256 | 状态 |
|---|---|---|---|---|
| RC1 | `2990316` | `food-passport-alpha01-rc1-2990316.zip` | `E15A0384F57AA9F1FC463133AD5A2AAC98ABE1757748000EE67DAD5530FA7E73` | 已部署过；保留用于回滚 |
| RC2 | `9d9bf9a` | `food-passport-alpha01-rc2-otpfix.zip` | `FDD6A0B2E89BF87889AC0FE94BECDEC24FE0569F28322C39E6042D54053B0E13` | 已手动部署；当前生产 `9a4d8126`；真实发码、登录、同步与双账户隔离已通过，日语与删除待验收 |
| RC3 | `62cbe14` | `food-passport-alpha01-rc3-62cbe14.zip` | `5B69340713F589894EA6403235E0BF9D41A68C8E2B6AD356D70164759326709E` | 已部署为当前生产 `3741a025-c3b8-43e0-a4df-860d4ca79ee8`；账户语言刷新与暂缓合并修复 |
| RC4 | `9f83961` | `food-passport-alpha01-rc4-9f83961.zip` | `888F75480C9C72BA984A4B9B7C97BF16AC6964991EC8D4D6495124CD8614A482` | UI 候选，不单独部署 |
| RC5 | `4ccc767` | `food-passport-alpha01-rc5-4ccc767.zip` | `001FCE781FC180B0EFF06D5338B7D36290E3524910FFA2E07878518C7F688F42` | 已部署为当前生产 `e2008bce-3192-4d52-9d6d-418a7028b741`；全站综合更新 |
| RC6 | `dac453c` | `food-passport-alpha01-rc6-dac453c.zip` | `083D8741378AF98685BE409A76AFA38489C757F6EED103E943CBB6082FC65296` | 已部署为受限生产 `b48c88e5-cfa4-4f15-843d-acd6f58f9f50`；正式域名更新修复、我的主页/设置、密码/注册、UID、Turnstile、法律草案 |
| RC6.1 | `7047298` | `food-passport-alpha01-rc6.1-7047298.zip` | `565F61C454FF60149CC99A5ADFD8877DBF77FC83BC41BA7AE7FA1EEDEF20CD31` | 已部署为当前生产 `90c1ad75-b2cf-40d7-a8e2-6048ad1852d6`；安全修订 |
| RC6.2 | `b43eaa3` | `food-passport-alpha01-rc6.2-b43eaa3.zip` | `0F61EDE33FE9ABBC2F4A1A8625909CBD384E74DAC8D7DA8662F7E5B01597EA4A` | 已部署为受限生产 `b48c88e5-cfa4-4f15-843d-acd6f58f9f50`；护照解锁/补发、手动盖章、账户设置精简 |
| RC6.3 | `40f5a7e` | `food-passport-alpha01-rc6.3-40f5a7e.zip` | `D8B119B27D1384003CC6F00784BE71DE51BE7F1D64CF1DDB45658E79F09E1465` | 已部署为当前生产 `69051053-a870-4fb6-8e81-ea8ebfc9a15d`；首次解锁直达护照、底部盖章、双设备并发测试 |
| RC6.4 | `529d897` | `food-passport-alpha01-rc6.4-529d897.zip` | `FA61D8CF2B04FC0B543AE0484B114AC8A93394543E7D6E94664A2BBD7E4F67F7` | 已部署为回滚基线 `50e8e19a-9b21-4966-b3d1-c4b86d4791ad`；四类印章分离、地方料理章暂停、纪念章独立接口 |
| RC6.5 | `8d06f51` | `food-passport-alpha01-rc6.5-8d06f51.zip` | `CD208670C8E1C971F635782B8BEAE2FC295F2A578BCE26EFAE4B969E9F296A12` | 已部署为当前生产 `cb80fb6c-8aaf-418b-89e8-6de254153729`；P0 删除后重新注册热修 |

七个 ZIP 当前保存在源码工作目录的上一级：

```text
C:\Users\Administrator\Documents\ChatGPT\美食护照\
```

ZIP 体积较大，未提交到 Git；以文件本身和上述 SHA-256 作为回滚依据。不要删除或覆盖任一包。

## Cloudflare 部署

| 部署 | Deployment ID | 说明 |
|---|---|---|
| RC1 初始受限候选 | `61662bb2-b372-4629-bd90-69f245576ab3` | 原始受限候选；账户开关关闭 |
| RC1 开启账户后的生产 | `5d86a0f7-d376-4f44-8bd8-5afcf16af8f7` | 出现验证码 503；已被 RC2 取代 |
| RC2 旧生产 | `232a6dcd-fc15-4abc-8b76-456a79c97a73` | 2026-12-09 10:50（日本时间）；10:52 真实发码返回 503，Resend 返回 403 |
| RC2 回滚基线 | `9a4d8126-a1ea-404b-bfd0-de75f07f3900` | 2026-12-09 11:27（日本时间）；真实发码、登录、同步与双账户隔离通过；保留用于回滚 |
| RC3 当前生产 | `3741a025-c3b8-43e0-a4df-860d4ca79ee8` | 2026-12-09 13:15（日本时间）；Wrangler CLI 部署；源码 `62cbe14`；匿名 401/noindex 通过 |
| RC4 候选 | 未部署 | 源码 `9f83961`；UI 重构候选；不单独部署 |
| RC5 当前生产 | `e2008bce-3192-4d52-9d6d-418a7028b741` | 2026-12-09（日本时间）；Wrangler CLI 部署；源码 `4ccc767`；匿名 401/noindex 通过；固定地址 `https://e2008bce.food-passport-dyk.pages.dev/` |
| RC6 候选 | 未部署 | 源码 `dac453c`；构建 `a975f3b1`；固定地址待部署后生成 |
| RC6.1 回滚基线 | `90c1ad75-b2cf-40d7-a8e2-6048ad1852d6` | 2026-12-09（日本时间）；源码 `7047298`；构建 `49e790d3`；固定地址 `https://90c1ad75.food-passport-dyk.pages.dev/`；匿名 401/noindex 通过 |
| RC6.2 回滚基线 | `b48c88e5-cfa4-4f15-843d-acd6f58f9f50` | 2026-12-09（日本时间）；源码 `b43eaa3`；构建 `89c984a4`；固定地址 `https://b48c88e5.food-passport-dyk.pages.dev/`；匿名 401/noindex 通过 |
| RC6.3 当前生产 | `69051053-a870-4fb6-8e81-ea8ebfc9a15d` | 2026-12-09（日本时间）；源码 `40f5a7e`；构建 `536c2c72f46b128e9df9`；固定地址 `https://69051053.food-passport-dyk.pages.dev/`；匿名 401/noindex 通过 |
| RC6.4 回滚基线 | `50e8e19a-9b21-4966-b3d1-c4b86d4791ad` | 2026-12-09（日本时间）；源码 `529d897`；构建 `b17ccac0d57791264f29`；固定地址 `https://50e8e19a.food-passport-dyk.pages.dev/`；匿名 401/noindex 通过 |
| RC6.5 当前生产 | `cb80fb6c-8aaf-418b-89e8-6de254153729` | 2026-12-09（日本时间）；源码 `8d06f51`；构建 `f8badb6dc25109dc64e4`；固定地址 `https://cb80fb6c.food-passport-dyk.pages.dev/`；匿名 401/noindex 通过 |

## 回滚顺序

1. 保持 `RESTRICTED_SITE_PASSWORD` 与网站访问保护不变。
2. 如 RC3 异常，先将 `ACCOUNT_ENABLED=false`，再回滚到 RC2 `9a4d8126-a1ea-404b-bfd0-de75f07f3900` 或使用 `rollback rc2 --yes` 重新部署 RC2。
3. 需要回到原始受限候选时，使用 RC1 ZIP 或部署 `61662bb2-b372-4629-bd90-69f245576ab3`。
4. **不要单独关闭 Send Email Hook。** 关闭前必须先关闭账户接口并确认匿名访问仍为 401。
5. 不执行逆向数据库迁移，不修改官方收件 DNS，不解除访问保护。
6. 回滚后重新核对匿名 401、Basic Auth 后 `/api/account/status`、以及 `ACCOUNT_ENABLED` 状态。

## 发布验收测试门槛

从 RC2 起，发布验收必须同时记录：

- Node.js 回归：`node --test`
- Cloudflare Workers 真实运行时：`pnpm run test:workers`（workerd）
- 实际构建产物冒烟：在 workerd 中加载 `dist/_worker.js`，核对匿名 401、Basic Auth 后状态接口和关键账户路径
- 构建源提交、ZIP SHA-256、Cloudflare Deployment ID

仅通过 Node.js 模拟测试不能作为上线依据。

## 2026-12-09 重新部署检查

- 上传前重新计算原 RC2 ZIP SHA-256：`FDD6A0B2E89BF87889AC0FE94BECDEC24FE0569F28322C39E6042D54053B0E13`，与记录一致；未重新构建或修改源码。
- Resend 原 `foodpassport.net` 团队的域名为 Verified。负责人创建了仅有 Sending access、限定该域名的新 Key，并通过后台配置 Production `RESEND_API_KEY`；密钥明文未进入聊天或日志记录。部署后的真实发信仍待验证。
- 当前 Production 部署显示 success，环境变量数量为 10。匿名访问主域名根路径、Pages 别名及当前固定部署的账户状态接口均返回 401，带 Basic challenge、`Cache-Control: no-store` 及 `X-Robots-Tag: noindex, nofollow, noarchive`。
- 当前部署的首个受邀账户真实发码、到信、登录及跨设备同步已通过，第二账户隔离已通过；Resend `/emails` 为 200，邮件状态 delivered。三语、删除及其余实机流程仍待验收；不要将本次部署记为完整功能通过。

## 2026-12-10 RC6.14 目录入库部署

- 当前生产：`7f20331c-803d-48b3-a8dc-57f2b3301d5f`，源码 `66179a6`，
  构建 `9178753bf7c72d97bcca`，正式域名 `https://foodpassport.net/`，
  固定地址 `https://7f20331c.food-passport-dyk.pages.dev/`。
- ZIP：`food-passport-alpha01-rc6.14-66179a6.zip`，SHA-256
  `5C9037C6A524644A1E737DEDCFE0157406F9700C75A4713EFA561A0FBD3C859D`，
  120 个文件；`_worker.js` SHA-256
  `B33F59B59458F6D9CD2978995350054D12D8B34FD2ABDE8ABBBDF377C25E1884`。
- 回滚基线保留：RC6.12 `8eaa71a0-51a6-4fe5-9e4a-f1a6fbd3bea0`（实际已部署）；
  RC6.13 为未部署候选 `7fb0cdd` / 构建 `79dccbcd00ba5a895cc6`。
- 公开包 233 条：232 条可搜索、1 条纪念记录；新增 82 家门店、更新 2 条旧记录、
  保留 12 家暂缓品牌的私有审核资料。旧稳定 ID 和 56 个旧收藏键未变。
- 校验通过：正式域名与状态接口 200/noindex/no-store；`/api/diagnostic` 401 Basic；
  `passwordEnabled: false`、`captchaRequired: false`。未执行数据库迁移，
  未新建目录数据库；关联账户保持 10 位数字 UID。
- 后续任务：Champ de Soleil 于 2026-12-19 最后营业，之后复核并把现有记录改为
  `permanently_closed`（不改稳定 ID 与用户历史）。

## 2026-12-10 RC6.15 密码功能部署

- 当前生产：`b3bd932d-0e4a-41da-b632-00fd002d31ec`，源码 `445b503`，
  构建 `1d8965d467d92431bce7`；正式域名 https://foodpassport.net/。
- ZIP：`food-passport-alpha01-rc6.15-445b503.zip`，SHA-256
  `5734A28A3AE277E2C71DD8BBD04FA6B72CB2B7DCC95A8FB4E31482781AC3F5DF`，
  120 个文件；`_worker.js` SHA-256
  `48C80353E7FC38CCDE91D0D641AF1C5F72C2A0E59DECB03F88B50C012EF457AB`。
- 生产开启 `ACCOUNT_PASSWORD_ENABLED=true`，Turnstile 保持关闭；其他环境
  变量未改。RC6.14 `7f20331c-803d-48b3-a8dc-57f2b3301d5f` 保留回滚。
- 已运行 `scripts/backfill-password-gate.mjs --apply`：现有账户为 Google
  身份，回填 `food_passport_password_required=false`；邮箱账户首次登录
  通过 session/verify 写入 required=true，直接 RPC 写操作由
  `fp_account_can_write` 拒绝。
## 2026-12-11 RC6.16 iPhone 黑屏紧急修复

- 当前生产：`6e8f1c4f-701a-421f-bc0e-1ecef54f8d6b`，源码 `c2afdbb`，
  构建 `ee8106376a5efe768bec`；正式域名 https://foodpassport.net/。
- ZIP：`food-passport-alpha01-rc6.16-c2afdbb.zip`，SHA-256
  `7719B24F9E55F8CD439AEBD53147BBBA5C5B15FC8E0247C64564ED1593850016`，
  120 个文件；`_worker.js` SHA-256
  `81373BFE049BB549E63C9550700E3E3A96E6CB33EB4A70BC37DF50A525BA610D`。
- 修复 `passwordForm()` 未定义 `id` 导致的账户弹窗渲染中断，并增加
  渲染异常兜底。桌面 Edge 与 iPhone 13 WebKit 实机渲染通过，控制台 0 异常。
- 回滚基线保留：RC6.15 `b3bd932d-0e4a-41da-b632-00fd002d31ec`；
  RC6.14 `7f20331c-803d-48b3-a8dc-57f2b3301d5f`。
- 未执行数据库迁移，未修改餐厅目录、美术素材、账户数据或密码开关。
## 2026-12-11 RC6.17 账户登录与 8 位密码部署

- 当前生产：`c88b977a-3b75-4c5a-a9f1-6af2081df896`，源码 `b1f790e`，
  构建 `96fd261f0a37b3764de8`；正式域名 https://foodpassport.net/。
- ZIP：`food-passport-alpha01-rc6.17-b1f790e.zip`，SHA-256
  `E6C23DA53937511B7A4A628902718E7A30519073659C6B95E42A178F1DA0270B`，
  120 个文件；`_worker.js` SHA-256
  `9E084DE68DCE1DB8BEB8926BDC152706F966D09538F93711319CBAA9E0D58A00`。
- 首次设密改为一次邮箱验证授权（10 分钟、单次、原子消费）；新增登录注册界面
  与 8 位最小密码。密码登录限流和防暴力破解保持不变。
- Supabase Auth 目标策略：`password_min_length=8`、
  `password_required_characters=""`、`password_hibp_enabled=false`；
  优先在 Dashboard 手动设置。当前环境无 Management API 令牌，未执行脚本。
- 回滚基线：RC6.16 `6e8f1c4f-701a-421f-bc0e-1ecef54f8d6b`；
  RC6.15 `b3bd932d`；RC6.14 `7f20331c`。Turnstile 保持关闭。
## 2026-12-11 RC6.18 账户注册与数据合并修复部署

- 当前生产：`72df4112-308f-426a-8663-312ad75cded4`，源码 `8d6a3b4`，
  构建 `a405dff55945d4df3d18`；正式域名 https://foodpassport.net/。
- ZIP：`food-passport-alpha01-rc6.18-8d6a3b4.zip`，SHA-256
  `6B9725DCA6F72E91D08BFD9ABD50DA7022D232E79F62458CA295AA776F915031`，
  120 个文件；`_worker.js` SHA-256
  `12A9B1462EEB46835BD92CE148D34303FAE9ED340F998C93C44F31575C836049`。
- 修复注册恢复、密码实时校验、云端/本地/合并三模式、删除墓碑保护、特殊奖励
  优先、跨护照印章映射及已重印冲突只保留云端。
- 回滚基线：RC6.17 `c88b977a-3b75-4c5a-a9f1-6af2081df896`；
  RC6.16 `6e8f1c4f`；RC6.15 `b3bd932d`。Turnstile 保持关闭。
- 线上验证：游客 200、管理路径 401、no-store/noindex、账户状态
  passwordEnabled=true、目录 233 条；UID 10 位、profiles/auth.users 数量未变。
## 2026-12-12 RC6.19.1 首次写入墓碑修复部署

- 分支：`fix/rc6.19.1-registration`；Commit：`67d565e`。
- Build：`4b39cd71a999bf9e9ae8`；Manifest：`2026-12-12-alpha-0.1-rc6.19.1`。
- ZIP：`food-passport-alpha01-rc6.19.1-67d565e.zip`；SHA-256
  `D212ABEE91003D1B3DFC7F713683070C907BDDBC14A9ECB55DF02D046E17282A`；120 个文件。
- `_worker.js` SHA-256：
  `F69AED2AF2228421D45F456F0A3A230194EC6DD80E33C06C52E3AB11EE534A10`。
- 修复：首次云端写入允许 guest visit tombstones；同步失败保持登录并保留本地数据。
- 迁移：`20261212010000_first_write_tombstones.sql`；回滚：`docs/sql/rollback-rc6.19.1.sql`。
- 状态：**已部署** `bdd985f7-c9d3-461c-9e49-b855242847c9`；固定地址
  `https://bdd985f7.food-passport-dyk.pages.dev/`。
- 回滚基线：RC6.19 `8a76575b`、RC6.18 `72df4112`、RC6.17 `c88b977a`、RC6.16 `6e8f1c4f`。
- **回滚注意**：163 账户已同步 7 个历史墓碑；不要恢复旧版 `fp_account_write`，否则后续写入会再次失败。应用可回滚，数据库函数保留新版。
- 163 账户：密码、昵称 `hiyan`、UID `4865484397` 保留，不删除不重建。
## 2026-12-12 RC6.19.2 Google 优先登录候选（未部署）

- 分支：`feature/google-first-account`；Commit：`9752a89`（实现 `cbb4963`）。
- Build：`24956c8c81595755e894`；Manifest：`2026-12-12-alpha-0.1-rc6.19.2`。
- ZIP：`food-passport-alpha01-rc6.19.2-9752a89.zip`；SHA-256
  `2E9ABEDC19AE43D073BE34B41D1966A2B048F8B85B1E1C0C64161BCCD2232551`；120 个文件。
- `_worker.js` SHA-256：
  `547D1FF5A09F73925172CC79C57DCFDE61F53D933949861D50181F2CF7EE1015`。
- 内容：Google 优先 UI、邮箱恢复入口、删除“返回个人主页”按钮；
  `ACCOUNT_EMAIL_UI_ENABLED=false` 时隐藏邮箱/注册入口。
- 状态：**已部署** `054e18a4-dcba-4052-adab-0cca11c6ac92`；`ACCOUNT_EMAIL_UI_ENABLED=false`，邮箱入口已隐藏，恢复入口保留。
- 前序部署：`1def6a9e`（flag true）、`ebecae37`（flag true）保留。
- 注意：163 账户已于 2026-12-11T17:05:01Z 被删除，UID retired；本次部署未删除账户。
- 启用隐藏需 Google 真实验收通过后设置 Pages 环境变量并重新部署。
