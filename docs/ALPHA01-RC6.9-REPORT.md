# Alpha 0.1 RC6.9 账户体验与公开 ID 候选报告

日期：2026-12-09（日本时间）  
状态：**本地候选，已构建与测试，未部署**。线上仍为 RC6.8 构建
`5546fe3b511dfebe4398`。

## 1. OAuth 回调体验

- 成功回调改为 `/?account=oauth`，前端检测到该参数后自动打开账户弹窗并执行
  `resume()`；不再要求用户二次点击登录。地址栏参数在读取后移除。
- 会话恢复先读取该账户本地 store：
  - 有游客护照、打卡、收藏、印章或偏好数据 → 直接显示合并选择；
  - 无有效游客数据 → 直接进入已登录状态并同步，不显示无意义合并页。
- `accountGuestMerged` 仍阻止已合并用户重复合并；`resumeAttempted` 和同步锁保留。

## 2. 公开用户 ID

- 新增迁移 `20261210000000_public_id.sql`：`fp_account.profiles.public_id`，
  3–24 位小写字母/数字/下划线、以字母开头、唯一、保留名拦截。
- 已有账户由永久 UID 回填；新账户由触发器生成临时唯一值，Google 新用户首次
  回调时改为基于 Google name 的候选（冲突自动加随机后缀）。
- 新增 `fp_account_public_id(text)` RPC，仅 `authenticated` 可执行；服务端再次做
  UID/邮箱/格式/保留名校验，重复由唯一约束返回 `public_id_taken`。
- `session` 同时返回不可修改的 `uid` 和可编辑的 `publicId`；账户中心可修改并即时
  刷新，永久 FP UID、昵称、护照、收藏、快照和 UID 注册表保持不变。

## 3. 公开页面核查

见 [Google OAuth 品牌验证公开页面核查](./ALPHA01-RC6.9-LEGAL-AUDIT.md)：
`https://foodpassport.net/`、`/privacy`、`/terms` 当前均为 Basic Auth 401；
站内 About 仍是草案，没有独立公开隐私/条款 URL。GitHub 仓库公开可访问。
未解除 Basic Auth，未新增公开路由。

## 4. 回归

```text
tests/account.test.mjs        63 通过 / 0 失败
tests/security-public-id.test.mjs 3 通过 / 0 失败
node --test                  181 通过 / 0 失败
workerd 运行时                 4 通过 / 0 失败
构建产物 workerd 冒烟          3 通过 / 0 失败
数据校验：156 稳定 ID；248 国家/地区；39 料理节点
build: 5037da52ca1fadb8f6e0
```

新增覆盖：OAuth 成功跳转自动恢复参数、空游客数据不弹合并、有数据弹合并、
公开 ID 生成/修改/唯一/保留名/权限、迁移回填不改变 UID 与快照。

## 5. 部署前需人工完成

- 应用 `20261210000000_public_id.sql`（先备份），否则 RC6.9 的公开 ID 功能不可用；
  应用前保持 RC6.8 回滚基线。
- Google OAuth 品牌验证仍需补齐公开首页/隐私/条款，另行批准。
