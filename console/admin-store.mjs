// Only the isolated development project is permitted.
export function createAdminStore(env,fetcher=fetch){
  const key=env.ADMIN_STORE_KEY;
  if(env.ADMIN_STORE_ENABLED!=='true' || typeof key!=='string' ||
    !/^(?:sb_secret_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.test(key))return null;
  const headers={apikey:key,'Content-Type':'application/json',Prefer:'return=representation',
    'User-Agent':'Culipassia-Admin-Console/1.2'};
  // Legacy service-role JWTs need Bearer. Opaque secret keys go on apikey only.
  if(key.startsWith('eyJ'))headers.Authorization='Bearer '+key;
  const endpoint='https://cvamoknezejnuqloxpat.supabase.co/rest/v1/culi_console_state';
  return {async read(){
    const r=await fetcher(endpoint+'?id=eq.console&select=version,state',{headers,redirect:'error'});
    if(!r.ok)throw new Error('store_unavailable');const rows=await r.json();
    if(rows.length!==1)throw new Error('store_uninitialized');return rows[0];
  },async write(version,state){
    const r=await fetcher(endpoint+'?id=eq.console&version=eq.'+encodeURIComponent(version),{
      method:'PATCH',headers,redirect:'error',body:JSON.stringify({version:version+1,state})});
    if(!r.ok)throw new Error('store_unavailable');return (await r.json()).length===1;
  }};
}
