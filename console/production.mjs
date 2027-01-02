import {createConsole} from './server.mjs';
import {createAdminStore} from './admin-store.mjs';
import {readRemoteBusiness} from './business-reader.mjs';
import {readOperations} from './operations.mjs';
import {consoleInviteAction} from '../server/invites.mjs';
import {adminReview} from '../server/alpha-review.mjs';
import {createPostcardAdminService} from '../server/postcards/admin.mjs';
import {createTestStationConsoleStore, isTestStationMode} from '../server/test-station.mjs';
import geography from '../data/global/geography.json' with {type:'json'};
import cuisines from '../data/global/cuisines.json' with {type:'json'};
import catalog from '../data/cities/tokyo/restaurants.json' with {type:'json'};

const headers={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow, noarchive',
  'Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
const deny=(status,error)=>Response.json({error},{status,headers});

function hostList(value){return String(value||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);}
function testStationAdminAllowed(env,url){
  if(!isTestStationMode(env))return false;
  const hostname=url.hostname.toLowerCase();
  if(['culipassia.com','www.culipassia.com','foodpassport.net','www.foodpassport.net','food-passport-dyk.pages.dev'].includes(hostname)||
    hostname==='food-passport-demo-preview.pages.dev'||hostname.endsWith('.food-passport-demo-preview.pages.dev'))return false;
  return hostList(env.TEST_STATION_ALLOWED_HOSTS).includes(url.host.toLowerCase());
}
function unavailable(reason){return {state:'unavailable',value:null,reason};}
function testStationOperations(env){
  return {
    checkedAt:new Date().toISOString(),cacheSeconds:300,timezone:'Asia/Tokyo',
    account:unavailable('test_station_isolation'),cloudflare:unavailable('test_station_isolation'),
    repositories:[],mail:unavailable('test_station_isolation'),mailUsage:unavailable('test_station_isolation'),
    catalog:{total:0,searchable:0,complete:0,brands:[],states:[],countries:[],regions:[],cuisines:[],dietary:[],methods:[],missing:[],duplicates:[]},
    version:null,traffic:unavailable('test_station_isolation'),webAnalytics:unavailable('test_station_isolation'),
    functions:unavailable('test_station_isolation'),activity:unavailable('test_station_isolation'),
    search:unavailable('test_station_isolation'),storage:unavailable('test_station_isolation'),billing:unavailable('test_station_isolation')
  };
}

export async function productionAdmin(request,env,ctx){
  const url=new URL(request.url);
  const productionHost=url.hostname.toLowerCase()==='culipassia.com';
  const testStation=testStationAdminAllowed(env,url);
  if(url.protocol!=='https:'||(!productionHost&&!testStation)||env.ADMIN_ENABLED!=='true'||
    typeof env.ADMIN_PASSWORD!=='string'||env.ADMIN_PASSWORD.length<8||env.ADMIN_PASSWORD.length>256||
    typeof env.ADMIN_SECRET!=='string'||env.ADMIN_SECRET.length<32||env.ADMIN_SECRET===env.ADMIN_PASSWORD)
    return deny(503,'admin_not_configured');
  const store=testStation?createTestStationConsoleStore(env):await createAdminStore(env);
  if(!store)return deny(503,'store_not_configured');
  if(url.pathname==='/admin')return new Response(null,{status:308,headers:{...headers,Location:'/admin/'}});
  if(url.pathname.startsWith('/admin/api/')){
    url.pathname=url.pathname.slice('/admin'.length);
    const inner=new Request(url,request);
    const businessAction=!testStation&&env.ADMIN_INVITE_WRITES_ENABLED==='true'
      ? (action,input,who)=>consoleInviteAction(env,action,input,who,fetch,ctx) : undefined;
    const postcardAdmin=createPostcardAdminService({env,fetchImpl:fetch});
    const operations=testStation?async()=>testStationOperations(env):
      ()=>readOperations(env,catalog.restaurants,()=>env.ASSETS.fetch(new Request('https://culipassia.com/version.json')),
        ['today','yesterday','week','month','all'].includes(url.searchParams.get('range'))?url.searchParams.get('range'):'month');
    const result=await createConsole({store,refs:{geography,cuisines,records:catalog.restaurants},
      identity:async()=> 'administrator',businessAction,legacyReview:adminReview,isolatedInvites:false,postcardAdmin,
      operations})(inner,env);
    if(url.pathname==='/api/bootstrap' && result.ok){
      try{
        const data=await result.json();
        if(testStation){
          data.mode='test-station';data.version=catalog.dataVersion;data.dev={heads:[]};
          data.capabilities={inviteWrites:false,mail:false,revoke:false,postcards:true};
          data.users=[];data.invites=Array.isArray(data.invites)?data.invites:[];data.audit=data.audit||[];
          return Response.json(data,{headers});
        }
        const business=await readRemoteBusiness({...env,BUSINESS_READ_ENABLED:'true',
          ACCOUNT_SUPABASE_URL:env.SUPABASE_URL,ACCOUNT_READ_KEY:env.SUPABASE_SERVICE_ROLE_KEY,
          DEV_SUPABASE_URL:'https://cvamoknezejnuqloxpat.supabase.co',DEV_READ_KEY:env.ADMIN_DEV_PUBLIC_KEY});
        data.mode='production';data.version=catalog.dataVersion;data.dev={heads:business.dev.heads};
        data.capabilities={inviteWrites:env.ADMIN_INVITE_WRITES_ENABLED==='true',mail:env.ADMIN_MAIL_ENABLED==='true',revoke:env.INVITE_REVOKE_ENABLED==='true'};
        data.users=business.users;data.invites=business.invites.map(i=>({...i,
          registration:i.status==='revoked'?'revoked':i.registered?'registered':'pending',
          status:i.status==='revoked'?'revoked':'active',mail:i.emailStatus}));
        data.audit=[...data.audit,...business.audit.slice(0,100).map(a=>({at:a.at,action:'account.'+a.action,actor:'账户系统',target:a.result}))]
          .sort((a,b)=>new Date(b.at)-new Date(a.at));
        return Response.json(data,{headers});
      }catch{return deny(502,'business_read_failed');}
    }
    return result;
  }
  const name=url.pathname.slice('/admin/'.length)||'index.html';
  if(!['GET','HEAD'].includes(request.method)||!['index.html','ui.mjs','ui.css','logo.svg','operations-ui.mjs','postcards-ui.mjs','i18n.mjs'].includes(name))return deny(404,'not_found');
  url.pathname=name==='index.html'?'/admin/':'/admin/'+name;
  const clean=new Headers(request.headers);clean.delete('Cookie');clean.delete('Authorization');
  const asset=await env.ASSETS.fetch(new Request(url,{method:request.method,headers:clean}));
  const h=new Headers(asset.headers);for(const [k,v] of Object.entries(headers))h.set(k,v);
  return new Response(asset.body,{status:asset.status,headers:h});
}
