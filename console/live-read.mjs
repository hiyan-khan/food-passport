import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {Client}=require(process.env.PG_MODULE||'pg');
const ca=await readFile(new URL('./supabase-root.crt',import.meta.url),'utf8');
export async function readOnly(url,ref,fn){
  if(!url || !decodeURIComponent(new URL(url).username).includes(ref))throw new Error('project_identity_mismatch');
  const parsed=new URL(url);for(const k of ['sslmode','sslcert','sslkey','sslrootcert'])parsed.searchParams.delete(k);
  const c=new Client({connectionString:parsed.toString(),ssl:{rejectUnauthorized:true,ca},connectionTimeoutMillis:15000});
  await c.connect();
  try{await c.query('BEGIN READ ONLY');await c.query("SET LOCAL statement_timeout = '15s'");
    const value=await fn(c);await c.query('ROLLBACK');return value;
  }finally{await c.end();}
}
export async function readBusiness(){
  const account=await readOnly(process.env.ACCOUNT_DB_URL,'ntlovpzuiurbhfnxgbql',async c=>{
    const enrichment=(await c.query(`with latest as (
      select distinct on(email) email,action,result from fp_account.invite_audit
      where email is not null and ((action='revoke' and result='revoked') or (action in ('invite','restore') and result in ('added','restored')))
      order by email,created_at desc,id desc
    ), emails as (select email from fp_account.invited_emails union select email from latest where action='revoke')
    select e.email,i.created_at as "invitedAt",u.created_at as "registeredAt",p.uid::text as uid,p.nickname,
      case when i.email is null then 'revoked' when u.id is not null then 'registered' else 'pending' end as status,
      (select o.status from fp_account.invite_outbox o where o.email=e.email order by o.created_at desc limit 1) as "emailStatus"
    from emails e left join fp_account.invited_emails i on i.email=e.email
    left join auth.users u on lower(btrim(u.email))=e.email left join fp_account.profiles p on p.user_id=u.id
    order by i.created_at desc nulls last,e.email`)).rows;
    const active=[],users=[],audit=[];
    for(let offset=0;offset<100000;offset+=200){
      const page=(await c.query("select public.fp_account_invite_list('', 'all', 200, $1) as page",[offset])).rows[0].page;
      active.push(...page.rows);if(page.rows.length<200)break;
    }
    for(let offset=0;offset<100000;offset+=50){
      const page=(await c.query("select public.fp_alpha_account_directory('', $1, true, array[]::text[]) as page",[offset])).rows[0].page;
      users.push(...page.rows.slice(0,50));if(page.rows.length<=50)break;
    }
    const auditPage=(await c.query('select public.fp_account_invite_audit_list(100,0) as page')).rows[0].page;
    audit.push(...auditPage.rows.map(({id,action,result,at})=>({id,action,result,at})));
    const byEmail=new Map(enrichment.map(x=>[x.email,x]));
    const invites=active.map(x=>({...byEmail.get(x.email),...x,status:x.registered?'registered':'pending'}));
    for(const x of enrichment)if(x.status==='revoked')invites.push(x);
    return {invites,users,audit};
  });
  const dev=await readOnly(process.env.DEV_DB_URL,'cvamoknezejnuqloxpat',async c=>{
    const heads=(await c.query('select city_id,version,updated_at from public.fp_catalog_heads order by city_id')).rows;
    const counts=(await c.query('select visibility,count(*)::int as count from public.fp_restaurants group by visibility')).rows;
    return {heads,counts};
  });
  return {...account,dev};
}
