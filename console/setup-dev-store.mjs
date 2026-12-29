// Explicit one-time provisioning of a new admin-only table in food-passport-dev.
// No existing account, auth, restaurant or environment configuration is changed.
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url),{Client}=require(process.env.PG_MODULE||'pg');
const url=process.env.DEV_DB_URL;
if(process.env.ADMIN_APPLY_DEV_SCHEMA!=='create-admin-table' || !url ||
  !decodeURIComponent(new URL(url).username).includes('cvamoknezejnuqloxpat'))throw new Error('explicit_dev_only_authorization_required');
const parsed=new URL(url);for(const k of ['sslmode','sslcert','sslkey','sslrootcert'])parsed.searchParams.delete(k);
const ca=await readFile(new URL('./supabase-root.crt',import.meta.url),'utf8');
const client=new Client({connectionString:parsed.toString(),ssl:{ca,rejectUnauthorized:true},connectionTimeoutMillis:15000});
await client.connect();
try{
  await client.query('BEGIN');
  const exists=(await client.query("select to_regclass('public.culi_console_state') as name")).rows[0].name;
  if(exists)throw new Error('admin_table_already_exists_no_changes');
  await client.query(await readFile(new URL('./isolated-store.sql',import.meta.url),'utf8'));
  const checks=(await client.query(`select c.relrowsecurity as rls,
    has_table_privilege('anon',c.oid,'SELECT') as anon_read,
    has_table_privilege('authenticated',c.oid,'UPDATE') as user_write,
    has_table_privilege('service_role',c.oid,'SELECT') as service_read,
    has_table_privilege('service_role',c.oid,'UPDATE') as service_write
    from pg_class c where c.oid='public.culi_console_state'::regclass`)).rows[0];
  if(!checks.rls||checks.anon_read||checks.user_write||!checks.service_read||!checks.service_write)throw new Error('permissions_failed');
  await client.query('COMMIT');
  await client.query('BEGIN');
  try{
    await client.query('SET LOCAL ROLE service_role');
    const r=await client.query("update public.culi_console_state set version=version+1 where id='console' and version=0 returning version");
    if(r.rowCount!==1)throw new Error('cas_test_failed');
  }finally{await client.query('ROLLBACK');}
  console.log(JSON.stringify({created:true,checks,casRollbackTest:'passed'}));
}catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
finally{await client.end();}
