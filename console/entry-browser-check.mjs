import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const password=randomUUID(),source=await readFile(new URL('../app/admin-entry.mjs',import.meta.url));
let attempts=0;
const server=http.createServer(async(req,res)=>{
 if(req.url==='/entry.mjs'){res.writeHead(200,{'Content-Type':'text/javascript'}).end(source);return;}
 if(req.url==='/admin/api/login'){
  let body='';for await(const chunk of req)body+=chunk;
  attempts++;res.writeHead(JSON.parse(body).password===password?200:401,{'Content-Type':'application/json'}).end('{}');return;
 }
 if(req.url==='/admin/'){res.writeHead(200).end('Admin');return;}
 res.writeHead(200,{'Content-Type':'text/html'}).end('<html lang="en-US"><body><div class="mine-brand-footer"><button class="brand-lockup">Logo</button></div><script type="module">import {mountAdminEntry} from "/entry.mjs";mountAdminEntry();window.ready=true;</script></body></html>');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--no-proxy-server']});
try{
 for(const mobile of [false,true]){
  const context=await browser.newContext({hasTouch:mobile,isMobile:mobile,viewport:mobile?{width:390,height:844}:{width:1280,height:900}});
  const page=await context.newPage();await page.goto(base);await page.waitForFunction(()=>window.ready);
  const logo=page.locator('.brand-lockup'),press=()=>mobile?logo.tap():logo.click();
  for(let i=0;i<9;i++)await press();
  assert.equal(await page.locator('dialog[open]').count(),0);
  await press();await page.locator('dialog[open]').waitFor();
  await page.getByRole('button',{name:'Cancel'}).click();
  await page.locator('dialog').waitFor({state:'detached'});
  for(let i=0;i<10;i++)await press();
  await page.locator('input[type=password]').fill('wrong');
  await page.getByRole('button',{name:'Verify'}).click();
  await page.getByText('Verification failed').waitFor();
  await page.locator('input[type=password]').fill(password);
  await page.locator('input[type=password]').press('Enter');
  await page.waitForURL('**/admin/');
  await context.close();
 }
 assert.equal(attempts,4);console.log('Desktop and touch entry, cancel, invalid password and Enter navigation passed.');
}finally{await browser.close();server.close();}
