// The logo remains an ordinary brand image until the consecutive tap gesture completes.
export function bindAdminEntry(logo) {
  if (!logo) return;
  let count = 0, started = 0;
  logo.style.touchAction = 'manipulation';
  logo.addEventListener('click', () => {
    const now = Date.now();
    if (!count || now - started > 15000) { count = 0; started = now; }
    count++;
    if (count < 10) return;
    count = 0;
    const lang = document.documentElement.lang.toLowerCase();
    const words = lang.startsWith('ja')
      ? ['管理パスワード', 'ログイン', 'キャンセル', 'パスワードが違います', 'しばらくしてから再試行してください', '接続できません。再試行してください']
      : lang.startsWith('en')
        ? ['Admin password', 'Sign in', 'Cancel', 'Incorrect password', 'Too many attempts. Try again later.', 'Connection failed. Please retry.']
        : ['管理密码', '登录', '取消', '密码错误', '尝试次数过多，请稍后重试', '连接失败，请重试'];
    const dialog = document.createElement('dialog');
    dialog.className = 'culi-entry-dialog';
    const form = document.createElement('form');
    const label = document.createElement('label');
    label.textContent = words[0];
    const input = document.createElement('input');
    input.type = 'password'; input.autocomplete = 'current-password';
    input.required = true; input.maxLength = 256;
    label.append(input);
    const message = document.createElement('p');
    message.setAttribute('role', 'status');
    const submit = document.createElement('button');
    submit.type = 'submit'; submit.textContent = words[1];
    const cancel = document.createElement('button');
    cancel.type = 'button'; cancel.textContent = words[2];
    cancel.onclick = () => dialog.close();
    form.append(label, message, submit, cancel); dialog.append(form);
    dialog.addEventListener('close', () => { input.value = ''; dialog.remove(); }, { once: true });
    form.onsubmit = async event => {
      event.preventDefault();
      const password = input.value; input.value = ''; submit.disabled = true; message.textContent = '';
      try {
        const response = await fetch('/admin/api/login', {
          method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
          signal: AbortSignal.timeout(15000)
        });
        if (response.ok) { location.assign('/admin/'); return; }
        message.textContent = response.status === 429 ? words[4] : response.status === 401 ? words[3] : words[5];
      } catch { message.textContent = words[5]; }
      finally { submit.disabled = false; input.focus(); }
    };
    document.body.append(dialog); dialog.showModal(); input.focus();
  });
}
