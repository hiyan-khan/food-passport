# 统一账户 API 真实隔离联调配置教程（负责人逐步操作）

日期：2026-12-29（第三版：独立 Staging OAuth Client + Access 范围收紧 + 免费额度核对）
适用分支：`development/unified-account-api`（独立开发分支，不进入 RC6.26 发布）
原则：**先隔离测试后端，后真机联调；不修改生产配置、不写入生产用户数据；复用现有 Google Cloud 项目与统一账户架构，不建立第二套产品用户系统。**

> 本文所有后台操作由负责人手动完成；OpenCode 不执行 Google Cloud / Supabase / Cloudflare 配置变更，也不连接或修改生产用户数据。**不要一次性修改所有环境；按第 0～6 节一步一步执行并逐步验证，任何一步异常先停下按对应回滚处理。**
> 下文中 `<...>` 为需要替换的占位符；Client Secret、Service Role Key、Rate Secret、密码和 Token 不写入 Git、APK、聊天或截图。

---

## 0. 开始前：环境隔离现状与历史 Preview 风险

### 0.1 只读盘点结果（2026-12-29，未修改任何配置）

| Cloudflare 项目 | 环境 | 当前情况 | 结论 |
| --- | --- | --- | --- |
| `food-passport-preview` | Preview（RC6.26 / unified-account-api 等分支预览） | 只有 `FOOD_PASSPORT_BUILD_CLOUD_PREVIEW`、`FOOD_PASSPORT_DEV_PUBLISHABLE_KEY`，无 `ACCOUNT_*` / `SUPABASE_*`；账户 API 关闭；全站受 Cloudflare Access 保护（匿名 302） | **当前不能写任何数据库**，是安全的联调起点；按第 5 节仅在该项目 Preview 环境添加独立测试后端变量 |
| `food-passport` | Production（`culipassia.com` / `foodpassport.net`） | 生产部署与生产 Supabase `ntlovpzuiurbhfnxgbql.supabase.co` | **严禁改动、严禁用于联调** |
| `food-passport` | Preview（6 个历史 `alpha01-qa` 部署，见下） | 每个部署的 `env_vars` 快照都绑定了 **生产 Supabase URL + `SUPABASE_SERVICE_ROLE_KEY` secret + `ACCOUNT_ENABLED=true`**；目前全被 Cloudflare Access 302 拦截 | **仍持有生产数据库访问能力（仅靠 Access 挡在外面）**；不得用于联调，需负责人批准后按整改方案处理（本轮未改） |

**`food-passport` 生产项目下 6 个历史 Preview 部署（全部 branch `alpha01-qa`，当前 HTTP 匿名访问 `/api/account/status` 与 `/` 均为 302 到 `tight-poetry-e14f.cloudflareaccess.com`）：**

| # | 部署 ID | 创建时间 (UTC) | commit | 说明 | URL |
| --- | --- | --- | --- | --- | --- |
| 1 | `5f9f84ca-6951-44d8-96e0-fb9519905298` | 2026-12-24T19:04:53Z | `ba36090` | RC6.23 preview；别名 `alpha01-qa.food-passport-dyk.pages.dev` | `https://5f9f84ca.food-passport-dyk.pages.dev` |
| 2 | `a484c36c-2519-45ff-9411-55293afb6ef7` | 2026-12-21T13:10:21Z | `9dc33b4` | 无提交说明 | `https://a484c36c.food-passport-dyk.pages.dev` |
| 3 | `ea50d4c0-2d2c-40f8-995b-1ff4fa3ccfe6` | 2026-12-21T12:42:17Z | `4427809` | 无提交说明 | `https://ea50d4c0.food-passport-dyk.pages.dev` |
| 4 | `a1c82dfb-e86b-444d-a423-1e3970106f4e` | 2026-12-20T16:45:44Z | `8bd5d7b7c5` | RC6.22 protected candidate | `https://a1c82dfb.food-passport-dyk.pages.dev` |
| 5 | `341c8b7a-0e55-4f8d-9ae2-f929ad4bddf4` | 2026-12-20T11:18:07Z | `c63e004bd3` | RC6.21 protected admin preview | `https://341c8b7a.food-passport-dyk.pages.dev` |
| 6 | `cdf00c2b-15ef-49ea-9638-1aa09922d753` | 2026-12-20T11:08:54Z | `c63e004bd3` | RC6.21 protected preview（13 个 env vars，无 invite DB 开关但有 pilot secret） | `https://cdf00c2b.food-passport-dyk.pages.dev` |

- 每个部署对象自身保存其 `env_vars` 快照（Cloudflare API 可见）：包含 `SUPABASE_URL=https://ntlovpzuiurbhfnxgbql.supabase.co`、`SUPABASE_SERVICE_ROLE_KEY`（secret_text）、`ACCOUNT_ENABLED=true`（5 个还有 `ACCOUNT_GOOGLE_ENABLED=true`/`ACCOUNT_INVITE_DB_ENABLED=true`）。即使后续修改项目 Preview 环境变量，**已有部署仍保留自己部署时的环境变量绑定**；要真正移除能力，必须删除这些历史 Preview 部署（`food-passport` 的 Production 部署不受影响）。
- 对比：`food-passport-preview` 最新分支部署 `018af19d-2dc3-47c4-b190-9f9487b6299e` 的 `env_vars` 只有 2 个非账户变量（`FOOD_PASSPORT_BUILD_CLOUD_PREVIEW`、`FOOD_PASSPORT_DEV_PUBLISHABLE_KEY`），安全。
- 详细整改方案与影响对比见 [ACCOUNT-API-ISOLATION-REVIEW.md](ACCOUNT-API-ISOLATION-REVIEW.md)；**等待负责人批准后才执行，本轮不改**。

### 0.2 开始前必须补上的两处客户端/网络前提

1. **Android 当前硬编码生产 API 地址**：`app/build.gradle.kts` 的 `API_BASE_URL` 固定为 `https://culipassia.com`，`CulipassiaAccountApiClient` 默认也指向生产。联调前需由 Antigravity 增加**仅 Debug 生效**的 `culipassia.apiBaseUrl` Gradle 属性覆盖（详见 [ACCOUNT-API-ANDROID-ALIGNMENT.md](ACCOUNT-API-ANDROID-ALIGNMENT.md) 第 3 节），Debug 包指向预览域名，Release 保持 `https://culipassia.com`。
2. **预览站受 Cloudflare Access 保护**：OkHttp 无法完成浏览器 Access 登录。需由负责人在 Cloudflare Zero Trust 为**仅指定预览分支域名的 `/api/account/*`** 设置公共路径例外（见第 5.2 节），绝不对通配预览域名/其他预览/生产域名设置例外，也绝不在 APK 中嵌入 Access Service Token。

### 0.3 不要一次性修改所有环境

建议顺序（每步验证通过后再下一步）：
1. 负责人批准并执行历史 Preview 整改（先改配置与删除旧预览，顺序见整改方案；本轮未做）。
2. 新建测试 Supabase（Free）并完成迁移/Hooks（只影响新测试项目）。
3. 在现有 Google Cloud 项目创建 **Staging Web OAuth Client** 与 **Android Debug OAuth Client**（不修改生产 Web Client）。
4. 配置 `food-passport-preview` 的 Preview 环境变量并重部署验证 `status`。
5. 只对**选定分支域名**添加 Access `/api/account/*` 公共路径例外并做正/负向验证。
6. Antigravity 构建 Debug 包（预览 API 地址 + staging Web Client ID），最后真机联调。

---

## 1. 操作前填写参数表与免费额度确认

### 1.1 Supabase 免费额度与费用确认

- Supabase 官方 Free 套餐：**$0/月**，每个组织最多 **2 个 active 项目**（暂停项目数量不限，可随时暂停/恢复），含 500 MB 数据库/项目、50,000 MAU、5 GB egress、1 GB 文件存储、500,000 Edge Function 调用；Free 项目**连续 1 周无活动会被自动暂停**（联调前如已暂停，Dashboard 点 Restore project；暂停不收费）。**不使用**付费的 Pro（$25/月起）、Database Branching（按小时计费）、PITR、自定义域名等 Add-on。
- 当前仓库/凭据无法读取 Supabase 组织项目列表（没有 Management API Token）。已知生产 `ntlovpzuiurbhfnxgbql` 是 1 个 active 项目；请负责人登录 <https://supabase.com/dashboard> → 左上角组织切换 → **Projects** 列表确认该组织 active 项目数：
  - 若只有 1 个 active 项目：**可以在 Free 套餐内新建第 2 个测试项目，$0，不产生额外费用**；创建时确认 Plan 显示 **Free**，不要填写支付方式或点升级。
  - 若已有 2 个 active 项目：创建按钮会被限制或提示升级；**不要点升级**。先暂停/删除一个不用的测试项目（暂停不占 active 名额），或按 Supabase 规则使用另一个 Free 组织（若 Dashboard 允许）；不得为此升级到 Pro。
- 测试项目预计用量：账户表/快照/attempts 极小（< 10 MB），远低于 500 MB；若 7 天无活动被暂停，联调前 Restore 即可。
- 其他服务：Google Cloud 新建 OAuth 2.0 Client ID（Web/Android）不收费；Cloudflare Pages Preview 变量、Access 公共路径 override 不新增费用（沿用现有套餐）；Resend 复用现有账号/key，仅向负责人测试邮箱发送少量验证码（如已有免费额度内不新增费用；不做批量发信）。若不想测试邮件发送，首次真机联调可只做 Google 登录 + 读写/注销（不触发 Resend 的接口路径）。

### 1.2 参数表（记在负责人安全位置，不提交仓库）

| 参数 | 值（待填） | 来源 |
| --- | --- | --- |
| Google Cloud 项目 | 现有项目（与生产 Supabase Google Provider 相同，不新建项目） | Google Cloud Console |
| **Staging Web OAuth Client ID（`aud`）** | `<STAGING_WEB_CLIENT_ID>.apps.googleusercontent.com` | 第 2.3 节在现有项目内**新建** Web application Client（不改生产 Web Client） |
| **Staging Web OAuth Client Secret** | 仅负责人密码库 | 第 2.3 节新生成；只填测试 Supabase Google Provider |
| Android Debug OAuth Client ID（`azp`） | `<ANDROID_DEBUG_CLIENT_ID>` | 第 2.4 节新建 |
| Android Debug SHA-1 | `<DEBUG_SHA1>`（`AA:BB:...`） | 第 4.1 节 |
| Android Release / Play App Signing Client ID（未来） | `<ANDROID_RELEASE_CLIENT_ID>`（可多个） | 第 2.5 节，未来签名确定后创建 |
| 测试 Supabase 项目 ref / URL | `https://<TEST_REF>.supabase.co` | 第 3.1 节新建 Free 项目 |
| 测试 Supabase Publishable Key | `sb_publishable_...`（测试项目） | 测试项目 Project Settings → API |
| 测试 Supabase Secret/Service Role Key | 仅负责人密码库（测试项目） | 同上，绝不入 App/仓库 |
| 测试用 `ACCOUNT_RATE_SECRET` | 新生成 32+ 字符随机串（测试专用） | 下方 PowerShell 命令，不复用生产 |
| 预览分支域名（精确，非通配） | `https://development-unified-account.food-passport-preview.pages.dev` | Cloudflare Pages 分支别名 |
| 测试谷歌账号 / 邮箱 | 2 个负责人可控测试邮箱（1 受邀、1 未受邀） | 不要用真实用户做移除/删除 |
| Resend 测试收件 | 负责人可控测试邮箱 | 仅测试项目 |

生成测试专用 `ACCOUNT_RATE_SECRET`（PowerShell，仅本地显示，不提交）：

```powershell
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
[Convert]::ToHexString($bytes).ToLower()
```

---

## 2. Google Cloud Console 操作（生产 OAuth 客户端零改动）

**登录后台**：<https://console.cloud.google.com/>，选择**现有项目**（即生产 Supabase Google Provider 所在项目；不要新建 Google Cloud 项目，不要建立第二套用户体系）。本教程在现有项目内**新建 staging 专用 Web Client 与 Android Debug Client**，**不编辑生产 Web OAuth Client**，因此不会影响现有生产 Google OAuth 登录。

### 2.1 只读确认现有生产 Web Client（不改它）

1. 左侧菜单 → **APIs & Services** → **Credentials**（凭据）。
2. 在 **OAuth 2.0 Client IDs** 中确认现有生产中使用的 **Web application** 客户端（其 Authorized redirect URIs 含 `https://ntlovpzuiurbhfnxgbql.supabase.co/auth/v1/callback`）。
3. **只读确认，不点编辑、不添加 URI、不重置 Secret**。记录项目名称即可，后面使用的是新建 `<STAGING_WEB_CLIENT_ID>`。

### 2.2 确认 OAuth 同意屏幕 / 测试用户

1. 左侧菜单 → **Google Auth Platform**（旧界面 **APIs & Services → OAuth consent screen**）→ **Branding / Audience / Data Access**。
2. 确认 User type / Audience；Scopes 保持 `openid`、`email`、`profile`（不新增敏感 scope）。
3. 若 Publishing status 仍是 **Testing**，在 **Audience → Test users** 加入本次联调使用的测试 Google 账号（只是增加测试用户，不影响已有生产登录）。生产已发布状态则保持现状。

### 2.3 新建 Staging Web OAuth Client（供测试 Supabase + Debug App 使用）

1. **APIs & Services → Credentials → + Create Credentials → OAuth client ID**。
2. **Application type** 选 **Web application**。
3. **Name**：`Culipassia Web Staging`（清晰区分生产 Client）。
4. **Authorized JavaScript origins**：留空或不填（Android 原生不使用浏览器 OAuth）。
5. **Authorized redirect URIs** → **+ Add URI** → 填：
   `https://<TEST_REF>.supabase.co/auth/v1/callback`
   （`<TEST_REF>` 来自第 3.1 节测试项目；如尚未创建项目，先做 3.1 再回来创建此 Client。）
6. 点击 **Create**；弹窗复制 **Client ID** → `<STAGING_WEB_CLIENT_ID>`，**Client Secret** → 仅存负责人密码库。不要填到 Cloudflare/Android/仓库。
7. 该新 Client 与生产 Web Client 各自独立：测试 Supabase 配置/密钥变更不会影响生产 Client；生产 Client 也没有新增任何 URI。

### 2.4 创建 Android Debug OAuth Client ID（`azp`）

先按第 4.1 节取得 Debug SHA-1，再回来：

1. **APIs & Services → Credentials → + Create Credentials → OAuth client ID**。
2. **Application type** 选 **Android**。
3. **Name**：`Culipassia Android Debug (staging)`。
4. **Package name**：`com.culipassia.app.debug`（必须带 `.debug`：当前 `app/build.gradle.kts` 的 `debug { applicationIdSuffix = ".debug" }`）。
5. **SHA-1 certificate fingerprint**：粘贴 Debug SHA-1（格式 `AA:BB:...`，20 组十六进制；不要填 SHA-256）。
6. 点击 **Create**；复制生成的 **Client ID** → `<ANDROID_DEBUG_CLIENT_ID>`。Android 类型无 Client Secret。

### 2.5 未来 Release / 上架签名 OAuth Client ID（现在可先了解）

1. 未来 Release 的 package name 是 `com.culipassia.app`（无 `.debug`）。
2. 按第 4.3 节取得 Release/Play App Signing SHA-1 后，重复 2.4 创建单独的 **Android** OAuth Client（每个 SHA-1 一个，包名 `com.culipassia.app`）。
3. 把所有未来 Release Client ID 追加到 Cloudflare `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`（逗号分隔）。Debug 与 Release 的包名/SHA-1/OAuth Client 不得混用。当前 Android 仓库尚未配置 release `signingConfig`，正式发布前另行配置签名。

### 2.6 Client ID / Secret 分别填到哪里 + 对生产影响

| 名称 | 类型 | 填到哪里 |
| --- | --- | --- |
| Staging Web Client ID | Web application（新建） | ① 测试 Supabase Google Provider 的 **Client ID**；② Cloudflare `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES`；③ Android Debug Gradle `culipassia.googleServerClientId`；④ 若测试 Supabase 显示 Authorized Client IDs，加入此 ID（它是 `aud`） |
| Staging Web Client Secret | Web application（新建） | 仅填测试 Supabase Authentication → Providers → Google → Client Secret；不入 Pages/APK/仓库 |
| Android Debug Client ID | Android（新建） | 仅填 Cloudflare `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`（它是 `azp`）；不填 `setServerClientId` |
| 未来 Release Client ID | Android | 未来追加到 `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS` |
| 生产 Web Client ID/Secret | Web application（现有） | **保持原样，不动**；仅生产 Supabase/生产 Web 使用 |

**对现有 Google OAuth 登录与正式网站的影响评估：**
- 新建 Staging Web Client / Android Debug Client 是对现有 Google Cloud 项目的**新增**，不修改生产 Web Client、不修改 OAuth 同意屏幕 scopes/品牌、不修改生产 Supabase Provider、不修改任何 Cloudflare 生产项目变量或部署。
- 生产站 `culipassia.com` / `foodpassport.net` 不读取预览变量，现有 Google OAuth 登录仍使用原生产 Web Client + 原回调 URI + 原 Supabase 配置，**不受影响**。
- 唯一共享的是同一 Google Cloud 项目与同意屏幕：若处于 Testing 模式，加入测试用户不影响已有测试/生产用户；Google Cloud 项目配额/客户端数量上限正常足够（新增 1 个 Web + 1 个 Android Client）。
- 回滚：直接删除新建的 Staging Web Client、Android Debug Client（不影响生产 Client）；删除测试 Supabase 项目。
- （备选但不推荐：复用生产 Web Client 并追加测试回调 URI 也会保留原回调，但属于改动生产 OAuth 客户端配置；本教程采用独立 Staging Web Client，避免触碰生产配置。）

---

## 3. Supabase 创建隔离测试后端（Free / $0）

**登录后台**：<https://supabase.com/dashboard>。**必须新建独立测试项目**；严禁使用生产 `ntlovpzuiurbhfnxgbql`（`food-passport-auth`）做联调写入。

### 3.1 核对免费额度并新建 Free 测试项目

1. 在 Dashboard 左上角选择现有组织 → **Projects**，查看 active 项目数量（见第 1.1 节；当前生产占 1 个；Free 最多 2 个 active）。若已有 2 个 active，先暂停/删除不用的测试项目，**不要点升级**。
2. 点击 **New project**：
   - Organization：现有组织（Free 名额允许时）；Project name：`culipassia-account-staging`（或 `food-passport-account-test`）；
   - Database Password：生成强密码存密码库；
   - Region：就近（如 Northeast Asia (Tokyo)）；
   - **Plan：Free（$0）**；不要添加支付方式/升级。
3. 创建后等待 1–2 分钟；在 **Project Settings → General** 复制 Reference ID（`<TEST_REF>`）与 Project URL `https://<TEST_REF>.supabase.co`。确认主机名不是 `ntlovpzuiurbhfnxgbql.supabase.co`。
4. 记住：Free 项目 1 周不活动会暂停；联调前若暂停，在 Dashboard 点击 Restore project（不收费）。

### 3.2 应用相同的 16 个账户 SQL 迁移（无新迁移）

1. 进入**测试项目** → **SQL Editor** → **New query**。
2. 按文件名升序逐个复制仓库 `supabase/migrations/` 文件全文、点击 **Run**，成功后再下一个：
   1. `20261208002000_account_pilot.sql`
   2. `20261209001000_deny_direct_auth_email.sql`
   3. `20261209002000_invited_auth_users.sql`
   4. `20261209003000_invited_access_token.sql`
   5. `20261209004000_public_uid.sql`
   6. `20261209005000_account_rpc_allowlist.sql`
   7. `20261210000000_public_id.sql`
   8. `20261210001000_rpc_write_gate.sql`
   9. `20261211000000_visit_revocation.sql`
   10. `20261212000000_uid_numeric.sql`
   11. `20261212010000_first_write_tombstones.sql`
   12. `20261215000000_invite_management.sql`
   13. `20261220000000_memorial_revocation.sql`
   14. `20261220001000_alpha_review_intake.sql`
   15. `20261220002000_alpha_admin_directory.sql`
   16. `20261221000000_cross_passport_reprint.sql`
3. 说明：与生产同架构/同权限；本次无新增迁移。用 `psql` 时使用测试项目连接串逐文件执行（文件内自带 `begin; ... commit;`）。
4. 迁移后 SQL 验证：
   ```sql
   select table_name from information_schema.tables
    where table_schema = 'fp_account' order by table_name;
   -- 预期 7 张：attempts, invite_audit, invite_outbox, invite_requests,
   -- invited_emails, profiles, uid_registry

   select relname, relrowsecurity
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'fp_account' and c.relkind = 'r' order by relname;
   -- 预期 relrowsecurity = true

   select to_regclass('public.fp_alpha_review_requests') as review_table;

   select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and proname in ('fp_account_take_limit','fp_account_read','fp_account_write','fp_account_nickname',
                      'fp_account_is_invited','fp_account_invite_check','fp_account_require_invited_token',
                      'fp_account_allow_invited_user','fp_account_deny_direct_auth_email')
    order by proname;
   -- 预期 9 个函数
   ```

### 3.3 插入测试邀请名单（只插测试邮箱）

```sql
insert into fp_account.invited_emails(email)
values ('<TEST_INVITED_EMAIL_1>'), ('<TEST_INVITED_EMAIL_2>')
on conflict (email) do nothing;

select email, created_at from fp_account.invited_emails order by email;
```

清理测试邀请（只操作测试项目）：

```sql
delete from fp_account.invited_emails
 where email in ('<TEST_INVITED_EMAIL_1>', '<TEST_INVITED_EMAIL_2>');
```

### 3.4 配置 Auth Hooks（必须与生产同一边界）

Dashboard → **Authentication → Hooks**（新版可能为 **Auth Hooks**）：
- **Custom Access Token Hook**：`public.fp_account_require_invited_token` → Enable/Save。
- **Before User Created Hook**：`public.fp_account_allow_invited_user` → Enable/Save。
- **Send Email Hook**：`public.fp_account_deny_direct_auth_email` → Enable/Save。

确认三个 Hook 状态 Enabled；不要禁用它们绕过邀请制。

### 3.5 配置 Google / Email Provider

1. **Authentication → Providers → Google**：
   - Enable；
   - **Client ID**：填 `<STAGING_WEB_CLIENT_ID>`（第 2.3 节新建的 Staging Web Client，不是生产 Web Client，也不是 Android Client ID）；
   - **Client Secret**：填 `<STAGING_WEB_CLIENT_SECRET>`；
   - 如显示 **Authorized Client IDs**：加入 `<STAGING_WEB_CLIENT_ID>`（ID Token 的 `aud` 白名单；当前 Android `aud` 就是 Staging Web Client ID）；
   - **Skip nonce checks**：保持 **OFF**；
   - Save。
2. **Authentication → Providers → Email**：按需要保持 Enable、Confirm email 开启；不启用匿名/电话等未使用方式。
3. **Authentication → URL Configuration**：
   - **Site URL**：`https://development-unified-account.food-passport-preview.pages.dev`；
   - **Redirect URLs**：添加 `https://development-unified-account.food-passport-preview.pages.dev/api/account/oauth-callback*`（星号仅放开回调路径）。
   - 注意：第 2.3 节 Staging Web Client 的 Authorized redirect URI 只需 `https://<TEST_REF>.supabase.co/auth/v1/callback`；这里 Supabase 的 Redirect URLs 是登录后回跳预览页面的白名单。

### 3.6 配置 Sessions / Token（并发刷新关键）

Dashboard → **Authentication → Sessions / Configuration**：
- **JWT expiry**：建议 `900` 秒（15 分钟；BFF 将 expiresIn 钳制 1–3600）。
- **Refresh token rotation**：开启。
- **Refresh token reuse interval**：**保持默认 10 秒，不要设 0**。Supabase 官方说明默认 10 秒用于容忍并发/重试；设为 0 会让偶发并发刷新触发整会话吊销。Android 客户端仍必须单飞 Mutex。
- **Refresh token lifetime**：按产品策略 7–30 天。
- **Single session per user**：联调期间 **关闭**（否则 Web 登录会踢掉手机，无法验证多端同 UID 同时在线）。
- 如存在 **Refresh token reuse detection** 开关：保持开启。
- 说明：旧 Refresh Token 在 10 秒 reuse interval 内重放，Supabase 可能返回当前有效 token；超过窗口重放会触发重用检测吊销 Token Family，BFF 映射为 `401 session_expired`。

### 3.7 复制测试项目 API 密钥

测试项目 → **Project Settings → API / API Keys**：
- Project URL：`https://<TEST_REF>.supabase.co`
- Publishable key：`sb_publishable_...`（测试项目）
- Secret / service_role key：`sb_secret_...` 或 legacy `service_role` JWT（仅服务端秘密）
- 全部存负责人密码库；绝不入仓库/APK/截图。Android 仍只经 Cloudflare BFF 访问，不直连 Supabase。

### 3.8 Supabase 侧验证与回滚

- 第 3.2 节 SQL 查询符合预期；`invited_emails` 只有测试邮箱；Hook 函数权限保持既有最小授权。
- 可选防绕过检查：用测试项目 Publishable key 对未受邀测试邮箱请求 `POST https://<TEST_REF>.supabase.co/auth/v1/signup`，应 403；**Authentication → Users** 无新增。
- 回滚：测试项目可整体 **Pause/Delete**，只影响测试数据；删除第 2.3 节新建的 Staging Web Client / Android Debug Client；在 `food-passport-preview` 移除/关闭测试环境变量（第 5.5 节）。生产 Supabase/Google Client 从未改动。

---

## 4. 获取 SHA-1 与 Android Debug 配置

### 4.1 获取 Debug SHA-1（当前联调用）

```powershell
cd D:\projects\culipassia-android
.\gradlew.bat signingReport
```
在输出中找到 `:app` 的 `Variant: debug` 下的 `SHA1: XX:XX:...`（当前 Debug 包名 `com.culipassia.app.debug`）。若未列出 Debug 证书：

```powershell
keytool -list -v -keystore "$env:USERPROFILE\.android\debug.keystore" -alias androiddebugkey -storepass android -keypass android
```
复制 `SHA1:` 行（20 组冒号分隔十六进制）。默认 Debug keystore 仅用于开发，不能用于正式发布。把该 SHA-1 填入第 2.4 节 Android Debug Client，并确认包名 `com.culipassia.app.debug`。

### 4.2 配置 Android Debug 的 Staging Web Client ID 与预览 API 地址

1. 用户级 Gradle 属性（Windows：`C:\Users\Administrator\.gradle\gradle.properties`，不提交仓库）：
   ```properties
   culipassia.googleServerClientId=<STAGING_WEB_CLIENT_ID>
   culipassia.apiBaseUrl=https://development-unified-account.food-passport-preview.pages.dev
   ```
   - `googleServerClientId` 必须填 **Staging Web Client ID**（`aud`），不是 Android Client ID；Release 构建未来换回生产 Web Client ID。
   - `apiBaseUrl` **仅 Debug 生效**；Release 固定 `https://culipassia.com`。
2. **Antigravity 需完成的 Android 侧代码契约**（详见 [ACCOUNT-API-ANDROID-ALIGNMENT.md](ACCOUNT-API-ANDROID-ALIGNMENT.md) 第 3 节）：
   - 当前 `app/build.gradle.kts` 把 `API_BASE_URL` 写死 `https://culipassia.com`；请增加仅 Debug 构建读取 Gradle 属性 `culipassia.apiBaseUrl`（默认 `https://culipassia.com`；仅允许 `https://` origin，无路径/查询/凭证；Release 忽略并固定生产）；`CulipassiaAccountApiClient` 校验 `baseUrl` 为 HTTPS，保留禁止重定向。
   - `MainViewModel` 已读 `BuildConfig.API_BASE_URL`，无需额外更改调用方式。
3. 构建 Debug APK：
   ```powershell
   .\gradlew.bat :app:assembleDebug --console=plain
   ```
   安装前核对 Debug `BuildConfig.API_BASE_URL` == 预览域名、`GOOGLE_SERVER_CLIENT_ID` == `<STAGING_WEB_CLIENT_ID>`；不得指向 `https://culipassia.com`。

### 4.3 未来 Release / Play App Signing 的 SHA-1

1. 当前 Android 仓库尚未配置 release `signingConfig`，正式发布前由 Antigravity/负责人另行配置签名。
2. **本地/自管理 Release keystore**：
   ```powershell
   keytool -list -v -keystore "<路径>\<release-keystore>.jks" -alias "<alias>"
   ```
   复制 `SHA1:`；包名 `com.culipassia.app`。
3. **Google Play App Signing**：<https://play.google.com/console> → 应用 → **Test and release → Setup → App signing** → 复制 **App signing key certificate** SHA-1（本地 adb 安装用 upload key 时还要 Upload key SHA-1）。为每个 SHA-1 建 Android OAuth Client（包名 `com.culipassia.app`），全部 ID 追加到 `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`。
4. Debug vs Release：Debug 包名 `com.culipassia.app.debug` + Debug SHA-1；Release 包名 `com.culipassia.app` + Release/Play App Signing SHA-1；OAuth Client 不可混用，否则 Google 报 `DEVELOPER_ERROR`/凭据失败。未来 Release 使用生产 Web Client ID（`culipassia.googleServerClientId`）并指向正式 `https://culipassia.com`。

---

## 5. Cloudflare 配置（仅预览项目 + 精确 Access 例外）

**登录后台**：<https://dash.cloudflare.com/> → 账号 → **Workers & Pages** → 项目 **`food-passport-preview`**。只改该项目的 **Preview** 环境；不要修改 `food-passport` 生产项目任何变量、部署或域名。

### 5.1 添加 `food-passport-preview` Preview 环境变量

项目 `food-passport-preview` → **Settings → Variables and Secrets** → 环境选 **Preview**（不是 Production）→ 逐条添加：

| 变量名 | 值 | 类型 |
| --- | --- | --- |
| `ACCOUNT_ENABLED` | `true` | Plain text |
| `ACCOUNT_NATIVE_ENABLED` | `true` | Plain text |
| `ACCOUNT_GOOGLE_ENABLED` | `true` | Plain text |
| `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` | `<STAGING_WEB_CLIENT_ID>` | Plain text |
| `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS` | `<ANDROID_DEBUG_CLIENT_ID>`（未来追加 Release IDs，逗号分隔） | Plain text |
| `ACCOUNT_PASSWORD_ENABLED` | `false`（首次 Google 联调；之后可改 `true` 验证密码门槛） | Plain text |
| `ACCOUNT_INVITE_DB_ENABLED` | `true` | Plain text |
| `ACCOUNT_PILOT_EMAILS` | `<TEST_INVITED_EMAIL_1>`（可加第 2 个，逗号分隔） | Secret |
| `ACCOUNT_AUTH_MAIL_HOOK_READY` | `true` | Plain text |
| `ACCOUNT_EMAIL_DELIVERY` | `resend-api` | Plain text |
| `ACCOUNT_EMAIL_FROM_DOMAIN` | `culipassia.com`（或现有已验证发信域） | Plain text |
| `ACCOUNT_EMAIL_UI_ENABLED` | `false` | Plain text |
| `RESEND_API_KEY` | 负责人 Resend key（测试期间仅向测试邮箱发信） | Secret |
| `ACCOUNT_RATE_SECRET` | 第 1 节新生成测试专用 32+ 位随机串 | Secret |
| `SUPABASE_URL` | `https://<TEST_REF>.supabase.co` | Plain text |
| `SUPABASE_PUBLISHABLE_KEY` | 测试项目 Publishable key | Plain text |
| `SUPABASE_SERVICE_ROLE_KEY` | 测试项目 Secret/service_role key | Secret |
| `ACCOUNT_TEST_MODE` | `true` | Plain text |
| `ACCOUNT_TEST_SUPABASE_URL` | `https://<TEST_REF>.supabase.co`（必须与 `SUPABASE_URL` 完全一致） | Plain text |
| `ALPHA_REVIEW_DB_ENABLED` | `true`（若测试 review） | Plain text |
| `RESTRICTED_SITE_PASSWORD` | 新测试 Basic Auth 密码（32+ 字符，管理路径用） | Secret |

- 已有 `FOOD_PASSPORT_BUILD_CLOUD_PREVIEW`、`FOOD_PASSPORT_DEV_PUBLISHABLE_KEY` 保留不动。
- Save 后在 **Deployments** 对 `development/unified-account-api` 最新预览部署点 **Retry deployment**（或推送一个文档/空提交触发）使变量进入新部署；等待部署 success。
- 说明：`ACCOUNT_TEST_MODE=true` + 完全一致的 `ACCOUNT_TEST_SUPABASE_URL` 是服务端允许非生产 `*.supabase.co` 的显式白名单；若仍填生产地址，`liveConfig` 允许生产主机，但只要 `SUPABASE_URL` 是测试项目就必须配对 test mode。**再次确认 `SUPABASE_URL` 是 `<TEST_REF>.supabase.co`，不是 `ntlovpzuiurbhfnxgbql.supabase.co`。**

### 5.2 Cloudflare Access 公共路径例外：精确匹配范围

**原则：只在一个精确的预览分支域名上放开 `/api/account/*`；不要用通配域名、不要放开其他路径/其他预览/生产域名。**

当前 `food-passport-preview` 的预览域名很可能被一个覆盖 `*.food-passport-preview.pages.dev` 的 Access 应用整体保护（例如 RC6.26 预览 `f59ebc8f...` 与账户分支预览都 302 到 Access）。如果直接对通配应用加 override，可能影响所有 `*.food-passport-preview.pages.dev` 预览；必须使用**精确主机名**的 Access 应用/目的地：

1. 登录 <https://one.dash.cloudflare.com/> → **Access controls → Applications**（旧菜单 **Access → Applications**）。
2. 检查现有应用列表：
   - 若已有应用**精确指定** `development-unified-account.food-passport-preview.pages.dev`：进入编辑。
   - 若现有应用是通配 `*.food-passport-preview.pages.dev`：**不要直接在该通配应用上添加 `/api/account/*` override**。先为该精确主机名新建一个独立 **Self-hosted** 应用：
     - **Application name**：`Culipassia Account API Staging (exact host)`；
     - **Application domain / Destination**：只填精确主机名 `development-unified-account.food-passport-preview.pages.dev`（不要填 `*.food-passport-preview.pages.dev`，不要填其他分支/部署子域）；
     - **Access policies**：沿用现有允许负责人/团队的 Allow 策略（保持站点页面需登录）；保存应用。
     - Cloudflare Access 按最具体主机名/路径匹配；保存后先用无痕窗口验证未加 override 前该精确主机 `/` 与 `/api/account/status` 都 302 到 Access（若仍可匿名访问或行为不符，先停下核对应用冲突，不要加 override）。
3. 打开该**精确主机名**应用 → 右侧菜单 **Edit** → **Destinations** → **Public path overrides** → **Manage public paths**。
4. 在该精确 hostname 下只添加一个 pattern：`/api/account/*` → **Add path pattern** → **Apply** → **Save**。
   - 匹配范围：Cloudflare 路径模式不含隐式通配；`/api/account/*` 匹配 `/api/account/` 下所有路径（`status`、`google-id-token`、`token-refresh`、`session`、`state`、`nickname`、`locale`、`review`、`logout`、`delete-code`、`delete`、`password-code`、`password-set`、`oauth-callback` 等），即进入 BFF 的账户 API；不会匹配 `/api/admin/*`、`/admin/*`、`/api/internal/*`、`/api/diagnostic/*`、`/version.json`、`/offline-worker.js`、`/_worker.js`、`/` 或静态页面。
   - Public path override 会跳过该路径的 Access 登录与 Access 策略检查，并**不会**回落到更宽泛应用；因此必须确保只加在精确 hostname 的 `/api/account/*`，且 BFF 自身认证/邀请/限流/CSRF 边界正常（已实现）。
   - 不要添加 `/api/account`（无斜杠，无此端点）、不要添加 `/api/*`、`/admin*`、`/*`。
5. 保存后做正/负向验证（PowerShell / curl.exe）：
   ```powershell
   # 1) 允许：精确分支预览的账户 status 返回 BFF JSON（200，不再是 302）
   curl.exe -i https://development-unified-account.food-passport-preview.pages.dev/api/account/status
   # 预期包含 "available":true,"nativeBearerEnabled":true,"nativeGoogleIdTokenEnabled":true

   # 2) 拒绝匿名：同一精确主机的根页面仍然 302 到 Cloudflare Access
   curl.exe -I https://development-unified-account.food-passport-preview.pages.dev/
   # 3) 拒绝匿名：同域管理/内部路径仍 302 或 401（不得返回 200）
   curl.exe -I https://development-unified-account.food-passport-preview.pages.dev/admin
   curl.exe -I https://development-unified-account.food-passport-preview.pages.dev/api/admin/invites
   curl.exe -I https://development-unified-account.food-passport-preview.pages.dev/api/internal/status
   # 4) 关键隔离：其他预览分支（如 RC6.26 f59ebc8f 或旧部署）仍全部 302，不能因为本例外被开放
   curl.exe -I https://f59ebc8f.food-passport-preview.pages.dev/api/account/status
   curl.exe -I https://f59ebc8f.food-passport-preview.pages.dev/
   # 5) 关键隔离：生产站不受影响（返回现有旧 RC6.25 status，无 native 字段；version 仍 3eac4...）
   curl.exe https://culipassia.com/api/account/status
   curl.exe https://culipassia.com/version.json
   ```
   - 若第 4 步其他预览变成 200/可匿名访问：立即移除 override，说明精确主机名应用未生效/配置在通配应用上，重新核对 Access 应用归属后再试。
   - 如使用 `curl.exe --path-as-is` 测试 `/api/account/../admin`、`/api/account/%2e%2e/admin` 等路径穿越：应仍 302/401，且 Worker 管理路径 Basic Auth 继续生效（测试环境设置了 `RESTRICTED_SITE_PASSWORD`）。
   - 如第 1 步 `status` 返回 `available:false`：检查第 5.1 节变量、环境是否为 Preview、是否 Retry deployment；若返回 302：检查 override 保存/模式匹配与 hostname 是否精确一致。

### 5.3 历史高风险 Preview 清理（等待负责人批准，本轮未执行）

`food-passport` 生产项目的 6 个历史 Preview 部署均绑定生产 Supabase 与 Service Role Key（第 0.1 节）。整改顺序与影响见 [ACCOUNT-API-ISOLATION-REVIEW.md](ACCOUNT-API-ISOLATION-REVIEW.md)：建议先改 `food-passport` 的 Preview 环境变量（`ACCOUNT_ENABLED=false` 并移除/替换生产 Supabase/Resend secrets，避免后续 preview 再继承生产访问），再逐个删除 6 个 Preview 部署（包括 `alpha01-qa` 别名），保留 Production 部署 `f6bd7389-de0e-4697-9561-11c0e4652a75` 与 `culipassia.com`/`foodpassport.net` 不变。清理前**任何人都不要使用这些 `food-passport-dyk.pages.dev` Preview 地址做账户登录/写入/测试**。

### 5.4 配置成功验证

1. Preview 变量表 `SUPABASE_URL` / `ACCOUNT_TEST_SUPABASE_URL` 均为 `https://<TEST_REF>.supabase.co`，不是生产主机。
2. 精确分支域名 `/api/account/status` 返回 200 且 `available:true`、`nativeBearerEnabled:true`、`nativeGoogleIdTokenEnabled:true`；`/`、`/admin`、`/api/admin/*` 仍 302/401；其他预览与生产不受影响。
3. 负向：临时把 `ACCOUNT_NATIVE_ENABLED=false` 重试部署后，status 两开关 false、`POST /api/account/google-id-token` 返回 `503 {"error":"account_unavailable"}`；验证后改回 `true`。
4. 测试 Supabase `auth.users`、`fp_account.profiles` 初始为空；真机登录后只出现测试账号；生产 Supabase 不出现测试账号。

### 5.5 回滚步骤（预览配置）

1. **只关原生 API**：`food-passport-preview` Preview `ACCOUNT_NATIVE_ENABLED=false`（或删除）→ Save → Retry deployment；原生入口 503，Web 不受影响。
2. **完全关闭预览账户后端**：`ACCOUNT_ENABLED=false` 或删除全部测试 `ACCOUNT_*`/`SUPABASE_*` 变量 → Save → Retry deployment；预览账户 API 不可用（回到当前状态），不会连接任何数据库。
3. **恢复 Access**：Zero Trust → Access controls → Applications → 精确主机名应用 → Destinations → Public path overrides → 移除 `/api/account/*` → Apply → Save；验证精确主机名 `/api/account/status` 重新 302；如曾新建精确主机名应用且不再需要，可删除该应用（注意不要误删原有覆盖其他预览的 Access 应用）。
4. **移除测试 Google 配置**：删除新建的 Staging Web Client、Android Debug Client（生产 Web Client 从未改动）；移除用户级 Gradle 属性 `culipassia.apiBaseUrl` 与 staging `culipassia.googleServerClientId`。
5. **清理测试后端**：Supabase Dashboard → 测试项目 → Settings → General → Pause/Delete project（确认 ref ≠ `ntlovpzuiurbhfnxgbql`）；生产 Supabase 无变更可回滚。
6. **代码回滚**：本分支仅在 `development/unified-account-api`，未合并 main/未进入 RC6.26；无需回滚生产站点。

---

## 6. 真机端到端联调流程（配置完成后）

与 Antigravity 使用**改好 Debug API 地址覆盖**的 Debug APK + Staging Web Client + 测试 Google 账号 + 测试 Supabase 执行；详细对齐契约见 [ACCOUNT-API-ANDROID-ALIGNMENT.md](ACCOUNT-API-ANDROID-ALIGNMENT.md)：

1. 安装 Debug APK；确认 `BuildConfig.API_BASE_URL` = 预览域名、`GOOGLE_SERVER_CLIENT_ID` = Staging Web Client ID；Play services 可弹出 Credential Manager。
2. 未受邀测试 Google 账号 → `403 invite_required`；测试 Supabase Auth Users 不新增；Android 无 Token 日志。
3. 受邀测试账号登录 → `POST /api/account/google-id-token` 无 Cookie、200 含 access/refresh token 与 `user.uid`（10 位数字）；记录 `user.id` 与 `uid`；测试 Supabase `fp_account.profiles`/`uid_registry` 仅该测试用户。
4. 同一 Google 账号在测试后端 Web/测试脚本验证同 `user.id`/同 UID/snapshot；Android 收藏/打卡后 Web 可见，反之亦然；制造同 revision 并发冲突（两设备/脚本同时写）确认客户端重试合并保留双方数据。
5. Access Token 到期（测试项目可临时设 expiry 300s）：Android 单飞 `/token-refresh` 轮换成功；并发 401 只触发一次刷新；旧 Refresh Token 超过 10s reuse interval 重放返回 401 `session_expired`；429/5xx/断网不清本地 Token。
6. 从测试 `fp_account.invited_emails` 移除测试邮箱：Access Token 到期后刷新 401；所有受保护读写接口（session/state GET/POST/nickname/locale/review/delete-code/delete/password-code/password-set）返回 403 `invite_required`；logout 仍可 200 登出；直连测试 RPC `fp_account_read/write/nickname` 报 `account not invited`。
7. 原生注销 `/api/account/logout` 返回 `signedOut:true`，仅撤销当前设备 `scope=local`；其他设备/测试 Web 会话仍有效。
8. 删除/密码敏感操作：在同一 Access Token 期间完成 `delete-code`→`delete`、`password-code`→`password-set`；若中途刷新 Access Token 应重新申请验证码/challenge；错误/跨会话/过期/重放均拒绝。
9. 检查测试 Supabase `fp_account.attempts`：重放/限流记录由后续限流调用顺带清理超过 2 天的行（旧记录不会永久累积；重放记录窗口 65 分钟 < 2 天保留期）。
10. 检查 Cloudflare/Supabase/Android 日志：无 Token、Authorization、nonce、OTP、challengeToken、测试邮箱明文；不粘贴真实 Token 到报告。
11. 记录真机型号、Android 版本、APK 源提交、预览部署 ID、测试 Supabase ref、Staging Web/Android Client ID 后四位（不要写 secret）、每步结果到验收报告；未通过项不得标记完成。

---

## 7. 常见问题与联调前检查表

| 现象 | 优先检查 |
| --- | --- |
| `/api/account/status` 返回 302 | 精确主机名 Access 应用/Public path override 未保存或匹配错域名；确认访问精确分支域名不是其他预览 |
| 其他预览也被放开/可匿名访问 | **立即移除 override**；不要把 override 加在通配 `*.food-passport-preview.pages.dev` 应用上；使用精确 hostname 应用，并重跑第 5.2 节第 4 步 |
| `available=false` / 503 `account_unavailable` | Preview 变量是否填在 Preview 环境；`ACCOUNT_ENABLED=true`、Rate Secret ≥32、Supabase/Resend/邮件配置齐全；`ACCOUNT_TEST_MODE=true` 且 `ACCOUNT_TEST_SUPABASE_URL === SUPABASE_URL`（https 无路径）；保存后 Retry deployment |
| `nativeGoogleIdTokenEnabled=false` | `ACCOUNT_NATIVE_ENABLED=true`、`ACCOUNT_GOOGLE_ENABLED=true`、`ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` 非空、`ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS` 非空 |
| Google 登录 401 `invalid_credentials` | token `aud` 是否 Staging Web Client ID、`azp` 是否 Android Debug Client ID、nonce 是否 SHA-256(rawNonce) 小写 hex；包名 `com.culipassia.app.debug` 与 SHA-1 是否匹配 Debug keystore；设备时间 |
| DeveloperError / 凭据失败 | `setServerClientId` 误填 Android Client ID；包名/SHA-1 不匹配；未创建 Debug Android Client；Debug 包仍用生产 Web Client ID |
| 403 `invite_required` | 测试邮箱未加入测试项目 `fp_account.invited_emails` 或已被移除 |
| 刷新后突然要求重新登录 | 是否把 reuse interval 设为 0；Android 并发刷新未单飞；旧 Refresh Token 在 10 秒 reuse interval 外重放触发重用检测；429/5xx 被误清 Token |
| `delete` 返回 `400 invalid_code` 但验证码正确 | Access Token 在 `delete-code` 与 `delete` 之间被刷新导致 challengeToken 会话绑定不匹配；见 Android 对齐契约第 2.2 节 |
| 登录后写入了生产 | 立即停止联调：核对 Preview `SUPABASE_URL`、`ACCOUNT_TEST_MODE`、`ACCOUNT_TEST_SUPABASE_URL` 与测试 Supabase ref；确认没有访问 `food-passport-dyk.pages.dev` 旧 Preview |
| 测试 Supabase 被暂停 | Free 项目 1 周不活动自动暂停；Dashboard Restore project（不收费）；不升级套餐 |

**联调前最终检查（全部打勾后才可开始真机写入测试数据）：**
- [ ] 已获负责人批准并处理/隔离 `food-passport` 的 6 个历史 Preview（或明确禁止使用它们）；生产项目未误改。
- [ ] 测试 Supabase 为独立 Free 项目 `<TEST_REF>`（$0，active 项目数 ≤2，未点升级/未加支付）；迁移 7 表/9 函数/RLS、Hooks、Google Provider、测试邮箱、Sessions（900s、Rotation、默认 10s reuse interval、Single session 关）完成。
- [ ] 现有 Google Cloud 项目内**新建** Staging Web Client（回调 `https://<TEST_REF>.supabase.co/auth/v1/callback`）+ Android Debug Client（`com.culipassia.app.debug` + Debug SHA-1）；生产 Web Client/Secret 未被编辑。
- [ ] `food-passport-preview` 仅 Preview 环境配置测试变量（含 `ACCOUNT_TEST_MODE=true`、测试 Supabase URL 与测试 Rate Secret），保存后 Retry deployment；Production 环境未动；`food-passport` 生产项目未动。
- [ ] 精确分支域名 Access `/api/account/*` public path override 生效，`/`、`/admin`、`/api/admin/*`、`/api/internal/*` 仍 302/401；其他预览（RC6.26 等）与生产均不受影响。
- [ ] `/api/account/status` 返回 200 且两个 native 开关 true；测试 Supabase 初始无用户/profile。
- [ ] Antigravity Debug 包已完成 `API_BASE_URL` 覆盖（指向精确预览域名）、`GOOGLE_SERVER_CLIENT_ID` = Staging Web Client ID、Token 单飞与 challenge 不跨刷新契约；Release 仍固定生产地址。
- [ ] 已阅读并确认第 5.5 节回滚步骤可立即执行。
