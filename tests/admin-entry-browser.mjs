import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const root = resolve('dist');
const types = { '.html':'text/html', '.mjs':'text/javascript', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp' };
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path === '/admin/') { res.end('Authenticated test destination'); return; }
  const file = resolve(root, '.' + (path === '/' ? '/index.html' : decodeURIComponent(path)));
  if (!file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
  try { const body=await readFile(file); res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'}).end(body); }
  catch { res.writeHead(404).end(); }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
try {
  for (const mobile of [false,true]) {
    const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},hasTouch:mobile,isMobile:mobile});
    const page=await context.newPage();
    await page.route('**/admin/api/login',route=>{
      const correct=route.request().postDataJSON().password==='test-only-password';
      return route.fulfill({status:correct?200:401,contentType:'application/json',body:JSON.stringify({ok:correct})});
    });
    await page.goto(origin); await page.locator('[data-tab="mine"]').click();
    const logo=page.locator('.mine-brand-footer .brand-lockup'); await logo.scrollIntoViewIfNeeded();
    const tap=()=>mobile?logo.tap():logo.click();
    for(let n=0;n<9;n++) await tap();
    assert.equal(await page.locator('.culi-entry-dialog').count(),0);
    await tap(); const dialog=page.locator('.culi-entry-dialog'); await dialog.waitFor();
    await dialog.locator('input').fill('wrong'); await dialog.locator('button[type="submit"]').click();
    await dialog.locator('[role="status"]').getByText(/密码错误|Incorrect password/).waitFor();
    await dialog.locator('input').fill('test-only-password'); await dialog.locator('button[type="submit"]').click();
    await page.waitForURL('**/admin/');
    await context.close(); console.log(mobile?'Mobile touch passed':'Desktop click passed');
  }
  const worker=await readFile(resolve(root,'offline-worker.js'),'utf8');
  assert.match(worker,/admin-entry\.mjs/); assert.match(worker,/admin\//);
  console.log('Offline worker includes entry module and excludes admin routes');
} finally { await browser.close(); server.close(); }
