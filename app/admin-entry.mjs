// The entry is a convenience only. Access and server password checks protect
// every administrative resource independently.
export function mountAdminEntry(doc=document) {
  let clicks=0,started=0,dialog;
  const copy={
    'zh-CN':['管理员验证','管理密码','取消','验证','验证失败，请重试','请先完成 Cloudflare Access 验证'],
    'ja-JP':['管理者認証','管理パスワード','キャンセル','認証','認証に失敗しました','Cloudflare Access の認証を完了してください'],
    'en-US':['Administrator verification','Admin password','Cancel','Verify','Verification failed','Complete Cloudflare Access verification first']
  };
  function open(){
    if(dialog?.open)return;
    const t=copy[doc.documentElement.lang]||copy['zh-CN'];
    dialog=doc.createElement('dialog');dialog.className='about-page admin-entry-dialog';
    const form=doc.createElement('form'),title=doc.createElement('h2'),label=doc.createElement('label');
    title.textContent=t[0];label.textContent=t[1];
    const input=doc.createElement('input');input.type='password';input.autocomplete='current-password';
    input.required=true;input.maxLength=256;input.autofocus=true;label.append(input);
    const message=doc.createElement('p');message.setAttribute('role','status');
    const cancel=doc.createElement('button');cancel.type='button';cancel.textContent=t[2];
    const submit=doc.createElement('button');submit.type='submit';submit.textContent=t[3];
    form.append(title,label,message,cancel,submit);dialog.append(form);doc.body.append(dialog);
    cancel.onclick=()=>dialog.close();
    dialog.addEventListener('close',()=>{input.value='';dialog.remove();dialog=null;},{once:true});
    form.onsubmit=async e=>{
      e.preventDefault();submit.disabled=true;const password=input.value;input.value='';
      try{
        const r=await fetch('/admin/api/login',{method:'POST',redirect:'manual',credentials:'same-origin',cache:'no-store',
          headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});
        if(r.type==='opaqueredirect'||r.status===0||r.status===302){location.assign('/admin/');return;}
        if(r.ok){location.assign('/admin/');return;}
        const result=await r.json().catch(()=>({}));
        if(result.error==='access_required'){location.assign('/admin/');return;}
        message.textContent=r.status===429?'15 min':t[4];input.focus();
      }catch{message.textContent=t[4];}finally{submit.disabled=false;}
    };
    dialog.showModal();input.focus();
  }
  doc.addEventListener('click',e=>{
    if(!e.target.closest?.('.mine-brand-footer .brand-lockup')){clicks=0;return;}
    const now=Date.now();if(!clicks||now-started>15000){clicks=0;started=now;}
    if(++clicks===10){clicks=0;open();}
  },true);
}
