export const SUPPORTED_CITY = "东京";

const EAST_ASIA = new Set(["中国", "日本", "韩国", "朝鲜", "蒙古", "台湾"]);
const SOUTHEAST_ASIA = new Set(["泰国", "越南", "柬埔寨", "老挝", "缅甸", "马来西亚", "新加坡", "印度尼西亚", "菲律宾", "文莱", "东帝汶"]);
const SOUTH_ASIA = new Set(["印度", "巴基斯坦", "孟加拉国", "斯里兰卡", "尼泊尔", "不丹", "马尔代夫"]);
const MIDDLE_EAST = new Set(["土耳其", "伊朗", "伊拉克", "以色列", "约旦", "黎巴嫩", "叙利亚", "沙特阿拉伯", "阿联酋", "卡塔尔", "科威特", "巴林", "阿曼", "也门", "巴勒斯坦"]);
const CENTRAL_ASIA = new Set(["乌兹别克斯坦", "哈萨克斯坦", "吉尔吉斯斯坦", "塔吉克斯坦", "土库曼斯坦", "阿富汗"]);
const N_AMERICA = new Set(["美国", "加拿大"]);
const CENTRAL_AMERICA = new Set(["墨西哥", "危地马拉", "伯利兹", "萨尔瓦多", "洪都拉斯", "尼加拉瓜", "哥斯达黎加", "巴拿马"]);
const CARIBBEAN = new Set(["牙买加", "古巴", "多米尼加", "多米尼加共和国", "海地", "波多黎各", "巴哈马", "特立尼达和多巴哥"]);
const S_AMERICA = new Set(["巴西", "阿根廷", "秘鲁", "智利", "哥伦比亚", "委内瑞拉", "厄瓜多尔", "玻利维亚", "乌拉圭", "巴拉圭", "圭亚那", "苏里南"]);
const OCEANIA = new Set(["澳大利亚", "新西兰", "斐济", "萨摩亚", "汤加", "巴布亚新几内亚"]);
const AFRICA = new Set(["埃及", "摩洛哥", "突尼斯", "阿尔及利亚", "埃塞俄比亚", "南非", "尼日利亚", "肯尼亚", "加纳", "塞内加尔"]);
const EAST_EUROPE = new Set(["俄罗斯", "乌克兰", "波兰", "捷克", "斯洛伐克", "匈牙利", "罗马尼亚", "保加利亚", "塞尔维亚", "克罗地亚", "斯洛文尼亚", "波黑", "黑山", "北马其顿", "白俄罗斯", "摩尔多瓦", "格鲁吉亚", "亚美尼亚", "阿塞拜疆"]);
const CAUCASUS = new Set(["格鲁吉亚", "亚美尼亚", "阿塞拜疆"]);
const WEST_EUROPE = new Set(["法国", "德国", "比利时", "荷兰", "卢森堡", "瑞士", "奥地利", "列支敦士登", "摩纳哥"]);
const NORTH_EUROPE = new Set(["英国", "爱尔兰", "瑞典", "挪威", "丹麦", "芬兰", "冰岛"]);
const SOUTH_EUROPE = new Set(["意大利", "西班牙", "葡萄牙", "希腊", "塞浦路斯", "马耳他"]);
export const REGION_ORDER = ["东亚", "东南亚", "南亚", "中东", "中亚", "高加索", "东欧", "西欧", "北欧", "南欧", "北美", "中美洲", "加勒比", "南美", "非洲", "大洋洲", "亚洲其他", "欧洲其他", "美洲其他", "其他"];
const REGION_ORDER_INDEX = new Map(REGION_ORDER.map((name, index) => [name, index]));
export function compareRegions(a, b) { return (REGION_ORDER_INDEX.get(a) ?? REGION_ORDER.length) - (REGION_ORDER_INDEX.get(b) ?? REGION_ORDER.length) || a.localeCompare(b, "zh-CN"); }
export function regionForCountry(country, continent = "") {
  if (EAST_ASIA.has(country)) return "东亚";
  if (SOUTHEAST_ASIA.has(country)) return "东南亚";
  if (SOUTH_ASIA.has(country)) return "南亚";
  if (MIDDLE_EAST.has(country)) return "中东";
  if (CENTRAL_ASIA.has(country)) return "中亚";
  if (CAUCASUS.has(country)) return "高加索";
  if (N_AMERICA.has(country)) return "北美";
  if (CENTRAL_AMERICA.has(country)) return "中美洲";
  if (CARIBBEAN.has(country)) return "加勒比";
  if (S_AMERICA.has(country)) return "南美";
  if (OCEANIA.has(country)) return "大洋洲";
  if (AFRICA.has(country)) return "非洲";
  if (EAST_EUROPE.has(country)) return "东欧";
  if (WEST_EUROPE.has(country)) return "西欧";
  if (NORTH_EUROPE.has(country)) return "北欧";
  if (SOUTH_EUROPE.has(country)) return "南欧";
  if (continent === "欧洲") return "欧洲其他";
  if (continent === "非洲") return "非洲";
  if (continent === "美洲" || continent === "北美洲" || continent === "南美洲") return "美洲其他";
  if (continent === "大洋洲") return "大洋洲";
  if (continent === "亚洲") return "亚洲其他";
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
  const located = items.filter((item) => Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lon)) && !(Number(item.lat) === 0 && Number(item.lon) === 0));
  if (!located.length) return { lat: 0, lon: 0 };
  let x=0,y=0,z=0;
  for (const item of located) { const lat=Number(item.lat)*Math.PI/180,lon=Number(item.lon)*Math.PI/180; x+=Math.cos(lat)*Math.cos(lon); y+=Math.cos(lat)*Math.sin(lon); z+=Math.sin(lat); }
  x/=located.length;y/=located.length;z/=located.length;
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
  return [...groups].map(([name,countries])=>({name,countries:[...countries].map(([country,restaurants])=>({country,restaurants}))})).sort((a,b)=>compareRegions(a.name,b.name));
}
const LEVELS = ["world", "continent", "region", "country", "local"];
const ZOOM_UP = [1.2, 1.65, 2.1, 2.65];
const ZOOM_DOWN = [1.08, 1.5, 1.92, 2.42];
export function zoomLevelForZoom(zoom, currentLevel = "world") {
  let index = Math.max(0, LEVELS.indexOf(currentLevel));
  while (index < ZOOM_UP.length && zoom >= ZOOM_UP[index]) index++;
  while (index > 0 && zoom < ZOOM_DOWN[index - 1]) index--;
  return LEVELS[index];
}
export function distanceKm(a, b) {
  if (!a || !b || ![a.lat,a.lon,b.lat,b.lon].every(Number.isFinite)) return null;
  const rad = Math.PI / 180, p1=a.lat*rad,p2=b.lat*rad,dp=(b.lat-a.lat)*rad,dl=(b.lon-a.lon)*rad;
  const h=Math.sin(dp/2)**2+Math.cos(p1)*Math.cos(p2)*Math.sin(dl/2)**2;
  return 6371*2*Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));
}
function hasCoordinates(row) { return Number.isFinite(row.lat)&&Number.isFinite(row.lon)&&!(row.lat===0&&row.lon===0); }
function effectiveScoreSource(row) { return row.scoreSource||row.source||""; }
export function sortAvailability(rows, userLocation = null) {
  return {
    recommended: true,
    recent: Boolean(userLocation && rows.some(hasCoordinates)),
    rating: rows.some(row=>Number.isFinite(row.rating)),
    price: rows.some(row=>Number.isFinite(row.min)),
    newest: rows.some(row=>Number.isFinite(Date.parse(row.added_on||row.created_on||""))),
  };
}
export function sortRestaurants(rows, sort = "recommended", { userLocation = null } = {}) {
  const original = rows.map((row,index)=>({row,index}));
  const byIndex=(a,b)=>a.index-b.index;
  const missingLast=(a,b,av,bv,descending=false)=>{
    const ah=Number.isFinite(av),bh=Number.isFinite(bv);
    if(ah!==bh)return ah?-1:1;
    if(!ah)return byIndex(a,b);
    if(av===bv)return byIndex(a,b);
    return descending?bv-av:av-bv;
  };
  const result=original.sort((a,b)=>{
    const x=a.row,y=b.row;
    if(sort==="recent")return missingLast(a,b,distanceKm(userLocation,x),distanceKm(userLocation,y));
    if(sort==="rating"){
      const xs=effectiveScoreSource(x),ys=effectiveScoreSource(y);
      if(Boolean(xs)!==Boolean(ys))return xs?-1:1;
      if(xs&&ys&&xs!==ys)return xs.localeCompare(ys,"zh-CN")||byIndex(a,b);
      const rated=missingLast(a,b,x.rating,y.rating,true);
      if(rated)return rated;
      return missingLast(a,b,x.count,y.count,true);
    }
    if(sort==="price")return missingLast(a,b,x.min,y.min);
    if(sort==="newest")return missingLast(a,b,Date.parse(x.added_on||x.created_on||""),Date.parse(y.added_on||y.created_on||""),true);
    const quality=(row)=>[row.verification_level==="店铺与菜系已核实"?1:0,row.official_source?1:0,Array.isArray(row.source_links)?row.source_links.length:0];
    const qx=quality(x),qy=quality(y);
    for(let i=0;i<qx.length;i++)if(qx[i]!==qy[i])return qy[i]-qx[i];
    const xs=effectiveScoreSource(x),ys=effectiveScoreSource(y);
    if(xs&&xs===ys){const rated=missingLast(a,b,x.rating,y.rating,true);if(rated)return rated;const counted=missingLast(a,b,x.count,y.count,true);if(counted)return counted;}
    return byIndex(a,b);
  });
  return result.map(({row})=>row);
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
