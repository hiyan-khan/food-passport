import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=path.join(path.dirname(fileURLToPath(import.meta.url)),'evidence-v11');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--no-proxy-server']});
try{
  const p=await browser.newPage({viewport:{width:1440,height:950}});
  await p.goto(process.env.CONSOLE_URL||'http://127.0.0.1:4191');
  await p.getByText('系统连接与目录版本').waitFor({timeout:30000});
  await p.screenshot({path:path.join(out,'01-live-overview.png')});
  await p.getByRole('button',{name:/内测用户/}).click();
  await p.getByText('现有邀请名单').waitFor();
  await p.screenshot({path:path.join(out,'02-live-invites-redacted.png'),maskColor:'#d5e0e4',mask:[p.locator('td:nth-child(1),td:nth-child(2)')]});
  await p.getByRole('button',{name:/餐厅资料/}).click();
  await p.getByText('正式目录 · RC6.26').waitFor();
  await p.screenshot({path:path.join(out,'03-live-catalog.png')});
  console.log('Live read-only screenshots captured.');
}finally{await browser.close();}
