import {
  SUPPORTED_CITY,
  availableAreas,
  centroid,
  flattenRestaurants,
  formatPrice,
  groupByContinent,
  parseFlavors,
  ratingSummary,
  resolveCityFromCoordinates,
  restaurantsForCity,
} from "./v0.1-core.mjs";

const D = Array.isArray(window.__FOOD_DATA) ? window.__FOOD_DATA : [];
const $ = (selector) => document.querySelector(selector);
const allRestaurants = flattenRestaurants(D);
const continentGroups = groupByContinent(D);
const storedCity = (() => {
  try { return localStorage.getItem("food-passport-city") || SUPPORTED_CITY; }
  catch { return SUPPORTED_CITY; }
})();
const state = {
  level: "world",
  continent: null,
  country: null,
  city: availableAreas(D).length ? storedCity : SUPPORTED_CITY,
  lon: 25,
  lat: 12,
  zoom: 1,
  view: "explore",
  activeTab: "explore",
  detailRestaurant: null,
  exploreScroll: 0,
  animationFrame: 0,
};
const canvas = $("#earth");
const ctx = canvas.getContext("2d");
const hitZones = [];
const pointerMap = new Map();
let pinchStart = null;
let dragStart = null;
let toastTimer = 0;

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}
function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("is-visible"), 2400);
}
function cityRestaurants() {
  return restaurantsForCity(D, state.city);
}
function countCuisineRestaurants(cuisine) {
  return state.city === SUPPORTED_CITY ? cuisine.restaurants.length : 0;
}
function countryByName(name) {
  return D.find((c) => c.country === name) || null;
}
function groupForName(name) {
  return continentGroups.find((g) => g.name === name) || null;
}
function navigateToContinent(name) {
  const group = groupForName(name);
  if (!group) return;
  state.level = "continent";
  state.continent = name;
  state.country = null;
  animateTo(group.lat, group.lon, 1.55);
  render();
}
function navigateToCountry(name) {
  const cuisine = countryByName(name);
  if (!cuisine) return;
  state.level = "country";
  state.continent = cuisine.continent;
  state.country = name;
  animateTo(cuisine.lat, cuisine.lon, 2.05);
  render();
}
function navigateUp() {
  if (state.level === "country" && state.continent) {
    state.level = "continent";
    state.country = null;
    const group = groupForName(state.continent);
    if (group) animateTo(group.lat, group.lon, 1.55);
  } else {
    state.level = "world";
    state.continent = null;
    state.country = null;
    animateTo(12, 25, 1);
  }
  render();
}
function currentNodes() {
  if (state.level === "world") {
    return continentGroups.map((g) => ({
      type: "continent", name: g.name, lat: g.lat, lon: g.lon,
      emoji: continentEmoji(g.name), count: g.cuisines.length,
    }));
  }
  if (state.level === "continent") {
    return D.filter((c) => c.continent === state.continent).map((c) => ({
      type: "country", name: c.country, lat: c.lat, lon: c.lon,
      emoji: c.flag, count: countCuisineRestaurants(c),
    }));
  }
  const selected = countryByName(state.country);
  return selected ? [{
    type: "country", name: selected.country, lat: selected.lat, lon: selected.lon,
    emoji: selected.flag, count: countCuisineRestaurants(selected),
  }] : [];
}
function continentEmoji(name) {
  return ({
    "亚洲": "✦", "欧洲": "✧", "非洲": "◈", "北美洲": "◇",
    "南美洲": "◉", "大洋洲": "✳",
  })[name] || "✦";
}
function project(lat, lon, cx, cy, radius) {
  const p = lat * Math.PI / 180;
  const h = (lon - state.lon) * Math.PI / 180;
  const camera = state.lat * Math.PI / 180;
  const x = Math.cos(p) * Math.sin(h);
  const y = Math.sin(p) * Math.cos(camera) - Math.cos(p) * Math.cos(h) * Math.sin(camera);
  const z = Math.sin(p) * Math.sin(camera) + Math.cos(p) * Math.cos(h) * Math.cos(camera);
  return { x: cx + radius * x, y: cy - radius * y, z };
}
function drawGlobe() {
  if (!ctx) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = rect.width;
  const height = rect.height;
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const radius = Math.min(width, height) * .405 * state.zoom;
  const cx = width / 2;
  const cy = height / 2 + Math.min(28, height * .035);
  hitZones.length = 0;

  const glow = ctx.createRadialGradient(cx - radius * .22, cy - radius * .32, radius * .08, cx, cy, radius * 1.2);
  glow.addColorStop(0, "#2d6147");
  glow.addColorStop(.65, "#1c4939");
  glow.addColorStop(1, "#0d271f");
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = glow;
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  const shade = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  shade.addColorStop(0, "rgba(238,219,165,.10)");
  shade.addColorStop(.42, "rgba(7,22,18,0)");
  shade.addColorStop(1, "rgba(1,9,8,.42)");
  ctx.fillStyle = shade;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

  ctx.strokeStyle = "rgba(237,223,183,.13)";
  ctx.lineWidth = 1;
  for (const latitude of [-60, -30, 0, 30, 60]) drawLatitude(latitude, cx, cy, radius);
  for (const offset of [-60, -30, 0, 30, 60]) drawMeridian(offset, cx, cy, radius);

  for (let i = 0; i < 170; i++) {
    const a = (i * 137.508 + 22) * Math.PI / 180;
    const rr = radius * Math.sqrt(((i * 47) % 997) / 997);
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    ctx.fillStyle = i % 9 === 0 ? "rgba(236,211,148,.22)" : "rgba(220,236,212,.08)";
    ctx.fillRect(x, y, i % 11 === 0 ? 1.8 : 1, i % 11 === 0 ? 1.8 : 1);
  }

  for (const node of currentNodes()) {
    const point = project(node.lat, node.lon, cx, cy, radius);
    if (point.z < -.14) continue;
    const dot = node.type === "continent" ? 6 : state.level === "country" ? 9 : 5.5;
    ctx.beginPath();
    ctx.arc(point.x, point.y, dot + 8, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(223,189,116,.12)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(point.x, point.y, dot, 0, Math.PI * 2);
    ctx.fillStyle = "#f0d48b";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,247,219,.85)";
    ctx.lineWidth = 1;
    ctx.stroke();
    const label = state.level === "world" ? node.name : node.emoji + " " + node.name;
    ctx.font = "11px system-ui, sans-serif";
    const labelWidth = ctx.measureText(label).width;
    const textX = Math.max(7, Math.min(width - labelWidth - 7, point.x + 10));
    const textY = Math.max(14, Math.min(height - 10, point.y - 8));
    ctx.fillStyle = "rgba(8,28,22,.75)";
    ctx.fillRect(textX - 4, textY - 12, labelWidth + 8, 18);
    ctx.fillStyle = "#f5e8c4";
    ctx.fillText(label, textX, textY);
    hitZones.push({ ...node, x: point.x, y: point.y, r: Math.max(22, dot + 12) });
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(229,205,141,.38)";
  ctx.lineWidth = 1;
  ctx.stroke();
}
function drawLatitude(latitude, cx, cy, radius) {
  ctx.beginPath();
  let drawing = false;
  for (let lon = state.lon - 180; lon <= state.lon + 180; lon += 3) {
    const p = project(latitude, lon, cx, cy, radius);
    if (p.z > 0) {
      if (!drawing) { ctx.moveTo(p.x, p.y); drawing = true; } else ctx.lineTo(p.x, p.y);
    } else drawing = false;
  }
  ctx.stroke();
}
function drawMeridian(offset, cx, cy, radius) {
  ctx.beginPath();
  let drawing = false;
  for (let lat = -88; lat <= 88; lat += 3) {
    const p = project(lat, state.lon + offset, cx, cy, radius);
    if (p.z > 0) {
      if (!drawing) { ctx.moveTo(p.x, p.y); drawing = true; } else ctx.lineTo(p.x, p.y);
    } else drawing = false;
  }
  ctx.stroke();
}
function animateTo(lat, lon, zoom) {
  cancelAnimationFrame(state.animationFrame);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const start = { lat: state.lat, lon: state.lon, zoom: state.zoom };
  const end = { lat, lon, zoom };
  if (reduce) {
    Object.assign(state, end);
    drawGlobe();
    return;
  }
  const startTime = performance.now();
  const duration = 1080;
  const step = (now) => {
    const t = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    state.lat = start.lat + (end.lat - start.lat) * eased;
    state.lon = start.lon + (end.lon - start.lon) * eased;
    state.zoom = start.zoom + (end.zoom - start.zoom) * eased;
    drawGlobe();
    if (t < 1) state.animationFrame = requestAnimationFrame(step);
  };
  state.animationFrame = requestAnimationFrame(step);
}
function renderRail() {
  const rail = $("#continent-rail");
  rail.replaceChildren();
  for (const group of continentGroups) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = continentEmoji(group.name) + " " + group.name;
    button.className = state.continent === group.name ? "is-selected" : "";
    button.addEventListener("click", () => navigateToContinent(group.name));
    rail.append(button);
  }
  rail.hidden = state.level !== "world";
}
function renderBreadcrumbs() {
  const crumbs = $("#breadcrumbs");
  crumbs.replaceChildren();
  const add = (label, action, active) => {
    if (crumbs.childElementCount) {
      const separator = document.createElement("span");
      separator.textContent = "›";
      crumbs.append(separator);
    }
    const node = active ? document.createElement("span") : document.createElement("button");
    node.textContent = label;
    if (!active) {
      node.type = "button";
      node.addEventListener("click", action);
    }
    crumbs.append(node);
  };
  add("世界", () => { state.level = "world"; state.continent = null; state.country = null; animateTo(12,25,1); render(); }, state.level === "world");
  if (state.continent) add(state.continent, () => {
    const group = groupForName(state.continent);
    state.level = "continent"; state.country = null;
    if (group) animateTo(group.lat,group.lon,1.55);
    render();
  }, state.level === "continent");
  if (state.country) add(state.country, () => {}, true);
}
function makeCountryButton(cuisine) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "country-choice";
  button.setAttribute("aria-label", cuisine.country + "，东京 " + countCuisineRestaurants(cuisine) + " 家候选餐厅");
  const icon = document.createElement("span");
  icon.textContent = cuisine.flag || "✦";
  const text = document.createElement("span");
  const strong = document.createElement("strong");
  strong.textContent = cuisine.country;
  const small = document.createElement("small");
  small.textContent = state.city === SUPPORTED_CITY ? countCuisineRestaurants(cuisine) + " 家东京候选" : "该城市暂无收录";
  text.append(strong, small);
  button.append(icon, text);
  button.addEventListener("click", () => navigateToCountry(cuisine.country));
  return button;
}
function makeRestaurantRow(restaurant) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "restaurant-row";
  const icon = document.createElement("span");
  icon.className = "restaurant-thumb";
  icon.textContent = restaurant.emoji || "🍽";
  const copy = document.createElement("span");
  const name = document.createElement("strong");
  name.textContent = restaurant.name;
  const meta = document.createElement("small");
  meta.textContent = restaurant.area ? "📍 " + restaurant.area + " · " + formatPrice(restaurant) : formatPrice(restaurant);
  copy.append(name, meta);
  const rating = document.createElement("span");
  rating.className = "row-rating";
  rating.textContent = Number.isFinite(restaurant.rating) ? restaurant.rating.toFixed(2) : "待核查";
  button.append(icon, copy, rating);
  button.addEventListener("click", () => openRestaurant(restaurant));
  return button;
}
function renderPanel() {
  const panel = $("#focus-panel");
  if (state.level === "world") {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;
  renderBreadcrumbs();
  const content = $("#panel-content");
  content.replaceChildren();
  const chips = $("#flavor-chips");
  chips.replaceChildren();

  if (state.level === "continent") {
    const group = groupForName(state.continent);
    $("#focus-title").textContent = state.continent + "料理";
    $("#focus-description").textContent = group ? group.cuisines.length + " 个已有菜系 · 点选一个查看东京餐厅" : "";
    $("#level-up").setAttribute("aria-label", "返回世界视角");
    const note = document.createElement("p");
    note.className = "panel-note";
    note.textContent = state.city === SUPPORTED_CITY ? "东京目录按现有餐厅数据展示；没有数据的城市不会显示虚构结果。" : state.city + "暂无餐厅收录。";
    content.append(note);
    const grid = document.createElement("div");
    grid.className = "country-grid";
    (group?.cuisines || []).forEach((c) => grid.append(makeCountryButton(c)));
    content.append(grid);
  } else {
    const cuisine = countryByName(state.country);
    $("#focus-title").textContent = cuisine ? cuisine.emoji + " " + cuisine.country + "料理" : "料理";
    $("#focus-description").textContent = cuisine?.description ? "代表风味 · " + cuisine.description : "";
    $("#level-up").setAttribute("aria-label", "返回大洲");
    if (cuisine?.description) {
      for (const flavor of parseFlavors(cuisine.description)) {
        const chip = document.createElement("span");
        chip.textContent = flavor;
        chips.append(chip);
      }
    }
    const rows = state.city === SUPPORTED_CITY && cuisine ? cuisine.restaurants : [];
    const note = document.createElement("p");
    note.className = "panel-note";
    note.textContent = state.city === SUPPORTED_CITY
      ? rows.length + " 家目录候选 · 详情仅显示已核实资料"
      : state.city + "暂无收录 · 东京目录仍可从右上角切换回来";
    content.append(note);
    if (!rows.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "这里暂时没有餐厅数据。我们不会用示例内容填充空白。";
      content.append(empty);
    } else {
      rows.forEach((r) => content.append(makeRestaurantRow({
        ...r, cuisine: cuisine.country, continent: cuisine.continent, flag: cuisine.flag, emoji: cuisine.emoji,
      })));
    }
  }
}
function renderExploreHeading() {
  if (state.level === "country") {
    $("#view-title").textContent = state.country + "料理";
    $("#view-subtitle").textContent = state.city + " · 选择一家餐厅查看已核实资料";
  } else if (state.level === "continent") {
    $("#view-title").textContent = state.continent + "料理";
    $("#view-subtitle").textContent = "继续选择菜系；东京有数据的区域会显示餐厅候选";
  } else {
    $("#view-title").textContent = "从地球，找到下一餐";
    $("#view-subtitle").textContent = "选择大洲，再逐层探索料理与餐厅";
  }
}
function render() {
  renderExploreHeading();
  renderRail();
  renderPanel();
  drawGlobe();
  if (state.view === "restaurants") renderRestaurantList();
}
function renderRestaurantList() {
  const target = $("#all-restaurants");
  target.replaceChildren();
  const rows = cityRestaurants();
  $("#restaurant-count").textContent = state.city === SUPPORTED_CITY ? rows.length + " 家目录候选 · 缺失资料会明确标注" : state.city + "暂无餐厅收录";
  if (!rows.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "目前只开放东京目录。选择东京即可查看现有餐厅。";
    target.append(empty);
    return;
  }
  for (const r of rows) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "feed-card";
    const art = document.createElement("span");
    art.className = "feed-art";
    art.textContent = r.emoji || "🍽";
    const details = document.createElement("span");
    const title = document.createElement("h2");
    title.textContent = (r.flag || "") + " " + r.name;
    const meta = document.createElement("p");
    meta.textContent = r.cuisine + " · 📍 " + (r.area || "位置暂无资料");
    const price = document.createElement("p");
    price.textContent = formatPrice(r) + (Number.isFinite(r.rating) ? " · " + r.rating.toFixed(2) : "");
    details.append(title, meta, price);
    const arrow = document.createElement("span");
    arrow.className = "feed-arrow";
    arrow.textContent = "↗";
    button.append(art, details, arrow);
    button.addEventListener("click", () => openRestaurant(r));
    target.append(button);
  }
}
function detailAnchor(label, href) {
  const a = document.createElement("a");
  a.textContent = label;
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}
function fact(label, value) {
  const box = document.createElement("div");
  box.className = "detail-fact";
  const small = document.createElement("small");
  small.textContent = label;
  const strong = document.createElement("strong");
  strong.textContent = value || "暂无资料";
  box.append(small, strong);
  return box;
}
function renderDetail(restaurant) {
  const root = $("#detail-content");
  root.replaceChildren();
  const hero = document.createElement("div");
  hero.className = "detail-hero";
  hero.textContent = restaurant.emoji || "🍽";
  const title = document.createElement("h1");
  title.className = "detail-title";
  title.textContent = restaurant.name;
  const subtitle = document.createElement("p");
  subtitle.className = "detail-subtitle";
  subtitle.textContent = (restaurant.flag || "") + " " + restaurant.cuisine + " · " + (restaurant.area ? "东京 · " + restaurant.area : "地区暂无资料");
  const rating = document.createElement("div");
  rating.className = "detail-rating";
  rating.textContent = ratingSummary(restaurant);
  const grid = document.createElement("div");
  grid.className = "detail-grid";
  grid.append(
    fact("人均参考", formatPrice(restaurant)),
    fact("营业时间", "暂无核实资料"),
    fact("地址", restaurant.area ? "东京 · " + restaurant.area + "（具体地址待核实）" : "暂无核实地址"),
    fact("距离", "暂无可靠餐厅坐标"),
  );
  const menu = document.createElement("section");
  menu.className = "detail-section";
  const menuTitle = document.createElement("h2");
  menuTitle.textContent = "代表菜与用餐提示";
  const menuCopy = document.createElement("p");
  menuCopy.textContent = restaurant.dish || "暂无核实菜品资料";
  menu.append(menuTitle, menuCopy);
  const about = document.createElement("section");
  about.className = "detail-section";
  const aboutTitle = document.createElement("h2");
  aboutTitle.textContent = "资料说明";
  const aboutCopy = document.createElement("p");
  aboutCopy.textContent = restaurant.status || "餐厅信息需以商家当前页面为准。评分如有记录，为注明来源的历史快照，不代表实时评分。";
  about.append(aboutTitle, aboutCopy);
  const links = document.createElement("div");
  links.className = "detail-links";
  const query = encodeURIComponent(restaurant.name + " " + (restaurant.area || "") + " 东京");
  links.append(detailAnchor("在地图中查找 ↗", "https://www.google.com/maps/search/?api=1&query=" + query));
  const source = restaurant.source;
  if (typeof source === "string" && /^https?:\/\//i.test(source)) links.append(detailAnchor("查看来源 ↗", source));
  const booking = restaurant.bookingUrl || restaurant.reservationUrl;
  if (typeof booking === "string" && /^https?:\/\//i.test(booking)) links.append(detailAnchor("预约 ↗", booking));
  root.append(hero, title, subtitle, rating, grid, menu, about, links);
}
function openRestaurant(restaurant) {
  state.exploreScroll = $("#panel-content").scrollTop;
  state.detailRestaurant = restaurant;
  state.view = "detail";
  renderDetail(restaurant);
  showView();
  history.pushState({ foodPassport: "detail" }, "", "#restaurant");
}
function showView() {
  $("#explore-view").hidden = state.view !== "explore";
  $("#restaurants-view").hidden = state.view !== "restaurants";
  $("#detail-view").hidden = state.view !== "detail";
  $("#placeholder-view").hidden = !["passport", "community", "mine"].includes(state.view);
  if (state.view === "restaurants") renderRestaurantList();
  if (state.view === "explore") requestAnimationFrame(() => { $("#panel-content").scrollTop = state.exploreScroll; drawGlobe(); });
  const labels = {
    passport: ["PASSPORT", "护照", "让每一餐，成为旅行的一页。第一版先专注探索东京料理目录。"],
    community: ["COMMUNITY", "社区", "社区功能正在设计中。当前版本不收集账户、帖子或个人资料。"],
    mine: ["YOUR SPACE", "我的", "个人空间尚未开放。收藏与账户功能会在后续产品设计确认后再做。"],
  };
  if (labels[state.view]) {
    $("#placeholder-kicker").textContent = labels[state.view][0];
    $("#placeholder-title").textContent = labels[state.view][1];
    $("#placeholder-copy").textContent = labels[state.view][2];
  }
  document.querySelectorAll(".nav-item").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.tab === state.activeTab);
    if (button.dataset.tab === state.activeTab) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
}
function setCity(city) {
  state.city = city;
  try { localStorage.setItem("food-passport-city", city); } catch {}
  $("#city-select").value = city;
  if (city !== SUPPORTED_CITY) toast(city + "暂无餐厅收录；东京目录仍可使用");
  render();
  if (state.view === "restaurants") renderRestaurantList();
}
function onCityChange(event) {
  setCity(event.target.value);
}
function locateCity() {
  if (!navigator.geolocation) {
    toast("无法获取定位；可手动选择东京");
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (position) => {
      const city = resolveCityFromCoordinates(position.coords.latitude, position.coords.longitude);
      if (city) {
        setCity(city);
        toast("已选择东京。位置坐标不会保存");
      } else {
        toast("当前位置暂无目录；可手动选择东京");
      }
    },
    () => toast("未获准使用定位；仍可手动选择东京"),
    { maximumAge: 60000, timeout: 8000 },
  );
}
function onGlobeClick(x, y) {
  let nearest = null;
  let nearestDistance = Infinity;
  for (const zone of hitZones) {
    const distance = Math.hypot(zone.x - x, zone.y - y);
    if (distance < zone.r && distance < nearestDistance) { nearest = zone; nearestDistance = distance; }
  }
  if (!nearest) return;
  if (nearest.type === "continent") navigateToContinent(nearest.name);
  else navigateToCountry(nearest.name);
}
function pointerDown(event) {
  canvas.setPointerCapture(event.pointerId);
  pointerMap.set(event.pointerId, { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY });
  if (pointerMap.size === 1) {
    dragStart = { x: event.clientX, y: event.clientY, lon: state.lon, lat: state.lat, moved: false };
  } else if (pointerMap.size === 2) {
    const points = [...pointerMap.values()];
    pinchStart = { distance: Math.hypot(points[0].x-points[1].x, points[0].y-points[1].y), zoom: state.zoom };
    dragStart = null;
  }
}
function pointerMove(event) {
  if (!pointerMap.has(event.pointerId)) return;
  pointerMap.set(event.pointerId, { ...pointerMap.get(event.pointerId), x: event.clientX, y: event.clientY });
  if (pointerMap.size >= 2 && pinchStart) {
    const points = [...pointerMap.values()];
    const distance = Math.hypot(points[0].x-points[1].x, points[0].y-points[1].y);
    state.zoom = Math.max(.78, Math.min(2.7, pinchStart.zoom * distance / Math.max(1, pinchStart.distance)));
    drawGlobe();
    return;
  }
  if (pointerMap.size === 1 && dragStart) {
    const pointer = pointerMap.get(event.pointerId);
    const dx = event.clientX - dragStart.x;
    const dy = event.clientY - dragStart.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) dragStart.moved = true;
    state.lon = dragStart.lon - dx / Math.max(1, canvas.clientWidth) * 190 / state.zoom;
    state.lat = Math.max(-72, Math.min(72, dragStart.lat + dy / Math.max(1, canvas.clientHeight) * 145 / state.zoom));
    drawGlobe();
  }
}
function pointerUp(event) {
  const wasTap = pointerMap.size === 1 && dragStart && !dragStart.moved;
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  pointerMap.delete(event.pointerId);
  if (!pointerMap.size) {
    if (wasTap) onGlobeClick(x, y);
    dragStart = null;
    pinchStart = null;
  } else if (pointerMap.size < 2) {
    pinchStart = null;
    const remaining = [...pointerMap.values()][0];
    dragStart = remaining ? { x: remaining.x, y: remaining.y, lon: state.lon, lat: state.lat, moved: true } : null;
  }
}
function setTab(tab) {
  if (state.view === "detail") {
    state.activeTab = tab;
    state.view = tab === "restaurants" ? "restaurants" : tab;
  } else {
    state.activeTab = tab;
    state.view = tab;
  }
  if (state.view === "explore") render();
  showView();
}
function onPopState() {
  if (state.view === "detail") {
    state.view = state.activeTab === "restaurants" ? "restaurants" : "explore";
    showView();
  }
}
function handleKeyboard(event) {
  if (event.target.matches("input,select,button")) return;
  if (event.key === "ArrowLeft") state.lon -= 9;
  else if (event.key === "ArrowRight") state.lon += 9;
  else if (event.key === "ArrowUp") state.lat = Math.min(72, state.lat + 7);
  else if (event.key === "ArrowDown") state.lat = Math.max(-72, state.lat - 7);
  else if (event.key === "+" || event.key === "=") state.zoom = Math.min(2.7, state.zoom + .12);
  else if (event.key === "-") state.zoom = Math.max(.78, state.zoom - .12);
  else return;
  event.preventDefault();
  drawGlobe();
}

$("#city-select").value = state.city;
$("#city-select").addEventListener("change", onCityChange);
$("#locate-button").addEventListener("click", locateCity);
$("#level-up").addEventListener("click", navigateUp);
$("#world-view").addEventListener("click", () => { state.level="world";state.continent=null;state.country=null;animateTo(12,25,1);render(); });
$("#zoom-in").addEventListener("click", () => { state.zoom = Math.min(2.7, state.zoom + .18); drawGlobe(); });
$("#zoom-out").addEventListener("click", () => { state.zoom = Math.max(.78, state.zoom - .18); drawGlobe(); });
$("#detail-back").addEventListener("click", () => history.back());
$("#back-to-explore").addEventListener("click", () => setTab("explore"));
document.querySelectorAll(".nav-item").forEach((button) => button.addEventListener("click", () => setTab(button.dataset.tab)));
canvas.addEventListener("pointerdown", pointerDown);
canvas.addEventListener("pointermove", pointerMove);
canvas.addEventListener("pointerup", pointerUp);
canvas.addEventListener("pointercancel", pointerUp);
canvas.addEventListener("keydown", handleKeyboard);
$("#panel-content").addEventListener("scroll", (event) => { state.exploreScroll = event.currentTarget.scrollTop; }, { passive: true });
window.addEventListener("resize", drawGlobe);
window.addEventListener("popstate", onPopState);
if (!D.length) toast("餐厅目录未载入，请检查数据文件");
render();
showView();

