import { parseInput } from '../server/invites.mjs';
import { inviteEmail } from '../server/invite-email.mjs';
import { validateCityCatalog } from '../app/catalog/validation.mjs';
import { FIELDS, PROTECTED_FIELDS, validateCandidate, duplicateCandidates } from '../app/catalog/restaurant-standard-v1.mjs';

const encoder = new TextEncoder();
const locales = ['zh-CN', 'ja-JP', 'en-US'];
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const un64 = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
const encode = s => b64(encoder.encode(s));
const decode = s => new TextDecoder().decode(un64(s));
async function mac(secret, value) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', key, encoder.encode(value)));
}
async function equalMac(secret, value, signature) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC',hash:'SHA-256'}, false, ['verify']);
  try { return await crypto.subtle.verify('HMAC', key, un64(signature), encoder.encode(value)); } catch { return false; }
}
async function equalSecret(a,b){
  const [x,y]=await Promise.all([a,b].map(v=>crypto.subtle.digest('SHA-256',encoder.encode(v))));
  const u=new Uint8Array(x),v=new Uint8Array(y);let diff=0;
  for(let i=0;i<u.length;i++)diff|=u[i]^v[i];return diff===0;
}
const response = (data, status=200, extra={}) => Response.json(data,{status,headers:{
  'Cache-Control':'no-store, private', 'X-Content-Type-Options':'nosniff', 'X-Robots-Tag':'noindex, nofollow',
  'Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'", ...extra}});
class Failure extends Error { constructor(status, code) { super(code); this.status=status; } }
const fail = (status, code) => { throw new Failure(status,code); };
async function body(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) fail(415,'json_required');
  const reader=request.body?.getReader(); if (!reader) fail(400,'empty_body');
  let size=0, result=''; const decoder=new TextDecoder('utf-8',{fatal:true});
  try { for (;;) { const {value,done}=await reader.read(); if(done) break; size+=value.length;
    if(size>65536) { await reader.cancel(); fail(413,'body_too_large'); } result+=decoder.decode(value,{stream:true}); }
    return JSON.parse(result+decoder.decode());
  } catch(e) { if(e instanceof Failure) throw e; fail(400,'invalid_json'); } finally { reader.releaseLock(); }
}

export function emptyState() { return {invites:[], drafts:[], audit:[], limits:{}}; }
function audit(state, actor, action, target) {
  state.audit.unshift({id:crypto.randomUUID(),at:new Date().toISOString(),actor,action,target});
  if(state.audit.length>10000) state.audit.length=10000;
}
function validateDraft(row, refs, state, id) {
  if(!row || typeof row!=='object' || Array.isArray(row)) return ['invalid_record'];
  const errors=[];
  if(!/^[a-zA-Z0-9_-]{1,120}$/.test(row.id || '') || row.id!==id) errors.push('stable_id_required');
  if(!row.name?.trim()) errors.push('name_required');
  for(const locale of locales) if(typeof row.description_localized?.[locale]!=='string' || !row.description_localized[locale].trim()) errors.push('description_required_'+locale);
  for(const other of [...refs.records,...state.drafts.map(d=>d.record)]) {
    if(other.id===id) continue;
    if(String(other.name||'').trim().toLowerCase()===String(row.name||'').trim().toLowerCase() &&
      String(other.address||'').trim().toLowerCase()===String(row.address||'').trim().toLowerCase()) errors.push('possible_duplicate:'+other.id);
  }
  const baseline=refs.records.find(r=>r.id===id);
  if(baseline) for(const k of PROTECTED_FIELDS) {
    if(JSON.stringify(row[k]??null)!==JSON.stringify(baseline[k]??null)) errors.push('protected_field:'+k);
  }
  if(row.name?.trim()) {
    const matches=duplicateCandidates(row,refs.records.filter(r=>r.id!==id));
    for(const match of matches) {
      const other=refs.records.find(r=>r.id===match);
      const norm=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
      if((row.address && norm(row.address)===norm(other.address)) ||
        (row.tabelog_url && row.tabelog_url===other.tabelog_url) ||
        (row.map_url && row.map_url===other.map_url)) errors.push('duplicate_review:'+match);
    }
  }
  const result=validateCityCatalog({schemaVersion:'2.0.0',cityId:'console',dataVersion:'draft',restaurants:[row]},
    {expectedCityId:'console',countries:refs.geography.countries,culturalRegions:refs.geography.culturalRegions,
      geographicRegions:refs.geography.geographicRegions,cuisineRegions:refs.cuisines.cuisineRegions});
  return [...errors,...result.errors];
}
function candidateFor(draft, refs) {
  const row=draft.record, baseline=refs.records.find(r=>r.id===row.id)||row;
  const protectedFields=Object.fromEntries(PROTECTED_FIELDS.filter(k=>k in baseline).map(k=>[k,baseline[k]]));
  const fields={},provenance={};
  for(const k of FIELDS) {
    fields[k]=row[k]??null;
    if(k==='operating_status') fields[k]=({confirmed_open:'open',permanently_closed:'closed',relocated:'relocated'})[row[k]]||null;
    const supplied=row.candidate_provenance?.[k];
    if(fields[k]===null) provenance[k]={status:'unknown',reason:'尚未核实',sources:[],checked_on:null,confidence:'unknown'};
    else if(['country_id','cuisine_area_id','cuisine_region_ids','brand_id'].includes(k) &&
      JSON.stringify(fields[k])===JSON.stringify(baseline[k]))
      provenance[k]={status:'protected_legacy',reason:'保留身份与分类映射',sources:[],checked_on:null,confidence:'unknown'};
    else provenance[k]=supplied||{status:'unknown',reason:'需要来源',sources:[],checked_on:null,confidence:'unknown'};
  }
  return {id:row.id,review_status:'pending_review',protected:protectedFields,fields,provenance,
    review:{note:draft.note||null,reviewer:draft.reviewedBy||null}};
}

// Store implements read() -> {version,state}, write(version,state) -> boolean (atomic CAS).
export function createConsole({store,refs,identity=async()=>'administrator',sendMail,businessAction,legacyReview,operations,postcardAdmin=null,passwordRequired=true,isolatedInvites=true}) {
  return async function handle(request,env) {
    try {
      if(typeof env.ADMIN_SECRET!=='string' || env.ADMIN_SECRET.length<32) fail(503,'admin_not_configured');
      if(passwordRequired && (typeof env.ADMIN_PASSWORD!=='string' || env.ADMIN_PASSWORD.length<8 || env.ADMIN_PASSWORD.length>256))
        fail(503,'admin_password_not_configured');
      const actor=await identity(request,env); if(!actor) fail(401,'identity_required');
      const url=new URL(request.url), path=url.pathname;
      const secure=url.protocol==='https:' ? '; Secure' : '';
      const cookieName=secure ? '__Host-culi_admin' : 'culi_admin';
      const cookie=(value,age)=>`${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`;
      if(request.method!=='GET' && request.headers.get('Origin')!==url.origin) fail(403,'invalid_origin');
      const raw=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.split('=')[1];
      let session=null;
      if(raw) { const [payload,sig]=raw.split('.');
        if(payload && sig && await equalMac(env.ADMIN_SECRET,'session:'+payload,sig)) {
          try { const s=JSON.parse(decode(payload)); if(s.actor===actor && s.exp>Date.now()) {
            const current=await store.read();if(!current.state.revokedSessions?.[s.nonce])session=s;
          } } catch {} }
      }
      if(path==='/api/login' && request.method==='POST') {
        const input=await body(request);
        if(typeof input.password!=='string' || input.password.length>256)fail(400,'invalid_password');
        const valid=typeof env.ADMIN_PASSWORD==='string' && await equalSecret(input.password,env.ADMIN_PASSWORD);
        const key=await mac(env.ADMIN_SECRET,'attempts:'+actor+':'+(request.headers.get('CF-Connecting-IP')||'unknown'));
        for(let n=0;n<6;n++){
          const current=await store.read();current.state.passwordAttempts ||= {};
          const entry=current.state.passwordAttempts[key]||{count:0,until:0};
          if(entry.until>Date.now())fail(429,'password_locked');
          if(entry.until && entry.until<=Date.now()){entry.count=0;entry.until=0;}
          if(!valid){entry.count++;if(entry.count>=5)entry.until=Date.now()+15*60*1000;
            current.state.passwordAttempts[key]=entry;audit(current.state,actor,'session.password_failed','');
            if(await store.write(current.version,current.state))fail(entry.until?429:401,entry.until?'password_locked':'invalid_password');
          } else {
            delete current.state.passwordAttempts[key];
            const s={actor,exp:Date.now()+30*60*1000,nonce:crypto.randomUUID()};
            audit(current.state,actor,'session.login','');
            if(await store.write(current.version,current.state)){
              const payload=encode(JSON.stringify(s)),token=payload+'.'+await mac(env.ADMIN_SECRET,'session:'+payload);
              return response({ok:true},200,{'Set-Cookie':cookie(token,1800)});
            }
          }
        }fail(503,'concurrent_update');
      }
      if(path==='/api/session' && request.method==='GET') {
        let token=raw;
        if(!session && passwordRequired)fail(401,'password_required');
        if(!session) { session={actor,exp:Date.now()+30*60*1000,nonce:crypto.randomUUID()};
          let recorded=false;
          for(let n=0;n<6;n++){const current=await store.read();
            const key='session:'+actor+':'+Math.floor(Date.now()/60000);
            for(const k of Object.keys(current.state.limits))if(k.startsWith('session:')&&!k.endsWith(':'+Math.floor(Date.now()/60000)))delete current.state.limits[k];
            if((current.state.limits[key]||0)>=30)fail(429,'rate_limited');
            current.state.limits[key]=(current.state.limits[key]||0)+1;
            audit(current.state,actor,'session.login','');
            if(await store.write(current.version,current.state)){recorded=true;break;}
          }
          if(!recorded)fail(503,'concurrent_update');
          const payload=encode(JSON.stringify(session)); token=payload+'.'+await mac(env.ADMIN_SECRET,'session:'+payload); }
        return response({actor,expires:session.exp,csrf:await mac(env.ADMIN_SECRET,'csrf:'+session.nonce)},200,{'Set-Cookie':cookie(token,1800)});
      }
      if(!session) fail(401,'session_expired');
      if(request.method!=='GET' && !await equalMac(env.ADMIN_SECRET,'csrf:'+session.nonce,request.headers.get('X-CSRF-Token')||'')) fail(403,'invalid_csrf');
      if(path==='/api/legacy/reviews' && legacyReview) return await legacyReview(request,env);
      if(path==='/api/postcards/overview' && request.method==='GET'){
        if(!postcardAdmin)fail(503,'postcard_admin_unavailable');
        let result;try{result=await postcardAdmin.getOverview({range:url.searchParams.get('range')||'month'});}
        catch(error){fail(error?.status||503,error?.message||'postcard_admin_unavailable');}
        return response(result);
      }
      if(path==='/api/postcards/config' && request.method==='POST'){
        if(!postcardAdmin)fail(503,'postcard_admin_unavailable');
        const input=await body(request);
        let outcome;try{outcome=await postcardAdmin.updateConfig(input,actor);}
        catch(error){fail(error?.status||503,error?.message||'postcard_admin_unavailable');}
        if(!outcome?.ok)return response({error:'invalid_config',errors:outcome?.errors||[]},outcome?.status||422);
        return response(outcome);
      }
      if(path==='/api/postcards/limits' && request.method==='POST'){
        if(!postcardAdmin)fail(503,'postcard_admin_unavailable');
        const input=await body(request);
        let outcome;try{outcome=await postcardAdmin.setUserLimit(input,actor);}
        catch(error){fail(error?.status||503,error?.message||'postcard_admin_unavailable');}
        if(!outcome?.ok)return response({error:'invalid_limit',errors:outcome?.errors||[]},outcome?.status||400);
        return response(outcome);
      }
      if(!isolatedInvites && /^\/api\/invites(?:\/|$)/.test(path)) fail(404,'not_found');
      if(path==='/api/logout' && request.method==='POST') {
        for(let n=0;n<6;n++){const current=await store.read();
          current.state.revokedSessions ||= {};
          for(const [key,exp] of Object.entries(current.state.revokedSessions))if(exp<Date.now())delete current.state.revokedSessions[key];
          current.state.revokedSessions[session.nonce]=session.exp;
          audit(current.state,actor,'session.logout','');
          if(await store.write(current.version,current.state))return response({ok:true},200,{'Set-Cookie':cookie('',0)});
        }fail(503,'concurrent_update');
      }
      const input=request.method==='GET' ? null : await body(request);
      for(let attempt=0;attempt<6;attempt++) {
        const {version,state}=await store.read();
        const minute=Math.floor(Date.now()/60000), key=actor+':'+minute;
        for(const k of Object.keys(state.limits)) if(!k.endsWith(':'+minute)) delete state.limits[k];
        if((state.limits[key]||0)>=120) fail(429,'rate_limited');
        state.limits[key]=(state.limits[key]||0)+1;
        let result, status=200;
        if(/^\/api\/business\/invites\/(add|revoke|send)$/.test(path) && request.method==='POST'){
          if(!businessAction)fail(403,'business_writes_disabled');
          const action=path.split('/').at(-1),email=String(input.email||'').trim().toLowerCase();
          if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>255 ||
            (action!=='add' && input.confirm!==email) || !/^[0-9a-f-]{36}$/i.test(input.requestId||''))fail(400,'confirmation_required');
          audit(state,actor,'invite.'+action+'.requested',input.requestId);
          if(!await store.write(version,state))continue;
          let outcome;
          try{outcome=await businessAction(action,{email,locale:input.locale,requestId:input.requestId},actor);}
          catch{outcome={error:'upstream_unknown'};}
          for(let n=0;n<6;n++){const current=await store.read();
            audit(current.state,actor,'invite.'+action+(outcome.error?'.failed':'.completed'),input.requestId);
            if(await store.write(current.version,current.state))return response(outcome,outcome.error?502:200);
          }fail(503,'audit_pending');
        }
        if(path==='/api/operations' && request.method==='GET' && operations) result=await operations();
        else if(path==='/api/bootstrap' && request.method==='GET') result={geography:refs.geography,cuisines:refs.cuisines,records:refs.records,invites:state.invites,drafts:state.drafts,audit:state.audit.slice(0,200),mode:'isolated'};
        else if(path==='/api/invites/preview' && request.method==='POST') {
          result=parseInput(input.text,input.locale); if(result.items.length>100) fail(400,'batch_limit');
        } else if(path==='/api/invites' && request.method==='POST') {
          const parsed=parseInput(input.text,input.locale); if(!parsed.items.length || parsed.items.length>100 || parsed.invalid.length) fail(400,'invalid_invites');
          result=[];
          for(const item of parsed.items) {
            if(state.invites.some(x=>x.email===item.email && x.status==='active')) { result.push({email:item.email,result:'exists'}); continue; }
            const row={...item,id:crypto.randomUUID(),status:'active',mail:'queued',at:new Date().toISOString()};
            state.invites.unshift(row); result.push({id:row.id,email:row.email,result:'created'});
            audit(state,actor,'invite.create',row.id);
          }
        } else if(/^\/api\/invites\/[\w-]+\/revoke$/.test(path) && request.method==='POST') {
          const row=state.invites.find(x=>x.id===path.split('/')[3]); if(!row) fail(404,'not_found');
          if(row.status!=='active') fail(409,'already_revoked');
          row.status='revoked'; if(row.mail==='queued') row.mail='cancelled'; audit(state,actor,'invite.revoke',row.id); result=row;
        } else if(/^\/api\/invites\/[\w-]+\/send$/.test(path) && request.method==='POST') {
          const row=state.invites.find(x=>x.id===path.split('/')[3]); if(!row) fail(404,'not_found');
          if(row.status!=='active' || !['queued','failed'].includes(row.mail)) fail(409,'not_sendable');
          // Commit the claim before contacting the provider. Never retry an ambiguous send automatically.
          if(!sendMail) fail(503,'mail_disabled');
          row.mail='sending'; audit(state,actor,'invite.send.claim',row.id);
          if(!await store.write(version,state)) continue;
          let outcome='unknown';
          try { outcome=await sendMail(row,inviteEmail(row.locale)); } catch { outcome='unknown'; }
          for(let n=0;n<6;n++) { const current=await store.read(); const target=current.state.invites.find(x=>x.id===row.id);
            target.mail=outcome; audit(current.state,actor,'invite.send.'+outcome,row.id);
            if(await store.write(current.version,current.state)) return response(target); }
          fail(503,'send_status_pending');
        } else if(path==='/api/drafts' && request.method==='POST') {
          const row=input.record; if(!row || typeof row!=='object' || !/^[a-zA-Z0-9_-]{1,120}$/.test(row.id||'')) fail(400,'stable_id_required');
          let draft=state.drafts.find(d=>d.id===row.id);
          if(draft && input.revision!==draft.revision) fail(409,'revision_conflict');
          if(!draft && refs.records.some(r=>r.id===row.id)) fail(409,'existing_id_requires_import');
          if(draft?.status==='accepted') fail(409,'accepted_locked');
          if(!draft) { draft={id:row.id,revision:0}; state.drafts.unshift(draft); }
          Object.assign(draft,{record:row,status:'draft',revision:draft.revision+1,updatedAt:new Date().toISOString()});
          audit(state,actor,'draft.save',row.id); result=draft;
        } else if(/^\/api\/drafts\/[\w-]+\/(verify|submit|decide|import)$/.test(path) && request.method==='POST') {
          const [, , ,id,action]=path.split('/'); let draft=state.drafts.find(d=>d.id===id);
          if(action==='import') {
            const record=refs.records.find(r=>r.id===id); if(!record || draft) fail(409,'import_unavailable');
            draft={id,record:structuredClone(record),status:'draft',revision:1}; state.drafts.unshift(draft);
          } else {
            if(!draft || draft.revision!==input.revision) fail(409,'revision_conflict');
            if(action==='verify') {
              if(!['draft','rejected'].includes(draft.status)) fail(409,'invalid_status');
              const errors=validateDraft(draft.record,refs,state,id); if(errors.length) return response({error:'validation_failed',errors},422);
              const candidate=candidateFor(draft,refs);
              const checked=validateCandidate(candidate,refs.records.find(r=>r.id===id)||draft.record);
              if(!checked.valid) return response({error:'candidate_validation_failed',errors:checked.errors},422);
              draft.status='verified';
            } else if(action==='submit') {
              if(draft.status!=='verified')fail(409,'verification_required');
              draft.status='pending';
            } else {
              if(draft.status!=='pending' || !['accepted','rejected'].includes(input.decision) || typeof input.note!=='string' || !input.note.trim() || input.note.length>1000) fail(400,'invalid_decision');
              if(input.decision==='accepted') { const errors=validateDraft(draft.record,refs,state,id); if(errors.length) return response({error:'validation_failed',errors},422); }
              draft.status=input.decision; draft.note=input.note.trim(); draft.reviewedBy=actor;
            }
            draft.revision++;
          }
          audit(state,actor,'draft.'+action,id); result=draft;
        } else if(/^\/api\/drafts\/[\w-]+\/release-preview$/.test(path) && request.method==='GET') {
          const draft=state.drafts.find(d=>d.id===path.split('/')[3]);
          if(!draft || draft.status!=='accepted') fail(409,'review_required');
          const baseline=refs.records.find(r=>r.id===draft.id)||{};
          const changes=[...new Set([...Object.keys(baseline),...Object.keys(draft.record)])]
            .filter(k=>!['candidate_provenance'].includes(k) && JSON.stringify(baseline[k])!==JSON.stringify(draft.record[k]));
          const digest=b64(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(candidateFor(draft,refs)))));
          result={id:draft.id,revision:draft.revision,changes,digest,publicationEnabled:false,
            next:'Existing catalog workflow requires owner approval and current base version'};
        } else if(/^\/api\/drafts\/[\w-]+\/export$/.test(path) && request.method==='GET') {
          const draft=state.drafts.find(d=>d.id===path.split('/')[3]);
          if(!draft || draft.status!=='accepted') fail(409,'review_required');
          result=candidateFor(draft,refs);
        } else fail(404,'not_found');
        if(await store.write(version,state)) return response(result,status);
      }
      fail(503,'concurrent_update');
    } catch(e) { return response({error:e instanceof Failure?e.message:'internal_error'},e instanceof Failure?e.status:500); }
  };
}
