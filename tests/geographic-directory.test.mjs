import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { geography, taxonomy, data } from './fixtures/current-catalog.mjs';
import { configureTaxonomy, explorationCatalog } from '../app/catalog/queries.mjs';
import { createUserState, claimPassport, placeAward, validateUserState } from '../app/passport/model.mjs';
import { evaluateCommemorativeAwards } from '../app/passport/collections.mjs';
import { accountSnapshot, reconcileAccount } from '../app/account/sync.mjs';
import { createBackupEnvelope, parseBackup } from '../app/passport/store.mjs';
const config=JSON.parse(fs.readFileSync(new URL('../app/passport/config.json',import.meta.url)));
configureTaxonomy(taxonomy);
test('approved welcome master is archived unchanged and display has real transparent pixels',()=>{
 const manifest=JSON.parse(fs.readFileSync(new URL('../assets/passports/stamps/journey-begins-manifest.json',import.meta.url)));
 assert.equal(manifest.awardId,'journey:begins');
 const original=fs.readFileSync(new URL('../'+manifest.originalArchive,import.meta.url));
 const png=fs.readFileSync(new URL('../'+manifest.displayResource,import.meta.url));
 assert.equal(createHash('sha256').update(original).digest('hex'),manifest.originalSha256);
 assert.equal(createHash('sha256').update(png).digest('hex'),manifest.sha256);
 assert.equal(original[25],2);assert.equal(png[25],6);
 assert.equal(png.readUInt32BE(16),original.readUInt32BE(16));
 assert.equal(png.readUInt32BE(20),original.readUInt32BE(20));
 const chunks=[];for(let p=8;p<png.length;){const n=png.readUInt32BE(p);if(png.toString('ascii',p+4,p+8)==='IDAT')chunks.push(png.subarray(p+8,p+8+n));p+=n+12;}
 const raw=inflateSync(Buffer.concat(chunks)),stride=manifest.width*4+1;
 let transparent=0,ink=0,white=0;
 for(let y=0;y<manifest.height;y++)for(let x=0;x<manifest.width;x++){const p=y*stride+1+x*4,a=raw[p+3];if(!a)transparent++;else{ink++;if(raw[p]>245&&raw[p+1]>245&&raw[p+2]>245)white++;}}
 assert.equal(transparent,manifest.transparentPixels);assert.equal(ink,manifest.inkPixels);assert.equal(white,0);
 assert.ok(transparent>manifest.width*manifest.height*.5);
});
test('35 independent anchors, six continents, signed bytes and active-plus-archived country catalog',()=>{
 assert.equal(geography.geographicRegions.length,35);
 assert.equal(new Set(geography.geographicRegions.map(r=>r.id)).size,35);
 assert.equal(geography.countries.length,246);
 assert.equal(geography.archivedCountries.length,2);
 assert.equal(geography.geographicCountryMappings.length,246);
 assert.equal(geography.archivedGeographicCountryMappings.length,2);
 assert.equal(geography.culturalRegions.length,25);
 assert.deepEqual(Object.fromEntries(['asia','europe','africa','north-america','south-america','oceania'].map(c=>[c,geography.geographicRegions.filter(r=>r.continentId===c).length])),{asia:7,europe:7,africa:5,'north-america':7,'south-america':5,oceania:4});
 const manifest=JSON.parse(fs.readFileSync(new URL('../assets/passports/commemorative/manifest.json',import.meta.url)));
 for(const stamp of manifest.stamps){
  assert.equal(createHash('sha256').update(fs.readFileSync(new URL('../'+stamp.displayResource,import.meta.url))).digest('hex'),stamp.sha256);
  assert.equal(stamp.reviewStatus,'final-signoff');
 }
});
test('empty city retains all 35 regions; US unspecified stays unassigned; duplicates count once',()=>{
 assert.equal(explorationCatalog([],taxonomy,'fixture').labels('region').length,35);
 const row={id:'test-us',city_id:'fixture',country_id:'us',name:'Test',operating_status:'confirmed_open',release_status:'verified'};
 const fixture=[{country_id:'us',country:'美国',restaurants:[row,row]}];
 let index=explorationCatalog(fixture,taxonomy,'fixture');
 assert.equal(index.rowsFor('country','us').length,1);
 for(const id of ['us-northeast-great-lakes','us-south','us-west-pacific']) assert.equal(index.rowsFor('region',id).length,0);
 row.geographic_region_ids=['us-south'];
 index=explorationCatalog(fixture,taxonomy,'fixture');
 assert.equal(index.rowsFor('region','us-south').length,1);
 assert.ok(index.entities('country',{regionId:'north-asia',continent:'亚洲'}).some(c=>c.id==='ru'));
});
test('test-only awards survive placement, sync, backups and repeated issuance without changing welcome history',()=>{
 const now='2026-12-10T00:00:00.000Z';
 const baseline=claimPassport(createUserState(),{continentId:'asia',config,now});
 const welcome=placeAward(baseline,{awardId:'journey:begins',pageIndex:0,x:.2,y:.3},{now}).state;
 const state=structuredClone(welcome);
 state.awards.push(...evaluateCommemorativeAwards(state,{config:{awards:{geographicRegionCommemorativeStamps:true}},rules:{geographicRegion:()=>true},now}));
 const placed=placeAward(state,{awardId:'geo-region:east-asia',pageIndex:0,x:.7,y:.6},{now});
 assert.equal(placed.placed,true);
 assert.equal(validateUserState(placed.state).valid,true);
 const merged=reconcileAccount(accountSnapshot(welcome),accountSnapshot(placed.state),accountSnapshot(welcome));
 assert.ok(merged.awards.some(a=>a.id==='geo-region:east-asia'));
 assert.deepEqual(merged.placements.find(p=>p.awardId==='journey:begins'),welcome.placements[0]);
 const restored=parseBackup(createBackupEnvelope(placed.state));
 assert.equal(restored.valid,true);
 assert.equal(restored.data.awards.filter(a=>a.id==='journey:begins').length,1);
 assert.equal(restored.data.awards.find(a=>a.id==='journey:begins').awardedAt,now);
 assert.deepEqual(evaluateCommemorativeAwards(placed.state,{config:{awards:{geographicRegionCommemorativeStamps:true}},rules:{geographicRegion:()=>true}}),[]);
 assert.deepEqual(evaluateCommemorativeAwards(welcome,{config,rules:{geographicRegion:()=>true}}),[]);
});
test('real catalog counts deduplicate every country and geographic region',()=>{
 const index=explorationCatalog(data,taxonomy,'tokyo');
 assert.deepEqual(index.rowsFor('region','东亚'),index.rowsFor('region','east-asia'));
 assert.equal(index.rowsFor('region','南美').length,new Set(index.entities('region',{continent:'南美洲'}).flatMap(n=>n.rows.map(r=>r.id))).size);
 for(const level of ['world','region','country'])for(const node of index.entities(level))assert.equal(node.rows.length,new Set(node.rows.map(r=>r.id)).size,node.id);
 fs.writeFileSync(new URL('../docs/geography-35/counts.json',import.meta.url),JSON.stringify(index.entities('region').map(n=>({id:n.id,name:n.name,count:n.rows.length,restaurantIds:n.rows.map(r=>r.id)})),null,2));
});
