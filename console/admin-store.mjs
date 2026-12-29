// The isolated console table is reachable only through narrowly scoped RPCs.
// A purpose-derived credential never leaves the server except over TLS to Supabase.
export async function createAdminStore(env,fetcher=fetch){
  const key=env.ADMIN_DEV_PUBLIC_KEY;
  if(typeof key!=='string' || !/^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.test(key) ||
    typeof env.ADMIN_SECRET!=='string' || env.ADMIN_SECRET.length<32)return null;
  const enc=new TextEncoder();
  const hmac=await crypto.subtle.importKey('raw',enc.encode(env.ADMIN_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',hmac,enc.encode('culi-console-store-v1')));
  const token=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const endpoint='https://cvamoknezejnuqloxpat.supabase.co/rest/v1/rpc/';
  const headers={apikey:key,'Content-Type':'application/json',Accept:'application/json'};
  if(key.startsWith('eyJ'))headers.Authorization='Bearer '+key;
  async function call(name,params){
    const r=await fetcher(endpoint+name,{method:'POST',headers,redirect:'manual',body:JSON.stringify({p_token:token,...params})});
    if(!r.ok)throw new Error('store_unavailable');
    return r.json();
  }
  return {
    async read(){const row=await call('culi_console_read_v1',{});if(!row || !Number.isSafeInteger(row.version) || !row.state)throw new Error('store_uninitialized');return row;},
    async write(version,state){return (await call('culi_console_write_v1',{p_version:version,p_state:state}))===true;}
  };
}
