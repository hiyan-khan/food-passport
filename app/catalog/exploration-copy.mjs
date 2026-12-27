import { DIETARY_KEYS, METHOD_KEYS } from "./attributes.mjs";
const locales = ["zh-CN", "en-US", "ja-JP"];
const diets = [
  ["清真认证", "Halal Certified", "ハラール認証"], ["清真友好", "Halal Friendly", "ハラール対応"],
  ["素食餐厅", "Vegetarian Restaurant", "ベジタリアン専門店"], ["纯素餐厅", "Vegan Restaurant", "ヴィーガン専門店"],
  ["提供素食选项", "Vegetarian Options", "ベジタリアン対応"], ["提供纯素选项", "Vegan Options", "ヴィーガン対応"],
  ["无麸质选项", "Gluten-free Options", "グルテンフリー対応"], ["不提供猪肉", "No Pork", "豚肉不使用"], ["不供应酒精", "Alcohol-free", "アルコール提供なし"]
];
const methods = [["烤", "Grilled / Roasted", "焼き料理"], ["炸", "Fried", "揚げ物"], ["煮", "Boiled", "茹で料理"], ["烧", "Braised", "煮付け"], ["炒", "Stir-fried", "炒め物"], ["蒸", "Steamed", "蒸し料理"], ["炖", "Stewed", "煮込み料理"], ["生食", "Raw", "生食"], ["烘焙", "Baked", "オーブン料理"], ["凉拌", "Cold Mixed Dishes", "和え物"], ["烟熏", "Smoked", "燻製"], ["火锅", "Hot Pot", "鍋料理"]];
const copy = {
  legacyWholeHalal: ["清真友好（保留原整店要求）", "Halal Friendly (saved whole-venue requirement)", "ハラール対応（保存済みの店舗全体条件）"],
  anyDiet: ["不限饮食", "Any diet", "食事制限なし"], anyMethod: ["全部做法", "Any method", "すべての調理法"],
  cookingMethods: ["料理做法", "Cooking methods", "調理法"], activeFilters: ["{count} 项筛选生效", "{count} active filters", "有効な条件 {count} 件"],
  resetFilters: ["重置筛选", "Reset filters", "条件をリセット"], clearSelection: ["清除选择", "Clear selection", "選択を解除"],
  sortRecent: ["在你附近", "Near You", "近くのお店"], sortRating: ["评分", "Rating", "評価"],
  sortUnavailable: ["Culipassia 自有评分尚未开放", "Culipassia ratings are not available yet", "Culipassia 独自評価は準備中です"],
  sortRuleRecent: ["近似直线距离，非步行或乘车距离。", "Approximate straight-line distance, not a walking or driving route.", "概算の直線距離です。徒歩・車の経路距離ではありません。"],
  sortRulePrice: ["按已核实价格区间下限排序，未知置后；预算按区间上限筛选，午晚餐以详情为准。", "Verified range minimum, unknown last. Budget uses the range maximum; see details for lunch/dinner.", "確認済み価格帯の下限順。不明は最後。予算は上限で絞り込み。昼・夜は詳細を確認。"],
  filterRule: ["饮食要求须同时满足；做法匹配任一项。未知资料不纳入筛选。", "All dietary requirements and any selected method must match. Unknown evidence is excluded.", "食事条件はすべて、調理法はいずれかに一致。未確認情報は対象外です。"],
  locationPermissionNote: ["位置仅用于本机距离计算，不保存或上传", "Location is used on this device only, never saved or uploaded", "位置は端末内の距離計算のみ。保存・送信しません"],
  "location.requesting": ["正在获取位置…", "Getting your location…", "位置情報を取得中…"],
  "location.ready": ["已获取位置", "Location ready", "位置情報を取得しました"],
  "location.denied": ["定位未获授权；可在浏览器设置中允许，其他功能不受影响。", "Location is blocked. You can allow it in browser settings; other features still work.", "位置情報が許可されていません。ブラウザー設定で変更できます。他の機能は利用できます。"],
  "location.timeout": ["获取位置超时，请重试。", "Location timed out. Please retry.", "位置情報の取得がタイムアウトしました。再試行してください。"],
  "location.unavailable": ["暂时无法获取位置，请主动重试。", "Location is unavailable. Please retry.", "位置情報を取得できません。再試行してください。"],
  retryLocation: ["重新获取位置", "Refresh location", "位置情報を再取得"],
  "scope.whole_restaurant": ["适用整家餐厅", "Applies to the whole restaurant", "店舗全体に適用"],
  "scope.menu_options": ["仅提供相关菜品选项", "Related menu options only", "該当する料理の選択肢のみ"],
  "scope.on_request": ["须提前确认或提出要求", "Advance confirmation or request required", "事前確認・リクエストが必要"],
  crossContactUnknown: ["共用厨房及交叉接触情况未核实，请向店员确认。", "Shared kitchen and cross-contact risks are unverified; ask the restaurant.", "共用厨房・交差接触の状況は未確認です。店舗にご確認ください。"],
  "period.lunch": ["午餐", "Lunch", "ランチ"], "period.dinner": ["晚餐", "Dinner", "ディナー"], "period.all_day": ["全天", "All day", "終日"],
};
DIETARY_KEYS.forEach((key, i) => { copy[`dietary.${key}`] = diets[i]; });
METHOD_KEYS.forEach((key, i) => { copy[`method.${key}`] = methods[i]; });
export const explorationCopy = Object.fromEntries(locales.map((locale, i) => [locale, Object.fromEntries(Object.entries(copy).map(([key, values]) => [key, values[i]]))]));
