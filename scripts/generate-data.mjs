import { readFile, writeFile } from "node:fs/promises";
const data = JSON.parse(await readFile(new URL("../restaurants.json", import.meta.url), "utf8"));
await writeFile(new URL("../data.js", import.meta.url), "const D=" + JSON.stringify(data) + ";", "utf8");
