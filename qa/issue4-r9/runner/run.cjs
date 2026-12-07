const {chromium, firefox, webkit} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const url = 'https://hiyan1118.github.io/tokyofoodpassport.github.io/preview/v0.2-issue4-r9/';
const mode = process.argv[2] || 'search';
const dir = path.resolve(process.env.FP_QA_ARTIFACTS || 'artifacts', mode);
fs.mkdirSync(dir, {recursive:true});
const rows = [];
const events = [];
const save = (name, value) => fs.writeFileSync(path.join(dir,name+'.json'), JSON.stringify(value,null,2));
const shot = (p,name) => p.screenshot({path:path.join(dir,name+'.png'),timeout:15000});
async function check(id, fn) {
  try { rows.push({id,status:'pass',actual:await fn()}); }
  catch (e) {
    rows.push({id,status:'fail',actual:e.message,location:e.stack?.split("\n").find(l=>l.includes("run.cjs"))});
    process.exitCode = 1;
  }
  save('cases',rows);
}
function skip(id, actual) {rows.push({id,status:'untested',actual}); save('cases',rows);}
function watch(p, profile=mode) {
  p.setDefaultTimeout(12000);
  const log = (type,value) => events.push({profile,type,value,time:new Date().toISOString()});
  p.on('console', m => log('console:'+m.type(),m.text()));
  p.on('pageerror',e => log('pageerror',e.message));
  p.on('requestfailed', r => log('requestfailed',{url:r.url(),error:r.failure()?.errorText}));
  p.on('response', r => {if(r.status()>=400) log('http',{url:r.url(),status:r.status()});});
}
async function context(b,opt={}) {
  const c = await b.newContext({...opt,recordVideo:{dir:path.join(dir,'video'),size:{width:960,height:640}}});
  // This preview is read-only on the network. Keep synthetic visits in the browser.
  await c.route('**/*', route => ['GET','HEAD','OPTIONS'].includes(route.request().method()) ? route.continue() : route.abort());
  return c;
}
const click = (p, name) => p.getByRole('button',{name,exact:typeof name==='string'}).first().click();
const txt = (p,s) => p.locator(s).innerText();
const boot = async p => {await p.goto(url); await p.locator('.globe-label.is-visible').first().waitFor({timeout:45000});};
const queries = [
 ['YurTuz','YurTuz'],['yurtuz','YurTuz'],['  YurTuz  ','YurTuz'],['Yur','YurTuz'],['ゆりつず','YurTuz'],['抓饭','YurTuz'],['冰煮羊',true],['维吾尔抓饭','タリム'],['羊肉串','YurTuz'],['烤包子','YurTuz'],['大盘鸡','YurTuz'],['手工拉条子','YurTuz'],['新疆','YurTuz'],['門前仲町','YurTuz'],['越中島駅','YurTuz'],
 ['POKHARA','POKHARA'],['pokhara','POKHARA'],['ポカラ','POKHARA'],['新大久保','POKHARA'],['尼泊尔','POKHARA'],['Nepal','POKHARA'],['ネパール','POKHARA'],['GARAKU','GARAKU'],['garaku','GARAKU'],['汤咖喱','GARAKU'],['スープカレー','GARAKU'],['北海道','GARAKU'],['蛋包饭','煉瓦亭'],['オムライス','煉瓦亭'],['煉瓦亭','煉瓦亭'],['银座','煉瓦亭'],['銀座','煉瓦亭'],
 ['ONE LOVE Jamaican Kitchen','ONE LOVE'],['牙买加','ONE LOVE'],['下北泽','ONE LOVE'],['Los Barbados','ロス・バルバドス'],['塞内加尔','ロス・バルバドス'],['yinega','yinega'],['肯尼亚','yinega'],['Little Ethiopia','Little Ethiopia'],['埃塞俄比亚','Little Ethiopia'],['チャイカ','チャイカ'],['俄罗斯','チャイカ'],['高田马场','チャイカ'],['GOCCHI BATTA','GOCCHI BATTA'],['巴西','GOCCHI BATTA'],['Cristiano','Cristiano'],['葡萄牙','Cristiano'],['PEP spanish bar','PEP spanish bar'],['西班牙','PEP spanish bar'],['吉祥寺','PEP spanish bar'],['ニルワナム','ニルワナム'],['神谷町','ニルワナム'],['北京烤鸭','民福'],['内蒙古',true],['TA-IM','TA-IM'],
 ['新大久保 尼泊尔','POKHARA'],['北海道 汤咖喱','GARAKU'],['新疆 羊肉串','YurTuz'],['尼泊尔　新大久保','POKHARA'],['Pokara','POKHARA'],['Yur Tuz','YurTuz'],['GARAK','GARAKU'],['zzqa_no_restaurant_8450',false],['火星石头餐厅零号',false],['   ','ONE LOVE']
];
async function search(p) {
  await boot(p);
  await check('S00 首次访问首页',async()=>{assert.match(await txt(p,'body'),/从地球，找到下一餐/);await shot(p,'first-visit');});
  await click(p,'餐厅');
  const input=p.locator('#directory-query');
  const cards=p.locator('.feed-card:visible,.brand-card:visible');
  const detail=p.locator('#detail-close:visible');
  const observed=[];
  for (const [i,[q,target]] of queries.entries()) {
    await check('S'+String(i+1).padStart(2,'0')+' '+JSON.stringify(q),async()=>{
      await input.fill(q);
      const result=await cards.allTextContents();
      const summary=await p.getByText(/当前筛选/).first().innerText();
      observed.push({q,target,count:result.length,summary,cards:result.slice(0,8)});
      save('search-results',observed);
      const ok=target===true ? result.length>0 : target===false ? result.length===0 : result.some(x=>x.includes(target));
      if (!ok && i>=56 && i<=61) await shot(p,'search-'+(i+1));
      assert.ok(ok,JSON.stringify({q,target,visibleCards:result.length,summary,examples:result.slice(0,2)}));
      return summary;
    });
  }
  await check('S67 品牌折叠与分店展开',async()=>{
    await input.fill('TA-IM');
    const text=await cards.first().innerText();
    assert.match(text,/2 家/);
    await cards.first().click();
    const bodies=(await p.locator('body').innerText()).split('\n').filter(x=>/TA-IM|门店/.test(x));
    await shot(p,'brand-branches');
    assert.ok(bodies.filter(x=>/TA-IM/i.test(x)).length>=2,JSON.stringify(bodies));
    return bodies;
  });
  if(await detail.count()) await detail.click();
  await check('S68 区域筛选',async()=>{
    await input.fill(''); await click(p,'南亚');
    const list=await cards.allTextContents();
    assert.ok(list.some(x=>x.includes('POKHARA')) && list.every(x=>!x.includes('YurTuz')));
    return list.length;
  });
  await check('S69 受筛选约束的随机选餐',async()=>{
    const list=await cards.allTextContents();
    await p.locator('#directory-random').click();
    await detail.waitFor();
    const h=await p.locator('h2:visible').allTextContents();
    assert.ok(h.some(t=>t && list.some(c=>c.includes(t))));
    await detail.click();
    return h;
  });
  await check('S70 清真筛选及清除',async()=>{
    await click(p,'全部');await p.locator('#global-menu-button').click();
    await p.locator('#global-halal').check();
    const on=await txt(p,'#global-filter-status');
    await p.locator('#global-menu-close').click();
    const filtered=await p.getByText(/当前筛选/).first().innerText();
    await p.locator('#global-menu-button').click();
    await p.locator('#global-filter-clear').click();
    await p.locator('#global-menu-close').click();
    const restored=await p.getByText(/当前筛选/).first().innerText();
    assert.notEqual(filtered,restored);
    assert.match(restored,/当前筛选 150 家/);
    return {on,filtered,restored};
  });
  await check('S71 素食筛选及清除',async()=>{
    await p.locator('#global-menu-button').click();
    await p.locator('#global-vegetarian').check();
    await p.locator('#global-menu-close').click();
    const filtered=await p.getByText(/当前筛选/).first().innerText();
    await p.locator('#global-menu-button').click();
    await p.locator('#global-filter-clear').click();
    await p.locator('#global-menu-close').click();
    assert.doesNotMatch(filtered,/当前筛选 150 家/);
    return filtered;
  });
}
async function performanceSuite() {
  const configurations = [
    ['Chromium desktop',chromium,{width:1366,height:900},false],
    ['Chromium Android',chromium,{width:360,height:800},true],
    ['WebKit iPhone',webkit,{width:390,height:844},true],
    ['WebKit iPhone small',webkit,{width:375,height:667},true],
    ['WebKit iPad',webkit,{width:820,height:1180},true],
    ['Firefox desktop',firefox,{width:1366,height:900},false],
  ];
  const measures=[];
  for (const [profile,engine,viewport,mobile] of configurations) {
    if(process.env.FP_PERF_PROFILE && !profile.startsWith(process.env.FP_PERF_PROFILE)) continue;
    let browser, c, temporaryProfile;
    const options={viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1};
    try {
      if(engine===firefox && process.env.FP_FIREFOX_NSS) {
        temporaryProfile=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'fp-firefox-'));
        for(const file of ['cert9.db','key4.db']) fs.copyFileSync(path.join(process.env.FP_FIREFOX_NSS,file),path.join(temporaryProfile,file));
        c=await firefox.launchPersistentContext(temporaryProfile,options);
      } else {
        browser=await engine.launch({executablePath:engine===chromium ? process.env.FP_CHROMIUM : engine===webkit ? process.env.FP_WEBKIT : undefined});
        // Keep routing off so the HTTP cache stays enabled.
        c=await browser.newContext(options);
      }
    } catch(e) {skip(profile,e.message);continue;}
    const p=c.pages()[0] || await c.newPage();
    watch(p,profile);
    await p.addInitScript(()=>{
      window.qaMetrics={lcp:0,long:[]};
      for(const [type,fn] of [
        ['largest-contentful-paint',e=>window.qaMetrics.lcp=e.startTime],
        ['longtask',e=>window.qaMetrics.long.push(e.duration)]
      ]) if(PerformanceObserver.supportedEntryTypes.includes(type)) new PerformanceObserver(list=>list.getEntries().forEach(fn)).observe({type,buffered:true});
    });
    const slug=profile.toLowerCase().replaceAll(' ','-');
    async function measure(label,reload=false) {
      const t=Date.now();
      if(reload) await p.reload({waitUntil:'domcontentloaded',timeout:45000});
      else await p.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
      await p.locator('.globe-label.is-visible').first().waitFor({timeout:45000});
      const globeReadyMs=Date.now()-t;
      await click(p,'餐厅');
      await p.locator('.feed-card:visible').first().waitFor({timeout:10000});
      const interactiveMs=Date.now()-t;
      const stats=await p.evaluate(()=>{
        const items=performance.getEntriesByType('resource');
        const sum=(key)=>items.reduce((a,r)=>a+r[key],0);
        return {firstPaint:performance.getEntriesByName('first-paint')[0]?.startTime??null,
          fcp:performance.getEntriesByName('first-contentful-paint')[0]?.startTime??null,
          lcp:window.qaMetrics.lcp||null,longTaskCount:window.qaMetrics.long.length,
          longTaskMaxMs:Math.max(0,...window.qaMetrics.long),resources:items.length,transferredBytes:sum('transferSize'),encodedBytes:sum('encodedBodySize'),decodedBytes:sum('decodedBodySize'),
          memoryBytes:performance.memory?.usedJSHeapSize??null};
      });
      const record={profile,label,globeReadyMs,interactiveMs,...stats};
      measures.push(record); save('performance',measures);
      return record;
    }
    await check(profile+' 冷启动',async()=>{const r=await measure('cold');await shot(p,slug);return r;});
    await check(profile+' 重开',()=>measure('repeat',true));
    if(profile==='Chromium Android') {
      const dev=await c.newCDPSession(p);
      await dev.send('Network.enable');
      await dev.send('Network.setCacheDisabled',{cacheDisabled:true});
      await dev.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:93750,connectionType:'cellular4g'});
      await check('Chromium Android 慢速4G冷启动',()=>measure('slow-4g'));
      await dev.send('Network.setCacheDisabled',{cacheDisabled:false});
      await dev.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
      await measure('recovery-prime');
      await check('Chromium Android 断网时已打开页面可搜索',async()=>{
        await c.setOffline(true);await p.locator('#directory-query').fill('POKHARA');
        assert.match(await txt(p,'.feed-card:visible'),/POKHARA/);
      });
      await check('Chromium Android 断网重开与用户提示',async()=>{
        let navigationError;
        try {await p.reload({waitUntil:'domcontentloaded',timeout:10000});} catch(e){navigationError=e.message.split('\n')[0];}
        if(navigationError) {
          await shot(p,'offline-reload').catch(()=>{});
          assert.fail(navigationError+'，未到达应用离线界面');
        }
        await p.locator('.globe-label.is-visible').first().waitFor({timeout:10000});
      });
      await c.setOffline(false);
      await check('Chromium Android 恢复网络与缓存重载',()=>measure('online-recovery'));
    }
    if(profile==='Chromium desktop') {
      await check('Chromium desktop 持续操作120秒',async()=>{
        await click(p,'探索');
        const earth=await p.locator('#earth').boundingBox();
        const dev=await c.newCDPSession(p);
        await dev.send('Performance.enable');
        const heap=async()=>Object.fromEntries((await dev.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value])).JSHeapUsedSize;
        const startHeap=await heap();
        await p.evaluate(()=>{
          window.qaFrames=[];
          let before=performance.now();
          function frame(t){window.qaFrames.push(t-before);before=t;requestAnimationFrame(frame);}
          requestAnimationFrame(frame);
        });
        const until=Date.now()+120000;
        let drags=0;
        while(Date.now()<until) {
          for(let i=0;i<5;i++){
            const x=earth.x+earth.width*(i%2 ? .65 : .35), y=earth.y+earth.height*.53;
            await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(earth.x+earth.width*(i%2 ? .25 : .75),y,{steps:4});await p.mouse.up();
            drags++;
          }
          await p.waitForTimeout(2000);
        }
        const frames=await p.evaluate(()=>window.qaFrames.sort((a,b)=>a-b));
        const r={drags,startHeapBytes:startHeap,endHeapBytes:await heap(),frames:frames.length,p95FrameGapMs:frames[Math.floor(frames.length*.95)],maxFrameGapMs:frames.at(-1),over50ms:frames.filter(f=>f>50).length};
        save('sustained',r);
        await click(p,'餐厅');
        await p.locator('.feed-card:visible').first().waitFor();
        return r;
      });
    }
    await check(profile+' 搜索、打开详情并关闭',async()=>{
      await p.locator('#directory-query').fill('POKHARA');
      await p.locator('.feed-card:visible').first().click();
      assert.match(await txt(p,'body'),/自主打卡/);
      await p.locator('#detail-close').click();
    });
    await c.close();if(browser)await browser.close();
    if(temporaryProfile)fs.rmSync(temporaryProfile,{recursive:true,force:true});
  }
}
async function main() {
  if(mode==='perf'){await performanceSuite();return;}
  if(mode==='passport'){await persistentPassport();return;}
  const b=await chromium.launch(process.env.FP_CHROMIUM?{executablePath:process.env.FP_CHROMIUM}:{});
  const c=await context(b,{viewport:{width:1366,height:900},reducedMotion:['globe','memorial','geography','srilanka'].includes(mode)?'reduce':'no-preference'});
  const p=await c.newPage();
  watch(p);
  try {await ({search,passport,globe,language,memorial,cache,touch,geography,srilanka,release}[mode])(p,c,b);}
  finally {await c.close();await b.close();}
}
async function drag(p, s, x1, y1, x2, y2, steps=8) {
  const b=await p.locator(s).boundingBox();
  assert.ok(b,'拖动区域不可见 '+s);
  await p.mouse.move(b.x+b.width*x1,b.y+b.height*y1);
  await p.mouse.down();
  await p.mouse.move(b.x+b.width*x2,b.y+b.height*y2,{steps});
  await p.mouse.up();
}
async function pointerClick(p, locator) {
  await locator.waitFor({state:'visible'});
  const box=await locator.boundingBox();
  assert.ok(box,'没有可点击的标签边界');
  const point={x:box.x+box.width/2,y:box.y+box.height/2};
  const hit=await locator.evaluate((el,pt)=>el.contains(document.elementFromPoint(pt.x,pt.y)),point);
  assert.ok(hit,'标签中心被其他界面遮挡');
  await p.mouse.click(point.x,point.y);
}
async function globe(p,c,b) {
  await boot(p);
  const label=p.locator('.globe-label.is-visible');
  const map=async n=>pointerClick(p,label.filter({hasText:new RegExp('^'+n+' ·')}).first());
  const focus=n=>p.locator('#focus-title').getByText(n,{exact:true}).waitFor();
  const reset=async()=>{await p.reload();await label.first().waitFor();await p.waitForTimeout(250);};
  const country=async (region,name)=>{await reset();await map('亚洲');await map(region);await map(name);await p.waitForTimeout(620);assert.match(await txt(p,'#breadcrumbs'),new RegExp(name));};
  const region=async (name)=>{
    const target=label.filter({hasText:new RegExp('^'+name+' ·')});
    if(!await target.count() && await p.locator('#panel-close:visible').count()){
      await p.locator('#panel-close').click();await p.waitForTimeout(350);
    }
    if(!await target.count()){
      for(const [x,y,x2,y2] of [[.47,.50,.68,.50],[.46,.52,.34,.52],[.48,.45,.38,.61],[.46,.50,.58,.40],[.45,.50,.60,.48]]){
        await drag(p,'#earth',x,y,x2,y2);
        await p.waitForTimeout(320);
        if(await target.count())break;
      }
    }
    if(!await target.count()){
      const labels=await label.allTextContents();
      await shot(p,'region-missing-'+name);
      assert.fail('在国家视角和五次地球仪拖动后未找到 '+name+'，末次可见 '+JSON.stringify(labels));
    }
    if(await p.locator('#panel-close:visible').count() && !await target.first().isVisible())await p.locator('#panel-close').click();
    await pointerClick(p,target.first());await p.waitForTimeout(600);
    const bread=await txt(p,'#breadcrumbs');assert.match(bread,new RegExp(name));await shot(p,'region-'+name);return bread;
  };
  await check('G01 世界→亚洲→东亚→中国',async()=>{await country('东亚','中国');await focus('中餐');return await txt(p,'#breadcrumbs');});
  await check('G02 中国→内蒙古',async()=>{await country('东亚','中国');return region('内蒙古');});
  await check('G03 中国→新疆',async()=>{await country('东亚','中国');return region('新疆');});
  await check('G04 日本→北海道',async()=>{await country('东亚','日本');return region('北海道');});
  await check('G05 日本→大阪',async()=>{await country('东亚','日本');return region('大阪');});
  await check('G06 日本→东京',async()=>{await country('东亚','日本');return region('东京');});
  await check('G07 连续旋转和快速拖动',async()=>{
    await reset();const snapshots=[];
    for(let i=0;i<10;i++){
      await drag(p,'#earth',.25,.53,.62,.53,i%2?2:12);
      await p.waitForTimeout(90);snapshots.push((await label.allTextContents()).join('|'));
    }
    await shot(p,'rotated-world');
    assert.ok(new Set(snapshots).size>=3);
    return snapshots;
  });
  await check('G09 可见标签样本无 0 家覆盖',async()=>{
    await reset();const samples=new Set();
    for(let i=0;i<12;i++){
      for(const l of await label.allTextContents())samples.add(l);
      await drag(p,'#earth',.26,.53,.58,.53,6);await p.waitForTimeout(130);
    }
    assert.ok([...samples].length>5 && [...samples].every(x=>!/·\s*0$/.test(x)));
    return [...samples];
  });
  await check('G10 标签遮挡与矩形重叠抽样',async()=>{
    await country('东亚','中国');const samples=[];
    for(let i=0;i<5;i++){
      samples.push(await label.evaluateAll(elements=>elements.map(el=>{
        const r=el.getBoundingClientRect();
        const target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        return {name:el.textContent,x:r.x,y:r.y,w:r.width,h:r.height,covered:!el.contains(target)};
      }).filter(x=>x.w>0&&x.h>0)));
      await drag(p,'#earth',.29,.44,.43,.48);await p.waitForTimeout(220);
    }
    const conflicts=samples.flatMap(s=>s.flatMap((a,i)=>s.slice(i+1).filter(b=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h).map(b=>[a.name,b.name])));
    save('labels',{samples,conflicts});await shot(p,'label-sample');
    assert.equal(conflicts.length+samples.flat().filter(x=>x.covered).length,0,JSON.stringify({conflicts,covered:samples.flat().filter(x=>x.covered)}));
  });
  await check('G11 国家浮窗与详情反复关闭重开',async()=>{
    for(let i=0;i<3;i++){
      await country('东亚',i%2?'日本':'中国');
      const item=p.locator('.restaurant-row:visible').first();
      await item.click();await p.locator('#detail-close:visible').click();
      await item.click();await p.locator('#detail-close:visible').click();
      await p.locator('#panel-close:visible').click();
      assert.equal(await p.locator('#panel-close:visible').count(),0);
    }
  });
  const mobile=await context(b,{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  try {
    const phone=await mobile.newPage();watch(phone,'mobile-touch');await boot(phone);
    await check('G12 移动端双指放大缩小',async()=>{
      const box=await phone.locator('#earth').boundingBox();
      const dev=await mobile.newCDPSession(phone);
      const x=box.x+box.width*.5,y=box.y+box.height*.5;
      const points=d=>[{x:x-d,y,id:1},{x:x+d,y,id:2}];
      async function pinch(distances) {
        await dev.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(distances[0])});
        for(const d of distances.slice(1)) await dev.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(d)});
        await dev.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await phone.waitForTimeout(450);
        return (await phone.locator('#earth').screenshot()).toString('base64');
      }
      const before=(await phone.locator('#earth').screenshot()).toString('base64');
      const after=await pinch([24,35,45,55,70,90]);
      await shot(phone,'pinch-in');
      const restored=await pinch([90,70,55,45,35,24]);
      await shot(phone,'pinch-out');
      assert.ok(before!==after && after!==restored,'双指手势未改变画布像素');
    });
  } finally {await mobile.close();}
}
async function language(p) {
  await boot(p);
  const cases=[
    {value:'zh-CN',mine:'我的',explore:'探索',restaurants:'餐厅',passport:'护照',area:/亚洲/,budget:/预算|人均/,closed:/关闭/,dish:/抓饭|冰煮羊/},
    {value:'ja-JP',mine:'マイページ',explore:'探索',restaurants:'レストラン',passport:'パスポート',area:/アジア/,budget:/予算/,closed:/閉じる/,dish:/ポロ|羊|ピラフ/},
    {value:'en-US',mine:'My Passport',explore:'Explore',restaurants:'Restaurants',passport:'Passport',area:/Asia/,budget:/Budget|per person/i,closed:/Close/,dish:/pilaf|lamb/i}
  ];
  for(const lang of cases){
    await check('L '+lang.value+' 导航、地图、列表、详情、预算、护照、我的',async()=>{
      await p.locator('.nav-item').last().click();
      const picker=p.locator('#v02-language');
      await picker.selectOption(lang.value);
      await p.locator('html[lang='+JSON.stringify(lang.value)+']').waitFor({state:'attached'});
      await p.getByRole('heading',{name:lang.mine,exact:true}).first().waitFor();
      const me=await txt(p,'body');
      await shot(p,lang.value+'-mine');
      const navigation=await p.locator('.nav-item').allTextContents();
      await p.reload();
      await p.locator('.nav-item').first().click();
      const firstLabel=p.locator('.globe-label.is-visible').filter({hasText:lang.area}).first();
      await pointerClick(p,firstLabel);
      const globe=(await txt(p,'body')).slice(0,900);
      await shot(p,lang.value+'-map');
      await p.locator('.nav-item').nth(1).click();
      const list=(await txt(p,'body')).slice(0,1000);
      await p.locator('#directory-query').fill('YurTuz');
      await p.locator('.feed-card:visible').first().click();
      const detail=(await txt(p,'body')).slice(-1800);
      const detailClose=await p.locator('#detail-close').getAttribute('aria-label');
      await shot(p,lang.value+'-detail');
      await p.locator('#detail-close').click();
      await p.locator('.nav-passport').click();
      await p.locator('#passport-cover-toggle').click();
      const pass=await txt(p,'body');
      await shot(p,lang.value+'-passport');
      await p.locator('#passport-cover-close').click();
      save(lang.value,{me,navigation,globe,list,detail,detailClose,passport:pass});
      assert.equal(await p.locator('html').getAttribute('lang'),lang.value);
      assert.match(globe,lang.area);
      assert.match(detail,lang.budget);
      assert.match(detailClose,lang.closed);
      assert.match(detail,lang.dish);
      assert.ok(navigation.includes(lang.mine) && navigation.includes(lang.restaurants) && navigation.includes(lang.passport),JSON.stringify(navigation));
      assert.doesNotMatch(me+globe+list+detail+pass,/�/);
      return {navigation,detailClose,passport:pass.trim()};
    });
  }
  await check('L04 语言切换保留检索和筛选',async()=>{
    await p.locator('.nav-item').nth(1).click();
    await p.locator('#directory-query').fill('POKHARA');
    await p.getByRole('button',{name:'South Asia',exact:true}).click();
    const before=await p.locator('#directory-query').inputValue();
    await p.locator('.nav-item').last().click();
    await p.locator('#v02-language').selectOption('ja-JP');
    await p.locator('.nav-item').nth(1).click();
    const after=await p.locator('#directory-query').inputValue();
    const selected=await p.locator('button.is-selected:visible').allTextContents();
    await shot(p,'language-state');
    assert.equal(after,before);
    assert.ok(selected.some(t=>/南アジア/.test(t)),JSON.stringify(selected));
    return {selected,after};
  });
  await check('L05 手机三语无页面横向溢出',async()=>{
    await p.setViewportSize({width:360,height:800});
    const observed=[];
    for(const l of cases){
      await p.locator('.nav-item').last().click();await p.locator('#v02-language').selectOption(l.value);
      for(const entry of [4,0,1]){
        await p.locator('.nav-item').nth(entry).click();
        const r=await p.evaluate(()=>({content:document.documentElement.scrollWidth,view:innerWidth}));
        observed.push({lang:l.value,entry,...r});await shot(p,l.value+'-360-'+entry);
      }
    }
    assert.ok(observed.every(r=>r.content<=r.view+1),JSON.stringify(observed));
    return observed;
  });
  await check('L06 英文搜索单条结果使用单数',async()=>{
    await p.locator('.nav-item').last().click();await p.locator('#v02-language').selectOption('en-US');
    await p.locator('html[lang="en-US"]').waitFor({state:'attached'});
    await p.reload();
    await p.locator('.globe-label.is-visible').first().waitFor();
    await p.locator('.nav-item').nth(1).click();await p.locator('#directory-query').fill('YurTuz');
    const count=await txt(p,'#restaurant-count');await shot(p,'english-singular');
    assert.match(count,/\b1 match\b.*\b1 brand\b/,count);
  });
  await check('L07 日语个人中心收藏标题使用名词',async()=>{
    await p.locator('.nav-item').last().click();await p.locator('#v02-language').selectOption('ja-JP');
    await p.locator('html[lang="ja-JP"]').waitFor({state:'attached'});
    const labels=await p.locator('h2:visible,h3:visible').allTextContents();
    await shot(p,'japanese-favorites-heading');
    assert.ok(labels.some(t=>t==='お気に入り'||t==='お気に入りのレストラン'),JSON.stringify(labels));
  });

}

async function passport(p,c) {
  await boot(p);
  const saved=p.getByText(/已保存在此设备/).first();
  const drawer=()=>p.locator('summary:visible').filter({hasText:/待领取印章/});
  const openPass=async()=>{
    await p.locator('.nav-passport').click();
    await p.locator('#passport-cover-toggle').click();
    await drawer().waitFor();
  };
  const closePass=()=>p.locator('#passport-cover-close').click();
  const unwrap=async()=>{
    if(await drawer().getAttribute('aria-expanded')!=='true'&&!(await drawer().evaluate(e=>e.parentElement.open)))await drawer().click();
  };
  const visitNames=[
    'YurTuz','ONE LOVE Jamaican Kitchen','yinega','Los Barbados','チャイカ','Little Ethiopia','POKHARA',
    'ニルワナム 神谷町店','海南鶏飯食堂 麻布十番本店','アジアンビストロDai','GOCCHI BATTA','Cristiano',
    'PEP spanish bar','民福・北京火考鴨店','タシデレ','煉瓦亭','お好み焼みっちゃん総本店','あきた美彩館','仙臺たんや利久','長崎飯店'
  ];
  const visits=[];
  const restaurant=async name=>{
    if(await p.locator('#detail-close:visible').count())await p.locator('#detail-close').click();
    if(!await p.locator('#directory-query').isVisible())await click(p,'餐厅');await p.locator('#directory-query').fill(name);
    await p.locator('.feed-card:visible').first().click();
    return await p.locator('#detail-close').waitFor();
  };
  const visit=async (name,index)=>{
    await restaurant(name);
    const title=await p.locator('#detail-content .detail-title').innerText();
    await p.getByText('自主打卡',{exact:true}).click();
    const date=new Date(Date.now()-index*86400000).toISOString().slice(0,10);
    await p.locator('input[type=date]:visible').fill(date);
    await p.locator('textarea:visible').fill('QA 模拟到访 '+String(index+1));
    await click(p,'保存打卡');await saved.waitFor();
    visits.push({name,title,date});
    save('visits',visits);
    await p.locator('#detail-close').click();
    return {title,date};
  };
  await check('P01 首次打开领取护照',async()=>{
    await openPass();assert.match(await drawer().innerText(),/待领取印章 · 1/);
    await shot(p,'first-passport');await closePass();await click(p,'我的');
    assert.match(await txt(p,'body'),/护照册 1/);
  });
  await check('P02 收藏与取消收藏',async()=>{
    await restaurant(visitNames[0]);await click(p,'收藏餐厅');await p.locator('#detail-close').click();
    await click(p,'我的');assert.match(await txt(p,'body'),/YurTuz/);await shot(p,'favorite');
    await restaurant(visitNames[0]);const favorite=p.locator('#v02-favorite-button');assert.doesNotMatch(await favorite.innerText(),/^收藏餐厅$/);await favorite.click();await p.locator('#detail-close').click();
    await click(p,'我的');assert.doesNotMatch(await txt(p,'body'),/YurTuz/);
  });
  if(await p.locator('#detail-close:visible').count())await p.locator('#detail-close').click();
  await check('P03 首次模拟打卡',()=>visit(visitNames[0],0));
  await check('P04 国家章及地方料理章授予',async()=>{
    await openPass();await unwrap();
    const body=await txt(p,'body');await shot(p,'first-earned-stamps');
    assert.match(body,/待领取印章 · 3/);
    assert.match(body,/中餐/);assert.match(body,/新疆维吾尔料理/);await closePass();
    return body;
  });
  await check('P05 同店第二次打卡',()=>visit(visitNames[0],1));
  await check('P06 同店重复打卡未重复授章',async()=>{
    await openPass();await unwrap();const body=await txt(p,'body');
    assert.match(body,/待领取印章 · 3/);await closePass();return body;
  });
  for(let i=1;i<visitNames.length;i++){
    await check('P-V'+String(i+1).padStart(2,'0')+' '+visitNames[i],()=>visit(visitNames[i],i+1));
    if(await p.locator('#detail-close:visible').count())await p.locator('#detail-close').click();
  }
  for(let i=21;i<30;i++) await check('P-V'+(i+1)+' 重复 YurTuz',()=>visit(visitNames[0],i));
  await check('P07 30 次到访和 20 家餐厅到访历史',async()=>{
    await click(p,'我的');const items=await p.getByRole('button',{name:'撤销测试打卡'}).count();
    const names=await p.locator('li:has([data-undo-visit]) strong').allTextContents();
    const unique=new Set(names);save('visit-history',names);
    await shot(p,'history-30');assert.equal(items,30);assert.equal(unique.size,20);
    return {history:items,distinct:unique.size};
  });
  await check('P08 刷新恢复到访与护照',async()=>{
    await p.reload();await p.locator('.globe-label.is-visible').first().waitFor();
    await click(p,'我的');assert.equal(await p.getByRole('button',{name:'撤销测试打卡'}).count(),30);
    assert.match(await txt(p,'body'),/护照册 1/);
  });
  await passportStamps(p,{openPass,closePass,unwrap,drawer});
}

async function passportStamps(p,{openPass,closePass,unwrap,drawer}) {
  const placement=p.locator('#stamp-placement-paper');
  const layer=p.locator('.v02-passport-stage .v02-stamp-layer');
  const begin=async title=>{
    await unwrap();
    const stamp=p.getByText(title,{exact:true}).first();
    const item=stamp.locator('xpath=ancestor::*[.//button[normalize-space()="盖章"]][1]');
    await item.getByRole('button',{name:'盖章',exact:true}).click();
    await placement.waitFor();
  };
  const place=async (x,y)=>{
    const b=await placement.boundingBox();
    await placement.click({position:{x:Math.round(b.width*x),y:Math.round(b.height*y)}});
    await p.locator('#stamp-place-confirm').click();await placement.waitFor({state:'hidden'});
  };
  const reset=async()=>{
    if(await p.locator('#stamp-preview-cancel:visible').count())await p.locator('#stamp-preview-cancel').click();
    if(await p.locator('#passport-cover-close:visible').count())await closePass();
  };
  const pageNumber=n=>p.locator('.v02-passport-stage .v02-page-number').getByText('第 '+n+' 页',{exact:true}).waitFor();
  await check('P09 护照沉浸模式和按钮翻页',async()=>{
    await openPass();
    const full=await p.locator('body').getAttribute('class');
    assert.match(full,/passport-immersive/);
    await p.locator('#page-next').click();await pageNumber(2);
    await p.locator('#page-prev').click();await pageNumber(1);
    return {full,browserFullscreen:await p.evaluate(()=>Boolean(document.fullscreenElement))};
  });
  await check('P11 取消盖章保留待领取状态',async()=>{
    const before=await drawer().innerText();
    await begin('旅程开始');
    const b=await placement.boundingBox();
    await placement.click({position:{x:Math.round(b.width*.4),y:Math.round(b.height*.4)}});
    await p.locator('#stamp-preview-cancel').click();
    assert.equal(await drawer().innerText(),before);
    assert.doesNotMatch(await layer.innerText(),/旅程开始/);
  });
  await check('P12 自由盖章与边缘位置',async()=>{
    await begin('旅程开始');await place(.025,.025);
    const words=await layer.innerText();assert.match(words,/旅程开始/);
    await shot(p,'stamp-edge');
    return await layer.evaluate(e=>[...e.children].map(x=>({text:x.textContent,style:x.getAttribute('style')})));
  });
  await check('P13 中餐及新疆章相同位置盖章',async()=>{
    await begin('中餐');await place(.55,.52);
    await begin('新疆维吾尔料理');await place(.55,.52);
    const words=await layer.innerText();await shot(p,'stamp-overlap');
    assert.match(words,/中餐/);assert.match(words,/新疆维吾尔料理/);
    return await layer.evaluate(e=>[...e.children].map(x=>({text:x.textContent,style:x.getAttribute('style')})));
  });
  await reset();
  async function undoOne(){
    const row=p.getByText(/^YurTuz Lounge/).filter({visible:true}).first();
    const button=row.locator('xpath=ancestor::li[1]').getByRole('button',{name:'撤销测试打卡'});
    const id=await button.getAttribute('data-undo-visit');
    p.once('dialog',dialog=>dialog.accept());
    await button.click();
    await p.locator('[data-undo-visit='+JSON.stringify(id)+']').waitFor({state:'detached'});
  }
  const undos=()=>p.getByRole('button',{name:'撤销测试打卡'}).count();
  await check('P14 撤销一次到访且保留已有有效来源的章',async()=>{
    await click(p,'我的');const count=await undos();await undoOne();assert.equal(await undos(),count-1);
    await openPass();assert.match(await layer.innerText(),/新疆维吾尔料理/);
    await shot(p,'stamp-retained');await closePass();
  });
  await reset();
  await check('P15 撤销最后一笔关联到访，移除新疆章并保留中餐章',async()=>{
    await click(p,'我的');
    for(let i=0;i<10;i++)await undoOne();
    assert.equal(await undos(),19);
    await openPass();const words=await layer.innerText();
    await shot(p,'stamp-revoked');assert.doesNotMatch(words,/新疆维吾尔料理/);assert.match(words,/中餐/);
    await closePass();
    return words;
  });
  await reset();
  await check('P16 寻找歇业纪念餐厅入口',async()=>{
    await click(p,'餐厅'); const inputs=p.locator('#directory-query');
    const results=[];
    for(const q of ['歇业','永久歇业','纪念','閉店','permanently closed']){
      await inputs.fill(q);results.push({q,summary:await p.getByText(/当前筛选/).first().innerText()});
    }
    assert.ok(results.every(r=>/当前筛选 0 家/.test(r.summary)),JSON.stringify(results));
    return results;
  });

}

async function persistentPassport(){
  const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'fp-qa-'));
  const launch=async()=>{
    const c=await chromium.launchPersistentContext(tmp,{executablePath:process.env.FP_CHROMIUM || undefined,viewport:{width:1366,height:900},recordVideo:{dir:path.join(dir,'video'),size:{width:960,height:640}}});
    await c.route('**/*', route => ['GET','HEAD','OPTIONS'].includes(route.request().method()) ? route.continue() : route.abort());
    return c;
  };
  try{
    const c=await launch();let count;
    try{
      const p=c.pages()[0];watch(p);await passport(p,c);
      if(await p.locator('#passport-cover-close:visible').count())await p.locator('#passport-cover-close').click();
      await click(p,'我的');count=await p.getByRole('button',{name:'撤销测试打卡'}).count();
    }finally{await c.close();}
    const reopened=await launch();
    try{
      const page=reopened.pages()[0];watch(page,'browser-relaunch');
      await check('P18 关闭浏览器并用相同隔离用户目录重开',async()=>{
        await boot(page);await click(page,'我的');
        const actual=await page.getByRole('button',{name:'撤销测试打卡'}).count();
        assert.ok(count>0);assert.equal(actual,count);
        assert.match(await txt(page,'body'),/护照册 1/);
        await shot(page,'persistent-reopen');return {before:count,after:actual};
      });
    }finally{await reopened.close();}
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}

async function memorial(p) {
  await boot(p);
  const item=n=>p.locator('.globe-label.is-visible').filter({hasText:new RegExp('^'+n+' ·')}).first();
  async function go(n){
    await pointerClick(p,item(n));
    await p.waitForTimeout(450);
  }
  await check('P17a 歇业样本从常规目录中排除',async()=>{
    await click(p,'餐厅');await p.locator('#directory-query').fill('Smachnogo Tokyo');
    const summary=await txt(p,'#restaurant-count');assert.match(summary,/当前筛选 0 家/);
    return summary;
  });
  await check('P17b 歇业纪念餐厅详情无打卡或授章入口',async()=>{
    await click(p,'探索');
    await go('欧洲');await go('东欧');
    if(!await item('乌克兰').isVisible() && await p.locator('#panel-close:visible').count())await p.locator('#panel-close').click();
    await go('乌克兰');
    const memorial=p.getByRole('button',{name:/Smachnogo Tokyo/i}).first();
    await memorial.click();
    const details=await txt(p,'#detail-overlay');
    assert.match(details,/Smachnogo Tokyo/i);assert.match(details,/歇业|纪念/);
    await shot(p,'closed-memorial');
    assert.doesNotMatch(details,/自主打卡|保存打卡/);
    return details;
  });
}
async function cache(p) {
  await boot(p);
  await p.route('**/data/manifest.json', route=>route.abort('internetdisconnected'));
  await check('N01 主目录请求失败时恢复会话缓存',async()=>{
    await p.reload();
    await p.locator('.globe-label.is-visible').first().waitFor();
    const body=await txt(p,'body');
    await shot(p,'cached-data');
    assert.match(body,/缓存|上次/);
    await click(p,'餐厅');
    await p.locator('#directory-query').fill('POKHARA');assert.match(await txt(p,'.feed-card:visible'),/POKHARA/);
    return body;
  });
}


async function touch(p,c,b) {
  await boot(p);
  await check('P10 护照纸面左右拖动翻页',async()=>{
    await p.locator('.nav-passport').click();await p.locator('#passport-cover-toggle').click();
    const number=n=>p.locator('.v02-page-number').getByText('第 '+n+' 页',{exact:true}).waitFor();
    await number(1);
    await shot(p,'desktop-swipe-before');
    await drag(p,'.v02-single-page',.8,.4,.2,.4);
    await shot(p,'desktop-swipe-after');await number(2);
    await shot(p,'pointer-page-2');
    await drag(p,'.v02-single-page',.2,.4,.8,.4);await number(1);
  });
  const mobile=await context(b,{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  try{
    const page=await mobile.newPage();watch(page,'passport-touch');await boot(page);
    await check('P19 手机触屏护照左右翻页',async()=>{
      await page.locator('.nav-passport').tap();await page.locator('#passport-cover-toggle').tap();
      const paper=page.locator('.v02-single-page');
      const dev=await mobile.newCDPSession(page);
      const pageNumber=n=>page.locator('.v02-page-number').getByText('第 '+n+' 页',{exact:true}).waitFor();
      async function swipe(from,to){
        await page.waitForTimeout(550);
        const box=await paper.boundingBox();
        const point=t=>[{x:box.x+t*box.width,y:box.y+box.height*.42,id:1}];
        await dev.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:point(from)});
        for(let i=1;i<=9;i++)await dev.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:point(from+(to-from)*i/9)});
        await dev.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      }
      await pageNumber(1);await swipe(.83,.17);await pageNumber(2);await shot(page,'touch-page-2');
      await swipe(.17,.83);await pageNumber(1);
    });
  }finally{await mobile.close();}
}

async function geography(p) {
  await boot(p);
  const lab=p.locator('.globe-label.is-visible');
  const item=n=>lab.filter({hasText:new RegExp('^'+n+' ·')}).first();
  async function go(n){await pointerClick(p,item(n));await p.waitForTimeout(400);}
  async function menuDiagnostics(){
    await p.locator('#global-menu-button').click();
    const debug=p.locator('#acceptance-debug summary');
    await debug.click();
    const data=await txt(p,'#acceptance-debug pre');
    await p.locator('#global-menu-close').click();
    return data;
  }
  await check('G09b 东亚国家层级隐藏无覆盖的朝鲜标签',async()=>{
    await go('亚洲');await go('东亚');
    const labels=await lab.allTextContents();
    const kinds=await lab.evaluateAll(elements=>elements.map(el=>el.dataset.kind));
    await shot(p,'east-asia-country-labels');
    assert.ok(labels.some(t=>t.startsWith('韩国 ·')),JSON.stringify(labels));
    assert.ok(kinds.includes('country'),JSON.stringify(kinds));
    assert.ok(!labels.some(t=>/朝鲜|北朝鲜/.test(t)),JSON.stringify(labels));
    return labels;
  });
  await p.reload();
  await lab.first().waitFor();
  await check('G04b 北海道定位复核（关闭浮窗并向北拖动）',async()=>{
    await go('亚洲');await go('东亚');await go('日本');
    const samples=[await lab.allTextContents()];
    await shot(p,'japan-initial');
    const diag=await menuDiagnostics();
    if(await p.locator('#panel-close:visible').count())await p.locator('#panel-close').click();
    for(let i=0;i<6&&!await item('北海道').isVisible();i++){
      await drag(p,'#earth',.52,.26,.45,.51,10);
      await p.waitForTimeout(130); samples.push(await lab.allTextContents());
    }
    save('hokkaido',{diag,samples});
    if(!await item('北海道').isVisible()){await shot(p,'hokkaido-final');assert.fail(JSON.stringify({diag,samples}));}
    await go('北海道');assert.match(await txt(p,'#breadcrumbs'),/北海道/);await shot(p,'hokkaido-found');
    return {diag,samples};
  });
}

async function srilanka(p) {
  await boot(p);
  const lab=p.locator('.globe-label.is-visible');
  const item=n=>lab.filter({hasText:new RegExp('^'+n+' ·')}).first();
  const panel=p.locator('#panel-close:visible');
  const samples=[];
  await check('G08b 斯里兰卡旋转到北美后隐藏标签',async()=>{
    for(const n of ['亚洲','南亚']){await pointerClick(p,item(n));await p.waitForTimeout(420);}
    await shot(p,'south-asia');
    if(await panel.count())await panel.click();
    for(const [x1,y1,x2,y2] of [[.57,.46,.60,.32],[.60,.48,.55,.34],[.55,.42,.55,.31],[.55,.44,.48,.50],[.52,.46,.57,.50]]) {
      samples.push(await lab.allTextContents());
      if(await item('斯里兰卡').isVisible())break;
      await drag(p,'#earth',x1,y1,x2,y2,12);
      await p.waitForTimeout(350);
    }
    save('sri-lanka-labels',samples);
    if(!await item('斯里兰卡').isVisible()) {await shot(p,'sri-lanka-unavailable');assert.fail(JSON.stringify(samples));}
    await pointerClick(p,item('斯里兰卡'));await p.waitForTimeout(420);
    assert.match(await txt(p,'#breadcrumbs'),/斯里兰卡/);
    await shot(p,'sri-lanka-selected');
    await panel.click();
    const box=await p.locator('#earth').boundingBox();
    await p.mouse.move(box.x+box.width*.52,box.y+box.height*.32);
    for(let i=0;i<5;i++){await p.mouse.wheel(0,140);await p.waitForTimeout(110);}
    const rotation=[];
    for(let i=0;i<14;i++){
      await drag(p,'#earth',.25,.43,.66,.43,9);await p.waitForTimeout(220);
      const labels=await lab.allTextContents();rotation.push(labels);save('sri-lanka-rotation',rotation);
      if(labels.some(t=>/加拿大|美国|墨西哥|北美/.test(t))){
        await shot(p,'sri-lanka-to-north-america');
        assert.ok(!labels.some(t=>t.startsWith('斯里兰卡')),JSON.stringify(labels));
        return labels;
      }
    }
    assert.fail('未用可见标签确认转至北美 '+JSON.stringify(rotation));
  });
}
async function release(p) {
  const crypto=require('node:crypto');
  const assets=[];
  const pending=[];
  p.on('response', response=>{
    if(!response.url().startsWith(url)||!/(?:manifest\.json|global\/|cities\/|queries\.mjs|explore\.mjs|release-mode\.mjs)/.test(response.url()))return;
    pending.push(response.body().then(bytes=>assets.push({url:response.url(),status:response.status(),bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')})));
  });
  await check('V01 发布标记和实载数据版本',async()=>{
    await boot(p);
    await p.locator('#global-menu-button').click();
    await p.locator('#acceptance-debug summary').click();
    const diagnostics=await txt(p,'#acceptance-debug pre');
    await Promise.all(pending);
    save('version',{diagnostics,assets});
    await shot(p,'deployed-version');
    assert.match(diagnostics,/food-passport-acceptance-issue4-r9/);
    assert.match(diagnostics,/tokyo-2026-12-06-v02-review/);
    assert.ok(assets.some(a=>a.sha256==='c292b1db896020e31e46daee53f90b1833f92ea04fa1b4edfc969af44c3bc843'));
    return diagnostics;
  });
}
main().catch(e=>{skip('运行中断，其余用例见覆盖表',e.message);process.exitCode=1;}).finally(()=>save('console',events));
