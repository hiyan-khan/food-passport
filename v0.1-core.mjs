export const SUPPORTED_CITY = "东京";

const EAST_ASIA = new Set(["中国", "日本", "韩国", "朝鲜", "蒙古", "台湾"]);
const SOUTHEAST_ASIA = new Set(["泰国", "越南", "柬埔寨", "老挝", "缅甸", "马来西亚", "新加坡", "印度尼西亚", "菲律宾", "文莱", "东帝汶"]);
const SOUTH_ASIA = new Set(["印度", "巴基斯坦", "孟加拉国", "斯里兰卡", "尼泊尔", "不丹", "马尔代夫"]);
const MIDDLE_EAST = new Set(["土耳其", "伊朗", "伊拉克", "以色列", "约旦", "黎巴嫩", "叙利亚", "沙特阿拉伯", "阿联酋", "卡塔尔", "科威特", "巴林", "阿曼", "也门", "巴勒斯坦"]);
const CENTRAL_ASIA = new Set(["乌兹别克斯坦", "哈萨克斯坦", "吉尔吉斯斯坦", "塔吉克斯坦", "土库曼斯坦", "阿富汗"]);
const N_AMERICA = new Set(["美国", "加拿大", "墨西哥"]);
const S_AMERICA = new Set(["巴西", "阿根廷", "秘鲁", "智利", "哥伦比亚", "委内瑞拉", "厄瓜多尔", "玻利维亚", "乌拉圭", "巴拉圭", "圭亚那", "苏里南"]);
const OCEANIA = new Set(["澳大利亚", "新西兰", "斐济", "萨摩亚", "汤加", "巴布亚新几内亚"]);
const AFRICA = new Set(["埃及", "摩洛哥", "突尼斯", "阿尔及利亚", "埃塞俄比亚", "南非", "尼日利亚", "肯尼亚", "加纳", "塞内加尔"]);
const EAST_EUROPE = new Set(["俄罗斯", "乌克兰", "波兰", "捷克", "斯洛伐克", "匈牙利", "罗马尼亚", "保加利亚", "塞尔维亚", "克罗地亚", "斯洛文尼亚", "波黑", "黑山", "北马其顿", "白俄罗斯", "摩尔多瓦", "格鲁吉亚", "亚美尼亚", "阿塞拜疆"]);
const NORTH_EUROPE = new Set(["英国", "爱尔兰", "瑞典", "挪威", "丹麦", "芬兰", "冰岛"]);
const SOUTH_EUROPE = new Set(["意大利", "西班牙", "葡萄牙", "希腊", "塞浦路斯", "马耳他"]);
export function regionForCountry(country, continent = "") {
  if (EAST_ASIA.has(country)) return "东亚";
  if (SOUTHEAST_ASIA.has(country)) return "东南亚";
  if (SOUTH_ASIA.has(country)) return "南亚";
  if (MIDDLE_EAST.has(country)) return "中东";
  if (CENTRAL_ASIA.has(country)) return "中亚";
  if (N_AMERICA.has(country)) return "北美";
  if (S_AMERICA.has(country)) return "南美";
  if (OCEANIA.has(country)) return "大洋洲";
  if (AFRICA.has(country)) return "非洲";
  if (EAST_EUROPE.has(country)) return "东欧";
  if (NORTH_EUROPE.has(country)) return "北欧";
  if (SOUTH_EUROPE.has(country)) return "南欧";
  if (continent === "欧洲") return "西欧";
  if (continent === "非洲") return "非洲";
  if (continent === "美洲") return "南美";
  if (continent === "大洋洲") return "大洋洲";
  if (continent === "亚洲") return "中东";
  return "其他";
}
export function flattenRestaurants(data) {
  return data.flatMap((cuisine) => cuisine.restaurants.map((restaurant, index) => ({
    ...restaurant, cuisine: cuisine.country, continent: cuisine.continent, region: regionForCountry(cuisine.country, cuisine.continent),
    flag: cuisine.flag, emoji: cuisine.emoji, cuisineDescription: cuisine.description, cuisineIndex: index, cuisineLat: cuisine.lat, cuisineLon: cuisine.lon,
  })));
}
export function groupByContinent(data) {
  const groups = new Map();
  for (const cuisine of data) { if (!groups.has(cuisine.continent)) groups.set(cuisine.continent, []); groups.get(cuisine.continent).push(cuisine); }
  return [...groups.entries()].map(([name, cuisines]) => ({ name, cuisines, ...centroid(cuisines) }));
}
export function centroid(items) {
  if (!items.length) return { lat: 0, lon: 0 };
  let x=0,y=0,z=0;
  for (const item of items) { const lat=Number(item.lat)*Math.PI/180,lon=Number(item.lon)*Math.PI/180; x+=Math.cos(lat)*Math.cos(lon); y+=Math.cos(lat)*Math.sin(lon); z+=Math.sin(lat); }
  x/=items.length;y/=items.length;z/=items.length;
  return { lat:Math.atan2(z,Math.hypot(x,y))*180/Math.PI,lon:Math.atan2(y,x)*180/Math.PI };
}
export function parseFlavors(description = "") { return description.split(/[、，,/·]+/).map((x)=>x.trim()).filter(Boolean); }
export function restaurantsForCity(data, city) { return city===SUPPORTED_CITY?flattenRestaurants(data):[]; }
export function restaurantRegions(data, city = SUPPORTED_CITY) {
  const groups = new Map();
  for (const row of restaurantsForCity(data,city)) {
    if (!groups.has(row.region)) groups.set(row.region,new Map());
    const countries=groups.get(row.region);
    if (!countries.has(row.cuisine)) countries.set(row.cuisine,[]);
    countries.get(row.cuisine).push(row);
  }
  return [...groups].map(([name,countries])=>({name,countries:[...countries].map(([country,restaurants])=>({country,restaurants}))}));
}
export function formatPrice(restaurant) {
  const {min,max}=restaurant;
  if(Number.isFinite(min)&&Number.isFinite(max))return "¥"+min.toLocaleString("ja-JP")+"–"+max.toLocaleString("ja-JP")+" / 人";
  if(Number.isFinite(min))return "¥"+min.toLocaleString("ja-JP")+" 起 / 人";
  return "预算暂无资料";
}
export function ratingSummary(restaurant) {
  if(!Number.isFinite(restaurant.rating))return "评分待核查";
  const source=restaurant.scoreSource||restaurant.source||"来源待标注";
  const count=Number.isFinite(restaurant.count)?" · "+restaurant.count.toLocaleString("ja-JP")+" 人评价":"";
  const checked=restaurant.checked?" · 核查 "+restaurant.checked:"";
  return source+" "+restaurant.rating+" / 5"+count+checked+" · 历史网页快照";
}
export function resolveCityFromCoordinates(lat,lon) {
  if(!Number.isFinite(lat)||!Number.isFinite(lon))return null;
  if(lat>=35.45&&lat<=35.95&&lon>=139.25&&lon<=140.05)return SUPPORTED_CITY;
  return null;
}
export function availableAreas(data) { return [...new Set(flattenRestaurants(data).map((r)=>r.area).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"zh-CN")); }
