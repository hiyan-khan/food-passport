// Preview-only Demo Mode controller. `scripts/generate-data.mjs` excludes this
// directory from every non-demo build, and the module never calls network APIs.

const COPY = {
  "zh-CN": {
    title: "演示设置",
    kicker: "CULIPASSIA · PREVIEW DEMO",
    intro: "你正在体验隔离的预览演示模式：无需登录即可使用个人护照、打卡、印章、收藏与本地明信片。",
    profileHeading: "模拟用户",
    profileNote: "这是本机生成的演示身份，不代表任何真实账户。",
    uidLabel: "UID",
    demoUid: "DEMO-LOCAL-0001",
    nickname: "演示旅行者",
    isolationHeading: "隔离与隐私",
    isolation: [
      "演示数据仅保存在此浏览器，不连接、也不会写入正式数据库。",
      "不会使用真实账户、令牌，也不会请求账户或明信片服务端接口。",
      "明信片仅在本机排版与下载，不调用真实 AI 生图或付费服务。",
      "演示存储与正式站游客、账户数据独立，互不影响。"
    ],
    resetHeading: "重置演示数据",
    resetHelp: "清空本演示环境中的打卡、餐厅收藏、明信片收藏与设置、护照与印章，并恢复首次使用状态。界面语言与主题会保留。",
    resetButton: "重置演示数据",
    resetConfirm: "确认重置演示数据？本演示环境中的全部个人记录会被清空，且无法撤销。",
    resetConfirmButton: "确认重置",
    cancel: "取消",
    resetting: "正在重置…",
    resetDone: "演示数据已重置，可以重新体验首次领取护照与印章。",
    resetFailed: "重置失败，请重试。",
    close: "关闭",
    visitHelp: "演示模式：打卡、照片与感想仅保存在此浏览器，不会上传到服务器或真实账户；有照片或感想时会在本机排版模拟生成明信片，不调用真实 AI。",
    reviewLocal: "演示模式：反馈不会发送到服务器，请直接在预览反馈中告知负责人。"
  },
  "ja-JP": {
    title: "デモ設定",
    kicker: "CULIPASSIA · PREVIEW DEMO",
    intro: "隔離されたプレビューのデモモードです。ログインなしで、パスポート、訪問記録、スタンプ、お気に入り、ローカル絵はがきを体験できます。",
    profileHeading: "模擬ユーザー",
    profileNote: "この端末で生成されたデモ用の身元で、実際のアカウントではありません。",
    uidLabel: "UID",
    demoUid: "DEMO-LOCAL-0001",
    nickname: "デモ旅行者",
    isolationHeading: "隔離とプライバシー",
    isolation: [
      "デモデータはこのブラウザにのみ保存され、本番データベースへの接続や書き込みは行いません。",
      "実際のアカウントやトークンは使用せず、アカウントAPIや絵はがきAPIも呼び出しません。",
      "絵はがきはこの端末でレイアウトとダウンロードのみ行い、実際のAI画像生成や有料サービスは使いません。",
      "デモ用ストレージは本番サイトのゲスト・アカウントデータと分離され、互いに影響しません。"
    ],
    resetHeading: "デモデータをリセット",
    resetHelp: "このデモ環境の訪問記録、レストランと絵はがきのお気に入り、絵はがき設定、パスポート、スタンプを消去し、初回利用の状態に戻します。表示言語とテーマは保持されます。",
    resetButton: "デモデータをリセット",
    resetConfirm: "デモデータをリセットしますか？このデモ環境の個人記録はすべて消去され、元に戻せません。",
    resetConfirmButton: "リセットを実行",
    cancel: "キャンセル",
    resetting: "リセット中…",
    resetDone: "デモデータをリセットしました。最初のパスポートとスタンプ取得をもう一度体験できます。",
    resetFailed: "リセットに失敗しました。もう一度お試しください。",
    close: "閉じる",
    visitHelp: "デモモード：訪問記録・写真・メモはこのブラウザにのみ保存され、サーバーや実際のアカウントには送信されません。写真やメモがある場合は端末内でレイアウトを模擬生成し、実際の AI は使用しません。",
    reviewLocal: "デモモード：フィードバックはサーバーに送信されません。プレビューのフィードバックで担当者へ直接お知らせください。"
  },
  "en-US": {
    title: "Demo settings",
    kicker: "CULIPASSIA · PREVIEW DEMO",
    intro: "You are in an isolated preview demo. Try the personal passport, check-ins, stamps, favorites, and local postcards without signing in.",
    profileHeading: "Simulated user",
    profileNote: "This identity is generated locally for the demo and is not a real account.",
    uidLabel: "UID",
    demoUid: "DEMO-LOCAL-0001",
    nickname: "Demo Traveler",
    isolationHeading: "Isolation and privacy",
    isolation: [
      "Demo data stays in this browser only and is never connected to or written into the production database.",
      "No real account or tokens are used, and account and postcard server APIs are not called.",
      "Postcards are laid out and downloaded locally; no real AI image generation or paid service is used.",
      "Demo storage is separate from production guest and account records on both sides."
    ],
    resetHeading: "Reset demo data",
    resetHelp: "Clear check-ins, restaurant and postcard collections, postcard preferences, passports, and stamps in this demo environment and return to the first-run state. Your language and theme preferences are kept.",
    resetButton: "Reset demo data",
    resetConfirm: "Reset demo data? All personal records in this demo environment will be cleared and cannot be undone.",
    resetConfirmButton: "Confirm reset",
    cancel: "Cancel",
    resetting: "Resetting…",
    resetDone: "Demo data was reset. You can experience claiming your first passport and stamps again.",
    resetFailed: "Reset failed. Please try again.",
    close: "Close",
    visitHelp: "Demo mode: check-ins, photos, and notes stay in this browser and are never uploaded to a server or real account. A photo or note is turned into a simulated local-layout postcard without real AI.",
    reviewLocal: "Demo mode: feedback is not sent to the server. Please share it directly with the reviewer."
  }
};

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

export function demoCopy(locale) {
  return COPY[locale] || COPY["zh-CN"];
}

export function demoText(locale, key, vars = {}) {
  const value = demoCopy(locale)[key];
  if (typeof value !== "string") return "";
  return value.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, name) => String(vars[name] ?? ""));
}

export function createDemoController({ locale = () => "zh-CN", reset = async () => {}, toast = () => {} } = {}) {
  const dialog = document.createElement("dialog");
  dialog.id = "demo-settings-dialog";
  dialog.className = "about-page account-dialog demo-settings";
  dialog.setAttribute("aria-labelledby", "demo-settings-title");
  document.body.append(dialog);
  const style = document.createElement("style");
  style.dataset.demoSettings = "true";
  style.textContent = ".demo-settings .account-section ul{margin:0;padding-inline-start:20px;color:var(--muted);font-size:12px;line-height:1.65}.demo-settings .account-section li{margin:5px 0}.demo-settings .account-note{font-size:12px}.demo-reset-confirm{margin-top:12px;padding:12px;border:1px solid rgba(226,120,96,.4);border-radius:12px;background:rgba(180,58,40,.08)}.demo-reset-confirm p{margin:0 0 10px;color:#ffd6cb;font-size:12px;line-height:1.6}.demo-reset-status.is-error{color:#ffb3a1}.demo-reset-status:empty{display:none}";
  document.head.append(style);
  let busy = false, confirming = false, status = "", statusKind = "";
  const copy = () => demoCopy(locale());

  function identity() {
    const current = copy();
    return { nickname: current.nickname, uid: current.demoUid };
  }

  function render() {
    const c = copy();
    dialog.innerHTML = `<header class="about-header"><h2 id="demo-settings-title">${esc(c.title)}</h2>
      <button class="icon-button" type="button" data-demo-close aria-label="${esc(c.close)}" autofocus>×</button></header>
      <div class="about-body account-body">
        <p class="about-draft">${esc(c.kicker)}</p>
        <p class="account-note">${esc(c.intro)}</p>
        <section class="account-section">
          <h3>${esc(c.profileHeading)}</h3>
          <div class="account-identity"><span class="account-avatar" aria-hidden="true">${esc(c.nickname.slice(0, 1).toUpperCase())}</span>
            <div><strong>${esc(c.nickname)}</strong><small class="account-uid"><span>${esc(c.uidLabel)}</span> <code>${esc(c.demoUid)}</code></small></div></div>
          <p class="account-note">${esc(c.profileNote)}</p>
        </section>
        <section class="account-section"><h3>${esc(c.isolationHeading)}</h3><ul>${c.isolation.map((line) => `<li>${esc(line)}</li>`).join("")}</ul></section>
        <section class="account-section demo-reset-section">
          <h3>${esc(c.resetHeading)}</h3>
          <p class="account-note">${esc(c.resetHelp)}</p>
          <div class="account-actions"><button class="v02-secondary" type="button" data-demo-reset${confirming || busy ? " hidden" : ""}>${esc(c.resetButton)}</button></div>
          <div class="demo-reset-confirm" data-demo-reset-confirm-wrap${confirming ? "" : " hidden"}>
            <p role="alert">${esc(c.resetConfirm)}</p>
            <div class="account-actions">
              <button class="v02-quiet" type="button" data-demo-reset-cancel${busy ? " disabled" : ""}>${esc(c.cancel)}</button>
              <button class="v02-primary" type="button" data-demo-reset-confirm${busy ? " disabled" : ""}>${esc(busy ? c.resetting : c.resetConfirmButton)}</button>
            </div>
          </div>
          <p class="account-note demo-reset-status${statusKind ? ` is-${statusKind}` : ""}" data-demo-status role="status">${esc(status)}</p>
        </section>
      </div>`;
  }

  function openSettings() {
    if (dialog.open) return;
    confirming = false;
    status = "";
    statusKind = "";
    busy = false;
    render();
    dialog.showModal();
  }

  dialog.addEventListener("click", async (event) => {
    if (event.target === dialog) {
      if (!busy) dialog.close();
      return;
    }
    const trigger = event.target.closest?.("[data-demo-close], [data-demo-reset], [data-demo-reset-cancel], [data-demo-reset-confirm]");
    if (!trigger || trigger.disabled || busy) return;
    if (trigger.matches("[data-demo-close]")) { dialog.close(); return; }
    if (trigger.matches("[data-demo-reset]")) {
      confirming = true;
      status = "";
      statusKind = "";
      render();
      dialog.querySelector("[data-demo-reset-confirm]")?.focus();
      return;
    }
    if (trigger.matches("[data-demo-reset-cancel]")) {
      confirming = false;
      status = "";
      statusKind = "";
      render();
      dialog.querySelector("[data-demo-reset]")?.focus();
      return;
    }
    if (trigger.matches("[data-demo-reset-confirm]")) {
      busy = true;
      confirming = true;
      status = copy().resetting;
      statusKind = "";
      render();
      try {
        await reset();
        busy = false;
        confirming = false;
        status = "";
        statusKind = "";
        const message = copy().resetDone;
        if (dialog.open) dialog.close();
        toast(message);
      } catch {
        busy = false;
        confirming = true;
        status = copy().resetFailed;
        statusKind = "error";
        render();
      }
    }
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (!busy) dialog.close();
  });
  dialog.addEventListener("close", () => {
    confirming = false;
    status = "";
    statusKind = "";
  });

  return {
    identity,
    openSettings,
    open: openSettings,
    openPrompt: openSettings,
    resume: () => Promise.resolve(),
    requireAccount: () => true,
    localChanged() {},
    updateBlocked: () => busy,
    languageChanged() { if (dialog.open) render(); }
  };
}
