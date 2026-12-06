Attempting to perform the InitializeDefaultDrives operation on the 'FileSystem' provider failed.
import {SUPPORTED_CITY,availableAreas,centroid,compareRegions,configureTaxonomy,distanceKm,flattenRestaurants,formatPrice,globeEntities,groupByContinent,parseFlavors,ratingSummary,regionForCountry,restaurantRegions,resolveCityFromCoordinates,restaurantsForCity,sortAvailability,sortRestaurants,zoomLevelForZoom} from "./v0.1-core.mjs?fp=fp6";
let D=Array.isArray(window.__FOOD_DATA)?window.__FOOD_DATA:[];
let TAXONOMY=configureTaxonomy(window.__FOOD_TAXONOMY||{});
const $=s=>document.querySelector(s), canvas=$("#earth"),ctx=canvas.getContext("2d",{alpha:true});
const S=400,R=176,C=200,rad=Math.PI/180;canvas.width=S;canvas.height=S;
const state={city:SUPPORTED_CITY,lon:78,lat:20,zoom:1,level:"world",continent:null,region:null,country:null,localId:null,focusOpen:false,activeTab:"explore",detail:null,regionTab:"全部区域",countryTab:null,localTab:null,localFilter:null,sort:"recommended",userLocation:null,scrollTop:0,noLocalHint:false};
let continents=groupByContinent(D), rows=flattenRestaurants(D), byCountry=new Map(D.map(c=>[c.country,c]));const labelNodes=new Map();
let taxonomyRegions=new Map((TAXONOMY.cuisineRegions||[]).map(x=>[x.id,x]));
fetch(new URL("./taxonomy.json",import.meta.url)).then(r=>r.ok?r.json():null).then(t=>{if(t?.cuisineRegions){TAXONOMY=configureTaxonomy(t);window.__FOOD_TAXONOMY=t;taxonomyRegions=new Map(t.cuisineRegions.map(x=>[x.id,x]))}schedule();renderDirectory()}).catch(()=>{});
let tex=null,frame=null,pixelCanvas=document.createElement("canvas"),pixelCtx=pixelCanvas.getContext("2d"),pixels=[],raf=0,spinFrame=0,motionFrame=0,cameraFrame=0,idleTimer=0,drag=null,pointers=new Map(),pinch=null,toastTimer=0,priorHistory=false,lastInteraction=performance.now(),lastExploreTap=0;
const pixelTexture="iVBORw0KGgoAAAANSUhEUgAAAJAAAABIAQMAAAAj5e65AAAABlBMVEVMcXcUQVh4Wo6sAAACSklEQVR42p2UsW7UQBCGv92zci5C7BIazmUkKFICijiXlIgnoKQ8EBIUKLdQI4U3gDegQpQ4SREqREkXH6JIg+SLEPhOtn+K3bscSZAQI7n5PDM7+8/MGnHWLBcjRa09g/bbSJnyitkCfS+A+yekkANI3RojUKtuUPW7oSx0DYkDy/xLOsuAcdKQJoWRdmclgGw7jageY2kfvs8AjH0JmI4recPdUMRnQDb7yvGysBoYJFNpL4CeXUuARxt0OB+2bRmVfBM0mQMw8xypxDBUVfi4Z7KQIiDKPdrDQgymJD7VQWqAI3WeGMkjI1VspEBvKC/dBvDgpAbW8yD0FvAcAIFdyB9ffVMDtwBJMJaqfgMwlZDkkFT5E59IFsivAwHFIdE9oPTIebSJg8JjBxGQzj56lzT9FbyiV3cAjIk344B686cAekGe+tZKE0kOkrpLhlIEcHn/NkAd4baCV4NUQNLs6LUvlZ7LyICe2VnkkkukkoGam/J3lEikkqG67G0IFD8AcgwHy1ltHSkO5ms3fK4OhqqRdNj1faBZTsi1PA6BjtDYS+9Gf8z9CPhUBJQDNRnwoQx1lUiV2ZXEILQ2BWILtFSlR5UJPxrqLAT2paYvqaanv22ab18MREQLlIaP7YVexVjBumR2NpdJg9eelnY0tec2/Oe5IrJjj8IaVH5IJUmH49NkQYmDFSLz76/JRah1q0ySNPOqycEgnDiR1FSs+3cCkDuCSZT6yYiRiEBaZkuQA3oql8mHdADDiVtBKlbuDTDGFPyX/QY1D26d1qSh/gAAAABJRU5ErkJggg==";
function esc(s){return String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
function reduced(){return matchMedia("(prefers-reduced-motion: reduce)").matches}
function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("is-visible");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("is-visible"),2400)}
function project(lat,lon){const a=lat*rad,h=(lon-state.lon)*rad,p=state.lat*rad;return[C+R*state.zoom*Math.cos(a)*Math.sin(h),C-R*state.zoom*(Math.sin(a)*Math.cos(p)-Math.cos(a)*Math.sin(p)*Math.cos(h)),Math.sin(a)*Math.sin(p)+Math.cos(a)*Math.cos(p)*Math.cos(h)]}
function located(g){return Number.isFinite(g?.lat)&&Number.isFinite(g?.lon)&&!(g.lat===0&&g.lon===0)}
function nearest(items){const valid=items.filter(located);if(!valid.length)return null;const point={lat:state.lat,lon:state.lon};return valid.map(item=>({item,d:distanceKm(point,item)})).filter(x=>Number.isFinite(x.d)).sort((a,b)=>a.d-b.d)[0]?.item||null}
function productContinent(group){return group.product_continent||group.continent}
function regionGroups(continent){const groups=new Map();for(const c of D.filter(x=>productContinent(x)===continent&&cityRowsFor([x]).length)){const name=c.region_name||regionForCountry(c.country,c.continent);if(!groups.has(name))groups.set(name,[]);groups.get(name).push(c)}return [...groups].map(([name,cuisines])=>({kind:"region",name,...centroid(cuisines),cuisines})).sort((a,b)=>compareRegions(a.name,b.name))}
function localGroups(country){const restaurants=restaurantsForCity(D,state.city).filter(r=>r.cuisine===country),groups=new Map();for(const row of restaurants)for(const id of row.cuisine_region_ids||[]){const meta=taxonomyRegions.get(id),anchor=meta?.mapAnchor||meta;if(!meta||!Number.isFinite(anchor?.lat)||!Number.isFinite(anchor?.lon))continue;if(!groups.has(id))groups.set(id,{kind:"local",id,name:meta.name,lat:anchor.lat,lon:anchor.lon,rows:[]});groups.get(id).rows.push(row)}return [...groups.values()]}
function visibleGroups(){return globeEntities(D,window.__FOOD_TAXONOMY||{},state.city,state.level)}
function syncLevelFromZoom(){const next=zoomLevelForZoom(state.zoom,state.level);if(next===state.level)return;state.level=next;if(state.focusOpen)renderPanel();if(state.level==="world"&&!spinFrame&&!reduced())spinFrame=requestAnimationFrame(animate);schedule()}
function renderLabels(){
  const host=$("#globe-labels"),rect=canvas.getBoundingClientRect(),stage=$(".globe-stage").getBoundingClientRect(),active=new Set(),placed=[];
  for(const g of visibleGroups()){
    const key=g.kind+":"+(g.id||g.name),[x,y,z]=project(g.lat,g.lon);if(z<.12)continue;
    const px=rect.left-stage.left+(x/S)*rect.width,py=rect.top-stage.top+(y/S)*rect.height;
    if(px<38||px>stage.width-38||py<66||py>stage.height-26)continue;
    const labelWidth=Math.min(118,Math.max(48,(g.name||"").length*10+(g.kind==="restaurant"?32:20)));
    if(placed.some(p=>Math.hypot((p.x-px)*.9,p.y-py)<Math.max(48,labelWidth*.62)))continue;
    placed.push({x:px,y:py});active.add(key);let b=labelNodes.get(key);
    if(!b){b=document.createElement("button");b.className="globe-label";b.type="button";b.onclick=()=>{if(b._group)selectGroup(b._group)};labelNodes.set(key,b);host.append(b)}
    if(b._hideTimer){clearTimeout(b._hideTimer);b._hideTimer=0}
    b._group=g;b.dataset.kind=g.kind;b.hidden=false;
    b.textContent=g.kind==="restaurant"?g.name+" · "+g.rows.length:(g.anchorLabel?g.name+" · "+g.anchorLabel:g.name);
    b.setAttribute("aria-label",g.kind==="restaurant"?g.name+"，"+g.rows.length+" 家餐厅":(g.anchorLabel?g.name+"，"+g.anchorLabel:g.name));
    b.style.left=px+"px";b.style.top=py+"px";requestAnimationFrame(()=>b.classList.add("is-visible"));
  }
  for(const [key,b] of labelNodes)if(!active.has(key)&&!b.hidden&&!b._hideTimer){b.classList.remove("is-visible");b._hideTimer=setTimeout(()=>{if(!b.classList.contains("is-visible"))b.hidden=true;b._hideTimer=0},180)}
}
function draw(){ctx.clearRect(0,0,S,S);if(tex){const p=state.lat*rad,cl=Math.cos(p),sl=Math.sin(p),w=tex.width,h=tex.height;for(const [i,x,y,z]of pixels){const sy=y*cl+z*sl,zz=z*cl-y*sl,a=Math.asin(Math.max(-1,Math.min(1,sy))),b=Math.atan2(x,zz)+state.lon*rad,u=((b/(2*Math.PI)+.5)%1+1)%1,v=.5-a/Math.PI,k=4*(Math.max(0,Math.min(h-1,Math.floor(v*h)))*w+Math.min(w-1,Math.floor(u*w))),r=tex.data[k],g=tex.data[k+1],bl=tex.data[k+2];const land=g>bl*.94&&g>r*.98;const shade=.62+.38*Math.max(0,z);if(land){frame.data[i]=Math.round((72+r*.22)*shade);frame.data[i+1]=Math.round((177+g*.3)*shade);frame.data[i+2]=Math.round((225+bl*.12)*shade)}else{frame.data[i]=Math.round((3+r*.04)*shade);frame.data[i+1]=Math.round((19+g*.08)*shade);frame.data[i+2]=Math.round((43+bl*.22)*shade)}frame.data[i+3]=255}pixelCtx.putImageData(frame,0,0);ctx.imageSmoothingEnabled=false;ctx.drawImage(pixelCanvas,C-R*state.zoom,C-R*state.zoom,2*R*state.zoom,2*R*state.zoom)}else{const grad=ctx.createRadialGradient(160,145,4,200,200,180);grad.addColorStop(0,"#358ab9");grad.addColorStop(1,"#071421");ctx.fillStyle=grad;ctx.beginPath();ctx.arc(C,C,R*state.zoom,0,7);ctx.fill()}renderLabels()}
function schedule(){if(!raf)raf=requestAnimationFrame(()=>{raf=0;draw()})}
function restoreCity(){try{const c=localStorage.getItem("food-passport-city");if(c)state.city=c}catch{}$("#city-select").value=state.city}
function setCity(city){state.city=city;try{localStorage.setItem("food-passport-city",city)}catch{}if(city!==SUPPORTED_CITY)toast(city+" 暂无餐厅收录");renderPanel();renderDirectory();schedule()}
function selectGroup(g){
  lastInteraction=performance.now();state.focusOpen=true;
  if(g.kind==="continent"){state.continent=g.name;state.region=state.country=state.localId=null;state.level="region";const center=centroid(D.filter(c=>productContinent(c)===g.name&&cityRowsFor([c]).length));animateTo(center.lon,center.lat,1.42)}
  else if(g.kind==="region"){state.region=g.name;state.continent=g.cuisines?.[0]?.product_continent||g.cuisines?.[0]?.continent||null;state.country=state.localId=null;state.level="country";const center=centroid(g.cuisines||[]);animateTo(center.lon,center.lat,2.02)}
  else if(g.kind==="country"){const cuisine=g.cuisines?.[0];state.country=cuisine?.country||g.country||g.name;state.region=cuisine?.region_name||regionForCountry(state.country,byCountry.get(state.country)?.continent);state.continent=cuisine?.product_continent||byCountry.get(state.country)?.productContinent||byCountry.get(state.country)?.continent||null;state.localId=null;state.level="local";animateTo(g.lon,g.lat,2.48)}
  else if(g.kind==="local"||g.kind==="restaurant"){state.country=g.country||g.rows?.[0]?.cuisine||null;state.localId=(g.kind==="local"?g.id:g.localId)||null;state.region=state.country?regionForCountry(state.country,byCountry.get(state.country)?.continent):state.region;state.continent=byCountry.get(state.country)?.productContinent||byCountry.get(state.country)?.continent||state.continent;state.localFilter=state.localId;state.level="restaurant";animateTo(g.lon,g.lat,3.05)}
  renderPanel();
}
function animateTo(lon,lat,zoom){
  lastInteraction=performance.now();cancelAnimationFrame(cameraFrame);const from={lon:state.lon,lat:state.lat,zoom:state.zoom},delta=((lon-from.lon+540)%360)-180,start=performance.now(),duration=1050;
  if(reduced()){state.lon=lon;state.lat=lat;state.zoom=zoom;syncLevelFromZoom();schedule();if(state.level==="world"&&!spinFrame)spinFrame=requestAnimationFrame(animate);return}
  function step(now){const t=Math.min(1,(now-start)/duration),e=1-Math.pow(1-t,3);state.lon=from.lon+delta*e;state.lat=from.lat+(lat-from.lat)*e;state.zoom=from.zoom+(zoom-from.zoom)*e;schedule();if(t<1)cameraFrame=requestAnimationFrame(step);else{cameraFrame=0;syncLevelFromZoom();if(state.level==="world"&&!spinFrame&&!reduced())spinFrame=requestAnimationFrame(animate)}}
  cameraFrame=requestAnimationFrame(step);
}
function showView(){const explore=state.activeTab==="explore";$("#explore-view").hidden=!explore;$("#restaurants-view").hidden=state.activeTab!=="restaurants";$("#placeholder-view").hidden=!["passport","community","mine"].includes(state.activeTab);document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("is-active",b.dataset.tab===state.activeTab));if(explore)renderPanel();else if(state.activeTab==="restaurants")renderDirectory();else placeholder()}
function placeholder(){const names={passport:["护照","旅程记录","这里会成为你的个人美食护照。"],community:["社区","与食客分享","社区功能将在后续版本开放。"],mine:["我的","个人空间","个人设置将在后续版本开放。"]};const [title,kicker,copy]=names[state.activeTab];$("#placeholder-title").textContent=title;$("#placeholder-kicker").textContent=kicker;$("#placeholder-copy").textContent=copy}
function restaurantButton(row){const b=document.createElement("button");b.className="restaurant-row";b.type="button";b.innerHTML='<span class="restaurant-thumb">'+esc(row.emoji||"餐")+'</span><span><strong>'+esc(row.name)+'</strong><small>'+esc(row.cuisine)+" · "+esc(row.area)+" · "+esc(formatPrice(row))+'</small></span><span class="row-rating">'+(Number.isFinite(row.rating)?"★ "+row.rating:"详情 ›")+"</span>";b.onclick=()=>openDetail(row);return b}

function listRegions(){return restaurantRegions(D,state.city)}
function openDetail(row){state.detail={...row};$("#detail-content").innerHTML=detailMarkup(row);const overlay=$("#detail-overlay");overlay.hidden=false;priorHistory=true;history.pushState({foodPassportDetail:true},"","#restaurant-detail");$("#detail-close").focus({preventScroll:true})}
function detailMarkup(r){const map="https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(r.name+" "+r.area+" 东京");const links='<a href="'+map+'" target="_blank" rel="noopener">地图导航 ↗</a>'+(r.source?'<a href="'+esc(r.source)+'" target="_blank" rel="noopener">资料来源 ↗</a>':"");return '<div class="detail-hero" aria-hidden="true">'+esc(r.emoji||"🍽️")+'</div><h1 class="detail-title">'+esc(r.name)+'</h1><p class="detail-subtitle">'+esc(r.flag)+" "+esc(r.cuisine)+" · "+esc(r.area)+'</p><p class="record-status detail-status">'+(r.verification_level==="店铺与菜系已核实"?"店铺与菜系已核查":"候选记录：资料待核查")+'</p><div class="detail-rating">'+esc(ratingSummary(r))+'</div><div class="detail-grid"><div class="detail-fact"><small>人均参考</small><strong>'+esc(formatPrice(r))+'</strong></div><div class="detail-fact"><small>地址</small><strong>'+esc(r.area||"暂无资料")+" · 东京"+'</strong></div><div class="detail-fact"><small>营业时间</small><strong>暂无资料</strong></div><div class="detail-fact"><small>距离</small><strong>暂无可靠距离数据</strong></div></div><section class="detail-section"><h2>料理与推荐</h2><p>'+esc(r.dish||r.cuisineDescription||"暂无资料")+'</p></section><section class="detail-section"><h2>资料说明</h2><p>目录记录为已有资料快照；营业状态、价格和营业时间请以店家最新信息为准。缺少的字段不会推测补写。</p></section><div class="detail-links">'+links+'</div>'}
function restoreExploreState(){if(state.activeTab==="explore"){renderPanel();$("#panel-content").scrollTop=state.scrollTop}schedule()}
function closeDetail(fromPop=false){if($("#detail-overlay").hidden)return;$("#detail-overlay").hidden=true;state.detail=null;priorHistory=false;if(!fromPop&&history.state?.foodPassportDetail)history.back();if(state.activeTab==="explore")restoreExploreState();else if(state.activeTab==="restaurants")$("#all-restaurants").focus?.({preventScroll:true});$("#earth").focus({preventScroll:true})}
function setTab(tab){if(state.detail){$("#detail-overlay").hidden=true;state.detail=null;if(history.state?.foodPassportDetail)history.back()}state.activeTab=tab;showView()}
function animate(){if(document.hidden||state.level!=="world"||state.detail||reduced()){spinFrame=0;return}if(performance.now()-lastInteraction>1200){state.lon=(state.lon+.035)%360;schedule()}spinFrame=requestAnimationFrame(animate)}
function stopCameraMotion(){cancelAnimationFrame(cameraFrame);cameraFrame=0;cancelAnimationFrame(motionFrame);motionFrame=0}
function pointerDown(e){stopCameraMotion();canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});lastInteraction=performance.now();if(pointers.size===1)drag={x:e.clientX,y:e.clientY,lon:state.lon,lat:state.lat,moved:false,lastX:e.clientX,lastY:e.clientY,lastTime:performance.now(),vLon:0,vLat:0};if(pointers.size===2){const a=[...pointers.values()];pinch={distance:Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y),zoom:state.zoom};drag=null}}
function pointerMove(e){if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});lastInteraction=performance.now();if(pointers.size===2&&pinch){const a=[...pointers.values()];state.zoom=Math.max(.8,Math.min(4.2,pinch.zoom*Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)/Math.max(1,pinch.distance)));syncLevelFromZoom();schedule();return}if(drag&&pointers.size===1){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>5)drag.moved=true;const now=performance.now(),dt=Math.max(8,Math.min(64,now-drag.lastTime)),sampleLon=-(e.clientX-drag.lastX)/Math.max(1,canvas.clientWidth)*185/state.zoom,sampleLat=(e.clientY-drag.lastY)/Math.max(1,canvas.clientHeight)*150/state.zoom;drag.vLon=sampleLon/dt;drag.vLat=sampleLat/dt;drag.lastX=e.clientX;drag.lastY=e.clientY;drag.lastTime=now;state.lon=drag.lon-dx/Math.max(1,canvas.clientWidth)*185/state.zoom;state.lat=Math.max(-75,Math.min(75,drag.lat+dy/Math.max(1,canvas.clientHeight)*150/state.zoom));syncLevelFromZoom();schedule()}}
function startInertia(vLon,vLat){if(reduced()||Math.hypot(vLon,vLat)<.012)return;let previous=performance.now();function coast(now){const dt=Math.max(0,Math.min(50,now-previous));previous=now;state.lon+=vLon*dt;state.lat=Math.max(-75,Math.min(75,state.lat+vLat*dt));const friction=Math.pow(.91,dt/16);vLon*=friction;vLat*=friction;syncLevelFromZoom();schedule();if(Math.hypot(vLon,vLat)>.004)motionFrame=requestAnimationFrame(coast);else motionFrame=0}motionFrame=requestAnimationFrame(coast)}
function pointerEnd(e){const released=drag;pointers.delete(e.pointerId);if(!pointers.size){drag=null;pinch=null;if(released?.moved)startInertia(released.vLon,released.vLat)}else if(pointers.size===1){pinch=null;const p=[...pointers.values()][0];drag={x:p.x,y:p.y,lon:state.lon,lat:state.lat,moved:true,lastX:p.x,lastY:p.y,lastTime:performance.now(),vLon:0,vLat:0}}}
function wheel(e){e.preventDefault();state.zoom=Math.max(.8,Math.min(4.2,state.zoom+(e.deltaY<0?.08:-.08)));lastInteraction=performance.now();syncLevelFromZoom();schedule()}
$("#city-select").addEventListener("change",e=>setCity(e.target.value));$("#locate-button").addEventListener("click",locate);$("#world-view").addEventListener("click",resetWorld);$("#level-up").addEventListener("click",navigateUp);$("#detail-close").addEventListener("click",()=>closeDetail());$("#detail-overlay").addEventListener("click",e=>{if(e.target===$("#detail-overlay"))closeDetail()});
canvas.addEventListener("pointerdown",pointerDown);canvas.addEventListener("pointermove",pointerMove);canvas.addEventListener("pointerup",pointerEnd);canvas.addEventListener("pointercancel",pointerEnd);canvas.addEventListener("wheel",wheel,{passive:false});window.addEventListener("resize",schedule);document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!spinFrame)spinFrame=requestAnimationFrame(animate)});window.addEventListener("popstate",()=>{if(!$("#detail-overlay").hidden)closeDetail(true)});
$("#panel-content").addEventListener("scroll",e=>{state.scrollTop=e.currentTarget.scrollTop},{passive:true});
restoreCity();$("#city-select").value=state.city;const img=new Image();img.onload=()=>{const c=document.createElement("canvas");c.width=img.width;c.height=img.height;c.getContext("2d").drawImage(img,0,0);tex=c.getContext("2d").getImageData(0,0,c.width,c.height);frame=pixelCtx.createImageData(S,S);pixelCanvas.width=S;pixelCanvas.height=S;pixelCtx=pixelCanvas.getContext("2d");frame=pixelCtx.createImageData(S,S);for(let y=0;y<S;y++)for(let x=0;x<S;x++){const a=(x-C)/R,b=(C-y)/R,q=a*a+b*b;if(q<=1)pixels.push([4*(y*S+x),a,b,Math.sqrt(1-q)])}schedule()};img.src="data:image/png;base64,"+pixelTexture;
showView();schedule();if(!reduced())spinFrame=requestAnimationFrame(animate);if(!D.length)toast("餐厅目录未载入");

function localCuisineOptions(country){const rows=restaurantsForCity(D,state.city).filter(r=>r.cuisine===country),ids=new Set(rows.flatMap(r=>r.cuisine_region_ids||[]));return [...ids].map(id=>({id,name:taxonomyRegions.get(id)?.name||id.split('.').slice(1).join(' · '),country,rows:rows.filter(r=>(r.cuisine_region_ids||[]).includes(id))})).sort((a,b)=>a.name.localeCompare(b.name,"zh-CN"))}
function cityRowsFor(cuisines){const names=new Set(cuisines.map(c=>c.country));return restaurantsForCity(D,state.city).filter(r=>names.has(r.cuisine))}
function renderPanel(){const panel=$("#focus-panel"),open=state.focusOpen&&state.level!=="world";panel.hidden=!open;$(".explore-view").classList.toggle("has-focus",open);$("#level-up").hidden=state.level==="continent"||state.level==="world";if(!open){schedule();return}crumbs();const title=state.localId?(taxonomyRegions.get(state.localId)?.name||"地方菜系"):state.country||state.region||state.continent;$("#focus-title").textContent=title;const cuisines=state.country?D.filter(c=>c.country===state.country):state.region?D.filter(c=>productContinent(c)===state.continent&&(c.product_region_id||c.region_id)===state.region&&cityRowsFor([c]).length):D.filter(c=>productContinent(c)===state.continent&&cityRowsFor([c]).length);const visibleRows=cityRowsFor(cuisines);$("#focus-description").textContent=state.country?`${state.city} · ${visibleRows.length} 家餐厅${localCuisineOptions(state.country).length?" · 可筛选地方菜系":" · 地方菜系地图资料待补"}`:`${state.city} · ${visibleRows.length} 家餐厅 · 选择下一级继续浏览`;const tags=$("#flavor-chips");tags.replaceChildren(...parseFlavors(cuisines.map(c=>c.description).join("、")).slice(0,8).map(x=>{const node=document.createElement("span");node.textContent=x;return node}));const content=$("#panel-content"),old=state.scrollTop;content.replaceChildren();if(state.level==="continent"||state.level==="region"){const items=state.level==="continent"?regionGroups(state.continent).map(g=>({kind:"region",name:g.name,cuisines:g.cuisines})):cuisines.map(c=>({kind:"country",name:c.country,cuisines:[c]}));const grid=document.createElement("div");grid.className="country-grid";for(const item of items){const rows=cityRowsFor(item.cuisines),btn=document.createElement("button");btn.type="button";btn.className="country-choice";const isRegion=item.kind==="region";btn.innerHTML='<span class="country-flag" aria-hidden="true">'+(isRegion?"◉":esc(item.cuisines[0]?.flag||"◌"))+'</span><span><strong>'+esc(item.name)+'</strong><small>'+(rows.length?rows.length+" 家已收录":"当前城市暂无收录")+'</small></span>';btn.onclick=()=>selectGroup({kind:item.kind,name:item.name,cuisines:item.cuisines,...centroid(item.cuisines)});grid.append(btn)}content.append(grid)}else{const options=localCuisineOptions(state.country);if(options.length){const chips=document.createElement("div");chips.className="local-cuisine-options";const all=document.createElement("button");all.type="button";all.className=state.localFilter?"":"is-selected";all.textContent="全部地方菜";all.onclick=()=>{state.localFilter=null;state.localId=null;renderPanel()};chips.append(all);for(const option of options){const b=document.createElement("button");b.type="button";b.className=state.localFilter===option.id?"is-selected":"";b.textContent=option.name;b.onclick=()=>{state.localFilter=option.id;state.localId=option.id;state.scrollTop=0;renderPanel()};chips.append(b)}content.append(chips)}const found=visibleRows.filter(r=>!state.localFilter||(r.cuisine_region_ids||[]).includes(state.localFilter));if(!found.length)content.insertAdjacentHTML("beforeend",'<div class="empty-state">当前城市暂无该分类的餐厅。</div>');else found.forEach(r=>content.append(restaurantButton(r)))}content.scrollTop=old;schedule()}
function renderDirectory(){
  const groups=listRegions(),regionTabs=$("#region-tabs"),countryTabs=$("#country-tabs"),localTabs=$("#local-tabs"),feed=$("#all-restaurants");
  const allRows=[...new Map(restaurantsForCity(D,state.city).map((r,i)=>[r.id||r.name+"|"+r.area,r])).values()];
  const verifiedCount=allRows.filter(r=>r.verification_level==="店铺与菜系已核实").length;
  if(!groups.some(g=>g.name===state.regionTab)&&state.regionTab!=="全部区域")state.regionTab="全部区域";
  const selectedRegion=groups.find(g=>g.name===state.regionTab)||null;
  const countries=selectedRegion?.countries||[];
  const country=state.countryTab?countries.find(c=>c.country===state.countryTab):null;
  if(state.countryTab&&!country)state.countryTab=null;
  const localOptions=country?localCuisineOptions(country.country):[];
  if(state.localTab&&!localOptions.some(x=>x.id===state.localTab))state.localTab=null;
  regionTabs.replaceChildren();countryTabs.replaceChildren();localTabs.replaceChildren();feed.replaceChildren();
  if(!allRows.length){
    $("#restaurant-count").textContent=state.city+" · 收录 0 家 · 已核查 0 家 · 当前筛选 0 家";
    regionTabs.innerHTML='<span class="empty-state">该城市暂未开放餐厅目录</span>';countryTabs.hidden=true;localTabs.hidden=true;
    feed.innerHTML='<div class="empty-state">可从顶部选择东京查看当前已收录餐厅。</div>';return;
  }
  const addChip=(host,label,selected,onClick)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.classList.toggle("is-selected",selected);b.setAttribute("aria-pressed",String(selected));b.onclick=onClick;host.append(b);if(selected)requestAnimationFrame(()=>b.scrollIntoView({block:"nearest",inline:"center",behavior:reduced()?"auto":"smooth"}));};
  addChip(regionTabs,"全部",!selectedRegion,()=>{state.regionTab="全部区域";state.countryTab=null;state.localTab=null;renderDirectory()});
  for(const group of groups)addChip(regionTabs,group.name,group===selectedRegion,()=>{state.regionTab=group.name;state.countryTab=null;state.localTab=null;renderDirectory()});
  countryTabs.hidden=!selectedRegion;
  if(selectedRegion){
    addChip(countryTabs,"全部",!country,()=>{state.countryTab=null;state.localTab=null;renderDirectory()});
    for(const item of countries)addChip(countryTabs,item.country,item===country,()=>{state.countryTab=item.country;state.localTab=null;renderDirectory()});
  }
  localTabs.hidden=!(country&&localOptions.length);
  if(country&&localOptions.length){
    addChip(localTabs,"全部地方菜系",!state.localTab,()=>{state.localTab=null;renderDirectory()});
    for(const item of localOptions)addChip(localTabs,item.name,state.localTab===item.id,()=>{state.localTab=item.id;renderDirectory()});
  }
  let filtered=selectedRegion?allRows.filter(r=>r.region===selectedRegion.name):allRows;
  if(country)filtered=filtered.filter(r=>r.cuisine===country.country);
  if(state.localTab)filtered=filtered.filter(r=>(r.cuisine_region_ids||[]).includes(state.localTab));
  const counts=sortAvailability(filtered,state.userLocation);if(!counts[state.sort])state.sort="recommended";
  const sortHost=$("#sort-tabs");sortHost.replaceChildren();
  countryTabs.style.top="40px";localTabs.style.top="80px";sortHost.style.top=(40+(selectedRegion?40:0)+(country&&localOptions.length?40:0))+"px";
  const sortNames=[["recommended","推荐"],["recent","最近"],["rating","评分"],["price","价格"],["newest","最新"]];
  for(const [id,label] of sortNames){const b=document.createElement("button");b.type="button";b.textContent=label;b.classList.toggle("is-selected",state.sort===id);b.disabled=!counts[id];if(!counts[id])b.title=id==="recent"?"需要你主动授权定位，且餐厅记录须有可靠坐标":id==="newest"?"目前没有可靠的实际收录日期":"当前筛选没有可比较的数据";b.onclick=()=>{if(!counts[id]){toast(b.title);return}state.sort=id;renderDirectory()};sortHost.append(b)}
  const unavailable=[];if(!counts.recent)unavailable.push("最近：需授权定位和店铺坐标");if(!counts.newest)unavailable.push("最新：需真实收录日期");
  const rule=state.sort==="rating"?"评分只在同一来源内比较；不同来源分组。":state.sort==="price"?"按已知最低人均价升序，未知置后。":state.sort==="recent"?"按经授权位置到可靠店铺坐标的直线距离排序。":state.sort==="newest"?"按真实收录日期由新到旧，缺失日期置后。":"推荐优先展示核查质量与官方来源；评分仅作同来源参考。";
  $("#sort-note").textContent=[rule,...unavailable].join(" · ");
  $("#restaurant-count").textContent=state.city+" · 收录 "+allRows.length+" 家 · 已核查 "+verifiedCount+" 家 · 当前筛选 "+filtered.length+" 家";
  const ordered=sortRestaurants(filtered,state.sort,{userLocation:state.userLocation});
  for(const row of ordered){const b=document.createElement("button");b.type="button";b.className="feed-card";b.innerHTML='<span class="feed-art">'+esc(row.emoji||"餐")+'</span><span><h2>'+esc(row.name)+'</h2><p>'+esc(row.flag)+" "+esc(row.cuisine)+" · "+esc(row.area)+'</p><p>'+esc(formatPrice(row))+" · "+esc(ratingSummary(row))+'</p><small class="record-status">'+(row.verification_level==="店铺与菜系已核实"?"店铺与菜系已核查":"候选待核查")+'</small></span><span class="feed-arrow">›</span>';b.onclick=()=>openDetail(row);feed.append(b)}
  if(!ordered.length)feed.innerHTML='<div class="empty-state">这个分类暂无可显示的餐厅。</div>';
}
function closeFocusPanel(){if(!state.focusOpen)return;state.focusOpen=false;state.localFilter=null;state.localId=null;$(".explore-view").classList.remove("has-focus");$("#focus-panel").hidden=true;schedule()}
function swipeDownStart(e,kind){const target=e.target;if(kind==="panel"&&!(target.closest(".panel-head")||($("#panel-content").scrollTop<=0&&target.closest("#panel-content"))))return;if(kind==="detail"&&($("#detail-overlay").scrollTop>0||e.clientY-e.currentTarget.getBoundingClientRect().top>78))return;e.currentTarget.setPointerCapture?.(e.pointerId);const host=kind==="panel"?$("#focus-panel"):$("#detail-overlay");host._swipe={y:e.clientY,x:e.clientX,kind};host.classList.add("is-swipe-active")}
function swipeDownMove(e){const host=e.currentTarget.closest("#focus-panel")||$("#detail-overlay"),drag=host._swipe;if(!drag)return;const dy=e.clientY-drag.y,dx=e.clientX-drag.x;if(dy<0||Math.abs(dx)>Math.abs(dy)){host.style.removeProperty("--swipe-y");return}host.style.setProperty("--swipe-y",Math.min(dy,180)+"px")}
function swipeDownEnd(e){const host=e.currentTarget.closest("#focus-panel")||$("#detail-overlay"),drag=host._swipe;if(!drag)return;const dy=e.clientY-drag.y,dx=e.clientX-drag.x;host._swipe=null;host.classList.remove("is-swipe-active");host.style.removeProperty("--swipe-y");if(dy>=80&&Math.abs(dx)<Math.abs(dy)){if(drag.kind==="panel")closeFocusPanel();else closeDetail()}}
$(".panel-head").addEventListener("pointerdown",e=>swipeDownStart(e,"panel"));$(".panel-head").addEventListener("pointermove",swipeDownMove);$(".panel-head").addEventListener("pointerup",swipeDownEnd);$(".panel-head").addEventListener("pointercancel",swipeDownEnd);$("#panel-content").addEventListener("pointerdown",e=>swipeDownStart(e,"panel"));$("#panel-content").addEventListener("pointermove",swipeDownMove);$("#panel-content").addEventListener("pointerup",swipeDownEnd);$("#panel-content").addEventListener("pointercancel",swipeDownEnd);$("#detail-overlay").addEventListener("pointerdown",e=>swipeDownStart(e,"detail"));$("#detail-overlay").addEventListener("pointermove",swipeDownMove);$("#detail-overlay").addEventListener("pointerup",swipeDownEnd);$("#detail-overlay").addEventListener("pointercancel",swipeDownEnd);function resetWorld(){state.level="world";state.continent=state.region=state.country=state.localId=null;state.focusOpen=false;state.localFilter=null;state.scrollTop=0;state.noLocalHint=false;$("#panel-content").scrollTop=0;$(".explore-view").classList.remove("has-focus");animateTo(78,20,1);renderPanel();if(!spinFrame&&!reduced())spinFrame=requestAnimationFrame(animate)}
function navigateUp(){
  if(state.level==="restaurant"){state.zoom=2.48;state.level="local";state.localId=null;state.localFilter=null}
  else if(state.level==="local"){state.zoom=2.02;state.level="country";state.localId=null}
  else if(state.level==="country"){state.zoom=1.42;state.level="region";state.country=null;state.localId=null}
  else{resetWorld();return}
  renderPanel();schedule();
}
function crumbs(){const host=$("#breadcrumbs");host.replaceChildren();const items=[{name:"世界",fn:()=>resetWorld()}];if(state.continent)items.push({name:state.continent,fn:()=>{state.level="region";state.region=state.country=state.localId=null;state.zoom=1.42;renderPanel();schedule()}});if(state.region)items.push({name:state.region,fn:()=>{state.level="country";state.country=state.localId=null;state.zoom=2.02;renderPanel();schedule()}});if(state.country)items.push({name:state.country,fn:()=>{state.level="local";state.localId=null;state.zoom=2.48;renderPanel();schedule()}});if(state.localId)items.push({name:taxonomyRegions.get(state.localId)?.name||"地方菜系",fn:()=>{state.level="restaurant";state.zoom=3.05;renderPanel();schedule()}});items.forEach((item,i)=>{if(i){const sep=document.createElement("span");sep.textContent="›";host.append(sep)}const b=document.createElement("button");b.type="button";b.textContent=item.name;b.onclick=item.fn;host.append(b)})}
function locate(){if(!navigator.geolocation){toast("无法获取定位；仍可手动选择城市");return}navigator.geolocation.getCurrentPosition(pos=>{state.userLocation={lat:pos.coords.latitude,lon:pos.coords.longitude};const city=resolveCityFromCoordinates(pos.coords.latitude,pos.coords.longitude);if(city)setCity(city);else{toast("当前位置暂无目录；可手动选择东京");renderDirectory()}},()=>toast("未获准使用定位；仍可手动选择城市"),{maximumAge:60000,timeout:8000})}
function refreshCanonicalDirectory(){
  const stamp=Date.now(),dataRequest=fetch("./restaurants.json?refresh="+stamp,{cache:"no-store"}).then(response=>response.ok?response:fetch("../restaurants.json?refresh="+stamp,{cache:"no-store"}));
  return Promise.all([dataRequest,fetch("./taxonomy.json?refresh="+stamp,{cache:"no-store"})]).then(async([dataResponse,taxonomyResponse])=>{
    if(!dataResponse.ok||!taxonomyResponse.ok)throw new Error("directory refresh failed");
    const [nextData,nextTaxonomy]=await Promise.all([dataResponse.json(),taxonomyResponse.json()]);
    if(!Array.isArray(nextData)||!nextData.every(x=>Array.isArray(x.restaurants)))throw new Error("directory shape invalid");
    configureTaxonomy(nextTaxonomy);const regionNames=new Map((nextTaxonomy.culturalRegions||[]).map(x=>[x.id,x.name]));
    for(const group of nextData)group.region_name=regionNames.get(group.region_id)||"其他";
    D=nextData;TAXONOMY=nextTaxonomy;window.__FOOD_DATA=nextData;window.__FOOD_TAXONOMY=nextTaxonomy;
    taxonomyRegions=new Map((nextTaxonomy.cuisineRegions||[]).map(x=>[x.id,x]));continents=groupByContinent(D);rows=flattenRestaurants(D);byCountry=new Map(D.map(c=>[c.country,c]));
    renderDirectory();if(state.focusOpen)renderPanel();schedule();return true;
  });
}
function spinReset(){
  stopCameraMotion();cancelAnimationFrame(spinFrame);spinFrame=0;
  state.continent=state.region=state.country=state.localId=null;state.localFilter=null;state.focusOpen=false;state.scrollTop=0;state.zoom=1;state.level="world";
  $("#focus-panel").hidden=true;$(".explore-view").classList.remove("has-focus");if(state.activeTab!=="explore"){state.activeTab="explore";showView()}
  const from={lon:state.lon,lat:state.lat},base=78+720+(((78-state.lon+540)%360)-180),start=performance.now(),duration=reduced()?0:1850;
  if(!duration){state.lon=78;state.lat=20;schedule();if(!reduced())spinFrame=requestAnimationFrame(animate);return}
  function step(now){const t=Math.min(1,(now-start)/duration),e=1-Math.pow(1-t,3);state.lon=from.lon+(base-from.lon)*e;state.lat=from.lat+(20-from.lat)*e;schedule();if(t<1)cameraFrame=requestAnimationFrame(step);else{state.lon=78;cameraFrame=0;if(!spinFrame&&!reduced())spinFrame=requestAnimationFrame(animate)}}
  cameraFrame=requestAnimationFrame(step);
}
async function resetAndRefresh(){
  lastInteraction=performance.now();if(state.detail){$("#detail-overlay").hidden=true;state.detail=null;priorHistory=false;if(history.state?.foodPassportDetail)history.back()}
  toast("正在刷新餐厅目录…");try{await refreshCanonicalDirectory();toast("目录已刷新")}catch{toast("刷新失败；保留当前目录")}
  spinReset();
}
let skipExploreClick=false;
document.querySelectorAll(".nav-item").forEach(button=>{
  button.addEventListener("pointerup",event=>{if(button.dataset.tab!=="explore")return;const now=performance.now();if(now-lastExploreTap<360){event.preventDefault();skipExploreClick=true;lastExploreTap=0;resetAndRefresh()}else lastExploreTap=now});
  button.addEventListener("click",event=>{if(button.dataset.tab==="explore"&&skipExploreClick){skipExploreClick=false;event.preventDefault();return}setTab(button.dataset.tab)});
});
function idleCheck(){
  if(document.hidden||state.focusOpen||state.detail||state.activeTab!=="explore"||drag||pinch||motionFrame||performance.now()-lastInteraction<15000)return;
  if(state.level==="world"&&Math.abs(state.zoom-1)<.01)return;
  state.continent=state.region=state.country=state.localId=null;state.localFilter=null;state.level="world";animateTo(78,20,1);
}
function scheduleIdleCheck(){clearTimeout(idleTimer);idleTimer=setTimeout(()=>{idleCheck();scheduleIdleCheck()},1000)}
scheduleIdleCheck();
$("#panel-close").addEventListener("click",closeFocusPanel);

