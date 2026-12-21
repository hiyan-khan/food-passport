// Local build smoke only. Camera hooks are injected by this HTTP fixture and
// never written to source or the deployable build. No production account data.
import { createServer } from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';
const root=path.resolve('dist'), out=path.resolve(process.env.FP_GEOGRAPHY_QA_OUT || 'docs/geography-35/screenshots');
await fs.mkdir(out,{recursive:true});
const mime={'.mjs':'text/javascript','.js':'text/javascript','.html':'text/html','.json':'application/json','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  const file=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
  if(!file.startsWith(root+path.sep))throw Error('outside root');
  let body=await fs.readFile(file);
  if(file.endsWith(path.join('app','explore.mjs')))body=Buffer.from(body.toString()+`\nwindow.__geographyTest = { focus(id) { const node=index().entities('world').find(n=>n.id===id); selectGroup(node); }, region(id) { selectGroup(index().entities('region').find(n=>n.id===id)); }, stop() { stopCameraMotion(); } };`);
  res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}).end(body);
 }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url=`http://127.0.0.1:${server.address().port}`;
const results=[];
try {
 for(const engine of ['desktop-edge','mobile-webkit']){
  let browser;
  try{
   browser=engine==='desktop-edge'?await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'}):await webkit.launch();
   const context=await browser.newContext(engine==='desktop-edge'?{viewport:{width:1440,height:1000},reducedMotion:'reduce'}:{...devices['iPhone 13'],reducedMotion:'reduce'});
   const page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   const start=Date.now();
   await page.goto(url);
   await page.waitForFunction(()=>!!window.__geographyTest);
   const coldReadyMs=Date.now()-start;
   const timing=await page.evaluate(()=>({
    resourceCount:performance.getEntriesByType('resource').length,
    transferredBytes:performance.getEntriesByType('resource').reduce((bytes,entry)=>bytes+(entry.transferSize||0),0),
    horizontalOverflow:document.documentElement.scrollWidth>window.innerWidth
   }));
   assert.equal(timing.horizontalOverflow,false);
   await page.locator('#global-menu-button').click();
   for(const language of ['en-US','ja-JP','zh-CN']){
    await page.locator('#global-language').selectOption(language);
    await page.waitForFunction(locale=>document.documentElement.lang===locale,language);
   }
   await page.locator('#global-menu-close').click();
   // Seed only this fresh isolated browser profile with test awards.
   await page.evaluate(async()=>{
    const {createUserStore}=await import('/app/passport/store.mjs');
    const {createUserState,claimPassport}=await import('/app/passport/model.mjs');
    const {evaluateCommemorativeAwards}=await import('/app/passport/collections.mjs');
    const config=await fetch('/app/passport/config.json').then(r=>r.json());
    let state=claimPassport(createUserState(),{continentId:'asia',config,now:'2026-12-10T00:00:00.000Z'});
    state.awards.push(...evaluateCommemorativeAwards(state,{config:{awards:{geographicRegionCommemorativeStamps:true}},rules:{geographicRegion:()=>true}}));
    await createUserStore().replaceState(state);
   });
   await page.reload(); await page.waitForFunction(()=>!!window.__geographyTest);
   for(const [id,slug] of [['亚洲','asia'],['欧洲','europe'],['非洲','africa'],['北美洲','north-america'],['南美洲','south-america'],['大洋洲','oceania']]){
    await page.evaluate(id=>window.__geographyTest.focus(id),id);
    await page.waitForTimeout(400);
    await page.evaluate(()=>window.__geographyTest.stop());
    await page.screenshot({path:path.join(out,`${engine}-${slug}.png`)});
    assert.ok(await page.locator('.region-shortcuts button').count()>0);
   }
   await page.evaluate(()=>window.__geographyTest.region('north-asia'));
   await page.waitForTimeout(200);
   assert.match(await page.locator('#focus-description').textContent(),/0/);
   assert.ok(await page.locator('#panel-content .empty-state').isVisible());
   await page.screenshot({path:path.join(out,`${engine}-zero-restaurants.png`)});
   await page.locator('#panel-content .v02-secondary').click();
   assert.ok(await page.locator('#about-page').isVisible());
   await page.locator('#about-close').click();
   await page.locator('[data-tab="passport"]').click();
   await page.locator('#passport-cover-toggle').click();
   await page.locator('#passport-stamp-open').click();
   await page.locator('.stamp-drawer-unearned summary').first().click();
   assert.equal(await page.locator('.regional-stamp-catalog:not(.epic-legendary-catalog) .stamp-formal-art').count(),35);
   assert.equal(await page.locator('.epic-legendary-catalog figure').count(),7);
   await page.screenshot({path:path.join(out,`${engine}-catalog.png`)});
   await page.locator('[data-stamp-award="geo-region:east-asia"]').click();
   await page.locator('#stamp-placement-paper').click({position:{x:110,y:140}});
   assert.ok(await page.locator('#stamp-placement-preview .stamp-formal-art').isVisible());
   await page.screenshot({path:path.join(out,`${engine}-stamp-preview.png`)});
   await page.locator('#stamp-place-confirm').click();
   await page.locator('#v02-stamp-dialog').waitFor({state:'detached'});
   await page.locator('.v02-stamp-placed .stamp-formal-art').waitFor();
   assert.equal(await page.locator('.v02-stamp-placed .stamp-formal-art').count(),1);
   await page.screenshot({path:path.join(out,`${engine}-stamp-placed.png`)});
   await page.locator('#passport-stamp-open').click();
   await page.locator('[data-stamp-reprint]').first().click();
   await page.locator('#stamp-placement-paper').click({position:{x:170,y:200}});
   await page.locator('#stamp-place-confirm').click();
   await page.locator('#v02-stamp-dialog').waitFor({state:'detached'});
   await page.locator('.v02-stamp-placed .stamp-formal-art').waitFor();
   assert.equal(await page.locator('.v02-stamp-placed .stamp-formal-art').count(),1);
   await page.locator('#passport-stamp-open').click();
   await page.locator('[data-stamp-award="journey:begins"]').click();
   await page.locator('#stamp-placement-paper').click({position:{x:100,y:120}});
   assert.ok(await page.locator('#stamp-placement-preview .stamp-welcome-art').isVisible());
   await page.screenshot({path:path.join(out,`${engine}-welcome-preview.png`)});
   await page.locator('#stamp-place-confirm').click();
   await page.locator('#v02-stamp-dialog').waitFor({state:'detached'});
   await page.locator('.v02-stamp-placed .stamp-welcome-art').waitFor();
   const frames=await page.locator('.v02-stamp-placed').evaluateAll(nodes=>nodes.map(node=>{const s=getComputedStyle(node);return {border:s.borderTopWidth,outline:s.outlineStyle,shadow:s.boxShadow};}));
   assert.ok(frames.every(s=>s.border==='0px'&&s.outline==='none'&&s.shadow==='none'),'formal art must not inherit placeholder frames');
   const welcomeHistory=await page.evaluate(async()=>{const {createUserStore}=await import('/app/passport/store.mjs');const s=await createUserStore().getState();return {award:s.awards.find(a=>a.id==='journey:begins'),placement:s.placements.find(p=>p.awardId==='journey:begins')};});
   await page.screenshot({path:path.join(out,`${engine}-welcome-placed.png`)});
   await page.reload();
   await page.waitForFunction(()=>!!window.__geographyTest);
   const welcomeAfter=await page.evaluate(async()=>{const {createUserStore}=await import('/app/passport/store.mjs');const s=await createUserStore().getState();return {award:s.awards.find(a=>a.id==='journey:begins'),placement:s.placements.find(p=>p.awardId==='journey:begins')};});
   assert.deepEqual(welcomeAfter,welcomeHistory);
   assert.equal(welcomeAfter.award.awardedAt,'2026-12-10T00:00:00.000Z');
   const fresh=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
   const freshPage=await fresh.newPage();
   await freshPage.goto(url);await freshPage.waitForFunction(()=>!!window.__geographyTest);
   await freshPage.locator('[data-tab="passport"]').click();
   await freshPage.locator('[data-starter="asia"]').click();
   await freshPage.locator('#passport-cover-toggle').click();
   await freshPage.locator('#passport-stamp-open').click();
   assert.equal(await freshPage.locator('[data-stamp-award="journey:begins"]').count(),1);
   assert.ok(await freshPage.locator('.stamp-drawer-item .stamp-welcome-art').isVisible());
   await fresh.close();
   assert.deepEqual(errors,[]);
   results.push({engine,status:'passed',errors,realIPhone:false,localColdReadyMs:coldReadyMs,...timing,locales:['zh-CN','en-US','ja-JP']});
  }catch(error){results.push({engine,status:'failed',error:String(error)});}
  finally{await browser?.close();}
 }
}finally{server.close();}
await fs.writeFile(process.env.FP_GEOGRAPHY_QA_OUT ? path.join(out,'browser-results.json') : 'docs/geography-35/browser-results.json',JSON.stringify(results,null,2));
console.log(JSON.stringify(results,null,2));
if(results.some(r=>r.status!=='passed'))process.exitCode=1;
