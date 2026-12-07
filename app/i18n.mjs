import { preferenceKey } from "./release-mode.mjs";

export const SUPPORTED_LOCALES = ["zh-CN", "ja-JP", "en-US"];
export const DEFAULT_LOCALE = "zh-CN";

export const MESSAGES = {
  "zh-CN": {
    details: "详情",
    budgetUnknown: "预算暂无资料",
    perPerson: "每人",
    priceFrom: "¥{min} 起 / {unit}",
    priceRange: "¥{min}–{max} / {unit}",
    ratingUnknown: "评分待核查",
    ratingSourceUnknown: "来源待标注",
    ratingCount: "{count} 人评价",
    checkedDate: "核查 {date}",
    historicRating: "历史网页快照",
    operatingVerified: "营业状态已核实 · 核验日期 {date}",
    operatingUnknown: "营业状态待核验",
    anotherRestaurant: "换一家",
    onlyRestaurant: "当前筛选仅有这一家餐厅",
    directions: "地图导航",
    source: "资料来源",
    operatingSource: "营业核验来源",
    budget: "人均参考",
    address: "地址",
    hours: "营业时间",
    distance: "距离",
    distanceUnknown: "暂无可靠距离数据",
    aboutCuisine: "料理与推荐",
    aboutSources: "资料说明",
    verifyAtVenue: "营业时间和价格请以餐厅最新信息为准。",
    allDishes: "全部菜品",
    allVerifiedDishes: "全部已核菜品",
    allLocalCuisines: "全部地方料理",
    localCuisines: "地方料理",
    verifiedDishes: "已核菜品",
    budgetLimit: "人均上限",
    anyBudget: "不限预算",
    anyDistance: "不限距离",
    withinKm: "{km} 公里内",
    all: "全部",
    sortRecommended: "推荐",
    sortRecent: "距离最近",
    sortRating: "评分",
    sortPrice: "价格",
    sortNewest: "最新",
    sortRecentHint: "距离排序需要定位与已核实的门店坐标。",
    sortNewestHint: "目前没有可靠的收录日期。",
    sortUnavailable: "当前筛选没有可比较的数据。",
    sortRuleRating: "评分只在同一来源内比较。",
    sortRulePrice: "按最低人均价排序，未知置后。",
    sortRuleRecent: "按直线距离排序。",
    sortRuleNewest: "按收录日期从新到旧排序。",
    sortRuleRecommended: "优先展示核查质量和官方来源。",
    directoryCounts: "有效收录 {total} 家 · 营业已核验 {verified} 家 · 当前筛选 {shown} 家 · 展示 {brands} 个品牌",
    emptyDirectory: "没有符合搜索或筛选条件的餐厅。",
    emptyDish: "当前范围没有该菜品的已核实餐厅。",
    geoPermissionNeeded: "距离筛选需要先授权当前位置。",
    noRandom: "当前筛选没有可抽选的营业中餐厅。",
    worldReset: "回到世界视角",
    mapLabel: "料理地球仪",
    levelUp: "返回上一级",
    closeRegion: "收起地区浮窗",
    regionFilter: "按地区筛选",
    countryFilter: "按国家筛选",
    sortLabel: "餐厅排序",
    navigation: "主导航",
    expandBranches: "查看分店",
    collapseBranches: "收起分店",
    officialEnglishName: "官方英文店名",
    lunchBudget: "午餐预算（日元）",
    dinnerBudget: "晚餐预算（日元）",
    locationUnavailable: "无法获取定位；可手动选择城市。",
    locationOutside: "当前位置暂无餐厅目录。",
    locationDenied: "未获准使用定位；可手动选择城市。",
    refreshingCatalog: "正在刷新餐厅目录…",
    catalogRefreshed: "目录已刷新",
    catalogRefreshFailed: "刷新失败；保留当前目录",
    scopeCount: "{count} 家餐厅", emptyScope: "当前城市暂无该分类的营业餐厅。", cityUnavailable: "城市目录暂不可用", cityAvailable: "已开放", cityNotYetAvailable: "未开放", memorialStatus: "已歇业 · 期待重返", venueServices: "场所功能",
    explore:"探索",restaurants:"餐厅",passport:"护照",community:"社区",mine:"我的",city:"当前城市",world:"世界",cityTokyo:"东京 · 已开放",cityOsaka:"大阪 · 未开放",
    exploreTitle:"从地球，找到下一餐",exploreSubtitle:"点亮地区，发现餐厅",search:"搜索餐厅、国家、地方料理或菜品",random:"今天吃什么？",advanced:"高级筛选",
    passportKicker:"FOOD PASSPORT · 原型",passportWelcome:"你的美食旅程，从这里开始。",claimPassport:"领取第一本护照",openPassport:"打开护照",prototypeNotice:"页数、封面和印章图样均为可配置原型，尚待产品确认。",
    journeyBegins:"旅程开始",page:"第 {page} 页",previousPage:"上一页",nextPage:"下一页",pendingStamps:"待领取印章",noPendingStamps:"暂无待领取印章",previewStamp:"盖章",placeStamp:"确认盖章",chooseStampPosition:"轻触纸面选择印章位置，可拖动微调。",stampPlaced:"印章已盖到所选页面。",selectPage:"选择页面",moveStamp:"盖章后位置固定。",
    checkIn:"自主打卡",checkInTitle:"记录这次到访",visitDate:"到访日期",photoOptional:"照片（可选，仅保存在此设备）",noteOptional:"感想（可选）",saveCheckIn:"保存打卡",checkInSaved:"已保存在此设备。没有上传位置、照片或记录。",favorite:"收藏餐厅",favorited:"已收藏",visitedRestaurants:"到访记录",exploration:"探索成就",countriesExplored:"已探索国家",regionsExplored:"已探索地方料理",passportArchive:"护照档案",
    language:"界面语言",globalMenu:"全局菜单",dietaryFilters:"饮食筛选",halalMode:"整店清真",halalHelp:"仅纳入有来源与日期支持的整店清真记录；部分菜品与未知状态不纳入",vegetarianFriendly:"素食友好",vegetarianHelp:"仅纳入有菜单来源和核验日期支持的餐厅；不代表纯素或无交叉接触",activeDietFilters:"当前启用：{items}",clearDietFilters:"清除饮食筛选",noDietFilters:"未启用饮食筛选",noDietResults:"当前饮食筛选没有匹配结果；筛选不会自动放宽。",useLocation:"使用当前位置",locationPermissionNote:"仅在点击后申请定位权限",resetGlobe:"重置地球仪",resetGlobeHelp:"返回世界视角，保留城市、偏好与个人记录",aboutFoodPassport:"关于 Food Passport",aboutFoodPassportHelp:"版本与反馈信息",version:"版本",feedbackPlaceholder:"反馈入口暂留占位。",brandsAndStores:"{brands} 个品牌 · {stores} 家门店",branchCount:"{count} 家有效门店，点击查看",clearFilters:"清除筛选",exportBackup:"导出本机备份",importBackup:"从 JSON 备份恢复",importWarning:"恢复备份会替换此设备上的护照、打卡与收藏数据。请先导出当前备份。",confirmRestore:"确认恢复并替换本机数据？",invalidBackup:"备份无效或版本不受支持；现有数据未更改。",noRecords:"还没有记录",communityUnavailable:"社区暂未开放。不会发布你的打卡或个人资料。",emptyCountry:"资料待补充",save:"保存",cancel:"取消",close:"关闭",unknown:"暂无资料",favoriteAdded:"已加入收藏。",favoriteRemoved:"已取消收藏。",visitHistory:"到访历史",passportBooks:"护照册",prototypePages:"原型页数：{count}（可配置）",noStampEligible:"这家餐厅当前没有足够明确的授章分类；打卡仍会保留。",importSucceeded:"备份已恢复。",downloadFilename:"food-passport-backup.json",pageCountLabel:"页数配置",createVolume:"新建护照册",volumeCreated:"新护照册已创建。",pageNumber:"第 {page} 页",itemsCount:"{count} 条",localOnly:"仅此设备可见"
  },
  "ja-JP": {
    details: "詳細",
    budgetUnknown: "予算情報なし",
    perPerson: "1人あたり",
    priceFrom: "¥{min}〜 / {unit}",
    priceRange: "¥{min}～{max} / {unit}",
    ratingUnknown: "評価情報なし",
    ratingSourceUnknown: "出典未記載",
    ratingCount: "{count} 件の評価",
    checkedDate: "確認日 {date}",
    historicRating: "過去のウェブ記録",
    operatingVerified: "営業確認済み · 確認日 {date}",
    operatingUnknown: "営業状況未確認",
    anotherRestaurant: "別のお店を選ぶ",
    onlyRestaurant: "条件に合うお店は1件のみです",
    directions: "地図・経路",
    source: "出典",
    operatingSource: "営業確認の出典",
    budget: "1人あたりの予算",
    address: "住所",
    hours: "営業時間",
    distance: "距離",
    distanceUnknown: "距離情報なし",
    aboutCuisine: "料理とおすすめ",
    aboutSources: "掲載情報について",
    verifyAtVenue: "営業時間と料金は店舗の最新情報をご確認ください。",
    allDishes: "すべての料理",
    allVerifiedDishes: "確認済みの料理すべて",
    allLocalCuisines: "すべての郷土料理",
    localCuisines: "郷土料理",
    verifiedDishes: "確認済みの料理",
    budgetLimit: "1人あたりの上限",
    anyBudget: "予算指定なし",
    anyDistance: "距離指定なし",
    withinKm: "{km} km以内",
    all: "すべて",
    sortRecommended: "おすすめ",
    sortRecent: "近い順",
    sortRating: "評価",
    sortPrice: "価格",
    sortNewest: "新着",
    sortRecentHint: "距離順には位置情報と店舗の確認済み座標が必要です。",
    sortNewestHint: "掲載日の情報がありません。",
    sortUnavailable: "この条件では比較できるデータがありません。",
    sortRuleRating: "評価は同じ出典内で比較します。",
    sortRulePrice: "最低予算の低い順。予算不明は最後です。",
    sortRuleRecent: "直線距離の近い順です。",
    sortRuleNewest: "掲載日が新しい順です。",
    sortRuleRecommended: "確認内容と公式出典を優先します。",
    directoryCounts: "掲載 {total} 店 · 営業確認済み {verified} 店 · 該当 {shown} 店 · {brands} ブランド",
    emptyDirectory: "検索・絞り込み条件に該当する店舗がありません。",
    emptyDish: "この範囲にこの料理を確認できた店舗はありません。",
    geoPermissionNeeded: "距離で絞り込むには位置情報の許可が必要です。",
    noRandom: "条件に合う営業中の店舗はありません。",
    worldReset: "世界表示に戻る",
    mapLabel: "料理の地球儀",
    levelUp: "上の階層に戻る",
    closeRegion: "地域情報を閉じる",
    regionFilter: "地域で絞り込む",
    countryFilter: "国で絞り込む",
    sortLabel: "店舗の並べ替え",
    navigation: "メインナビゲーション",
    expandBranches: "店舗一覧を開く",
    collapseBranches: "店舗一覧を閉じる",
    officialEnglishName: "公式英語店名",
    lunchBudget: "ランチ予算（円）",
    dinnerBudget: "ディナー予算（円）",
    locationUnavailable: "位置情報を取得できません。都市は手動で選択できます。",
    locationOutside: "現在地のレストラン情報は掲載されていません。",
    locationDenied: "位置情報の使用が許可されていません。都市は手動で選択できます。",
    refreshingCatalog: "店舗情報を更新中…",
    catalogRefreshed: "店舗情報を更新しました",
    catalogRefreshFailed: "更新できなかったため、現在の情報を表示しています",
    scopeCount: "{count} 店", emptyScope: "この都市には該当する営業中の店舗がありません。", cityUnavailable: "都市の店舗情報を利用できません", cityAvailable: "公開中", cityNotYetAvailable: "未公開", memorialStatus: "閉店 · 再開を待っています", venueServices: "店舗の用途",
    explore:"探索",restaurants:"レストラン",passport:"パスポート",community:"コミュニティ",mine:"マイページ",city:"現在地のエリア",world:"世界",cityTokyo:"東京 · 公開中",cityOsaka:"大阪 · 未公開",
    exploreTitle:"地球から、次の一食へ",exploreSubtitle:"地域をタップして料理を探す",search:"店名、国、郷土料理、料理名を検索",random:"今日は何を食べる？",advanced:"詳細フィルター",
    passportKicker:"FOOD PASSPORT · プロトタイプ",passportWelcome:"食の旅をここから始めましょう。",claimPassport:"最初のパスポートを受け取る",openPassport:"パスポートを開く",prototypeNotice:"ページ数、表紙、スタンプは設定可能な試作です。最終仕様は未確定です。",
    journeyBegins:"旅のはじまり",page:"{page} ページ",previousPage:"前のページ",nextPage:"次のページ",pendingStamps:"未配置のスタンプ",noPendingStamps:"受け取り待ちのスタンプはありません",previewStamp:"スタンプを置く",placeStamp:"スタンプを確定",chooseStampPosition:"紙面をタップして位置を選び、ドラッグして調整します。",stampPlaced:"選択したページにスタンプを押しました。",selectPage:"ページを選択",moveStamp:"配置後のスタンプ位置は固定されます。",
    checkIn:"訪問を記録",checkInTitle:"今回の訪問を記録",visitDate:"訪問日",photoOptional:"写真（任意、この端末にのみ保存）",noteOptional:"メモ（任意）",saveCheckIn:"記録を保存",checkInSaved:"この端末に保存しました。位置、写真、記録はアップロードされません。",favorite:"お気に入りに追加",favorited:"お気に入り済み",visitedRestaurants:"訪問記録",exploration:"探索の記録",countriesExplored:"訪問した国",regionsExplored:"訪れた郷土料理地域",passportArchive:"パスポート一覧",
    language:"表示言語",globalMenu:"メニュー",dietaryFilters:"食事フィルター",halalMode:"店舗全体がハラール",halalHelp:"出典と確認日がある店舗全体の情報のみ対象。料理単位と未確認は含みません",vegetarianFriendly:"ベジタリアン対応",vegetarianHelp:"メニュー情報と確認日がある店舗のみ対象。ヴィーガンや交差接触がないことを保証しません",activeDietFilters:"有効な条件：{items}",clearDietFilters:"食事フィルターを解除",noDietFilters:"食事フィルター未設定",noDietResults:"条件に合う店舗はありません。条件を自動で緩和しません。",useLocation:"現在地を使用",locationPermissionNote:"タップした場合のみ位置情報を要求",resetGlobe:"地球儀をリセット",resetGlobeHelp:"都市・設定・個人記録を保って世界表示に戻ります",aboutFoodPassport:"Food Passport について",aboutFoodPassportHelp:"バージョンとフィードバック",version:"バージョン",feedbackPlaceholder:"フィードバック窓口は準備中です。",brandsAndStores:"ブランド {brands} 件 · 店舗 {stores} 件",branchCount:"有効店舗 {count} 件・タップして表示",clearFilters:"フィルターを解除",exportBackup:"端末内データをバックアップ",importBackup:"JSONバックアップを復元",importWarning:"復元すると、この端末のパスポート、訪問記録、お気に入りを置き換えます。先に現在のデータを保存してください。",confirmRestore:"バックアップで端末内データを置き換えますか？",invalidBackup:"バックアップが無効か未対応です。既存データは変更されていません。",noRecords:"まだ記録はありません",communityUnavailable:"コミュニティは準備中です。訪問記録やプロフィールは公開されません。",emptyCountry:"情報を準備中です",save:"保存",cancel:"キャンセル",close:"閉じる",unknown:"情報なし",favoriteAdded:"お気に入りに追加しました。",favoriteRemoved:"お気に入りを解除しました。",visitHistory:"訪問履歴",passportBooks:"パスポート冊子",prototypePages:"試作ページ数：{count}（変更可能）",noStampEligible:"スタンプの分類を十分確認できません。訪問記録のみ保存します。",importSucceeded:"バックアップを復元しました。",downloadFilename:"food-passport-backup.json",pageCountLabel:"ページ数の設定",createVolume:"新しいパスポート冊子",volumeCreated:"新しい冊子を作成しました。",pageNumber:"{page} ページ",itemsCount:"{count} 件",localOnly:"この端末のみ"
  },
  "en-US": {
    details: "Details",
    budgetUnknown: "Budget unavailable",
    perPerson: "per person",
    priceFrom: "From ¥{min} / {unit}",
    priceRange: "¥{min}–{max} / {unit}",
    ratingUnknown: "Rating unavailable",
    ratingSourceUnknown: "Source unavailable",
    ratingCount: "{count} ratings",
    checkedDate: "Checked {date}",
    historicRating: "Historical web record",
    operatingVerified: "Open status verified · Checked {date}",
    operatingUnknown: "Opening status unverified",
    anotherRestaurant: "Try another",
    onlyRestaurant: "This is the only matching restaurant",
    directions: "Map and directions",
    source: "Source",
    operatingSource: "Opening status source",
    budget: "Budget per person",
    address: "Address",
    hours: "Opening hours",
    distance: "Distance",
    distanceUnknown: "Distance unavailable",
    aboutCuisine: "Cuisine and recommendations",
    aboutSources: "About these details",
    verifyAtVenue: "Check with the restaurant for current hours and prices.",
    allDishes: "All dishes",
    allVerifiedDishes: "All verified dishes",
    allLocalCuisines: "All local cuisines",
    localCuisines: "Local cuisine",
    verifiedDishes: "Verified dishes",
    budgetLimit: "Maximum budget per person",
    anyBudget: "Any budget",
    anyDistance: "Any distance",
    withinKm: "Within {km} km",
    all: "All",
    sortRecommended: "Recommended",
    sortRecent: "Nearest",
    sortRating: "Rating",
    sortPrice: "Price",
    sortNewest: "Newest",
    sortRecentHint: "Distance sorting requires your location and verified restaurant coordinates.",
    sortNewestHint: "Listing dates are unavailable.",
    sortUnavailable: "No comparable data for these filters.",
    sortRuleRating: "Ratings are compared within the same source.",
    sortRulePrice: "Sorted by lowest known price per person.",
    sortRuleRecent: "Sorted by straight-line distance.",
    sortRuleNewest: "Sorted by newest listing date.",
    sortRuleRecommended: "Prioritizes verified details and official sources.",
    directoryCounts: "{total} listings · {verified} verified open · {shown} matches · {brands} brands",
    emptyDirectory: "No restaurants match your search or filters.",
    emptyDish: "No verified restaurants for this dish in this area.",
    geoPermissionNeeded: "Allow location access to filter by distance.",
    noRandom: "There are no matching open restaurants to suggest.",
    worldReset: "Reset to world view",
    mapLabel: "Cuisine globe",
    levelUp: "Zoom out one level",
    closeRegion: "Close area panel",
    regionFilter: "Filter by region",
    countryFilter: "Filter by country",
    sortLabel: "Sort restaurants",
    navigation: "Main navigation",
    expandBranches: "Show branches",
    collapseBranches: "Hide branches",
    officialEnglishName: "Official English name",
    lunchBudget: "Lunch budget (JPY)",
    dinnerBudget: "Dinner budget (JPY)",
    locationUnavailable: "Location unavailable. You can select a city manually.",
    locationOutside: "There is no directory for your current location.",
    locationDenied: "Location access was denied. You can select a city manually.",
    refreshingCatalog: "Refreshing restaurants…",
    catalogRefreshed: "Directory refreshed",
    catalogRefreshFailed: "Could not refresh. Still showing the current directory.",
    scopeCount: "{count} restaurants", emptyScope: "No open restaurants in this category for the current city.", cityUnavailable: "The city directory is unavailable", cityAvailable: "Available", cityNotYetAvailable: "Not yet available", memorialStatus: "Closed · We hope it returns", venueServices: "Venue services",
    explore:"Explore",restaurants:"Restaurants",passport:"Passport",community:"Community",mine:"My Passport",city:"Current city",world:"World",cityTokyo:"Tokyo · Available",cityOsaka:"Osaka · Not yet available",
    exploreTitle:"Find your next meal around the globe",exploreSubtitle:"Choose a region to explore its cuisine",search:"Search restaurants, countries, local cuisines, or dishes",random:"What should I eat today?",advanced:"Advanced filters",
    passportKicker:"FOOD PASSPORT · PROTOTYPE",passportWelcome:"Your food journey starts here.",claimPassport:"Claim your first passport",openPassport:"Open passport",prototypeNotice:"Page count, cover, and stamp artwork are configurable prototypes awaiting product review.",
    journeyBegins:"Journey Begins",page:"Page {page}",previousPage:"Previous page",nextPage:"Next page",pendingStamps:"Stamps to place",noPendingStamps:"No stamps to claim yet",previewStamp:"Place stamp",placeStamp:"Confirm stamp",chooseStampPosition:"Tap the page to choose a position; drag to adjust.",stampPlaced:"Stamp placed on the selected page.",selectPage:"Choose a page",moveStamp:"Stamp position is fixed after placement.",
    checkIn:"Record visit",checkInTitle:"Record this visit",visitDate:"Visit date",photoOptional:"Photo (optional, stored only on this device)",noteOptional:"Note (optional)",saveCheckIn:"Save visit",checkInSaved:"Saved on this device. Your location, photo, and note were not uploaded.",favorite:"Save restaurant",favorited:"Saved",visitedRestaurants:"Visit history",exploration:"Exploration records",countriesExplored:"Countries explored",regionsExplored:"Local cuisines explored",passportArchive:"Passport archive",
    language:"Interface language",globalMenu:"Menu",dietaryFilters:"Dietary filters",halalMode:"Halal at this location",halalHelp:"Only whole-store records with a source and check date qualify; unknown and dish-only records are excluded",vegetarianFriendly:"Vegetarian-friendly",vegetarianHelp:"Requires menu evidence and a check date; this does not mean vegan or no cross-contact",activeDietFilters:"Active: {items}",clearDietFilters:"Clear dietary filters",noDietFilters:"No dietary filters active",noDietResults:"No restaurants match these filters. They are not relaxed automatically.",useLocation:"Use current location",locationPermissionNote:"Location permission is requested only after you tap",resetGlobe:"Reset globe",resetGlobeHelp:"Return to world view and keep your city, preferences, and personal records",aboutFoodPassport:"About Food Passport",aboutFoodPassportHelp:"Version and feedback",version:"Version",feedbackPlaceholder:"Feedback link coming later.",brandsAndStores:"{brands} brands · {stores} stores",branchCount:"{count} eligible stores · tap to view",clearFilters:"Clear filters",exportBackup:"Export local backup",importBackup:"Restore JSON backup",importWarning:"Restore replaces passport, visit, and favorite data on this device. Export a backup first.",confirmRestore:"Replace this device's data with this backup?",invalidBackup:"The backup is invalid or unsupported. Existing data was not changed.",noRecords:"No records yet",communityUnavailable:"Community is not open yet. Your visits and profile are not shared.",emptyCountry:"Content coming later",save:"Save",cancel:"Cancel",close:"Close",unknown:"Not provided",favoriteAdded:"Restaurant saved.",favoriteRemoved:"Restaurant removed from saved list.",visitHistory:"Visit history",passportBooks:"Passport books",prototypePages:"Prototype pages: {count} (configurable)",noStampEligible:"Cuisine categories are not yet specific enough for a stamp. Your visit will still be saved.",importSucceeded:"Backup restored.",downloadFilename:"food-passport-backup.json",pageCountLabel:"Page-count setting",createVolume:"Create another passport",volumeCreated:"New passport created.",pageNumber:"Page {page}",itemsCount:"{count} items",localOnly:"Stored on this device"
  }
};



const countryNames = new Map();

export function localizedTaxonomyLabel(locale, type, id, fallback, metadata = null) {
  const lang = normalizeLocale(locale);
  if (type === "country" && metadata?.isoAlpha2Code && typeof Intl?.DisplayNames === "function") {
    try {
      if (!countryNames.has(lang)) countryNames.set(lang, new Intl.DisplayNames([lang], { type: "region" }));
      return countryNames.get(lang).of(metadata.isoAlpha2Code) || fallback;
    } catch { /* use the source label */ }
  }
  const metadataNames = type === "geography" ? metadata?.geographyNames : type === "cuisines" ? metadata?.culinaryNames : metadata?.names;
  return metadataNames?.[lang] || fallback;
}

export function normalizeLocale(locale) {
  return SUPPORTED_LOCALES.includes(locale) ? locale : DEFAULT_LOCALE;
}

export function translate(locale, key, vars = {}) {
  const lang = normalizeLocale(locale);
  const value = MESSAGES[lang][key] ?? MESSAGES[DEFAULT_LOCALE][key];
  if (typeof value !== "string") return null;
  return value.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, name) => String(vars[name] ?? ""));
}

export function localizedField(record, field, locale, fallbackLocales = ["zh-CN", "ja-JP", "en-US"]) {
  const localized = record?.localized?.[field] || record?.translations?.[field] || {};
  const ordered = [normalizeLocale(locale), ...fallbackLocales.filter((x) => x !== normalizeLocale(locale))];
  for (const candidate of ordered) {
    const value = localized[candidate];
    if (typeof value === "string" && value.trim()) return { text: value, locale: candidate, fallback: candidate !== locale };
  }
  const direct = record?.[field];
  return typeof direct === "string" && direct.trim() ? { text: direct, locale: "source", fallback: true } : null;
}

export function localePreference(storage = globalThis.localStorage) {
  try { return normalizeLocale(storage?.getItem(preferenceKey("food-passport-locale"))); }
  catch { return DEFAULT_LOCALE; }
}

export function saveLocalePreference(locale, storage = globalThis.localStorage) {
  const value = normalizeLocale(locale);
  try { storage?.setItem(preferenceKey("food-passport-locale"), value); } catch { /* private browsing may disable storage */ }
  return value;
}
