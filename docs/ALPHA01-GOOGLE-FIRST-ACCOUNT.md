# Alpha Google 优先登录与账户入口调整

状态：**RC6.19.2 已部署**。生产 `054e18a4`；`ACCOUNT_EMAIL_UI_ENABLED=false`，普通邮箱入口已隐藏，恢复入口保留。

> 账户现状（2026-12-12 核查）：163 账户已在 2026-12-11T17:05:01Z 被生产删除流程删除，UID 4865484397 已 retired；当前仅剩 Gmail 账户。该删除发生在本次部署之前，本次部署未删除账户。

## 1. 调整内容

- Google OAuth 作为 Alpha 阶段优先登录方式。
- 新增 `ACCOUNT_EMAIL_UI_ENABLED`：
  - 未设置或 `true`：保持现有邮箱/密码/验证码入口（当前默认）。
  - `false`：普通界面只显示 Google 登录 + “已有邮箱账户？使用邮箱恢复”入口；隐藏邮箱登录、验证码与注册入口。
- 保留全部邮箱认证代码、账户、UID、密码与历史数据。
- 删除账户危险区下方多余的“返回个人主页”按钮；删除页的“返回”保留。
- 暂缓 Brevo、LINE、短信、Passkey 等新增认证。

## 2. 恢复与绑定

- 邮箱账户仍可通过恢复入口使用密码或验证码登录。
- 恢复入口不是普通注册入口；`emailUiEnabled=false` 时隐藏“立即注册”。
- 已登录用户仍可在设置中设置/修改密码；Google 用户可设置密码作为备用。
- 现有 163/Gmail 账户不会被删除或重建。

## 3. Google 登录现状

- Supabase `/auth/v1/settings`：`google: true`。
- 生产 `POST /api/account/oauth-start`：200，返回 Supabase authorize URL。
- authorize：302 → `accounts.google.com`。
- 真实 Google 登录仍需负责人用实际 Google 账户验收；本轮未以模拟替代。
- Google 新用户仍经过：
  - `ACCOUNT_PILOT_EMAILS` 检查；
  - `fp_account_allow_invited_user` 邀请 Hook；
  - `fp_account_require_invited_token` 令牌 Hook；
  - `fp_account_read` 分配 UID；
  - 默认昵称来自 Google `full_name/name`。

## 4. 测试

| 层次 | 结果 |
|---|---|
| Node | 205 通过 |
| workerd | 6 通过 |
| 构建冒烟 | 2 通过 |
| 浏览器（Edge + WebKit iPhone） | 4 场景通过 |

浏览器验证：

- `emailUiEnabled=false`：仅 Google 按钮 + 恢复入口；无邮箱/注册表单。
- 点击恢复：显示密码登录；无“立即注册”。
- `emailUiEnabled=true`：原邮箱界面与注册入口保留。
- 已登录 active：无 `back-home` 按钮，删除入口仍存在。

## 5. Codex 地区印章兼容性

Codex 新增 35 个地区纪念印章：

- 奖项新增 `continentId`，该字段已在 `app/account/sync.mjs` 的 `fields.awards` 允许列表中。
- 奖项 ID/type/subjectId/title/status/placement/sourceVisitId 等仍在允许列表。
- 未发现账户快照需要新增字段；`app/geography/regions.mjs` 与美术资源不属于账户数据。
- 已新增 Node 回归：`geo-region:andes` 奖项经 `accountSnapshot` 保留 `continentId`。
- 后续合并 Codex 分支后，建议补一条“地区印章首次同步/跨设备”真实同步回归；本轮未修改 Codex 文件。

## 6. 候选

| 项目 | 值 |
|---|---|
| 分支 | `feature/google-first-account` |
| 代码提交 | `cbb4963` |
| 版本提交 | `9752a89` |
| 最新提交 | `77ea118` |
| CI | `77ea118` 的 `test` 成功 |
| Build | `24956c8c81595755e894` |
| Manifest | `2026-12-12-alpha-0.1-rc6.19.2` |
| ZIP | `food-passport-alpha01-rc6.19.2-9752a89.zip` |
| ZIP SHA-256 | `2E9ABEDC19AE43D073BE34B41D1966A2B048F8B85B1E1C0C64161BCCD2232551` |
| `_worker.js` SHA-256 | `547D1FF5A09F73925172CC79C57DCFDE61F53D933949861D50181F2CF7EE1015` |
| 部署 | `054e18a4-dcba-4052-adab-0cca11c6ac92` |

## 7. 启用步骤（Google 验收通过后）

1. 确认 Google 真实登录、回调、UID、昵称、跨设备同步通过。
2. 在 Pages Production 设置 `ACCOUNT_EMAIL_UI_ENABLED=false`。
3. 重新部署同一 RC6.19.2 构建（环境变量变更需新部署）。
4. 验证：
   - 普通界面只显示 Google + 邮箱恢复；
   - 恢复入口可登录现有 163/Gmail；
   - Google 新用户仍受邀；
   - 管理路径、no-store/noindex 不变。
5. 保留 `ACCOUNT_EMAIL_UI_ENABLED` 可随时改回 `true`。

## 8. 未解决

- Google 真实账户验收。
- Google 与现有邮箱账户的显式“绑定”UI 未实现；目前通过同一邮箱/密码设置实现兼容。
- 隐藏邮箱 UI 后的恢复入口可发现性需真实用户测试。
- RC6.19.2 未部署。
- 共享邮件预算、邀请管理仍归 RC6.21。
