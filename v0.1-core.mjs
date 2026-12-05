export const SUPPORTED_CITY = "东京";

export function flattenRestaurants(data) {
  return data.flatMap((cuisine) =>
    cuisine.restaurants.map((restaurant, index) => ({
      ...restaurant,
      cuisine: cuisine.country,
      continent: cuisine.continent,
      flag: cuisine.flag,
      emoji: cuisine.emoji,
      cuisineDescription: cuisine.description,
      cuisineIndex: index,
      cuisineLat: cuisine.lat,
      cuisineLon: cuisine.lon,
    })),
  );
}

export function groupByContinent(data) {
  const groups = new Map();
  for (const cuisine of data) {
    if (!groups.has(cuisine.continent)) groups.set(cuisine.continent, []);
    groups.get(cuisine.continent).push(cuisine);
  }
  return [...groups.entries()].map(([name, cuisines]) => ({
    name,
    cuisines,
    ...centroid(cuisines),
  }));
}

export function centroid(items) {
  if (!items.length) return { lat: 0, lon: 0 };
  let x = 0;
  let y = 0;
  let z = 0;
  for (const item of items) {
    const lat = Number(item.lat) * Math.PI / 180;
    const lon = Number(item.lon) * Math.PI / 180;
    x += Math.cos(lat) * Math.cos(lon);
    y += Math.cos(lat) * Math.sin(lon);
    z += Math.sin(lat);
  }
  const count = items.length;
  x /= count;
  y /= count;
  z /= count;
  return {
    lat: Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI,
    lon: Math.atan2(y, x) * 180 / Math.PI,
  };
}

export function parseFlavors(description = "") {
  return description.split(/[、，,/·]+/).map((x) => x.trim()).filter(Boolean);
}

export function restaurantsForCity(data, city) {
  return city === SUPPORTED_CITY ? flattenRestaurants(data) : [];
}

export function formatPrice(restaurant) {
  const { min, max } = restaurant;
  if (Number.isFinite(min) && Number.isFinite(max)) return "¥" + min.toLocaleString("ja-JP") + "–" + max.toLocaleString("ja-JP") + " / 人";
  if (Number.isFinite(min)) return "¥" + min.toLocaleString("ja-JP") + " 起 / 人";
  return "预算暂无资料";
}

export function ratingSummary(restaurant) {
  if (!Number.isFinite(restaurant.rating)) return "评分待核查";
  const source = restaurant.scoreSource || restaurant.source || "来源待标注";
  const count = Number.isFinite(restaurant.count) ? " · " + restaurant.count.toLocaleString("ja-JP") + " 人评价" : "";
  const checked = restaurant.checked ? " · 核查 " + restaurant.checked : "";
  return source + " " + restaurant.rating + " / 5" + count + checked + " · 历史网页快照";
}

export function resolveCityFromCoordinates(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat >= 35.45 && lat <= 35.95 && lon >= 139.25 && lon <= 140.05) return SUPPORTED_CITY;
  return null;
}

export function availableAreas(data) {
  return [...new Set(flattenRestaurants(data).map((r) => r.area).filter(Boolean))].sort((a, b) => a.localeCompare(b, "zh-CN"));
}

