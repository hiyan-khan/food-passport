import { readFile } from "node:fs/promises";
import { prepareCityCatalog } from "../../app/catalog/runtime.mjs";

const readJSON = (path) => readFile(new URL("../../data/" + path, import.meta.url), "utf8").then(JSON.parse);
export const manifest = await readJSON("manifest.json");
export const geography = await readJSON(manifest.global.geographyUrl);
export const cuisines = await readJSON(manifest.global.cuisinesUrl);
export const city = manifest.cities.find((entry) => entry.id === "tokyo");
export const tokyo = await readJSON(city.catalogUrl);
export const taxonomy = { ...geography, ...cuisines, version: manifest.taxonomyVersion };
export const data = prepareCityCatalog(tokyo, city, geography, cuisines);
