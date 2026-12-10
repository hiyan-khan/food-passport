# Alpha 0.1 RC6.10 开放访问候选报告

日期：2026-12-09（日本时间）  
状态：**已部署 RC6.10**（构建 `55d85c68ea212dad7688`，部署
`360791b1-5e21-4583-95dc-cc1e1a479cfa`）。RC6.8 `17762e9f` 保留为回滚基线。

## 1. 开放策略

- 取消正式网站面向普通访客的全站 Basic Auth；首页、公开静态资源、目录、
  `/version.json`、`/offline-worker.js` 和 `/api/account/*` 可匿名访问。
- 账户 API 仍使用各动作自己的会话、Origin、一次性挑战、邀请名单、Turnstile
  开关、限流和 Supabase Auth Hook。
- `/_worker.js`、`/api/admin`、`/api/internal`、`/api/diagnostic`、`/api/debug`、
  `/admin`、`/private`、`/backups`、`/staging` 继续要求管理 Basic Auth；
  未配置密码时 fail closed 503。
- 游客本地数据、同步、护照、收藏、印章均保留；没有新增公开数据接口。
- 所有响应继续 `X-Robots-Tag: noindex, nofollow, noarchive`，`robots.txt`
  继续 `Disallow: /`；暂不解除 noindex。

## 2. 安全核查

见 [开放访问安全评估](./ALPHA01-RC6.10-OPEN-SECURITY.md)：

- `dist/` 未发现 `server/`、`supabase/`、`docs/`、`release/`、`tests/`、`.env`
  或服务端密钥；`_worker.js` 受管理路径保护。
- 非受邀邮箱仍不进入 `generate_link`/Resend；邮件冷却、IP/邮箱/全局预算保留。
- 账户写操作仍需会话；OAuth 仍需 PKCE/state 一次性消费；管理路由不在账户动作白名单。
- 公开首页、状态接口的 200/noindex 与管理路径 401/503 已加入测试。

## 3. 数据库检查与迁移

- 迁移前完整备份：`C:\Users\Administrator\.food-passport\backups\open-rc6.10-20261210-141454\database.dump`
  （SHA-256 `F89EDA4E729C216F8F4B2441D807D6130954B6B9DF8DDF3CA98E8AD1AAE4FC8D`）。
- 已应用 `20261210000000_public_id.sql` 与 `20261210001000_rpc_write_gate.sql`。
- 迁移前后 profile 指纹一致（UID、昵称、snapshot 均未变）；auth users `1`、
  invited `2`、profiles `1` 不变；现有用户已获得合法 public ID。
- 直接 RPC 现由 `fp_account_can_write()` 拦截 `pending`、`password_set` 和
  `password_required` 标记；读取仍允许以完成注册恢复。三个 Hook 函数及
  `supabase_auth_admin` 权限复核通过。
- 真实数据库事务回滚测试 `scripts/live-db-integration.mjs` 覆盖 pending 新账户、
  首次设密完成、Google 免密、昵称写入及旧客户端四个 RPC 签名兼容；全部通过，
  未留下测试用户或数据。

## 4. 回归

```text
node --test                  183 通过 / 0 失败
tests/account.test.mjs       63 通过 / 0 失败
tests/security-public-id.test.mjs 3 通过 / 0 失败
tests/security-rpc-write-gate.test.mjs 2 通过 / 0 失败
workerd 运行时                 4 通过 / 0 失败
构建产物 workerd 冒烟          2 通过 / 0 失败
真实数据库集成（事务回滚）     4 用户场景通过
数据校验：156 稳定 ID；248 国家/地区；39 料理节点
build: 55d85c68ea212dad7688
```

## 5. 部署验证

- 源码 `60b7dc9`；ZIP SHA-256 `963D866ED39DEAE9D5EB6411E1C7AE938597A9E4AE8E13DA2E45856F24BBCAF2`；
  `_worker.js` SHA-256 `18336E7A1EDC024ABC1260CC8E81D0A4C9349AE6F62B0D4294104466E90526C9`，
  已确认包含 `syncPasswordGate` 最新修复。
- 正式域名与固定地址 `/`、`/api/account/status` 均 200、`noindex`、`no-store`；
  status 返回 `available=true`、`googleEnabled=true`、`passwordEnabled=false`、
  `captchaRequired=false`。
- `/privacy`、`/terms` 200、`noindex`；未登录 `state` 401、`session` 200。
- `/_worker.js`、`/api/admin/*`、`/api/internal/*`、`/private/*` 均为 401 +
  Basic challenge。

## 6. 部署前人工确认

- `20261210000000_public_id.sql` 与 `20261210001000_rpc_write_gate.sql` 已应用；
- 保留 `RESTRICTED_SITE_PASSWORD` 仅用于管理/诊断路径；
- 保留三个 Auth Hook、邀请名单、Turnstile 开关和 RC6.8 回滚部署；
- 部署后真实检查匿名游客访问、邮件限流、管理路径 401 和账户/Google 登录。
- 已由现有三语草案生成公开 `/privacy`、`/terms`（`/privacy.html` 与
  `/terms.html` 会 308 到无扩展名地址）；正式运营主体、联系方式、保留期限
  和生效日期仍待负责人确认，草案提示暂不删除。
