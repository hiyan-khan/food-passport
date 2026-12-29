// Read-only integration. Do not call handleInvites(GET): its legacy list
// performs reconciliation and rate-budget writes.
export async function readRemoteBusiness(env,fetcher=fetch){
  const account=env.ACCOUNT_SUPABASE_URL?.replace(/\/$/,'');
  const dev=env.DEV_SUPABASE_URL?.replace(/\/$/,'');
  if(env.BUSINESS_READ_ENABLED!=='true' || account!=='https://ntlovpzuiurbhfnxgbql.supabase.co' ||
    dev!=='https://cvamoknezejnuqloxpat.supabase.co' || !env.ACCOUNT_READ_KEY || !env.DEV_READ_KEY)
    throw new Error('business_not_configured');
  async function call(origin,key,path,body){
    const headers={apikey:key,Accept:'application/json','Content-Type':'application/json'};
    if(key.startsWith('eyJ'))headers.Authorization='Bearer '+key;
    const r=await fetcher(origin+'/rest/v1/'+path,{method:body?'POST':'GET',headers,
      ...(body?{body:JSON.stringify(body)}:{}),redirect:'manual'});
    if(!r.ok)throw new Error('business_read_failed');
    return r.json();
  }
  const rpc=(name,args)=>call(account,env.ACCOUNT_READ_KEY,'rpc/'+name,args);
  const invites=[],users=[],audit=[];
  for(let offset=0;offset<100000;offset+=200){
    const p=await rpc('fp_account_invite_list',{p_query:'',p_status:'all',p_limit:200,p_offset:offset});
    invites.push(...p.rows);if(p.rows.length<200)break;
  }
  for(let offset=0;offset<100000;offset+=50){
    const p=await rpc('fp_alpha_account_directory',{p_query:'',p_offset:offset,p_database_invites:true,p_static_allowlist:[]});
    users.push(...p.rows.slice(0,50));if(p.rows.length<=50)break;
  }
  for(let offset=0;offset<100000;offset+=200){
    const p=await rpc('fp_account_invite_audit_list',{p_limit:200,p_offset:offset});
    audit.push(...p.rows.map(({email,action,result,at})=>({email,action,result,at})));
    if(p.rows.length<200)break;
  }
  const current=new Set(invites.map(i=>i.email)),latest=new Map();
  for(const a of audit)if(a.email && ((a.action==='revoke'&&a.result==='revoked')||
    (['invite','restore'].includes(a.action)&&['added','restored'].includes(a.result)))&&!latest.has(a.email))latest.set(a.email,a);
  for(const [email,a] of latest)if(a.action==='revoke'&&!current.has(email))invites.push({email,status:'revoked'});
  const heads=await call(dev,env.DEV_READ_KEY,'fp_catalog_heads?select=city_id,version,updated_at&order=city_id');
  const rows=[];
  for(let offset=0;offset<100000;offset+=500){
    const page=await call(dev,env.DEV_READ_KEY,'fp_restaurants?select=id,city_id,visibility,catalog&order=id&limit=500&offset='+offset);
    rows.push(...page);if(page.length<500)break;
  }
  return {invites,users,audit,dev:{heads,rows}};
}
