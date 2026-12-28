# 统一账户 API 真实隔离联调配置教程（负责人逐步操作）

日期：2026-12-29
适用分支：`development/unified-account-api`（独立开发分支，不进入 RC6.26 发布）
原则：**先隔离测试后端，后真机联调；不修改生产配置、不写入生产用户数据；复用现有 Google Cloud 项目与统一账户架构，不建立第二套产品用户系统。**

> 本文所有后台操作由负责人手动完成；OpenCode 本轮只做代码审计、隔离测试和文档，不执行 Google Cloud / Supabase / Cloudflare 配置变更，也不连接或修改生产用户数据。
> 下文中 `<...>` 为需要替换的占位符；Client Secret、Service Role Key、Rate Secret、密码和 Token 不写入 Git、APK、聊天或截图。

---

## 0. 先核对：哪些环境现在能用、哪些绝对不能用于联调

2026-12-29 只读核对结果（仅读取 Cloudflare 项目配置键名/非敏感值，未输出任何 Secret）：

| Cloudflare 项目 | 环境 | 当前账户配置 | 结论 |
| --- | --- | --- | --- |
| `food-passport-preview` | Preview（`development/*` 分支预览：RC6.26、`development/unified-account-api`） | 仅有 `FOOD_PASSPORT_BUILD_CLOUD_PREVIEW`、`FOOD_PASSPORT_DEV_PUBLISHABLE_KEY`；**没有** `ACCOUNT_*` / `SUPABASE_*` | 账户 API `liveConfig` 为空 → `/api/account/*`（status 除外）`503 account_unavailable`，不会写入任何数据库。**可作为联调的起点，需按第 5 节配置测试 Supabase。** |
| `food-passport` | Production（`culipassia.com` / `foodpassport.net`） | 生产 Supabase `https://ntlovpzuiurbhfnxgbql.supabase.co` + 生产 Service Role Key | **禁止用于联调或写入测试数据。** |
| `food-passport` | Preview（历史 `alpha01-qa` 等预览部署，如 `5f9f84ca.food-passport-dyk.pages.dev`） | `ACCOUNT_ENABLED=true`、`ACCOUNT_GOOGLE_ENABLED=true`、`SUPABASE_URL=https://ntlovpzuiurbhfnxgbql.supabase.co` + 生产 Service Role Key | **高风险：指向生产 Supabase！** 虽然预览部署受 Cloudflare Access 保护（匿名 302），授权用户打开仍可能写生产数据。**严禁用于联调；建议负责人清理这些旧预览部署/把 Preview 环境改为测试后端或关闭 `ACCOUNT_ENABLED`（本轮未修改）。** |

只读核对证据：`food-passport-preview` 的 Preview/Production 环境均无账户变量；`food-passport` 的 Preview 与 Production 环境都配置了生产 Supabase 地址与服务端密钥（值已隐藏）；所有 `food-passport-preview` 与 `food-passport` 预览地址对匿名请求均返回 `302` 到 Cloudflare Access 登录页，生产 `https://culipassia.com/api/account/status` 返回旧 RC6.25 worker 字段（尚无 `nativeBearerEnabled` / `nativeGoogleIdTokenEnabled`）。

### 0.1 开始前必须补上的两处客户端/网络前提

1. **Android 目前硬编码生产 API 地址**：`app/build.gradle.kts` 的 `API_BASE_URL` 固定为 `https://culipassia.com`，`CulipassiaAccountApiClient` 默认也为生产。真机联调前需由 Antigravity 在 Android 仓库做 **仅 debug 生效** 的构建参数（例如 Gradle property `culipassia.apiBaseUrl` → `BuildConfig.API_BASE_URL`），Debug 包指向预览地址，Release 保持 `https://culipassia.com`。否则 Debug 包会请求生产站（原生 API 未启用 → 显示待接入，不会写数据，但也无法联调）。
2. **预览站目前受 Cloudflare Access 保护**：OkHttp 无法完成浏览器 Access 登录。需在 Cloudflare Zero Trust 为**仅预览站点**的 `/api/account/*` 设置公开路径例外（Public path override，见第 5.3 节），其余页面继续受 Access 保护；不要给生产域名添加例外，也不要把 Access Service Token 放进 APK。

---

## 1. 操作前填写参数表

把下面内容记在负责人的安全位置（不在仓库内填写）：

| 参数 | 值（待填） | 来源 |
| --- | --- | --- |
| Google Cloud 项目 | 现有项目（与生产 Supabase Google Provider 相同） | Google Cloud Console |
| Web/server OAuth Client ID（`aud`） | `<WEB_CLIENT_ID>.apps.googleusercontent.com` | 现有 Web application Client ID |
| Web OAuth Client Secret | 仅保存在负责人密码库 | 现有 Web Client Secret；只填到 Supabase Google Provider |
| Android Debug OAuth Client ID（`azp`） | `<ANDROID_DEBUG_CLIENT_ID>` | 本教程第 2.4 节新建 |
| Android Debug SHA-1 | `<DEBUG_SHA1>`（`AA:BB:...`） | 本教程第 4 节 |
| Android Release / Play App Signing Client ID（未来） | `<ANDROID_RELEASE_CLIENT_ID>`（可多个） | 未来签名确定后新建 |
| 测试 Supabase 项目 ref / URL | `https://<TEST_REF>.supabase.co` | 本教程第 3.1 节新建 |
| 测试 Supabase Publishable Key | `sb_publishable_...`（测试项目） | 测试项目 Project Settings → API |
| 测试 Supabase Secret/Service Role Key | 仅负责人密码库（测试项目） | 同上，绝不入 App/仓库 |
| 测试用 `ACCOUNT_RATE_SECRET` | 新生成的 32+ 字符随机串（测试专用） | PowerShell 生成，不复用生产 |
| 预览域名 | `https://development-unified-account.food-passport-preview.pages.dev` 或选定分支别名 | Cloudflare Pages |
| 测试谷歌账号 / 邮箱 | 2 个负责人可控的测试邮箱（1 个受邀、1 个未受邀） | 测试专用，不要用真实用户邮箱做移除/删除 |
| Resend 测试收件 | 负责人可控测试邮箱 | 测试项目仅向测试邮箱发信 |

生成测试专用 `ACCOUNT_RATE_SECRET`（PowerShell，仅本地显示，不提交）：

```powershell
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
[Convert]::ToHexString($bytes).ToLower()
```

---

## 2. Google Cloud Console 操作

**登录后台**：<https://console.cloud.google.com/>，右上角选择**现有项目**（即当前生产 Supabase Google Provider 使用的同一个项目，不要新建项目/不要新建第二套身份体系）。

### 2.1 确认现成 Web Client ID（作为 `aud`）

1. 左侧菜单 → **APIs & Services** → **Credentials**（凭据）。
2. 在 **OAuth 2.0 Client IDs** 中找到类型为 **Web application**、且 Authorized redirect URIs 含 `https://ntlovpzuiurbhfnxgbql.supabase.co/auth/v1/callback` 的客户端。
3. 复制其 **Client ID**（通常形如 `1234567890-xxxxxxxx.apps.googleusercontent.com`）→ 填入参数表 `<WEB_CLIENT_ID>`。
4. **Client secret** 只从负责人密码库查看/复制，仅在第 3.4 节填入测试 Supabase 的 Google Provider；不要写进 Cloudflare 或 Android。

### 2.2 确认 OAuth 同意屏幕 / 测试用户

1. 左侧菜单 → **Google Auth Platform**（旧界面为 **APIs & Services → OAuth consent screen**）→ **Branding / Audience / Data Access**。
2. 确认 User type 为 External（或现有设置）；Scopes 保持 `openid`、`email`、`profile`。
3. 若 Publishing status 仍是 **Testing**，在 **Audience → Test users** 加入本次联调使用的测试 Google 账号；否则 Google 会拒绝其授权。

### 2.3 给现有 Web Client 添加测试 Supabase 回调地址

1. **APIs & Services → Credentials → OAuth 2.0 Client IDs** → 点击 2.1 的 **Web application** 客户端进入编辑。
2. **Authorized redirect URIs** → **+ Add URI** → 填写：
   `https://<TEST_REF>.supabase.co/auth/v1/callback`
   （`<TEST_REF>` 来自第 3.1 节创建的测试项目；若尚未创建项目，先做第 3.1 节再回来填。）
3. 保留原有生产回调 `https://ntlovpzuiurbhfnxgbql.supabase.co/auth/v1/callback` 不变 → **Save**。Google 配置生效可能需要几分钟。
4. 说明：Android 原生 ID Token 登录走 `grant_type=id_token`，不跳转这个回调；这个回调用于测试项目完成 Google Provider 配置以及将来 Web 端同后端联调。

### 2.4 创建 Android Debug OAuth Client ID（`azp`）

先按第 4 节取得 Debug SHA-1，再回到这里：

1. **APIs & Services → Credentials → + Create Credentials → OAuth client ID**。
2. **Application type** 选 **Android**。
3. **Name**：`Culipassia Android Debug (staging)`（或清晰名称）。
4. **Package name**：`com.culipassia.app.debug`
   （必须带 `.debug`：当前 `app/build.gradle.kts` 的 `debug { applicationIdSuffix = ".debug" }`。）
5. **SHA-1 certificate fingerprint**：粘贴 Debug SHA-1（格式 `AA:BB:CC:...`，20 组十六进制；不要填 SHA-256）。
6. 点击 **Create**；在凭据列表复制生成的 **Client ID** → 填入参数表 `<ANDROID_DEBUG_CLIENT_ID>`。Android 客户端没有 Client Secret。
   Google 可能同时显示 Android Client ID 与 Web Client ID；这里创建的是 **Android 类型**的 Client ID。

### 2.5 未来 Release / 上架签名 OAuth Client ID（现在可先了解，签名确定后再创建）

1. 未来 Release 的 **package name** 是 `com.culipassia.app`（无 `.debug`）。
2. 按第 4.3 节取得 Release 签名证书 SHA-1（本地 release keystore 或 Play App Signing 证书）后，重复 2.4 步骤，创建单独的 **Android** OAuth Client ID：
   - Name：`Culipassia Android Release`（如多个签名，分别命名）；
   - Package name：`com.culipassia.app`；
   - SHA-1：对应 Release/App Signing 证书 SHA-1。
3. 如有多个 Release 签名（例如本地自签名 release 与 Play App Signing / 多签名证书），为每个 SHA-1 各建一个 Android Client ID，最后把所有 ID 用逗号写入 Cloudflare `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`。
4. **不要**把 Debug 的 package `com.culipassia.app.debug` 或 Debug SHA-1 用到 Release 包；反之亦然。当前 Android 仓库 `app/build.gradle.kts` 尚未配置 release `signingConfig`，正式发布前需由 Antigravity/负责人另行配置签名，不在本次联调范围。

### 2.6 四个 Client ID / 凭证分别用在哪里

| 名称 | 类型 | 填到哪里 |
| --- | --- | --- |
| Web/server Client ID | Web application | ① Supabase 测试项目 Google Provider 的 **Client ID**；② Cloudflare `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES`；③ Android Gradle 属性 `culipassia.googleServerClientId`；④ 若测试项目显示 **Authorized Client IDs**，也加入此 ID（它是 ID Token 的 `aud`） |
| Web Client Secret | Web application | 仅填 **Supabase 测试项目** Authentication → Providers → Google → Client Secret；不放 Pages/APK/仓库 |
| Android Debug Client ID | Android | 仅填 Cloudflare `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`（它是 ID Token 的 `azp`）；**不要**填 Android `setServerClientId` |
| Android Release Client ID | Android | 同上，签名确定后追加到 `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS` 逗号列表 |

> 原因：Android Credential Manager 的 `GetGoogleIdOption.setServerClientId(WebClientId)` 发出的 ID Token 中，`aud` 是 **Web/server Client ID**，`azp` 是 **Android OAuth Client ID**。BFF 会同时校验 `aud ∈ ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` 与 `azp ∈ ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`。

---

## 3. Supabase 创建隔离测试后端（不写生产）

**登录后台**：<https://supabase.com/dashboard>。**必须新建独立测试项目**；严禁使用生产项目 `ntlovpzuiurbhfnxgbql`（`food-passport-auth`）做联调写入。

### 3.1 新建测试项目

1. Dashboard 右上角/组织页 → **New project**。
2. Organization 选现有组织；**Project name**：`culipassia-account-staging`（或 `food-passport-account-test`）。
3. **Database Password**：生成强密码并存入负责人密码库（仅数据库连接用）。
4. **Region**：就近选择（如 Northeast Asia (Tokyo)）。
5. **Plan**：Free（若当前组织 free project 数量已满，可换组织或使用可用测试方案；不要升级生产项目）。
6. 点击 **Create new project**，等待 1–2 分钟初始化；在 **Project Settings → General** 复制 **Reference ID**（`<TEST_REF>`）与 **Project URL** `https://<TEST_REF>.supabase.co`。
7. 确认 URL 的主机名**不是** `ntlovpzuiurbhfnxgbql.supabase.co`。

### 3.2 应用与生产相同的账户数据库迁移（16 个 SQL，无新迁移）

1. Dashboard 进入**测试项目** → 左侧 **SQL Editor** → **New query**。
2. 依次打开本仓库 `supabase/migrations/` 下文件（按文件名升序），逐个复制全文、点击 **Run**，确认成功后再下一个：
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
3. 说明：这些文件与生产同一套架构/权限；没有本次新增迁移。若用 `psql`，请使用测试项目的连接串并逐文件执行（文件内自带 `begin; ... commit;`）。
4. 迁移后验证（SQL Editor 执行）：
   ```sql
   select table_name
     from information_schema.tables
    where table_schema = 'fp_account'
    order by table_name;
   -- 预期 7 张：attempts, invite_audit, invite_outbox, invite_requests, invited_emails, profiles, uid_registry

   select relname, relrowsecurity
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'fp_account' and c.relkind = 'r'
    order by relname;
   -- 预期 relrowsecurity = true

   select to_regclass('public.fp_alpha_review_requests') as review_table;

   select proname
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and proname in ('fp_account_take_limit','fp_account_read','fp_account_write','fp_account_nickname',
                      'fp_account_is_invited','fp_account_invite_check','fp_account_require_invited_token',
                      'fp_account_allow_invited_user','fp_account_deny_direct_auth_email')
    order by proname;
   -- 预期 9 个函数都存在
   ```

### 3.3 插入测试邀请名单（只插测试邮箱）

在 SQL Editor 执行（替换为负责人可控测试邮箱；不要写真实用户）：

```sql
insert into fp_account.invited_emails(email)
values ('<TEST_INVITED_EMAIL_1>'),
       ('<TEST_INVITED_EMAIL_2>')
on conflict (email) do nothing;

select email, created_at from fp_account.invited_emails order by email;
```

后续测试后如需清理，可删除测试邀请（只操作测试项目）：

```sql
delete from fp_account.invited_emails
 where email in ('<TEST_INVITED_EMAIL_1>', '<TEST_INVITED_EMAIL_2>');
```

### 3.4 配置 Auth Hooks（必须与生产同一边界）

1. Dashboard → **Authentication** → **Hooks**（若新版界面在 **Authentication → Auth Hooks**）。
2. 依次配置并启用：
   - **Custom Access Token Hook**：选择 `public.fp_account_require_invited_token` → Enable/Save。
   - **Before User Created Hook**：选择 `public.fp_account_allow_invited_user` → Enable/Save。
   - **Send Email Hook**：选择 `public.fp_account_deny_direct_auth_email` → Enable/Save。
3. 确认三个 Hook 状态均为 Enabled；不要禁用它们来绕过邀请限制。

### 3.5 配置 Google / Email Provider 与 Authorized Client IDs

1. **Authentication → Providers → Google**：
   - 打开 **Enable Sign in with Google**。
   - **Client ID**：填参数表 `<WEB_CLIENT_ID>`（Web application Client ID）。
   - **Client Secret**：填参数表 `<WEB_CLIENT_SECRET>`（从密码库复制）。
   - 如界面有 **Authorized Client IDs**（额外受众白名单）：加入 `<WEB_CLIENT_ID>`（以及任何未来接受为 `aud` 的 ID；当前 Android `aud` 就是 Web Client ID，**不要**误把 Android Client ID 当成唯一 aud）。
   - 如界面有 **Skip nonce checks**：必须保持 **关闭（OFF）**。
   - 保存。
2. **Authentication → Providers → Email**：按需要保持 Enable；Confirm email 保持开启；不启用匿名、电话等未使用方式。
3. **Authentication → URL Configuration**：
   - **Site URL**：填预览分支地址（如 `https://development-unified-account.food-passport-preview.pages.dev`）。
   - **Redirect URLs**：添加 `https://development-unified-account.food-passport-preview.pages.dev/api/account/oauth-callback*`（注意星号只放开回调路径，不放开整个域名）。如预览域名以 Access 保护，Web 回调测试需先在浏览器完成 Access 登录（Android 原生 ID Token 登录不需要此回调）。

### 3.6 配置 Sessions / Token 与并发刷新

1. Dashboard → **Authentication → Sessions**（不同版本可能在 Authentication → Configuration/Sessions）：
   - **JWT expiry / Access token expiry**：建议 `900` 秒（15 分钟；BFF `expiresIn` 会钳制到 1–3600）。
   - **Refresh token rotation**：开启。
   - **Refresh token reuse interval**：**保持默认 10 秒（不要改成 0）**。Supabase 官方说明默认 10 秒用于容忍并发/重试；设为 0 会让偶发并发刷新触发整会话吊销。BFF 本身不缓存 Refresh Token，客户端 Android 已有单飞 Mutex 避免并发刷新。
   - **Refresh token lifetime**：按产品策略设 7–30 天。
   - **Single session per user**：联调期间保持 **关闭**（否则 Web 登录会踢掉手机，无法验证“三端同 UID 同时在线”）。
   - 如启用了 “Refresh token reuse detection”，保持开启。
2. 说明：旧 Refresh Token 在 10 秒 reuse interval 内重放，Supabase 可能返回当前有效 token 而不报错；超过 interval 重放会触发重用检测并吊销 Token Family。BFF 会把 Supabase 的失效响应映射为 `401 session_expired`。

### 3.7 复制测试项目 API 密钥

1. Dashboard → 测试项目 → **Project Settings → API**（或 **API Keys**）。
2. 记录/复制到密码库：
   - **Project URL**：`https://<TEST_REF>.supabase.co`
   - **Publishable key**：`sb_publishable_...`（可公开，仅测试项目）
   - **Secret key / service_role key**：`sb_secret_...` 或 legacy `service_role` JWT（**仅服务端秘密**）
3. 不要把任何 key 写入仓库或 Android App；Android 仍通过 Cloudflare BFF 访问，不直连 Supabase。

### 3.8 Supabase 侧验证

- SQL 验证：第 3.2 节查询结果符合预期；`invited_emails` 只有测试邮箱。
- 在 SQL Editor 核对 Hook 函数仍存在且仅授权给 `supabase_auth_admin`（可复用现有 `docs/AUTH-SECURITY-ACCEPTANCE.md` 中的权限查询）。
- 直连防绕过快速检查（可选）：使用测试项目 Publishable key 对未受邀测试邮箱请求 `POST https://<TEST_REF>.supabase.co/auth/v1/signup`，应因 Before User Created Hook 返回 403；到 **Authentication → Users** 确认无新增用户。不要用真实用户邮箱测试。
- **回滚**：测试项目可整体 **Pause/Delete**，只影响测试数据；删除后从 Google Cloud 的 Web Client 中移除测试回调 URI，并在 Cloudflare 预览项目移除/关闭测试环境变量（见第 5.5 节）。生产 Supabase 从未改动。

---

## 4. 获取 Android Debug / Release SHA-1 与客户端配置

### 4.1 获取 Debug SHA-1（当前联调用）

1. 打开 PowerShell，进入 Android 仓库：
   ```powershell
   cd D:\projects\culipassia-android
   ```
2. 首选 Gradle 签名报告：
   ```powershell
   .\gradlew.bat signingReport
   ```
   在输出中找到 `Variant: debug`（模块 `:app`）下的 `SHA1: XX:XX:...`。当前 Debug 包名为 `com.culipassia.app.debug`（`applicationIdSuffix = ".debug"`）。
3. 若 `signingReport` 未列出 Debug 证书，直接查自动生成的 Debug keystore：
   ```powershell
   keytool -list -v -keystore "$env:USERPROFILE\.android\debug.keystore" -alias androiddebugkey -storepass android -keypass android
   ```
   找到 `SHA1:` 一行，复制 20 组冒号分隔的十六进制值。默认 Debug keystore 只用于开发，不能用于正式发布。
4. 将此 SHA-1 填入 **Google Cloud → Credentials → Android Debug OAuth Client ID**（第 2.4 节），并确认包名是 `com.culipassia.app.debug`。

### 4.2 配置 Android Debug 的 Web/server Client ID 与预览 API 地址

1. 在**当前用户**的 Gradle 属性文件（Windows：`C:\Users\Administrator\.gradle\gradle.properties`，不存在可创建）添加：
   ```properties
   culipassia.googleServerClientId=<WEB_CLIENT_ID>
   ```
   （必须填 Web/server Client ID，不能填 Android Client ID；建议放用户级文件，不提交仓库。）
2. **需要 Antigravity 先完成的 Debug API 地址参数**：当前 `D:\projects\culipassia-android\app\build.gradle.kts` 将 `API_BASE_URL` 写死为 `https://culipassia.com`。请在 Android 仓库改为读取 Gradle 属性（例如 `culipassia.apiBaseUrl`，仅影响 debug 或作为可覆盖默认值，release 仍为 `https://culipassia.com`），并在用户级 `gradle.properties` 加：
   ```properties
   culipassia.apiBaseUrl=https://development-unified-account.food-passport-preview.pages.dev
   ```
   确认 `MainViewModel` 传入 `CulipassiaAccountApiClient(baseUrl = BuildConfig.API_BASE_URL, ...)` 已使用该值（当前代码已读取 `BuildConfig.API_BASE_URL`）。
3. 重新构建 Debug APK：
   ```powershell
   .\gradlew.bat :app:assembleDebug --console=plain
   ```
   安装前确认 `BuildConfig.API_BASE_URL` 指向预览域名而非生产（可在 Android Studio BuildConfig 或构建产物中核对）。

### 4.3 未来 Release / Play 上架签名的 SHA-1

1. 当前 Android 仓库尚未配置 release `signingConfig`；未来正式签名前需先决定签名方式。
2. **本地/自管理 Release keystore**：
   ```powershell
   keytool -list -v -keystore "<路径>\<release-keystore>.jks" -alias "<alias>"
   ```
   输入密码后复制 `SHA1:`；对应包名 `com.culipassia.app`。
3. **Google Play App Signing（上架后由 Play 管理签名）**：
   - 登录 <https://play.google.com/console> → 选择应用 → **Test and release → Setup → App signing**。
   - 复制 **App signing key certificate** 的 SHA-1（以及如使用 upload key 通过 adb 安装本地 release 时，Upload key certificate 的 SHA-1）。
   - 为每个 SHA-1 在 Google Cloud 创建/登记 **Android** OAuth Client ID，包名均为 `com.culipassia.app`。
4. 把未来所有 Release Android Client ID 追加到 Cloudflare `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS`（逗号分隔），并重启/重新部署预览 Worker；在 Release 真机验证前不要删除 Debug Client ID。
5. **Debug 与 Release 的区别**：Debug 包名 `com.culipassia.app.debug` + Debug keystore SHA-1；Release 包名 `com.culipassia.app` + Release/Play App Signing SHA-1。两者是不同的 Android OAuth Client ID；不要混填，否则 Google 返回 `DEVELOPER_ERROR` / 凭据失败。

---

## 5. Cloudflare Pages 与 Access 操作（仅预览项目）

**登录后台**：<https://dash.cloudflare.com/>，选择账号 → **Workers & Pages** → 项目 **`food-passport-preview`**。

> 先确认：本教程只改 `food-passport-preview` 的 **Preview** 环境；不要修改 `food-passport`（生产）项目的任何变量、部署或域名。
> 当前 `food-passport-preview` 的 Preview 环境没有账户变量；添加后，所有该项目的分支预览都会指向测试后端（仅测试数据），不会指向生产。

### 5.1 添加 Preview 环境变量

1. 进入项目 `food-passport-preview` → **Settings** → **Variables and Secrets**（或 **Environment variables**）。
2. 选择 **Preview** 环境（不是 Production）→ **Add variable / Add secret**。逐条填写：

| 变量名 | 值 | 类型 |
| --- | --- | --- |
| `ACCOUNT_ENABLED` | `true` | Plain text |
| `ACCOUNT_NATIVE_ENABLED` | `true` | Plain text |
| `ACCOUNT_GOOGLE_ENABLED` | `true` | Plain text |
| `ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` | `<WEB_CLIENT_ID>` | Plain text |
| `ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS` | `<ANDROID_DEBUG_CLIENT_ID>`（未来追加 Release IDs，逗号分隔） | Plain text |
| `ACCOUNT_PASSWORD_ENABLED` | `false`（首次 Google 联调；之后可改 `true` 验证密码门槛） | Plain text |
| `ACCOUNT_INVITE_DB_ENABLED` | `true` | Plain text |
| `ACCOUNT_PILOT_EMAILS` | `<TEST_INVITED_EMAIL_1>`（可加第 2 个测试邮箱，逗号分隔） | Secret |
| `ACCOUNT_AUTH_MAIL_HOOK_READY` | `true` | Plain text |
| `ACCOUNT_EMAIL_DELIVERY` | `resend-api` | Plain text |
| `ACCOUNT_EMAIL_FROM_DOMAIN` | `culipassia.com`（或现有已验证发信域） | Plain text |
| `ACCOUNT_EMAIL_UI_ENABLED` | `false` | Plain text |
| `RESEND_API_KEY` | 负责人 Resend key（仅向测试邮箱发信） | Secret |
| `ACCOUNT_RATE_SECRET` | 第 1 节新生成的测试专用 32+ 字符随机串 | Secret |
| `SUPABASE_URL` | `https://<TEST_REF>.supabase.co` | Plain text |
| `SUPABASE_PUBLISHABLE_KEY` | 测试项目 Publishable key | Plain text |
| `SUPABASE_SERVICE_ROLE_KEY` | 测试项目 Secret/service_role key | Secret |
| `ACCOUNT_TEST_MODE` | `true` | Plain text |
| `ACCOUNT_TEST_SUPABASE_URL` | `https://<TEST_REF>.supabase.co`（必须与 SUPABASE_URL 完全一致） | Plain text |
| `ALPHA_REVIEW_DB_ENABLED` | `true`（若测试 review） | Plain text |
| `RESTRICTED_SITE_PASSWORD` | 新的测试 Basic Auth 密码（32+ 字符，管理员预览用） | Secret |

3. 已有的 `FOOD_PASSPORT_BUILD_CLOUD_PREVIEW=1`、`FOOD_PASSPORT_DEV_PUBLISHABLE_KEY` 保留不动。
4. 点击 **Save**。环境变量保存后不会自动进入已有部署：打开 **Deployments** → 对 `development/unified-account-api` 最新预览部署点 **Retry deployment**（或推送一个空提交/文档提交触发重新构建）。等待预览部署状态 `success`。
5.  **为什么需要 `ACCOUNT_TEST_MODE=true` + `ACCOUNT_TEST_SUPABASE_URL`**：服务端默认只允许生产 Supabase 主机；只有显式测试模式且 `ACCOUNT_TEST_SUPABASE_URL` 与 `SUPABASE_URL` 完全一致的合法 `*.supabase.co` HTTPS 源，才允许使用测试项目。把测试项目切回生产地址或去掉这两个变量，`liveConfig` 会拒绝配置（fail-closed）。

### 5.2 配置 Cloudflare Access 公共路径例外（仅 `/api/account/*`）

当前预览站被 Cloudflare Access 整体保护（匿名访问返回 302）。为了让 Android 真机调用 BFF，必须只对预览域名的 `/api/account/*` 关闭 Access 登录要求，其他页面保持保护：

1. 登录 <https://one.dash.cloudflare.com/>（Zero Trust 控制台）→ **Access controls** → **Applications**（旧菜单 **Access → Applications**）。
2. 找到覆盖 `development-unified-account.food-passport-preview.pages.dev`（或所选预览域名）的 **Self-hosted** 应用，点击右侧菜单 → **Edit**。
3. 进入 **Destinations** → **Public path overrides** → **Manage public paths**。
4. 在该 hostname 下输入 pattern：`/api/account/*` → **Add path pattern**（注意大小写与斜杠；`*` 匹配该路径下所有 `/api/account/status`、`google-id-token`、`token-refresh`、`session` 等）。只加这一条，不要加 `/`、`/admin/*` 或 `/*`。
5. **Apply** → **Save**。
6. 验证（PowerShell 或浏览器无痕）：
   ```powershell
   # 应返回 JSON（不再 302）——这是 BFF 自己的 status
   curl.exe -i https://development-unified-account.food-passport-preview.pages.dev/api/account/status
   # 预期包含 "available":true,"nativeBearerEnabled":true,"nativeGoogleIdTokenEnabled":true
   # 根页面仍应 302 到 Cloudflare Access 登录
   curl.exe -I https://development-unified-account.food-passport-preview.pages.dev/
   ```
   若 status 返回 `available:false`：重新检查第 5.1 节变量（类型、Preview 环境、重新部署）；若返回 302：检查 Public path override 是否保存/匹配了正确 hostname。
7. 该例外只对预览域名生效。**绝不要给 `culipassia.com` / `foodpassport.net` 或 `food-passport` 生产项目添加公共路径例外。** 测试结束可按第 5.5 节移除该 override。

### 5.3 清理/规避历史高风险预览

`food-passport` 生产项目的 Preview 环境仍配置生产 Supabase。本轮不改，但建议负责人尽快：
- 在 `food-passport` → **Deployments** 删除历史 Preview 部署（如 `alpha01-qa` 的 `5f9f84ca...`、`341c8b7a...` 等）；或
- 将其 Preview 环境 `ACCOUNT_ENABLED` 设为 `false`（或改为测试后端），避免授权用户误用旧预览写入生产数据。
在清理前，**任何人不要打开或使用这些 `food-passport-dyk.pages.dev` 的 Preview 地址做账户登录/写入测试**。

### 5.4 配置成功验证（后台与接口）

1. Cloudflare 预览项目 Preview 变量表里 `SUPABASE_URL` / `ACCOUNT_TEST_SUPABASE_URL` 均为 `https://<TEST_REF>.supabase.co`，不是 `ntlovpzuiurbhfnxgbql.supabase.co`。
2. `GET https://development-unified-account.food-passport-preview.pages.dev/api/account/status` 返回 200 且 `available:true`、`nativeBearerEnabled:true`、`nativeGoogleIdTokenEnabled:true`。
3. 负向验证：临时把 `ACCOUNT_NATIVE_ENABLED` 改为 `false` 并重试部署后，`status` 两开关为 `false`，`POST /api/account/google-id-token` 返回 `503 {"error":"account_unavailable"}`（测试完再改回 `true`）。
4. 在测试 Supabase SQL Editor 检查 `auth.users` 初始为空，`fp_account.profiles` 为空；完成真机登录后再出现测试账号记录（证明没有写生产）。
5. 生产端只读核对 `https://culipassia.com/api/account/status` 仍为旧字段（不含 native 字段），`https://culipassia.com/version.json` 仍为 RC6.25 build `3eac4deead7ae5df6c32`。

### 5.5 回滚步骤（预览配置）

按影响从小到大：
1. **只关原生 API**：Cloudflare `food-passport-preview` → Preview 变量把 `ACCOUNT_NATIVE_ENABLED=false`（或删除）→ Save → Retry deployment。原生入口立即返回 503，Web 不受影响。
2. **完全关闭预览账户后端**：把 `ACCOUNT_ENABLED=false`（或删除全部 `ACCOUNT_*` / `SUPABASE_*` 测试变量）→ Save → Retry deployment；预览站账户 API 不可用（回到当前状态），不会连接任何数据库。
3. **恢复 Access 保护**：Zero Trust → Access controls → Applications → 预览应用 → Edit → Destinations → Public path overrides → 移除 `/api/account/*` → Apply → Save；验证 `/api/account/status` 重新 302。
4. **移除 Android/Google 测试配置**：从用户级 `gradle.properties` 移除 `culipassia.apiBaseUrl`（如不再联调预览）与测试 `culipassia.googleServerClientId`；在 Google Cloud 如不再需要，删除测试 Android Debug OAuth Client ID、从 Web Client 移除测试 Supabase 回调 URI。
5. **清理测试后端**：Supabase Dashboard → 测试项目 → Settings → General → **Pause/Delete project**（仅删测试数据；确认项目 ref 不是 `ntlovpzuiurbhfnxgbql`）。生产 Supabase 无任何变更可回滚。
6. 代码回滚：本分支仅在 `development/unified-account-api`；未合并到 RC6.26 或 `main`，无需回滚生产站点。若需撤销分支提交：按 `git revert` 回退本分支提交，不触碰 `development/hk-mo-tw-l4-classification`。

---

## 6. 真机端到端联调流程（配置完成后）

与 Antigravity 配合，使用**已改 Debug API 地址**的 Android Debug APK + 测试 Google 账号 + 测试 Supabase 后端：

1. 安装 Debug APK；确认其 `API_BASE_URL` 指向预览域名、`GOOGLE_SERVER_CLIENT_ID` 为 Web Client ID；测试机 Google Play services 可正常弹出 Credential Manager。
2. 未受邀测试 Google 账号点击 Google 登录 → 应返回 `invite_required`；测试 Supabase Auth Users 不新增；Android 不崩溃、无 Token 日志。
3. 受邀测试账号登录：
   - 抓包/日志（调试本地，不写入公开记录）确认请求为 `POST /api/account/google-id-token`，无 Cookie，响应 `200` 含 `accessToken`/`refreshToken`/`user.uid`（10 位数字）；
   - 记录 `user.id`（UUID）与 `uid`；
   - 测试 Supabase `fp_account.profiles` 出现该测试用户 1 行，`uid_registry` 对应该 UID；`auth.users` 只有该 Google 测试账号。
4. 同一 Google 账号在测试后端 Web 端（如需要）或在本地 `handleAccount`/测试脚本验证同一 `user.id`、同 UID、同 snapshot；修改收藏/打卡后双向同步；检查 `revision` 递增、冲突重试不丢数据。
5. 等待 Access Token 接近过期（15 分钟）或临时在测试项目把 JWT expiry 调短（如 300s，仅测试项目）：Android 应单飞调用 `/token-refresh` 成功轮换；旧 Refresh Token 超过 reuse interval 重放返回 `401 session_expired`。
6. 从测试 Supabase `fp_account.invited_emails` 删除该测试邮箱：已发 Access Token 到期后刷新失败；RPC 读写立即被 `fp_account_is_invited()` 拒绝；BFF `locale`/`password-*`/`delete-code` 返回 `403 invite_required`。
7. Android 登出 → `/api/account/logout` 返回 `signedOut:true`，仅当前设备会话被撤销（scope=local），其他设备/Web 测试会话仍有效。
8. 检查 Cloudflare/Supabase/Android 日志：无 Token、Authorization、nonce、OTP、challengeToken、测试邮箱明文泄漏；不要在报告中粘贴真实 Token。
9. 记录真机型号、Android 版本、APK 构建源提交、测试 Supabase ref、预览部署 ID、每步结果到验收报告；未通过项不得标记完成。

---

## 7. 常见问题与检查表

| 现象 | 优先检查 |
| --- | --- |
| `/api/account/status` 返回 302 | Cloudflare Access Public path override 未保存/域名不需匹配；确认访问的是预览域名而不是生产域名 |
| `status.available=false` / 503 `account_unavailable` | Preview 环境变量是否填在 Preview 而非 Production；`ACCOUNT_ENABLED=true`、`ACCOUNT_RATE_SECRET` ≥32、Resend/Supabase/邮件配置齐全；`ACCOUNT_TEST_MODE=true` 且 `ACCOUNT_TEST_SUPABASE_URL === SUPABASE_URL`（https、无路径）；保存后是否重试部署 |
| `nativeGoogleIdTokenEnabled=false` | `ACCOUNT_NATIVE_ENABLED=true`、`ACCOUNT_GOOGLE_ENABLED=true`、`ACCOUNT_GOOGLE_ID_TOKEN_AUDIENCES` 非空、`ACCOUNT_GOOGLE_ANDROID_CLIENT_IDS` 非空 |
| Google 登录 401 `invalid_credentials` | 检查 token 的 `aud` 是否 Web Client ID、`azp` 是否 Debug Android Client ID、`nonce` 是否 `SHA-256(rawNonce)` 十六进制；检查 Google Cloud Android 包名 `com.culipassia.app.debug` 与 SHA-1 是否与 Debug keystore 一致；检查系统时间 |
| DeveloperError / 凭据失败 | `setServerClientId` 填了 Android Client ID；或包名/SHA-1 不匹配 Debug keystore；或 Google Cloud 未登记 Debug SHA-1 |
| 403 `invite_required` | 测试邮箱未加入 `fp_account.invited_emails`；或邀请刚被移除；检查测试项目 SQL |
| 刷新后突然要求重新登录 | 是否把 Supabase reuse interval 设为 0；是否 Android 并发刷新未单飞；是否旧 Refresh Token 在 reuse interval 外被重放触发重用检测 |
| `status.available=true` 但登录写入了生产 | 立即停止联调；核对 Preview `SUPABASE_URL`、`ACCOUNT_TEST_MODE`、`ACCOUNT_TEST_SUPABASE_URL` 与测试 Supabase ref；查看是否误访问了 `food-passport` 旧预览地址 |

**联调前最终检查（全部打勾才可开始真机写入测试数据）**：
- [ ] 使用的是测试 Supabase 项目 `<TEST_REF>`，不是 `ntlovpzuiurbhfnxgbql`。
- [ ] `food-passport-preview` Preview 环境变量全部配置，Production 未动；`food-passport` 生产项目未动。
- [ ] Access 仅对预览域名 `/api/account/*` 加 public path override，`/` 仍 302。
- [ ] `/api/account/status` 返回 200 且两个 native 开关为 true。
- [ ] Google Cloud 同一现有项目：Web Client 加了测试回调；Debug Android Client 包名 `com.culipassia.app.debug` + Debug SHA-1；Android App `GOOGLE_SERVER_CLIENT_ID` 是 Web Client ID。
- [ ] 测试 Supabase 迁移、Hooks、Google Provider、测试邀请邮箱、Sessions 配置完成；测试账号为测试专用。
- [ ] Android Debug 包 `API_BASE_URL` 指向预览域名，绝非 `https://culipassia.com`。
- [ ] 已阅读第 5.5 节回滚步骤并确认可立即关闭预览变量/删除测试项目。
