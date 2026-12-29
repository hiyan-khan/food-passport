import http from 'node:http';
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {createConsole,emptyState} from './server.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const geography=JSON.parse(await readFile(path.join(root,'../data/global/geography.json')));
const cuisines=JSON.parse(await readFile(path.join(root,'../data/global/cuisines.json')));
const live=process.env.CONSOLE_LIVE_READ==='true';
const records=live ? JSON.parse(await readFile(path.join(root,'../data/cities/tokyo/restaurants.json'))).restaurants : [{id:'fixture-branch-001',name:'测试餐厅 一号店',address:'测试市示例路 1 号',country_id:'jp',
  cuisine_region_ids:[],operating_status:'unknown',description_localized:{'zh-CN':'隔离测试门店','ja-JP':'隔離テスト店舗','en-US':'Isolated test venue'}}];
const run=process.env.CONSOLE_TEST_RUN;
if(run && !/^[a-zA-Z0-9-]+$/.test(run)) throw new Error('Invalid test run');
const dir=path.join(root,'.local',live?'live-drafts':run||'default'); await mkdir(dir,{recursive:true});
const file=path.join(dir,'state.json'); let current;
try { current=JSON.parse(await readFile(file,'utf8')); } catch(e) { if(e.code!=='ENOENT') throw e;
  current={version:0,state:emptyState()}; }
const store={async read(){return structuredClone(current);},async write(version,state){
  if(version!==current.version) return false;
  const next={version:version+1,state};
  // Serialize HTTP requests below, so rename is atomic for this single process.
  await writeFile(file+'.tmp',JSON.stringify(next,null,2)); await rename(file+'.tmp',file); current=next; return true;
}};
const handler=createConsole({store,refs:{geography,cuisines,records},passwordRequired:false,identity:async()=> 'local-test-admin',
  sendMail:async(row,mail)=>{ await writeFile(path.join(dir,'mail-'+row.id+'.json'),JSON.stringify({to:row.email,...mail},null,2)); return 'accepted'; }});
const businessReader=live ? (await import('./live-read.mjs')).readBusiness : null;
const env={ADMIN_SECRET:randomBytes(32).toString('hex')};
const port=Number(process.env.CONSOLE_PORT||4178);
const types={'index.html':'text/html; charset=utf-8','ui.mjs':'text/javascript; charset=utf-8','ui.css':'text/css; charset=utf-8','logo.svg':'image/svg+xml'};
let queue=Promise.resolve();
const server=http.createServer((req,res)=>{
  const processRequest=async()=>{
    const host=req.headers.host;
    if(![`localhost:${port}`,`127.0.0.1:${port}`].includes(host)){res.writeHead(403).end();return;}
    const url=new URL(req.url,'http://'+host);
    if(url.pathname.startsWith('/api/')) {
      if(live && req.method!=='GET' && !['/api/drafts','/api/logout'].includes(url.pathname) && !url.pathname.startsWith('/api/drafts/')) {
        res.writeHead(403,{'Cache-Control':'no-store','Content-Type':'application/json'}).end(JSON.stringify({error:'live_writes_disabled'}));return;
      }
      let chunks=[],size=0;
      for await(const chunk of req){size+=chunk.length;if(size>65536){res.writeHead(413).end();return;}chunks.push(chunk);}
      const request=new Request(url,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})});
      let result=await handler(request,env);
      if(live && url.pathname==='/api/bootstrap' && result.ok) {
        try{
          const data=await result.json(), business=await businessReader();
          data.mode='live-readonly';data.invites=business.invites.map(i=>({...i,status:i.status==='revoked'?'revoked':'active',registration:i.status,mail:i.emailStatus}));
          data.users=business.users;data.dev=business.dev;data.audit=[...data.audit,...business.audit.map(a=>({...a,action:'account.'+a.action,target:a.result,actor:'账户系统'}))];
          data.version=JSON.parse(await readFile(path.join(root,'../data/cities/tokyo/restaurants.json'))).dataVersion;
          result=Response.json(data,{headers:{'Cache-Control':'no-store'}});
        }catch{result=Response.json({error:'live_read_failed'},{status:502,headers:{'Cache-Control':'no-store'}});}
      }
      res.writeHead(result.status,Object.fromEntries(result.headers));
      res.end(Buffer.from(await result.arrayBuffer())); return;
    }
    const name=url.pathname==='/'?'index.html':url.pathname.slice(1);
    if(!['GET','HEAD'].includes(req.method)||!Object.hasOwn(types,name)){res.writeHead(404).end();return;}
    const bytes=await readFile(path.join(root,'public',name));
    res.writeHead(200,{'Content-Type':types[name],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
      'X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});
    res.end(req.method==='HEAD'?undefined:bytes);
  };
  queue=queue.then(processRequest).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end();});
});
server.listen(port,'127.0.0.1',()=>console.log(`Culipassia isolated console http://localhost:${port}`));
