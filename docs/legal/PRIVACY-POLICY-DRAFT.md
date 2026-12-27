# Culipassia 隐私政策草案（三语）

状态：**Alpha 0.1 RC6.22 审核草案，不生效**。\
日本語：**Alpha 0.1 RC6.22 確認用草案、未発効**。\
English: **Alpha 0.1 RC6.22 review draft, not in effect**.\
【待负责人确认／要確認／OWNER TO CONFIRM】运营主体及地址、正式生效日期、保留期限、数据处理地点与跨境安排。
适用站点：`https://culipassia.com/`。联系方式：`support@culipassia.com`。

### Alpha 数据处理补充条款（三语）

**中文**：Alpha 全站及预览均受访问白名单保护。Cloudflare Access 处理获准邮箱、验证会话和安全日志。Google 登录仅用于认证身份和邮箱，并通过 Supabase Auth 建立会话；不请求 Gmail、Drive 或联系人内容。我们将 Google 身份数据用于登录、账户关联和必要的安全防护，不用于广告、出售或无关画像。账户删除会移除 Auth 用户、账户档案及其关联审核申请。邀请名单、邀请审计与邮件发送记录可独立于账户存在；删除账户并不自动撤销收到的邀请。需删除邀请记录或邮件记录，可联系隐私邮箱。备份会按待确认的轮换期限保留，并在恢复时防止已删除账户被恢复到服务。

**日本語**：Alpha サイトとプレビューは許可リストによるアクセス制限を設けています。Cloudflare Access は許可されたメールアドレス、認証セッション、安全管理ログを処理します。Google ログインは本人確認とメールアドレスの確認に使用し、Supabase Auth がセッションを確立します。Gmail、Drive、連絡先の内容は要求しません。Google の認証情報はログイン、アカウントの関連付けおよび必要な安全管理にのみ利用し、広告、販売または無関係なプロファイリングには利用しません。アカウント削除により認証ユーザー、アカウント記録および関連する審査申請が削除されます。招待リスト、招待監査、メール送信記録はアカウントと独立して存在する場合があり、削除によって招待が自動取消されることはありません。これらの削除はプライバシー窓口へご連絡ください。バックアップは確認予定の更新周期に従って保存し、復元時に削除済みアカウントがサービスへ復活しないよう管理します。

**English**: The Alpha site and previews are restricted by an access allowlist. Cloudflare Access processes authorized email addresses, verification sessions and security logs. Google sign-in is used for identity and email authentication, and Supabase Auth establishes the session. We do not request Gmail, Drive or contacts content. Google identity data is used for sign-in, account association and necessary security, with no advertising, sale or unrelated profiling. Account deletion removes the Auth user, account profile and associated review submissions. Invitation lists, invitation audit records and email delivery records may exist independently of the account. Deleting an account does not automatically revoke an invitation. Requests concerning these records may be directed to the privacy contact. Backups are kept under a rotation period to be confirmed, with restoration procedures to prevent deleted accounts from returning to service.

---

## 中文（zh-CN）

### 1. 适用范围

本政策说明 Culipassia 在游客模式、受邀账户、邮箱验证码登录、可选的邮箱密码登录、护照同步、离线缓存和问题反馈中如何处理信息。Alpha 0.1 账户仅向受邀测试邮箱开放。

### 2. 本机保存的信息

游客模式不要求邮箱。以下信息按功能保存在浏览器 IndexedDB、localStorage 或 Cache Storage 中：

- 界面语言、城市、饮食偏好和筛选状态；
- 护照、印章、收藏、到访日期、备注和设置；
- 用户主动选择的照片（仅保留在本机，不上传）；
- 一个防止重复自动请求定位的布尔标记。

清除站点数据、使用无痕模式或更换设备可能导致本机记录丢失。请先导出 JSON 备份。网站首次访问时会在浏览器允许的情况下自动请求定位；已授权时获取当前位置，拒绝后不再自动请求，可在距离功能中主动重试。精确坐标仅在当前页面内存中保存，用于本机近似距离计算，不写入本机存储或上传；与定位有关而写入本机存储的仅是该防重复请求布尔标记（存储受限时仅保留在内存中）。不会根据位置自动切换城市或限制目录；拒绝定位或获取失败不影响浏览及其他功能。

离线缓存只包含构建后的公开静态资源（页面、脚本、样式、目录和护照美术），不包含账户 API 响应、会话 Cookie、密码、照片或同步记录。缓存按站点来源和构建版本隔离；退出账户不会删除游客本机记录。

### 3. 账户与认证信息

受邀账户可能处理：

- 邮箱地址和昵称；
- 六位邮箱验证码及其签发、过期和一次性使用状态；
- 会话 Cookie（Secure、HttpOnly、SameSite）；
- 同步的护照、国家及地区章、地方特色料理章，以及启用后的地理分区/大洲纪念章记录、收藏、到访日期、餐厅标识、备注和偏好；
- 永久 UID，例如 `1234567890`；
- 限流所需的、使用服务端密钥哈希后的邮箱和 IP 标识；
- 可选密码的认证结果。密码由 Supabase Auth 处理；Culipassia 的 Pages 服务端不保存明文密码，也不自建密码哈希。

启用 Google 登录时，Google 与 Supabase Auth 处理授权、账户身份和邮箱，既有账户 UID 保持不变。用户主动提交的纠错、商家认证申请和反馈，可包含账户标识、餐厅 ID、填写的说明及审核状态和时间，仅限授权管理员处理。请勿提交密码、个人证件或与审核无关的个人信息。选择邮件渠道时，邮件由邮件服务商处理。

地方特色料理章目前暂停收藏入口；此前已获得的印章、已盖入护照的位置及其记录继续保留，不因暂停删除。地理分区纪念章和大洲纪念章仍是独立收藏接口，正式规则启用前不会发放。

账户删除后，邮箱、昵称、同步记录和认证用户按删除流程清除。为防止 UID 被重新分配给他人，`uid_registry` 会保留已退休 UID 及退休时间，但不再关联邮箱或账户。用户导出的备份、浏览器本机记录和依法必须保留的服务商日志可能仍存在。

### 4. 服务提供商

- Cloudflare Pages / Workers：受限站点、同源账户 API、访问保护和 Turnstile 人机验证。
- Supabase Auth：邮箱验证、会话、可选的密码认证和 Auth Hook。
- Supabase PostgreSQL（东京区域）：昵称、同步记录、受邀名单、限流计数和 UID 注册表。
- Resend：发送验证码、密码重置和删除确认邮件。

供应商可能为交付、安全和滥用防护处理必要的访问日志。除法律要求、安全响应或用户授权外，不出售个人信息，不用于广告画像。

### 5. 密码与 Turnstile

启用密码登录后，密码通过 Pages 同源接口提交给 Supabase Auth 校验。服务端仅接收认证结果，不记录密码。设置或修改密码时可能要求当前密码；忘记密码通过邮箱 recovery 验证码完成。

启用 Turnstile 时，Cloudflare 可能处理浏览器指纹、IP 和挑战结果，用于区分自动请求。Turnstile token 一次性使用；Pages OTP 与 Supabase 密码登录分别校验，不会重复使用同一 token。

### 6. 保留期限（待确认）

- 验证码：600 秒，一次性；
- 限流计数：短期滚动窗口；
- 会话：按 Supabase 会话策略和 Cookie 有效期；
- 同步记录：账户存续期间，删除账户后按删除流程清除；
- 暂停期间的地方特色料理章记录：随账户或本机记录保留，不因暂停删除；
- 已退休 UID：长期保留，仅用于防止复用，不关联邮箱；
- 服务商日志：按供应商政策及法律要求。

正式保留期限需在启用前确认并更新本政策。

### 7. 用户权利

用户可在账户中心导出、更正昵称、退出或删除账户。访问、更正、删除、撤回同意、反对处理及投诉请联系 `support@culipassia.com`。一般反馈使用 `feedback@culipassia.com`；不要在公开 Issue 中填写个人资料。适用法律赋予的权利不因本草案受限。

### 8. 安全

采用受限访问、同源校验、HttpOnly Cookie、受邀名单、限流、Turnstile、数据库 RLS、最小权限函数和密钥隔离。任何系统都不能保证绝对安全；发现漏洞请通过私密渠道报告，不要公开利用细节。

### 9. 儿童、国际传输与变更

Alpha 0.1 不面向儿童单独设计，也不主动收集儿童数据。服务商可能在不同国家处理数据，具体地点和传输机制待确认。政策更新会在站点公布；重大变更会在合理范围内提示。草案不构成最终法律意见。

---

## 日本語（ja-JP）

### 1. 適用範囲

本ポリシーは、Culipassia のゲスト利用、招待アカウント、メール確認コード、任意のメールパスワード、パスポート同期、オフラインキャッシュ、フィードバックにおける情報の取扱いを説明します。Alpha 0.1 のアカウントは招待されたテスト用メールアドレスに限られます。

### 2. 端末内に保存される情報

ゲスト利用にメールアドレスは不要です。次の情報は機能に応じてブラウザの IndexedDB、localStorage、Cache Storage に保存されます。

- 表示言語、都市、食事条件、フィルター状態
- パスポート、スタンプ、お気に入り、訪問日、メモ、設定
- 利用者が選択した写真（端末内のみ、アップロードなし）
- 位置情報の自動要求の重複を防ぐためのブール値のフラグ

サイトデータの削除、プライベートモード、端末変更により記録が失われる場合があります。事前に JSON バックアップを書き出してください。初回訪問時に、ブラウザーが許可する場合は位置情報を自動的に要求し、許可済みの場合は現在地を取得します。拒否後は自動要求を繰り返さず、距離機能から再試行できます。正確な座標は現在のページのメモリー内にのみ保持し、端末内の距離計算に使用します。端末に保存したり送信したりせず、位置情報に関して端末に保存するのは重複した自動要求を防ぐための上記のブール値のフラグのみです（ストレージが制限されている場合はメモリー内のみ）。位置による都市の自動切替や一覧の制限は行いません。位置情報を拒否した場合や取得に失敗した場合も、閲覧やその他の機能は利用できます。

オフラインキャッシュには、ビルド済みの公開静的資産（ページ、スクリプト、スタイル、店舗データ、パスポート画像）のみを含み、アカウント API の応答、セッション Cookie、パスワード、写真、同期記録は含みません。キャッシュはオリジンとビルド単位で分離され、ログアウトしてもゲストの端末内記録は削除されません。

### 3. アカウントと認証情報

招待アカウントでは次の情報を処理する場合があります。

- メールアドレス、ニックネーム
- 6桁の確認コード、発行・有効期限・一度限りの使用状態
- セッション Cookie（Secure、HttpOnly、SameSite）
- 同期されたパスポート、国・地域スタンプ、地方料理スタンプ、有効化後の地理分区・大陸記念スタンプ記録、お気に入り、訪問日、店舗 ID、メモ、設定
- 永久 UID（例：`1234567890`）
- レート制限のための、サーバー鍵でハッシュ化したメールアドレスと IP 識別子
- 任意パスワードの認証結果。パスワードは Supabase Auth が処理し、Culipassia の Pages サーバーは平文パスワードを保存せず、独自のハッシュも保持しません。

Google ログインを有効にした場合、Google と Supabase Auth が認可、アカウント識別情報、メールアドレスを処理します。既存アカウントの UID は維持されます。利用者が送信した店舗情報の訂正、店舗認証申請、フィードバックでは、アカウント識別子、店舗 ID、説明、審査状況と日時を権限のある管理者のみが扱います。パスワード、本人確認書類、審査に不要な個人情報は送信しないでください。メールで連絡する場合はメールサービス事業者が処理します。

地方料理スタンプは現在コレクション入口を一時停止しています。既に取得したスタンプ、パスポートに押印済みの位置および記録は保持され、停止によって削除されません。地理分区記念スタンプと大陸記念スタンプは独立したコレクションインターフェースであり、正式なルール有効化前は発行されません。

アカウント削除後、メールアドレス、ニックネーム、同期記録、認証ユーザーは削除フローで消去されます。UID の再利用を防ぐため、`uid_registry` は退職済み UID と退職日時を保持しますが、メールアドレスやアカウントには紐付けません。利用者が書き出したバックアップ、端末内記録、法令上必要な事業者ログは残る場合があります。

### 4. サービス提供者

- Cloudflare Pages / Workers：制限付きサイト、同一オリジン API、アクセス保護、Turnstile
- Supabase Auth：メール確認、セッション、任意のパスワード認証、Auth Hook
- Supabase PostgreSQL（東京）：ニックネーム、同期記録、招待リスト、レート制限、UID レジストリ
- Resend：確認コード、パスワード再設定、削除確認メール

事業者は配信、安全、不正利用防止のために必要なアクセスログを処理する場合があります。法令、安全対応、利用者の同意がない限り、個人情報を販売せず、広告プロファイリングに使用しません。

### 5. パスワードと Turnstile

パスワードログインを有効にすると、パスワードは Pages の同一オリジン API から Supabase Auth に送られ検証されます。サーバーは認証結果のみを受け取り、パスワードを記録しません。設定・変更時に現在のパスワードを求める場合があります。忘れた場合はメールの recovery コードで再設定します。

Turnstile を有効にすると、Cloudflare はブラウザ情報、IP、チャレンジ結果を自動リクエストの判別に使用する場合があります。Turnstile token は一度限りで、Pages の OTP と Supabase のパスワードログインで同じ token を重複使用しません。

### 6. 保存期間（未確定）

- 確認コード：600 秒、一度限り
- レート制限：短期のローリング期間
- セッション：Supabase のセッション方針と Cookie 有効期限
- 同期記録：アカウント存続中。削除後は削除フローで消去
- 停止期間中の地方料理スタンプ記録：アカウントまたは端末内記録として保持し、停止によって削除しない
- 退職済み UID：再利用防止のため長期保持。メールアドレスとは非紐付け
- 事業者ログ：各社方針と法令に従う

正式な保存期間は有効化前に確定し、本ポリシーを更新します。

### 7. 利用者の権利

アカウントセンターでエクスポート、ニックネーム訂正、ログアウト、削除ができます。アクセス、訂正、削除、同意撤回、異議、苦情は `support@culipassia.com` へ。一般の報告は `feedback@culipassia.com` へ。公開 Issue に個人情報を書かないでください。適用法令上の権利は本草案により制限されません。

### 8. 安全

制限付きアクセス、同一オリジン検証、HttpOnly Cookie、招待リスト、レート制限、Turnstile、RLS、最小権限関数、鍵の分離を採用します。完全な安全は保証できません。脆弱性は非公開の窓口へ報告してください。

### 9. 児童、国際移転、変更

Alpha 0.1 は児童向けに設計されておらず、児童データを積極的に収集しません。事業者により国外で処理される可能性があり、場所と移転手段は確認中です。変更はサイトで公表し、重要変更は合理的な範囲で通知します。本草案は最終的な法的助言ではありません。

---

## English (en-US)

### 1. Scope

This policy explains how Culipassia handles information in guest mode, invited accounts, email-code sign-in, optional email/password sign-in, passport sync, offline caching, and feedback. Alpha 0.1 accounts are limited to invited test email addresses.

### 2. Information stored on your device

Guest mode does not require an email address. Depending on the feature, the following is stored in browser IndexedDB, localStorage, or Cache Storage:

- interface language, city, dietary preferences, and filter state;
- passports, stamps, favorites, visit dates, notes, and settings;
- photos you choose to add (kept on the device; not uploaded);
- a boolean flag used only to prevent repeated automatic location requests.

Clearing site data, using private browsing, or changing devices may remove local records. Export a JSON backup first. On the first visit, the site automatically requests location when the browser permits it; if permission was already granted, it obtains a current position. After a refusal, it does not repeat the automatic request; you can retry from the distance controls. Precise coordinates are held only in current page memory and used for on-device distance calculations; they are never written to local storage or uploaded. The only location-related item stored on the device is the boolean flag described above to prevent repeated automatic requests (held in memory only if storage is blocked). The site does not automatically switch the city or restrict the catalogue based on location. Refusing location or failing to obtain it does not affect browsing or other features.

The offline cache contains only built public static assets (pages, scripts, styles, catalog data, and passport artwork). It does not contain account API responses, session cookies, passwords, photos, or synced records. Caches are isolated by origin and build version. Signing out does not delete guest records stored on the device.

### 3. Account and authentication data

For invited accounts we may process:

- email address and nickname;
- six-digit email codes and their issuance, expiry, and single-use state;
- session cookies (Secure, HttpOnly, SameSite);
- synced passports, country/region stamps, local-cuisine stamps, and, once enabled, geographic-region/continent memorial records; favorites, visit dates, restaurant identifiers, notes, and preferences;
- a permanent UID such as `1234567890`;
- keyed hashes of email and IP identifiers used for short-lived rate limiting;
- the result of optional password authentication. Supabase Auth processes passwords. The Culipassia Pages server does not store plaintext passwords or maintain its own password hashes.

When Google sign-in is enabled, Google and Supabase Auth process authorization, account identity, and email. Existing account UIDs are preserved. Corrections, merchant verification applications, and feedback submitted by users may contain account identifiers, restaurant IDs, descriptions, review status, and dates, accessible only to authorized administrators. Do not submit passwords, identity documents, or personal information irrelevant to the review. Email submissions are processed by the email providers.

Local-cuisine stamps are currently hidden from the collection entry. Stamps already earned, positions already placed in a passport, and their records remain and are not deleted because of the pause. Geographic-region and continent memorial stamps remain separate collection interfaces and are not issued before their formal rules are enabled.

When an account is deleted, the email address, nickname, synced records, and Auth user are removed through the deletion flow. To prevent a UID from being reassigned, `uid_registry` retains retired UIDs and retirement timestamps without linking them to an email address or account. Backups you exported, local device records, and provider logs required by law may remain.

### 4. Service providers

- Cloudflare Pages / Workers: restricted site, same-origin account API, access protection, and Turnstile.
- Supabase Auth: email verification, sessions, optional password authentication, and Auth hooks.
- Supabase PostgreSQL (Tokyo region): nicknames, synced records, invite list, rate-limit counters, and UID registry.
- Resend: verification, password-reset, and deletion-confirmation email.

Providers may process necessary access logs for delivery, security, and abuse prevention. We do not sell personal information or use it for advertising profiles, except as required by law, for security response, or with your authorization.

### 5. Passwords and Turnstile

When password sign-in is enabled, the password is submitted through the same-origin Pages API to Supabase Auth for verification. The server receives only the authentication result and does not log the password. Setting or changing a password may require the current password. Forgotten passwords are reset with an email recovery code.

When Turnstile is enabled, Cloudflare may process browser signals, IP address, and challenge results to distinguish automated requests. Turnstile tokens are single-use. Pages OTP and Supabase password sign-in validate separate tokens and do not reuse the same token.

### 6. Retention (to be confirmed)

- verification codes: 600 seconds, single use;
- rate-limit counters: short rolling windows;
- sessions: per Supabase session policy and cookie lifetime;
- synced records: while the account exists; removed through the deletion flow;
- local-cuisine stamp records during the pause: retained with the account or device record, not deleted because of the pause;
- retired UIDs: retained long-term to prevent reuse, without email linkage;
- provider logs: per provider policy and legal requirements.

Formal retention periods must be confirmed before enablement and reflected here.

### 7. Your rights

In the account center you can export records, correct your nickname, sign out, or delete your account. For access, correction, deletion, withdrawal of consent, objection, or complaints, contact `support@culipassia.com`. For general feedback use `feedback@culipassia.com`. Do not put personal data in public issues. Rights under applicable law are not limited by this draft.

### 8. Security

We use restricted access, same-origin checks, HttpOnly cookies, an invite list, rate limits, Turnstile, database RLS, least-privilege functions, and key isolation. No system is absolutely secure. Report vulnerabilities privately rather than publishing exploit details.

### 9. Children, international transfers, and changes

Alpha 0.1 is not designed specifically for children and does not actively collect children’s data. Providers may process data in other countries; locations and transfer mechanisms remain under review. Changes will be posted on the site, with reasonable notice for material changes. This draft is not final legal advice.
