export let locale=localStorage.getItem('console-locale')||'zh-CN';
export function setLocale(value){locale=value;localStorage.setItem('console-locale',value);document.documentElement.lang=value;}
const words={
cloudflare_account_permission_denied:['Cloudflare 账户分析权限被拒绝，请核查 Account Analytics Read。','Cloudflare のアカウント分析権限が拒否されました。','Cloudflare account analytics access was denied. Check Account Analytics Read.'],
analytics_rate_limit:['Cloudflare 分析请求达到限额。','Cloudflare 分析のリクエスト制限に達しました。','Cloudflare analytics rate limit reached.'],
analytics_range_limit:['所选期间超过数据集允许的范围。','指定期間がデータセットの制限を超えています。','The selected range exceeds dataset limits.'],
analytics_query_invalid:['Cloudflare 拒绝了查询格式。','Cloudflare がクエリ形式を拒否しました。','Cloudflare rejected the query format.'],
analytics_account_unavailable:['未返回该账户的分析数据。','アカウントの分析データが返されませんでした。','No analytics data was returned for this account.'],
functionsRequests:['Functions 请求量','Functions リクエスト数','Functions requests'],
cloudflare_account_analytics_permission:['需要 Cloudflare Account Analytics 只读权限及账户 ID。','Cloudflare Account Analytics 読み取り権限とアカウント ID が必要です。','Cloudflare Account Analytics read permission and account ID are required.'],
unique_visitors_unavailable:['当前数据源不提供按所选期间去重的 UV。','このデータソースでは期間内のユニーク訪問者を取得できません。','This source does not provide period-deduplicated unique visitors.'],
analytics_no_data:['所选期间没有可确认的分析记录。','指定期間の分析記録を確認できません。','No analytics records were returned for this period.'],
upstream_credentials:['上游凭据无效或缺少读取权限。','接続先の認証情報が無効、または読み取り権限がありません。','Upstream credentials are invalid or lack read access.'],
github_permission_or_rate_limit:['GitHub 权限不足或已达到请求限额。','GitHub の権限不足、またはリクエスト制限です。','GitHub permission denied or rate limited.'],
distributionScope:['国家、地理分区及地方料理分布沿用正式搜索目录规则，仅统计可搜索门店；跨区门店可能属于多个分组。','国・地域・地方料理は正式検索ルールで集計。複数分類に属する店舗があります。','Country, region and local-cuisine distributions use production search rules; a store may belong to multiple groups.'],
dietary:['已核验饮食属性','確認済み食事属性','Verified dietary attributes'],methods:['已核验料理做法','確認済み調理法','Verified cooking methods'],
analytics_retention:['没有完整历史归档，无法提供累计流量。','全履歴がないため累計アクセスは取得できません。','No full-history archive is available for all-time traffic.'],
analytics_dataset_permission:['数据集、套餐或时间范围权限不足。','データセット・プラン・期間の権限が不足しています。','Dataset, plan or date-range access is unavailable.'],
analytics_result_limit:['结果达到查询上限，不能作为完整统计。','結果上限に達したため完全な統計ではありません。','Query result limit reached; totals would be incomplete.'],
web_analytics_permission:['尚未授权 Web Analytics 数据集；HTTP 请求不能替代此指标。','Web Analytics 未認証。HTTP 数で代用しません。','Web Analytics dataset is not authorized; HTTP counts cannot substitute.'],
release_registry_only:['仅有 GitHub 发布登记，实时 Pages 健康未授权。','GitHub の公開記録のみ。Pages のリアルタイム状態は未認証。','GitHub release registry only; live Pages health is not authorized.'],
resend_read_permission:['邮件密钥未配置或缺少读取权限。','メールキー未設定、または読み取り権限がありません。','Mail key is missing or lacks read permission.'],
catalogSource:['正式目录 · 现有营业规则','正式カタログ · 既存の営業条件','Production catalog · existing eligibility rules'],
operations:['运营工作台','運営ワークスペース','Operations workspace'],
overview:['运营总览','運営概要','Overview'],traffic:['网站流量','アクセス解析','Traffic'],users:['用户管理','ユーザー管理','Users'],postcards:['明信片 AI','ポストカード AI','Postcard AI'],catalog:['目录分析','カタログ分析','Catalog insights'],passports:['护照与印章','パスポートとスタンプ','Passports & stamps'],infrastructure:['基础设施','インフラ','Infrastructure'],costs:['费用及额度','料金と利用枠','Costs & quotas'],versions:['版本与系统日志','バージョンとログ','Versions & logs'],
invites:['内测邀请','招待管理','Invitations'],restaurants:['餐厅资料','レストラン情報','Restaurants'],review:['资料审核','情報審査','Review'],audit:['操作日志','操作ログ','Audit log'],
today:['今日','今日','Today'],yesterday:['昨日','昨日','Yesterday'],week:['最近7天','過去7日','Last 7 days'],month:['最近30天','過去30日','Last 30 days'],all:['累计','累計','All time'],
normal:['正常','正常','Healthy'],error:['异常','異常','Error'],unavailable:['不可用','利用不可','Unavailable'],not_connected:['未接入','未接続','Not connected'],
refresh:['刷新','更新','Refresh'],source:['数据来源','データソース','Source'],checked:['最后检查','最終確認','Last checked'],current:['当前存量','現在の記録','Current records'],
pv:['页面浏览量 PV','ページビュー PV','Page views (PV)'],uv:['独立访客 UV','ユニーク訪問者 UV','Unique visitors (UV)'],requests:['HTTP 请求量','HTTP リクエスト数','HTTP requests'],bandwidth:['带宽消耗','帯域使用量','Bandwidth'],errors:['请求错误率','リクエストエラー率','Request error rate'],
registered:['注册用户','登録ユーザー','Registered users'],newUsers:['新增用户','新規ユーザー','New users'],dau:['日活跃用户','日間アクティブユーザー','Daily active users'],mau:['月活跃用户','月間アクティブユーザー','Monthly active users'],
visits:['打卡记录','チェックイン記録','Check-ins'],favorites:['收藏','お気に入り','Favorites'],awards:['印章领取','獲得スタンプ','Stamps awarded'],volumes:['护照解锁','パスポート解放','Passports unlocked'],placements:['盖章','押印','Placements'],reprints:['重印','再押印','Reprints'],
total:['总数','合計','Total'],searchable:['可搜索餐厅','検索可能な店舗','Searchable restaurants'],drafts:['资料草稿','下書き','Drafts'],pending:['待审核','審査待ち','Pending review'],activeInvites:['有效邀请','有効な招待','Active invitations'],
date:['日期（JST）','日付（JST）','Date (JST)'],count:['数量','件数','Count'],name:['名称','名前','Name'],state:['状态','状態','Status'],reason:['说明','説明','Details'],nickname:['昵称','ニックネーム','Nickname'],registeredAt:['注册时间','登録日時','Registered at'],lastSyncAt:['最近同步','最終同期','Last sync'],lastSignInAt:['最近登录','最終ログイン','Last sign-in'],search:['搜索 UID、昵称','UID・名前で検索','Search UID or nickname'],
country:['国家及地区','国と地域','Countries & regions'],regions:['地理分区','地理区分','Geographic regions'],cuisines:['料理分类','料理分類','Cuisine categories'],brands:['连锁品牌','チェーンブランド','Chain brands'],missing:['缺失资料','不足情報','Missing information'],duplicates:['疑似重复','重複候補','Possible duplicates'],complete:['资料完整','情報完備','Complete records'],popularity:['餐厅热度','店舗人気','Restaurant popularity'],
coordinates:['坐标','座標','Coordinates'],address:['地址','住所','Address'],image:['图片','画像','Image'],cuisine:['料理分类','料理分類','Cuisine'],
no_activity_event_history:['未采集逐日活动事件，最近登录/同步不能替代 DAU、MAU。','日別イベント履歴がないため、ログイン・同期日時から DAU/MAU は算出しません。','No activity event history; sign-in and sync times are not DAU/MAU.'],
cloudflare_analytics_permission:['未配置 Cloudflare Analytics 只读权限及数据集。','Cloudflare Analytics の読み取り権限とデータセット未設定。','Cloudflare Analytics read access and dataset are not configured.'],
cloudflare_read_token:['未配置 Pages 只读令牌。','Pages 読み取りトークン未設定。','Pages read token is not configured.'],
repository_configuration:['需要配置仓库名称。','リポジトリ名の設定が必要です。','Repository name is not configured.'],
supabase_management_permission:['现有业务密钥不包含 Management API 权限。','業務キーに Management API 権限がありません。','The business key has no Management API access.'],
billing_api_permission:['账单或配额 API 未授权，请查阅官方控制台。','請求・利用枠 API 未認証。公式コンソールをご確認ください。','Billing/quota API is not authorized; use the official console.'],
no_search_event_history:['未采集搜索事件。','検索イベント未収集。','Search events are not collected.'],
account_configuration:['账户数据源未配置。','アカウントデータソース未設定。','Account data source is not configured.'],upstream_failed:['上游请求失败，稍后刷新。','上流への接続に失敗しました。','Upstream request failed; refresh later.'],
snapshotNote:['正式账户云端现存记录，不含访客本机数据或已删除记录；不重算历史奖励。','正式アカウントのクラウド現存記録のみ。端末内・削除済み記録は含まず、報酬を再計算しません。','Current synced account records; excludes guest-local and deleted records. Historical rewards are not recalculated.'],
trafficNote:['PV 是页面浏览，HTTP 请求包含资源与 API，UV 必须在所选期间去重，三者不可互换。','PV・HTTP リクエスト・期間内ユニーク訪問者は異なる指標です。','PV, HTTP requests and period-deduplicated visitors are distinct metrics.'],
trend:['趋势及对比','推移と比較','Trends & comparison'],previous:['上一期间','前の期間','Previous period'],empty:['暂无记录','記録なし','No records'],
referrers:['流量来源','参照元','Referrers'],browsers:['浏览器','ブラウザー','Browsers'],os:['操作系统','OS','Operating systems'],devices:['设备比例','端末比率','Device mix'],pages:['热门页面','人気ページ','Top pages'],http:['HTTP 状态码','HTTP ステータス','HTTP status codes'],performance:['加载性能','読み込み性能','Load performance'],api:['API 请求及错误','API リクエストとエラー','API requests & errors'],
plan:['套餐','プラン','Plan'],usage:['使用量','使用量','Usage'],remaining:['剩余额度','残り枠','Remaining quota'],cost:['当月费用','当月料金','Monthly cost'],console:['官方控制台','公式コンソール','Official console'],
production:['正式发布','正式公開','Production'],development:['开发中','開発中','Development'],ios:['iOS · 未来扩展','iOS · 今後の拡張','iOS · future extension'],
mailNote:['最近最多100封邮件的状态样本，不代表当月总量或完整投递率。','直近最大100件の状態。月間総数や全体配信率ではありません。','Status sample of up to 100 recent messages, not monthly totals or full delivery rate.'],
logout:['退出登录','ログアウト','Sign out'],site:['返回正式站','サイトへ戻る','Return to website'],theme:['深浅色','配色切替','Theme'],verified:['管理员会话','管理者セッション','Admin session'],navigation:['导航','ナビゲーション','Navigation']
};
export function t(key){const value=words[key];if(value)return value[locale==='ja-JP'?1:locale==='en-US'?2:0];
 if(/^http_\d+$/.test(key||''))return (locale==='ja-JP'?'上流 API が拒否・失敗しました。権限と対象を確認してください。HTTP ':locale==='en-US'?'Upstream API denied or failed; check permissions and resource. HTTP ':'上游 API 拒绝或失败，请核查权限与资源。HTTP ')+key.slice(5);
 return key;}
export function date(value){return value?new Date(value).toLocaleString(locale,{timeZone:'Asia/Tokyo',hour12:false}):'—';}
const legacyRows=`
保存草稿|下書き保存|Save draft
保存与预览|保存とプレビュー|Save & preview
编辑|編集|Edit
编辑餐厅资料|店舗情報を編集|Edit restaurant
餐厅|レストラン|Restaurant
餐厅资料|店舗情報|Restaurant details
操作|操作|Actions
操作人员|操作者|Actor
操作日志|操作ログ|Audit log
操作已记录|操作を記録しました|Action recorded
草稿|下書き|Draft
草稿已保存|下書きを保存しました|Draft saved
查看资料|情報を見る|View details
尝试次数过多，请15分钟后重试|試行回数が多すぎます。15分後に再試行してください|Too many attempts. Try again in 15 minutes
撤销|取り消す|Revoke
撤销资格|招待を取り消す|Revoke invitation
代表菜（展示文字）|代表料理（表示文）|Signature dishes (display text)
代表菜证据（1–3 项 JSON）|代表料理の根拠（1–3件 JSON）|Dish evidence (1–3 JSON entries)
待核实|確認待ち|Unconfirmed
待核验|確認待ち|Awaiting verification
待审核|審査待ち|Pending review
待审核资料|審査待ち情報|Pending submissions
当前仅允许读取。|現在は読み取り専用です。|Read-only access is enabled.
导出候选 JSON|候補 JSON を出力|Export candidate JSON
导入草稿|下書きに取り込む|Import as draft
地理分区|地理区分|Geographic region
地址|住所|Address
登录|ログイン|Sign in
对象|対象|Target
发布确认预览|公開確認プレビュー|Publication preview
发布预览已生成，正式发布已关闭|公開プレビューを作成しました。直接公開は無効です|Preview generated; direct publication is disabled
发送邮件|メール送信|Send email
发送中|送信中|Sending
返回列表|一覧に戻る|Back to list
分店名称|支店名|Branch name
服务商已受理|サービスが受け付けました|Accepted by provider
隔离参考目录|分離参考カタログ|Isolated reference catalog
官方网站|公式サイト|Official website
管理密码|管理パスワード|Admin password
管理员确认所填字段与来源一致|入力内容と出典の一致を確認|Confirm fields match their sources
核实营业|営業確認済み|Verified open
核验来源 URL|確認元 URL|Evidence URL
核验日期|確認日|Verification date
核验已保存资料|保存内容を確認|Verify saved details
会话已退出|ログアウトしました|Signed out
记录操作人员、时间和对象标识，日志不包含邮件正文或密钥。|操作者・日時・対象を記録。メール本文やキーは含みません。|Records actor, time and target; excludes message bodies and secrets.
纪念条目|記念項目|Memorial entry
简体中文|简体中文|简体中文
解析预览|解析プレビュー|Parse preview
经度|経度|Longitude
拒绝|却下|Reject
连接失败：|接続失敗：|Connection failed:\u0020
料理分区|料理地域|Cuisine region
料理国家 / 区域|料理の国・地域|Cuisine country / territory
料理做法及证据（JSON）|調理法と根拠（JSON）|Cooking methods & evidence (JSON)
门店地址|店舗住所|Street address
门店信息|店舗情報|Restaurant information
目录 JSON|カタログ JSON|Catalog JSON
内测用户|テストユーザー|Beta users
内容|内容|Content
昵称 / UID|ニックネーム / UID|Nickname / UID
昵称|ニックネーム|Nickname
排队中|待機中|Queued
品牌 ID|ブランド ID|Brand ID
迁址|移転|Relocated
请选择|選択してください|Select
请再次输入完整邮箱以确认|確認のためメールアドレスを再入力してください|Re-enter the full email address to confirm
全部状态|すべての状態|All statuses
确认撤销此邀请资格？|この招待を取り消しますか？|Revoke this invitation?
确认撤销此邮箱的邀请资格？|このアドレスの招待を取り消しますか？|Revoke the invitation for this address?
确认恢复邀请资格？|招待を復元しますか？|Restore invitation eligibility?
确认记录此审核决定？|この審査結果を記録しますか？|Record this review decision?
确认名称、地址、链接、三语简介、营业状态及所填价格和菜品均已由该来源核验|名称・住所・リンク・三言語紹介・営業状態・価格・料理を出典で確認しました|Confirm the source verifies the name, address, links, translations, status, prices and dishes
确认添加邀请资格？邮件需单独发送。|招待を追加しますか？メール送信は別操作です。|Add invitation eligibility? Email is sent separately.
确认向此邮箱发送邀请邮件？|このアドレスに招待メールを送信しますか？|Send an invitation email to this address?
确认新增邀请|招待追加を確認|Confirm invitation
确认邀请|招待を確認|Confirm invitations
人均最低价（日元）|一人当たり最低価格（円）|Minimum per person (JPY)
人均最高价（日元）|一人当たり最高価格（円）|Maximum per person (JPY)
日本語|日本語|日本語
三语资料|三言語情報|Trilingual details
审核队列|審査一覧|Review queue
审核服务暂不可用|審査サービスは利用できません|Review service unavailable
审核结果已记录|審査結果を記録しました|Review recorded
审核通过仅生成候选资料，正式目录仍须经过既有发布流程。|承認は候補情報のみを生成します。正式カタログは既存の公開手順に従います。|Approval creates a candidate; the catalog still follows the existing release process.
失败|失敗|Failed
时间|日時|Time
搜索名称、ID、地址或料理|名称・ID・住所・料理で検索|Search name, ID, address or cuisine
搜索邮箱、昵称或 UID|メール・名前・UID で検索|Search email, nickname or UID
搜索邮箱|メールで検索|Search email
提交审核|審査に提出|Submit for review
填写审核说明|審査の説明を入力|Enter review notes
填写审核依据|審査の根拠を入力|Enter review evidence
通过|承認|Approve
完整目录字段与来源证据|全カタログ項目と根拠|Full catalog fields & evidence
晚餐最低价|夕食最低価格|Dinner minimum
晚餐最高价|夕食最高価格|Dinner maximum
维护隔离草稿、核对重复门店并提交审核。稳定 ID 创建后不可修改。|分離下書きを管理し、重複確認後に審査へ提出します。ID は変更できません。|Maintain isolated drafts, check duplicates and submit for review. Stable IDs cannot be changed.
纬度|緯度|Latitude
未命名|名称未設定|Untitled
未知|不明|Unknown
未注册|未登録|Not registered
稳定 ID|固定 ID|Stable ID
午餐最低价|昼食最低価格|Lunch minimum
午餐最高价|昼食最高価格|Lunch maximum
现有邀请名单|既存の招待一覧|Existing invitations
写入保护|書き込み保護|Write protection
新增餐厅|店舗追加|Add restaurant
新增餐厅资料|店舗情報追加|New restaurant details
新增或重新邀请|招待追加・再招待|Add or restore invitation
新增邀请|招待追加|Add invitation
验证失败|認証に失敗しました|Verification failed
邀请记录|招待履歴|Invitation records
邀请资格与邮件发送状态分别跟踪。隔离环境不会创建原生账户。|招待資格とメール配信状態を個別に管理します。|Invitation eligibility and email delivery are tracked separately.
已撤销|取り消し済み|Revoked
已拒绝|却下済み|Rejected
已取消|キャンセル済み|Cancelled
已锁定|ロック済み|Locked
已提交审核|審査に提出しました|Submitted for review
已通过|承認済み|Accepted
已注册|登録済み|Registered
已注册用户|登録ユーザー|Registered users
饮食属性及证据（JSON）|食事属性と根拠（JSON）|Dietary attributes & evidence (JSON)
营业时间|営業時間|Opening hours
营业状态|営業状態|Operating status
永久歇业|閉業|Permanently closed
用户提交的资料审核|ユーザー投稿の審査|User-submitted reviews
邮件语言|メール言語|Email language
邮件状态|メール状態|Mail status
邮箱|メールアドレス|Email
邮箱列表，每行一个或使用逗号分隔|メール一覧（改行・カンマ区切り）|Email addresses, one per line or comma-separated
邮箱确认不一致|メール確認が一致しません|Email confirmation does not match
有效|有効|Active
预览资料|情報プレビュー|Preview details
原文名称|原語名|Original name
暂缓收录|掲載保留|On hold
暂无记录|記録なし|No records
展示名称|表示名|Display name
正式目录 · |正式カタログ · |Production catalog ·\u0020
正式收录|正式掲載|Published
重新编辑|再編集|Edit again
重新进入本机预览|ローカルプレビューを開く|Reopen local preview
重新邀请|再招待|Reinvite
注册日期|登録日|Registered at
状态|状態|Status
资格|資格|Eligibility
资料保存在隔离草稿中。展开完整字段可维护证据、营业历史及其他目录字段。|情報は分離下書きに保存されます。全項目を開くと根拠・営業履歴を編集できます。|Saved as isolated drafts. Expand full fields to maintain evidence, operating history and catalog details.
资料草稿|情報下書き|Drafts
资料核验通过|情報確認済み|Details verified
资料审核|情報審査|Review
资料已核验|情報確認済み|Verified
字段核验依据|項目確認の根拠|Field verification evidence
最近车站|最寄り駅|Nearest station
Google Maps 链接|Google Maps リンク|Google Maps link
Google OAuth 测试用户|Google OAuth テストユーザー|Google OAuth test users
Google Auth Platform 的测试用户名单需在控制台维护。当前未接入未经验证的管理接口。邀请记录不会自动变更 Google 名单。|Google のテストユーザーは公式コンソールで管理します。招待は Google の一覧を変更しません。|Manage Google test users in the official console. Invitations do not change Google's list.
（日元）|（円）|(JPY)
已处理 |処理済み |Processed\u0020
 条邀请| 件の招待| invitations
有效 |有効 |Valid\u0020
 · 重复 | · 重複 | · Duplicates\u0020
 · 无效 | · 無効 | · Invalid\u0020
 家门店| 店舗| branches
`;
const legacy=new Map(legacyRows.trim().split('\n').map(row=>{const [key,ja,en]=row.split('|');return[key,[key,ja,en]];}));
export function tr(text){const row=legacy.get(text)||[...legacy.values()].find(r=>r.includes(text));return row?row[locale==='ja-JP'?1:locale==='en-US'?2:0]:text;}
