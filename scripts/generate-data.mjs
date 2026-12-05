import { readFile, writeFile } from "node:fs/promises";
const data = JSON.parse(await readFile(new URL("../restaurants.json", import.meta.url), "utf8"));
const taxonomy = JSON.parse(await readFile(new URL("../taxonomy.json", import.meta.url), "utf8"));
const regionNames = new Map((taxonomy.culturalRegions || []).map((region) => [region.id, region.name]));
for (const group of data) group.region_name = regionNames.get(group.region_id) || "其他";
await writeFile(new URL("../data.js", import.meta.url), "const D=" + JSON.stringify(data) + ";const T=" + JSON.stringify(taxonomy) + ";", "utf8");
