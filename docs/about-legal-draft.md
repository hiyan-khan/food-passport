# Food Passport — About / Terms / Privacy / Sources
状态：2026-12-07 产品审核草案，非法律意见、非已经生效的法律文本。上线前确认运营者真实身份、可用联系渠道、最终部署版本及适用法律；不公开占位联系方式。以下三语段落为同一政策的对应版本。工程接入时置于统一的全球内容数据入口，避免复制三个业务页面。不得将本草案状态自动改为已生效。

## 简体中文

### 关于 Food Passport
Food Passport 是以当地餐厅为入口、探索世界饮食文化的独立项目。餐厅目录按料理原产地和当前开放城市组织。电子护照及印章仅用于个人探索记录，不是政府证件、商家认证或真实到访证明。本项目不代表所列餐厅、政府或第三方平台，也不暗示其背书。

### 使用条款
请合法使用网站，不得干扰服务、冒用他人身份、滥用自动访问或侵害他人权益。餐厅消费、预约、取消及付款由用户与相应商家或第三方服务自行处理。当前社区功能尚未开放，个人自主打卡不会通过社区公开。网站可能更新、暂停或停止部分功能；请定期备份重要个人记录。本说明不限制适用法律赋予用户的权利，亦不排除依法不得限制的责任。

### 隐私政策
当前静态版本不要求注册 Food Passport 账户。语言、城市、饮食偏好、收藏、护照、印章、到访日期、用户自行填写的感想及可选照片等，按实际功能存储在浏览器 IndexedDB 或 localStorage；目录加载可能使用 sessionStorage 和浏览器缓存。当前实现没有向 Food Passport 后端上传这些个人记录的流程；照片为可选，不是打卡前提。仅在用户主动请求定位时调用浏览器定位权限，当前实现将位置用于本地城市判断及可用的距离功能；拒绝权限仍可手动探索。定位服务提供者及浏览器自身的处理遵循其政策。
站点由 GitHub Pages 托管，访问时托管方可能为安全等目的记录 IP 地址等访问数据。用户点击 Google Maps、食べログ、餐厅官网或其他外链后，将由相应服务根据其条款处理数据。请勿在打卡感想或反馈中填写不必要的个人敏感资料。当前个人记录随设备及浏览器存储保留，清除站点数据、卸载或更换设备可能导致记录丢失；可使用正式版备份导出和恢复功能。删除站点数据会影响同一网站来源下的其他相关本地记录，请先备份。验收版使用独立测试命名空间，不用于正式个人记录。未来如增加账号、分析工具、云同步或社区，将在启用前更新本政策并按适用法律办理通知、同意等事项。

### 餐厅信息与饮食安全
菜单、价格、营业时间、评分及供应情况可能变化。请在到店、预约或付款前向商家核实。整店清真、素食友好等标注仅代表有相应资料支持的分类，不是本网站发出的认证，也不保证不存在过敏原或交叉接触。食物过敏或特殊饮食需求请直接向商家确认。我们尽力维护准确资料并欢迎纠错，依法承担应承担的责任。

### 版权、地图及数据来源
本项目代码按仓库 MIT 许可提供；品牌标识、独立撰写内容及第三方材料的权利应分别判断，不因代码许可而自动开放。地图采用 Natural Earth 1:50m Admin 0 Countries v5.1.2（公共领域），地图边界用于地理探索，与料理归类相互独立，不表达政治立场。餐厅介绍以可核实来源为基础独立撰写；第三方链接、评分和照片分别受相关服务条款及权利约束。未获许可时仅链接来源，不复制第三方评分、评论或照片。如发现错误或权利问题，请通过已公布的纠错渠道联系维护者。

## 日本語

### Food Passport について
Food Passport は、各都市の飲食店を通じて世界の食文化を探索する独立したプロジェクトです。料理の由来と公開対象都市に基づいて店舗を整理しています。電子パスポートとスタンプは個人の探索記録であり、公的な旅券、店舗の認証、実際の訪問を証明するものではありません。掲載店舗、政府、外部サービスとの提携や推奨を示すものではありません。

### 利用規約
法令に従って利用し、サービスの妨害、なりすまし、自動アクセスの濫用、第三者の権利侵害を行わないでください。飲食、予約、取消し、支払いは利用者と店舗または外部サービスとの間で行われます。現時点でコミュニティ機能は公開されておらず、自己申告の訪問記録はコミュニティに投稿されません。機能は変更、一時停止、終了する場合があります。大切な記録は定期的にバックアップしてください。本規約は適用法令に基づく利用者の権利や、法律上制限できない責任を排除するものではありません。

### プライバシーポリシー
現在の静的サイトでは Food Passport のアカウント登録は不要です。言語、都市、食事条件、お気に入り、パスポート、スタンプ、訪問日、任意のメモや写真等は、機能に応じてブラウザの IndexedDB または localStorage に保存されます。カタログの読み込みには sessionStorage やブラウザキャッシュを使用する場合があります。現在の実装には、これらの個人記録を Food Passport のサーバーに送信する処理はありません。写真は任意です。位置情報は利用者が操作した場合にのみブラウザの許可を求め、現在の実装では都市の判定と利用可能な距離機能に端末内で使用します。許可しなくても手動で探索できます。ブラウザや測位サービス提供者による処理には各サービスの方針が適用されます。
本サイトは GitHub Pages でホストされており、ホスティング事業者はセキュリティ等のために IP アドレス等を記録する場合があります。Google Maps、食べログ、店舗サイト等の外部リンクを開いた場合は、各サービスの規約・方針が適用されます。メモや問い合わせに不要な機微情報を記載しないでください。記録は端末・ブラウザの保存状態に依存し、サイトデータの削除や端末変更等で失われる場合があります。正式版のバックアップ機能をご利用ください。同じオリジンのサイトデータを削除すると関連記録にも影響する可能性があるため、事前にバックアップしてください。テスト版は独立した保存領域を使用します。アカウント、分析、クラウド同期、コミュニティ等の追加時には事前に方針を更新し、適用法令に従って必要な通知・同意等を行います。

### 店舗情報と食事の安全
メニュー、価格、営業時間、評価、提供状況は変わる場合があります。来店、予約、支払いの前に店舗へご確認ください。ハラールやベジタリアン対応の表示は資料に基づく分類であり、本サイトによる認証ではなく、アレルゲンや交差接触がないことを保証するものでもありません。アレルギーや特別な食事条件がある場合は店舗に直接ご確認ください。情報の正確性向上に努め、適用法令に基づく責任を負います。

### 著作権・地図・情報源
コードにはリポジトリの MIT ライセンスが適用されます。ブランドロゴ、独自の文章、第三者の資料の権利は個別に扱います。地図は Natural Earth 1:50m Admin 0 Countries v5.1.2（パブリックドメイン）を使用し、地理的な探索のための境界を表します。料理の分類とは独立しており、政治的立場を示すものではありません。店舗の説明は確認可能な資料をもとに独自に作成し、外部リンク、評価、写真にはそれぞれの利用条件と権利が適用されます。許可のない評価、口コミ、写真は転載せず、情報源へのリンクを提供します。誤りや権利に関する問題は公表された窓口へご連絡ください。

## English

### About Food Passport
Food Passport is an independent project for exploring world food cultures through restaurants in participating cities. Listings are organized by culinary origin and the selected city. The digital passport and stamps are personal exploration records, not government documents, merchant certifications or proof of a visit. Listing a business or service does not imply affiliation or endorsement.

### Terms of use
Use the service lawfully. Do not disrupt the service, impersonate others, abuse automated access or infringe third-party rights. Purchases, bookings, cancellations and payments are between users and the relevant merchants or external services. Community features are not currently open, and self-reported visits are not published through the community. Features may change, pause or be discontinued. Back up important records regularly. Nothing here restricts statutory consumer rights or excludes liability that cannot lawfully be limited.

### Privacy policy
The current static site does not require a Food Passport account. Language, city and dietary preferences, favorites, passport and stamps, visit dates, optional notes and optional photos are stored in browser IndexedDB or localStorage as appropriate. Catalog loading may use sessionStorage and browser caches. The current implementation does not upload these personal records to a Food Passport backend. Photos are optional. Geolocation is requested through the browser only after a user action, and the current implementation uses it locally for city selection and supported distance features. Manual exploration remains available if permission is denied. Browser and location-service providers may process information under their own policies.
GitHub Pages hosts the site; the hosting provider may log IP addresses and other access data for security and related purposes. When you follow links to Google Maps, Tabelog, restaurants or other services, their own terms and privacy policies apply. Avoid entering unnecessary sensitive information in notes or feedback. Records remain subject to device and browser storage: clearing site data or changing devices may remove them. Use the production site's export and restore features to back up important records. Clearing site data can also affect related records on the same origin, so back up first. Acceptance builds use separate test storage. If accounts, analytics, cloud sync or community features are added, the policy must be updated before activation and applicable notice and consent requirements addressed.

### Restaurant information and dietary safety
Menus, prices, opening hours, ratings and availability may change. Confirm details with the merchant before visiting, booking or paying. Halal and vegetarian-friendly labels reflect available evidence; they are not certifications issued by this site and do not guarantee freedom from allergens or cross-contact. Confirm allergies and special dietary requirements directly with the restaurant. We aim to maintain accurate information and remain responsible as required by applicable law.

### Copyright, maps and sources
The repository's MIT license applies to the code. Rights in branding, original content and third-party materials must be assessed separately. The map uses Natural Earth 1:50m Admin 0 Countries v5.1.2 (public domain); boundaries are for geographic exploration, separate from cuisine classifications and do not express a political position. Restaurant summaries are independently written from verifiable sources. External links, ratings and photos remain subject to their respective terms and rights. Where permission is not available, link to sources instead of reproducing third-party ratings, reviews or photographs. Report errors or rights concerns through the published contact channel.

## 上线前必须完成（内部，不直接显示）
- 确认运营者名称和真实联系/纠错渠道、政策生效日、适用法律及必要的个人信息处理披露；不要编造公司名称、邮箱或法律管辖。按目标市场审查。日本个人信息保护委员会：https://www.ppc.go.jp/
- 对最终构建进行实际网络请求和存储审计，确认托管、定位、无账号、社区未开放及备份描述仍然真实；若增加分析/API/云同步则更新。
- 确认项目品牌素材权利和地图归属；保留地图来源及许可链接。
- 评分仅在有明确授权且满足展示、缓存和归属条件后接入；不以第三方网站抓取代替授权。
- 来源：https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages ; https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement ; https://developers.google.com/maps/documentation/places/web-service/policies ; https://tabelog.com/help/rules ; https://www.naturalearthdata.com/about/terms-of-use/ 。法律文案未由律师审核。
