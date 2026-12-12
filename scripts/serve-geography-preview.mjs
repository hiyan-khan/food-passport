import {createServer} from 'node:http';
import {readFile,stat,realpath} from 'node:fs/promises';
import path from 'node:path';
const root=await realpath(path.resolve(process.argv[2])),port=Number(process.argv[3]||18986);
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.geojson':'application/geo+json','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.tsv':'text/tab-separated-values; charset=utf-8','.md':'text/plain; charset=utf-8','.txt':'text/plain; charset=utf-8'};
createServer(async(req,res)=>{try{
 if(!['GET','HEAD'].includes(req.method))return res.writeHead(405).end();
 const url=new URL(req.url,'http://localhost');let relative=decodeURIComponent(url.pathname);
 if(relative.split('/').some(p=>p.startsWith('.')||p.startsWith('_')))throw Error('private');
 let file=path.resolve(root,'.'+relative);if((await stat(file)).isDirectory())file=path.join(file,'index.html');
 file=await realpath(file);if(!file.startsWith(root+path.sep)||!mime[path.extname(file)])throw Error('outside public assets');
 const body=await readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Content-Length':body.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'});res.end(req.method==='HEAD'?undefined:body);
 }catch{res.writeHead(404).end('Not found');}}).listen(port,'127.0.0.1',()=>console.log(`Preview listening http://127.0.0.1:${port}`));
