import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const data = JSON.parse(await readFile(new URL("../restaurants.json", import.meta.url), "utf8"));
const browserData = await readFile(new URL("../data.js", import.meta.url), "utf8");

test("records have required fields and sourced ratings", () => {
 assert.ok(Array.isArray(data) && data.length > 0);
 const seen = new Set();
 for (const c of data) {
  for (const k of ["continent","flag","country","lat","lon","emoji","description","restaurants"]) assert.ok(k in c, "missing cuisine field: "+k);
  for (const r of c.restaurants) {
   for (const k of ["name","area","min","max","dish","rating","count","source","checked","scoreSource","status"]) assert.ok(k in r, "missing restaurant field: "+k);
   assert.equal(typeof r.name,"string"); assert.equal(typeof r.area,"string");
   assert.ok(r.rating===null || (typeof r.rating==="number" && r.rating>=0 && r.rating<=5));
   assert.ok(r.count===null || (Number.isInteger(r.count) && r.count>=0));
   if(r.rating!==null){assert.ok(r.count!==null);assert.ok(r.source);assert.ok(r.checked);assert.ok(r.scoreSource);}
   const id=c.country+"|"+r.name+"|"+r.area; assert.ok(!seen.has(id),"duplicate "+id); seen.add(id);
  }
 }
});

test("generated browser data matches canonical JSON", () => {
 assert.ok(browserData.startsWith("const D=")); assert.ok(browserData.endsWith(";"));
 assert.deepEqual(JSON.parse(browserData.slice(8,-1)),data);
});
