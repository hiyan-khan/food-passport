import { readFile, writeFile, mkdir } from "node:fs/promises";
import { DIETARY_KEYS, METHOD_KEYS, verifiedDiet, verifiedMethods, verifiedPrice } from "../app/catalog/attributes.mjs";
import { isPublicRestaurant } from "../app/catalog/eligibility.mjs";
import { validAddressCoordinates } from "../app/catalog/validation.mjs";
const root = new URL("../", import.meta.url), read = path => readFile(new URL(path, root), "utf8").then(JSON.parse);
const manifest = await read("data/manifest.json"), sources = await read("docs/data/RC6.25-SOURCE-CHECKS.json");
const rows = [];
for (const city of manifest.cities.filter(city => city.catalogUrl)) rows.push(...(await read("data/" + city.catalogUrl)).restaurants);
const live = rows.filter(isPublicRestaurant), hasLocation = row => Number.isFinite(row.lat) && validAddressCoordinates(row);
const enriched = row => Boolean(row.dietary_attributes || row.cooking_methods || row.price_evidence);
const diets = DIETARY_KEYS.map(key => ({ key, yes: live.filter(row => verifiedDiet(row, key)).length, no: live.filter(row => row.dietary_attributes?.[key]?.status === "verified_no").length }));
const methods = METHOD_KEYS.map(key => ({ key, count: live.filter(row => verifiedMethods(row).some(item => item.method === key)).length }));
const quote = value => '"' + String(value ?? "").replaceAll('"', '""') + '"';
const columns = ["id", "name", "public", "brand_id", "content_review", "dietary_yes", "dietary_no", "cooking_methods", "verified_price", "historical_price_unverified", "reliable_location", "official_url", "source_check", "evidence_checked_on", "evidence_urls"];
const csv = [columns.join(","), ...rows.map(row => {
  const source = sources.sources.find(item => item.url === row.official_source);
  const items = [...Object.values(row.dietary_attributes || {}), ...(row.cooking_methods || []), ...(row.price_evidence ? [row.price_evidence] : [])];
  return [row.id,row.name,isPublicRestaurant(row),row.brand_id,enriched(row)?"targeted_content_review":"pending_content_review",DIETARY_KEYS.filter(key=>verifiedDiet(row,key)).join(";"),DIETARY_KEYS.filter(key=>row.dietary_attributes?.[key]?.status==="verified_no").join(";"),[...new Set(verifiedMethods(row).map(item=>item.method))].join(";"),Boolean(verifiedPrice(row)),Number.isFinite(row.min)&&!verifiedPrice(row),hasLocation(row),row.official_source,source?.status||source?.error||"no_existing_official_source",[...new Set(items.map(item=>item.checked_on).filter(Boolean))].join(";"),[...new Set(items.flatMap(item=>(item.sources||[]).map(source=>source.url)))].join(";")].map(quote).join(",");
})].join("\n")+"\n";
await mkdir(new URL("docs/data/",root),{recursive:true});await writeFile(new URL("docs/data/RC6.25-RESTAURANT-AUDIT.csv",root),csv);
const report = `# RC6.25 餐厅数据核验报告

核查日期：2026-12-27 UTC。数据版本：${manifest.cities.find(city=>city.id==="tokyo").dataVersion}。本报告严格区分全量结构检查、来源可访问性与逐项内容核实，不能把 HTTP 200 当作饮食安全证明。

## 数量口径

- 全部城市目录：${rows.length} 条稳定门店记录；可公开正常浏览 ${live.length} 家；其余 ${rows.length-live.length} 条为保留的非公开/纪念/待核状态。
- 可公开餐厅中 ${live.filter(hasLocation).length} 家有通过现有三类 provenance 校验的位置代表点，${live.filter(row=>!hasLocation(row)).length} 家缺少可靠位置。这解释了截图中的 232/197：是公开门店总量与已审核代表点覆盖数，不是品牌数，也不是全部历史记录总数。
- 本轮未新增/删除餐厅，稳定 ID、原有分店/品牌关系及授章归类保持不变。
- 全量 ${rows.length} 条做了结构、未知值、价格/位置覆盖和分店证据清点；${rows.filter(enriched).length} 条完成了有记录的定向内容审阅（包括无法确认的分店），不是每家所有属性均已核实。
- 原有来源去重 ${sources.sources.length} 个，HTTP 200 为 ${sources.sources.filter(s=>s.status===200).length} 个，其余 ${sources.sources.filter(s=>s.status!==200).length} 个失败。已对可读取页面扫描饮食声明线索并对关键菜单进一步核查；未通过正文/分店核验的线索不赋值。
- 有专用、可追溯价格证据 ${live.filter(verifiedPrice).length} 家；缺少此类价格证据 ${live.filter(row=>!verifiedPrice(row)).length} 家。历史 min/max 有值但缺乏本轮专用价格证据 ${live.filter(row=>Number.isFinite(row.min)&&!verifiedPrice(row)).length} 家，原始值保留而不用于预算/价格排序。

## 饮食属性覆盖（公开门店）

| 属性 | 已核实符合 | 已核实不符合 | 其余未知 |
|---|---:|---:|---:|
${diets.map(item=>`| ${item.key} | ${item.yes} | ${item.no} | ${live.length-item.yes-item.no} |`).join("\n")}

## 做法覆盖（公开门店，一店可多类）

| 做法 | 有来源且关联菜品的门店数 |
|---|---:|
${methods.map(item=>`| ${item.key} | ${item.count} |`).join("\n")}

## 逐店清单及未完成内容

[全部门店 CSV](data/RC6.25-RESTAURANT-AUDIT.csv) 包含每一家稳定 ID、公开状态、品牌、内容审阅状态、饮食是/否、做法、位置和价格缺项、来源及核验日期。content_review=pending_content_review 的记录尚未完成逐项内容核验；空属性一律未知，不因来源可打开而视为符合。reliable_location=false 与 verified_price=false 分别是完整缺位置/价格清单。

官网只有店名、订位入口、图片菜单或不明确的泛称时，本轮没有凭菜系批量推断。尚未完成的逐店菜单深查是明确剩余工作，不能宣称全部 ${rows.length} 家实地或逐项复核完毕。

## 争议与负责人复核事项

- Ta-im 恵比寿本店的历史官网链接实际描述丸之内分店；只给可确认的丸之内门店赋值，恵比寿保留未知。
- Malaychan 官网店铺页地址确认为目录中的东池袋地址；此前“不同门店”疑点已排除。官网提及认证机构，但本轮未独立核实有效证书，因此仅使用清真友好、不提供猪肉及明确素食套餐，不赋予清真认证。
- Nefertiti、Samarkand、Nirvanam、Mehman、YurTuz 的店方清真声明不等同独立认证。YurTuz 明确出售酒类；no-alcohol 为已核实不符合。Nefertiti 不用酒烹饪不等于不售酒，后者仍未知。
- Los Barbados 的无麸质说明仅对应 fonio 主食替换，不能认为整份餐或厨房无麸质。所有共用器具与交叉接触风险未核实处都明确提示。
- DevilCraft 官网有素食产品介绍，但未将集团泛称直接套用所有分店；Jame Jam 当前摘要与具体菜单适用范围仍待进一步确认。二者不据此自动赋值。
- 仅有单点价格、起价、需多人套餐或图片价格的来源没有拼凑“人均”；当前两家价格证据的午餐/通常参考范围在详情说明，非最终账单保证。
- 旧价格及评分字段原样保留供追溯。历史评分 ${rows.filter(row=>Number.isFinite(row.rating)).length} 条；不显示、不抓取、不影响排序，地图链接保留。

## 来源失败

${sources.sources.filter(item=>item.status!==200).map(item=>`- ${item.url} — ${item.status||item.error}`).join("\n")}

完整 HTTP 结果：[来源检查记录](data/RC6.25-SOURCE-CHECKS.json)。新增内容的官方来源链接及日期保存在城市 JSON 与逐店 CSV；网页正文未复制进仓库。地址、营业、位置的旧核验日期保持真实历史日期，不伪装成本轮新核验。
`;
await writeFile(new URL("docs/RC6.25-RESTAURANT-AUDIT.md",root),report);
console.log(JSON.stringify({records:rows.length,public:live.length,contentReviewed:rows.filter(enriched).length,located:live.filter(hasLocation).length,priced:live.filter(verifiedPrice).length,diets,methods}));
