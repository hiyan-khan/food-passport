// Import reviewed bytes only; never regenerate artwork. Run from repository root.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
const source = process.argv[2] || '../Food-Passport-Regional-Stamps-Final-v2.0/Signoff-Delivery/Food-Passport-Regional-Stamps-Final-v2.0';
const signed = JSON.parse(fs.readFileSync(`${source}/manifest.json`));
const geography = JSON.parse(fs.readFileSync('data/global/geography.json'));
const groups = [
 ['01-Asia','asia','亚洲',[
 ['east-asia','东亚','東アジア',35,115],['southeast-asia','东南亚','東南アジア',12,106],['south-asia','南亚','南アジア',22,78],['central-asia','中亚','中央アジア',43,67],['west-asia','西亚','西アジア',30,45],['north-asia','北亚','北アジア',62,105],['caucasus','高加索','コーカサス',42,44]]],
 ['02-Africa','africa','非洲',[
 ['north-africa','北非','北アフリカ',28,15],['west-africa','西非','西アフリカ',10,-5],['central-africa','中非','中央アフリカ',0,22],['east-africa','东非','東アフリカ',1,38],['southern-africa','南部非洲','南部アフリカ',-26,25]]],
 ['03-Europe','europe','欧洲',[
 ['western-europe','西欧','西ヨーロッパ',48,3],['central-europe','中欧','中央ヨーロッパ',50,14],['northern-europe','北欧','北ヨーロッパ',64,20],['eastern-europe','东欧','東ヨーロッパ',54,35],['southern-europe','南欧','南ヨーロッパ',40,10],['balkans','巴尔干','バルカン',43,22],['britain-ireland','不列颠与爱尔兰','ブリテン・アイルランド',54,-4]]],
 ['04-North-America','north-america','北美洲',[
 ['canada','加拿大','カナダ',58,-105],['us-northeast-great-lakes','美国东北部与五大湖','米国北東部・五大湖',43,-79],['us-south','美国南部','米国南部',33,-88],['us-west-pacific','美国西部与太平洋沿岸','米国西部・太平洋沿岸',40,-119],['mexico','墨西哥','メキシコ',23,-102],['central-america','中美洲','中央アメリカ',14,-86],['caribbean','加勒比海','カリブ海',19,-72]]],
 ['05-South-America','south-america','南美洲',[
 ['northern-south-america','北部南美','南米北部',7,-69],['andes','安第斯地区','アンデス',-12,-74],['eastern-south-america','东部南美','南米東部',-12,-50],['guianas','圭亚那地区','ギアナ',5,-58],['southern-cone','南锥体','南コーン',-35,-64]]],
 ['06-Oceania','oceania','大洋洲',[
 ['australia-new-zealand','澳新','豪州・ニュージーランド',-30,145],['melanesia','美拉尼西亚','メラネシア',-9,155],['micronesia','密克罗尼西亚','ミクロネシア',8,150],['polynesia','波利尼西亚','ポリネシア',-15,-150]]]
];
const regions=[], manifest=[];
for(const [folder,continentId,parentContinent,entries] of groups){
 const files=signed.files.filter(f=>f.path.startsWith(folder+'/WebP/')).sort((a,b)=>a.path.localeCompare(b.path));
 if(files.length!==entries.length) throw Error('Signed asset count mismatch');
 entries.forEach(([id,name,ja,lat,lon],i)=>{
  const file=files[i], bytes=fs.readFileSync(`${source}/${file.path}`), sha256=createHash('sha256').update(bytes).digest('hex');
  if(sha256!==file.sha256) throw Error(`Hash mismatch: ${file.path}`);
  const en=path.basename(file.path,'.webp').replace(/^\d+[-_]/,'').replace(/[-_]/g,' ').replace(/\band\b/gi,'&').toUpperCase();
  const names={'zh-CN':name,'ja-JP':ja,'en-US':en};
  regions.push({id,name,names,continentId,parentContinent,mapAnchor:{lat,lon},order:regions.length});
  const displayResource=`assets/passports/commemorative/regions/${id}.webp`;
  fs.mkdirSync(path.dirname(displayResource),{recursive:true}); fs.writeFileSync(displayResource,bytes);
  const master=signed.files.find(f=>f.path===file.path.replace('/WebP/','/PNG/').replace(/\.webp$/,'.png'));
  manifest.push({id,continentId,names,originalSource:`${source}/${file.path}`,originalMaster:master?`${source}/${master.path}`:null,originalMasterSha256:master?.sha256||null,displayResource,sha256,reviewStatus:'final-signoff'});
 });
}
const aliases=Object.fromEntries(geography.culturalRegions.map(r=>[r.id,regions.filter(n=>n.name===r.name).map(n=>n.id)]));
Object.assign(aliases,{'中东':['west-asia'],'加勒比':['caribbean'],'北美':['canada','us-northeast-great-lakes','us-south','us-west-pacific','mexico'],'南美':['northern-south-america','andes','eastern-south-america','guianas','southern-cone'],'北欧':['northern-europe','britain-ireland']});
const overrides={gb:['britain-ireland'],ie:['britain-ireland'],ca:['canada'],us:['us-northeast-great-lakes','us-south','us-west-pacific'],mx:['mexico'],ge:['caucasus'],am:['caucasus'],az:['caucasus'],ru:['eastern-europe','north-asia'],co:['northern-south-america'],ve:['northern-south-america'],ec:['andes'],pe:['andes'],bo:['andes'],br:['eastern-south-america'],gy:['guianas'],sr:['guianas'],gf:['guianas'],ar:['southern-cone'],cl:['southern-cone'],uy:['southern-cone'],py:['southern-cone']};
const mappings=geography.countries.map(c=>{
 const candidates=overrides[c.id]||((c.primaryRegionId||c.regionId)==='北欧'?['northern-europe']:aliases[c.primaryRegionId||c.regionId])||[];
 const ids=c.id==='us'||c.id==='ru'?candidates:candidates.length===1?candidates:[];
 return {countryId:c.id,regionIds:ids,restaurantRegionIds:c.id==='us'?[]:c.id==='ru'?['eastern-europe']:ids,status:overrides[c.id]?'owner-scope':c.classificationStatus||'legacy-preserved',reviewRequired:!overrides[c.id]&&(ids.length===0||c.classificationStatus?.includes('review'))};
});
// Existing country records, culinary taxonomy and statistical classification are untouched.
geography.geographicRegions=regions; geography.geographicRegionAliases=aliases; geography.geographicCountryMappings=mappings;
fs.writeFileSync('data/global/geography.json',JSON.stringify(geography,null,2)+'\n');
fs.mkdirSync('app/geography',{recursive:true});
fs.writeFileSync('app/geography/regions.mjs','// Generated by scripts/register-geographic-stamps.mjs from the reviewed geography directory.\nexport const GEOGRAPHIC_REGIONS = '+JSON.stringify(regions,null,2)+';\n');
fs.writeFileSync('assets/passports/commemorative/manifest.json',JSON.stringify({version:1,status:'final-signoff',stamps:manifest},null,2)+'\n');
fs.mkdirSync('docs/geography-35',{recursive:true});
fs.writeFileSync('docs/geography-35/mappings.json',JSON.stringify({legacyAliases:aliases,countries:mappings,internalRegions:{us:{policy:'Explicit reviewed geographic_region_ids only; no state or cuisine inference',regions:overrides.us},ru:{policy:'Retain existing European restaurant attribution; explicit north-asia attribution supported',regions:overrides.ru}}},null,2)+'\n');
console.log(`Registered ${regions.length} signed assets; ${mappings.filter(m=>m.reviewRequired).length} mappings need review.`);
