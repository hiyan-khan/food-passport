import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { resolveCatalogSource } from "../app/catalog/cloud.mjs";

const db = new PGlite();
const read = (path) => readFile(path, "utf8");
const run = (sql, params) => db.query(sql, params).then(result => result.rows);
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth; create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql as 'select null::uuid';
create function public.rls_auto_enable() returns event_trigger language plpgsql as $$ begin null; end $$;
create event trigger ensure_rls on ddl_command_end execute function public.rls_auto_enable();
`);
const files = (await readdir("supabase/migrations")).sort();
for (const file of files.filter(x => !x.includes("catalog_release_workflow"))) await db.exec(await read("supabase/migrations/" + file));
await db.exec(`
insert into public.fp_cities values ('test', '{"en-US":"Test","ja-JP":"Test","zh-CN":"Test"}', 'open', 'test-v1');
insert into public.fp_countries (id,source) values ('jp','{"id":"jp"}');
`);
const row = (id, name) => ({ id, name, country_id: "jp", release_status: "verified",
  operating_status: "confirmed_open", address: "Test address", map_url: "https://example.invalid/map",
  operating_status_checked: "2026-12-08", operating_status_sources: ["https://example.invalid/review"],
  description_localized: { "zh-CN": "测试", "ja-JP": "テスト", "en-US": "Test" } });
await run("insert into public.fp_restaurants (id,city_id,country_id,operating_status,visibility,catalog) values ('test-one','test','jp','confirmed_open','published',$1)", [JSON.stringify(row("test-one","Original"))]);
await db.exec(await read("supabase/migrations/" + files.find(x => x.includes("catalog_release_workflow"))));
const [initial] = await run("select package from public.fp_catalog_releases where city_id='test' and version='test-v1'");
function candidate(version, rows) {
  return { ...initial.package, dataVersion: version, restaurants: rows, publishedRecordCount: rows.length };
}
const draft = async (p, changes) => (await run(`
with input as (select $1::jsonb as data,$2::jsonb as review)
insert into fp_internal.catalog_batches (city_id,base_version,version,candidate,review_material,digest)
select 'test','test-v1',data->>'dataVersion',data,review,
encode(sha256(convert_to(jsonb_build_object('candidate',data,'review',review)::text,'UTF8')),'hex') from input
returning id,digest,state`, [JSON.stringify(p), JSON.stringify({ changes })]))[0];
const submit = id => run("select fp_internal.catalog_submit($1)", [id]);
const approve = (id,digest) => run("select fp_internal.catalog_approve($1,$2,'Owner QA')",[id,digest]);
const importBatch = id => run("select fp_internal.catalog_import($1)",[id]);
const publish = id => run("select fp_internal.catalog_publish($1)",[id]);
const head = async () => (await run("select version from public.fp_catalog_heads where city_id='test'"))[0].version;
const revised = row("test-one","Updated");
const added = row("test-two","New");
const batch = await draft(candidate("test-v2",[revised,added]), [{id:"test-one",action:"edit"},{id:"test-two",action:"add"}]);
const racing = await draft(candidate("test-v3",[revised]), [{id:"test-one",action:"edit"}]);
const invalid = await draft(candidate("test-invalid",[{...revised, verification_private: "internal"}]),[]);
await assert.rejects(submit(invalid.id),/publication validation/);
assert.equal(batch.state,"collected");
await assert.rejects(publish(batch.id),/not eligible/);
await submit(batch.id);
await assert.rejects(approve(batch.id,"wrong"),/does not match/);
await assert.rejects(importBatch(batch.id),/requires owner approval/);
for (const b of [batch,racing]) { if(b===racing) await submit(b.id); await approve(b.id,b.digest); await importBatch(b.id); }
assert.equal(await head(),"test-v1");
await db.exec("set role anon");
assert.equal((await run("select version from public.fp_catalog_releases")).length,1);
await assert.rejects(run("select * from fp_internal.catalog_batches"),{code:"42501"});
await db.exec("reset role");

function httpFromLocalDb() {
  return async (url) => {
    const version = url.searchParams.get("version")?.slice(3);
    const data = version
      ? await run("select package from public.fp_catalog_releases where city_id='test' and version=$1",[version])
      : await run("select version from public.fp_catalog_heads where city_id='test'");
    return Response.json(data);
  };
}
const verify = () => resolveCatalogSource({id:"test"},initial.package,() => true,"test-key",httpFromLocalDb());
assert.equal((await verify()).catalog.dataVersion,"test-v1");
await publish(batch.id);
assert.deepEqual((await verify()).catalog.restaurants,[revised,added]);
await assert.rejects(publish(racing.id),/stale base/);
assert.equal(await head(),"test-v2");
await assert.rejects(run("select fp_internal.catalog_rollback('test','wrong','test-v1','Test')"),/active release changed/);
await run("select fp_internal.catalog_rollback('test','test-v2','test-v1','Test rollback')");
assert.equal((await verify()).catalog.dataVersion,"test-v1");
assert.equal((await resolveCatalogSource({id:"test"},initial.package,()=>true,"test-key",async()=>Response.error())).catalogSource,"static");
await db.close();
console.log("PASS staged approval, private visibility, immutable update with stable/new IDs, stale writer guard, rollback, offline fallback.");
