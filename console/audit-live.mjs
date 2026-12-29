import {createRequire} from 'node:module';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url);
const {Client}=require(process.env.PG_MODULE||'pg');
const dir=new URL('./.local/live/',import.meta.url);await mkdir(dir,{recursive:true});
const read=async(url)=>JSON.parse(await readFile(url,'utf8'));
const source=await read(new URL('../data/cities/tokyo/restaurants.json',import.meta.url));
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const hash=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
async function connect(url,expected,fn){
  if(!url||!decodeURIComponent(new URL(url).username).includes(expected))throw new Error('project_identity_mismatch');
  const parsed=new URL(url);
  for(const key of ['sslmode','sslcert','sslkey','sslrootcert']) parsed.searchParams.delete(key);
  const ca=await readFile(new URL('./supabase-root.crt',import.meta.url),'utf8');
  const c=new Client({connectionString:parsed.toString(),ssl:{rejectUnauthorized:true,ca},connectionTimeoutMillis:15000});
  await c.connect();
  try{await c.query('BEGIN READ ONLY');await c.query("SET LOCAL statement_timeout = '20s'");
    const result=await fn(c);await c.query('ROLLBACK');return result;
  }finally{await c.end();}
}
async function structure(c){
  return (await c.query(`select table_schema,table_name,column_name,data_type from information_schema.columns
    where table_schema in ('fp_account','fp_internal') or (table_schema='public' and table_name like 'fp\\_%')
    order by table_schema,table_name,ordinal_position`)).rows;
}
async function functions(c){
  return (await c.query(`select n.nspname as schema,p.proname as name,p.provolatile as volatility,
    p.prosecdef as security_definer,pg_get_function_identity_arguments(p.oid) as arguments
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='public' and p.proname like 'fp\\_%') or n.nspname in ('fp_account','fp_internal')
    order by n.nspname,p.proname`)).rows;
}
const account=await connect(process.env.ACCOUNT_DB_URL,'ntlovpzuiurbhfnxgbql',async c=>{
  const schema=await structure(c);
  const invites=(await c.query(`with latest as (
    select distinct on(email) email,action,result,created_at from fp_account.invite_audit
    where email is not null and ((action='revoke' and result='revoked') or (action in ('invite','restore') and result in ('added','restored')))
    order by email,created_at desc,id desc
  ), emails as (select email from fp_account.invited_emails union select email from latest where action='revoke')
  select e.email, i.created_at as "invitedAt", u.created_at as "registeredAt", p.uid::text as uid,p.nickname,
    case when i.email is null then 'revoked' when u.id is not null then 'registered' else 'pending' end as status,
    (select o.status from fp_account.invite_outbox o where o.email=e.email order by o.created_at desc limit 1) as "emailStatus"
  from emails e left join fp_account.invited_emails i on i.email=e.email
  left join auth.users u on lower(btrim(u.email))=e.email left join fp_account.profiles p on p.user_id=u.id
  order by i.created_at desc nulls last,e.email`)).rows;
  const users=(await c.query(`select p.uid::text as uid,p.nickname,u.created_at as "registeredAt"
    from auth.users u left join fp_account.profiles p on p.user_id=u.id order by u.created_at desc`)).rows;
  const audit=(await c.query(`select id::text,action,result,created_at as at from fp_account.invite_audit order by id desc limit 100`)).rows;
  return {schema,functions:await functions(c),invites,users,audit};
});
const dev=await connect(process.env.DEV_DB_URL,'cvamoknezejnuqloxpat',async c=>{
  const schema=await structure(c);
  const rows=(await c.query('select id,city_id,visibility,catalog from public.fp_restaurants order by id')).rows;
  const heads=(await c.query('select city_id,version,updated_at from public.fp_catalog_heads order by city_id')).rows;
  const imports=(await c.query('select city_id,data_version,source_sha256,public_sha256,imported_at from fp_internal.catalog_imports order by imported_at desc')).rows;
  return {schema,functions:await functions(c),rows,heads,imports};
});
const official=new Map(source.restaurants.map(r=>[r.id,r]));
const devMap=new Map(dev.rows.map(r=>[r.id,r]));
const differences=[];
for(const [id,row] of official){
  const other=devMap.get(id);
  if(!other){differences.push({id,kind:'missing_in_dev'});continue;}
  if(!other.catalog){differences.push({id,kind:'no_dev_catalog',visibility:other.visibility});continue;}
  if(hash(row)!==hash(other.catalog)){
    const keys=[...new Set([...Object.keys(row),...Object.keys(other.catalog)])].filter(k=>hash(row[k]??null)!==hash(other.catalog[k]??null));
    differences.push({id,kind:'field_difference',fields:keys});
  }
}
for(const row of dev.rows)if(!official.has(row.id))differences.push({id:row.id,kind:'dev_only',visibility:row.visibility});
const report={checkedAt:new Date().toISOString(),officialVersion:source.dataVersion,officialCount:official.size,
  devCount:dev.rows.length,devVisibility:Object.fromEntries(['published','memorial','held'].map(v=>[v,dev.rows.filter(r=>r.visibility===v).length])),
  accountCounts:{invites:account.invites.length,registered:account.users.length,
    ...Object.fromEntries(['registered','pending','revoked'].map(s=>[s,account.invites.filter(i=>i.status===s).length]))},
  heads:dev.heads,imports:dev.imports,differences,schemas:{account:account.schema,dev:dev.schema},
  functions:{account:account.functions,dev:dev.functions},
  policy:'Read-only transactions. RC6.26 source remains authoritative. No imports or writes performed.'};
await writeFile(new URL('../docs/ADMIN-V12-DATABASE-AUDIT.json',import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify({accountCounts:report.accountCounts,officialCount:report.officialCount,devCount:report.devCount,
  differences:differences.length,heads:dev.heads}));
