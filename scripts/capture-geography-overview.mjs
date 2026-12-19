// Capture actual app-rendered stamp DOM; only arrange and enlarge it for review.
import {chromium,webkit,devices} from 'playwright';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const url=process.argv[2]||'http://127.0.0.1:18986';
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
const result={url,checkedAt:new Date().toISOString()};
try{
 const page=await browser.newPage({viewport:{width:1800,height:2200},reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url+'/review/index.html');
 await page.locator('#sample').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('36枚'));
 await page.goto(url+'/');await page.locator('[data-tab="passport"]').click();
 await page.locator('#passport-cover-toggle').click();await page.locator('#passport-stamp-open').click();
 await page.locator('.stamp-drawer-unearned summary').first().click();
 assert.equal(await page.locator('.regional-stamp-catalog figure').count(),35);
 await page.evaluate(async()=>{
  const {GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS:stamps}=await import('/app/passport/collections.mjs');
  const {themes}=await import('/app/passport/themes.mjs');
  const welcome=document.querySelector('[data-stamp-award="journey:begins"]').closest('article').querySelector('.v02-stamp-preview').cloneNode(true);
  const figures=[...document.querySelectorAll('.regional-stamp-catalog figure')].map(f=>f.cloneNode(true));
  const grid=document.createElement('main');grid.className='overview-grid';
  const hero=document.createElement('figure');hero.className='overview-card';hero.append(welcome);hero.insertAdjacentHTML('beforeend','<figcaption>旅程开始<small>JOURNEY BEGINS · 欢迎章</small></figcaption>');grid.append(hero);
  figures.forEach((f,i)=>{f.className='overview-card';f.style.setProperty('--book-ink',themes[stamps[i].continentId].ink);f.querySelector('figcaption').insertAdjacentHTML('beforeend','<small>'+stamps[i].names['en-US']+'</small><small>'+themes[stamps[i].continentId].names[0]+'</small>');grid.append(f);});
  document.body.replaceChildren();document.body.insertAdjacentHTML('afterbegin','<header class="overview-title"><h1>FOOD PASSPORT · 36枚正式印章</h1><p>欢迎章 + 35枚地区章 · 应用实际渲染 · 无额外边框 · 地区奖励未启用</p></header>');document.body.append(grid);
  const style=document.createElement('style');style.textContent='html,body{margin:0!important;width:1800px!important;height:auto!important;min-height:0!important;overflow:visible!important;background:#f8edda!important;color:#293c33!important}.overview-title{padding:36px 48px 14px}.overview-title h1{font:700 40px system-ui;margin:0 0 10px}.overview-title p{font:20px system-ui;margin:0}.overview-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:10px 14px;padding:18px 36px 36px}.overview-card{margin:0;display:flex;align-items:center;flex-direction:column;height:310px;border:0;background:transparent}.overview-card .v02-stamp-preview{width:235px!important;height:235px!important;color:var(--book-ink,#822f3d)!important;border:0!important;outline:none!important;box-shadow:none!important;background:transparent!important}.overview-card figcaption{text-align:center;font:600 20px system-ui;line-height:1.3;margin-top:8px}.overview-card small{display:block;font:12px/1.4 system-ui;color:#5f665f}.stamp-formal-art{max-width:none!important;border:0!important;padding:0!important}';document.head.append(style);
  await Promise.all([...document.querySelectorAll('.stamp-formal-art')].map(el=>new Promise((resolve,reject)=>{const i=new Image();i.onload=resolve;i.onerror=reject;i.src=getComputedStyle(el).maskImage.slice(4,-1).replace(/^"|"$/g,'');})));
  await Promise.all([...document.images].map(i=>i.decode()));
 });
 await page.screenshot({path:'docs/geography-35/review/stamps-overview.png',fullPage:true});
 assert.equal(await page.locator('.overview-card').count(),36);assert.deepEqual(errors,[]);
 result.overview={cards:36,source:'Actual collection drawer DOM, arranged for overview',errors};
}finally{await browser.close();}
const mobile=await webkit.launch();
try{
 const context=await mobile.newContext({...devices['iPhone 13'],reducedMotion:'reduce'}),page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url+'/review/index.html');await page.locator('#sample').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('36枚'));
 const state=await page.evaluate(async()=>{const {acceptanceNamespace,accountPilot}=await import('/app/release-mode.mjs');const {createUserStore}=await import('/app/passport/store.mjs');const state=await createUserStore({namespace:acceptanceNamespace}).getState();const config=await fetch('/app/passport/config.json').then(r=>r.json());return {namespace:acceptanceNamespace,accountPilot,awards:state.awards.length,regionsEnabled:config.awards.geographicRegionCommemorativeStamps};});
 assert.equal(state.awards,36);assert.equal(state.accountPilot,false);assert.equal(state.regionsEnabled,false);assert.ok(state.namespace);
 await page.goto(url+'/');await page.locator('[data-tab="passport"]').click();await page.locator('#passport-cover-toggle').click();await page.locator('#passport-stamp-open').click();
 await page.locator('[data-stamp-award="journey:begins"]').click();await page.locator('#stamp-placement-paper').click({position:{x:110,y:150}});await page.locator('#stamp-place-confirm').click();await page.locator('#v02-stamp-dialog').waitFor({state:'detached'});await page.locator('.v02-stamp-placed .stamp-welcome-art').waitFor();
 await page.screenshot({path:'docs/geography-35/review/iphone-preview.png'});
 assert.deepEqual(errors,[]);result.mobileWebKit={passed:true,...state,errors};
}finally{await mobile.close();}
await fs.writeFile('docs/geography-35/review/preview-check.json',JSON.stringify(result,null,2));console.log(result);
