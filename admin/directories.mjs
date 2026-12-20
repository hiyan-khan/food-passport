const $ = id => document.getElementById(id);
let userOffset = 0, userSequence = 0;
let catalogue = null;
const registration = { pending: "待完成注册", password_set: "待完成资料", complete: "已完成", legacy: "历史账户" };
const operating = { confirmed_open: "核实营业", temporarily_closed: "暂时歇业", permanently_closed: "永久歇业", relocated: "迁址", unknown: "待核验" };

async function getJson(url) {
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store" });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.json();
}
function rowCells(values) {
  const row = document.createElement("tr");
  for (const value of values) {
    const cell = document.createElement("td");
    cell.textContent = value == null || value === "" ? "—" : String(value);
    row.append(cell);
  }
  return row;
}
export async function loadUsers() {
  const id = ++userSequence;
  $("userDirectoryStatus").textContent = "正在读取…";
  try {
    const params = new URLSearchParams({ query: $("userDirectoryQuery").value.trim(), offset: String(userOffset) });
    const data = await getJson("/api/admin/account-directory?" + params);
    if (id !== userSequence) return;
    $("userDirectoryRows").replaceChildren(...data.rows.map(row => rowCells([
      row.uid, row.nickname, row.registeredAt ? new Date(row.registeredAt).toLocaleString() : null,
      registration[row.registration] || "待核验", row.allowed ? "允许" : "当前名单未包含"
    ])));
    $("userDirectoryStatus").textContent = data.rows.length ? "第 " + (userOffset / 50 + 1) + " 页" : "未找到匹配账户。";
    $("userDirectoryPrev").disabled = userOffset === 0;
    $("userDirectoryNext").disabled = !data.hasMore;
  } catch {
    if (id !== userSequence) return;
    $("userDirectoryRows").replaceChildren();
    $("userDirectoryStatus").textContent = "账户目录尚未配置或暂时不可用。";
    $("userDirectoryPrev").disabled = $("userDirectoryNext").disabled = true;
  }
}

function coordinateKnown(row) {
  return Number.isFinite(row.lat) && Number.isFinite(row.lon) && Math.abs(row.lat) <= 90 && Math.abs(row.lon) <= 180 && (row.lat !== 0 || row.lon !== 0);
}
export function catalogueGaps(row) {
  return [
    [!(row.category || row.venue_services?.length), "餐厅类别"],
    [!(row.country_id || row.cuisine_area_id), "料理国家 / 区域"],
    [!row.verified_menu_items?.length, "已核推荐菜"],
    [!Number.isFinite(row.min), "人均消费"],
    [!row.station_names, "最近车站"],
    [!row.address, "地址"],
    [!row.operating_status || row.operating_status === "unknown", "营业状态"],
    [!row.map_url, "地图链接"],
    [!coordinateKnown(row), "坐标"]
  ].filter(([missing]) => missing).map(([, label]) => label);
}
function renderCatalogue() {
  if (!catalogue) return;
  const q = $("catalogueQuery").value.trim().toLowerCase();
  const onlyGaps = $("catalogueGapsOnly").checked;
  const rows = catalogue.filter(row => (!onlyGaps || catalogueGaps(row).length) && [row.id, row.name, row.city, row.country_id,
    row.cuisine_area_id, ...(row.cuisine_region_ids || []), ...Object.values(row.name_localized || {})].some(value => String(value || "").toLowerCase().includes(q)));
  $("catalogueRows").replaceChildren(...rows.map(row => rowCells([
    row.id, row.name, row.city, [row.country_id || row.cuisine_area_id, ...(row.cuisine_region_ids || [])].filter(Boolean).join(" / "),
    operating[row.operating_status] || "待核验", catalogueGaps(row).join("、") || "所列字段齐全"
  ])));
  $("catalogueStatus").textContent = "已发布目录 " + catalogue.length + " 条，显示 " + rows.length + " 条";
}
export async function loadCatalogue(force = false) {
  if (catalogue && !force) { renderCatalogue(); return; }
  $("catalogueStatus").textContent = "正在读取已发布目录…";
  try {
    const manifest = await getJson("/data/manifest.json");
    const cities = manifest.cities.filter(city => city.status === "open" && city.catalogUrl);
    const payloads = await Promise.all(cities.map(city => {
      const url = new URL(city.catalogUrl, location.origin + "/data/");
      if (url.origin !== location.origin || !url.pathname.startsWith("/data/cities/") || !url.pathname.endsWith(".json"))
        throw new Error("invalid_catalogue");
      return getJson(url.href);
    }));
    catalogue = payloads.flatMap(payload => payload.restaurants.map(row => ({ ...row, city: payload.cityId })));
    renderCatalogue();
  } catch {
    catalogue = null;
    $("catalogueRows").replaceChildren();
    $("catalogueStatus").textContent = "已发布目录暂时不可读取。";
  }
}
export function bindDirectories() {
  const query = () => { userOffset = 0; loadUsers(); };
  $("userDirectorySearch").addEventListener("click", query);
  $("userDirectoryQuery").addEventListener("keydown", event => { if (event.key === "Enter") query(); });
  $("userDirectoryPrev").addEventListener("click", () => { userOffset = Math.max(0, userOffset - 50); loadUsers(); });
  $("userDirectoryNext").addEventListener("click", () => { userOffset += 50; loadUsers(); });
  $("catalogueQuery").addEventListener("input", renderCatalogue);
  $("catalogueGapsOnly").addEventListener("change", renderCatalogue);
  $("catalogueRefresh").addEventListener("click", () => loadCatalogue(true));
}
