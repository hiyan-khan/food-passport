import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const out=new URL('./evidence-v12/',import.meta.url);
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--no-proxy-server']});
try{
 const page=await browser.newPage({viewport:{width:1440,height:950}});
 await page.goto('http://127.0.0.1:4194/');
 await page.getByText('系统连接与目录版本').waitFor({timeout:60000});
 const shot=async(name,mask=[])=>page.screenshot({path:fileURLToPath(new URL(name,out)),mask,maskColor:'#d5e0e4'});
 await shot('01-overview.png');
 await page.getByRole('button',{name:/内测用户/}).click();
 await page.getByText('现有邀请名单').waitFor();
 await shot('02-invites-redacted.png',[page.locator('td:nth-child(1),td:nth-child(2)')]);
 await page.getByRole('button',{name:/餐厅资料/}).click();
 await page.getByText(/正式目录 · tokyo/).waitFor();
 await shot('03-catalog.png');
 console.log('V1.2 local read-only screenshots captured.');
}finally{await browser.close();}
