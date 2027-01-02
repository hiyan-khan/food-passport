// Food Travel Postcards V1.0 – Web card + studio dialog.
// Local preview uses the same deterministic SVG renderer and official brand
// asset; when an authenticated account and server provider are available the
// studio submits the shared /api/v1/postcards contract and polls the job.

import {
  BRAND_OVERLAY_ASSET, DEFAULT_BRAND_OVERLAY, POSTCARD_MODES, POSTCARD_MAX_IMAGES,
  POSTCARD_MAX_TEXT_LENGTH, POSTCARD_STYLES, TARGET_CANVAS, derivePostcardMode,
  normalizeStyleId, styleById
} from "./contract.mjs";
import { renderPostcardSvg, svgToDataUrl } from "./render.mjs";

const COPY = {
  "zh-CN": {
    cardTitle: "美食旅行明信片",
    action: "明信片",
    cardHelp: "用打卡照片与真实感想制作一张可收藏的明信片。AI 只绘制插画，文字与官方 Logo 由程序排版；不会改动你的原文。",
    defaultStyle: "默认风格",
    createWithLatest: "用最近一次打卡制作",
    previewSample: "预览明信片样式",
    empty: "还没有打卡记录。可以先预览样式，打卡后即可用自己的照片与文字制作。",
    studioTitle: "制作美食旅行明信片",
    close: "关闭",
    style: "艺术风格",
    text: "想说的话（原文保留，不翻译、不润色）",
    textPlaceholder: "写下这一餐的回忆……支持多语言与 Emoji",
    photos: "照片（可选，最多 8 张，自动压缩至长边 1280px）",
    photosHelp: "照片会发送到已授权的插画生成服务；本地预览不会调用 AI 或上传照片。",
    role: "照片内容",
    roleFood: "料理",
    rolePerson: "人物合照",
    roleEnvironment: "环境",
    remove: "移除",
    generate: "生成明信片",
    regenerate: "重新生成",
    download: "下载 PNG",
    generating: "正在生成…",
    localPreview: "本地预览",
    serverPreview: "云端生成",
    localNote: "当前为本地排版预览；未调用付费 AI，也不会保存到云端。",
    serverNote: "已由服务端排版并生成。",
    authNote: "登录并开启云端生成后，可生成 AI 插画明信片。",
    imageOnlyNeedText: "纯图片模式不需要文字；也可以填写文字制作图文明信片。",
    previewAlt: "美食旅行明信片预览",
    errorDaily: "今日生成次数已达上限，请明天再试。",
    errorProvider: "插画生成服务尚未开启或暂不可用；已保留本地预览。",
    errorGeneration: "明信片生成失败，请稍后重试。",
    errorImage: "照片无法读取。请换一张 JPG/PNG/WebP 照片。",
    errorTooMany: "最多上传 8 张照片。",
    pollTimeout: "生成等待超时，请稍后重试。",
    pickVisit: "请选择一次打卡记录。",
    registerDetail: "记录详情",
    demoVisitName: "示例餐厅",
    demoVisitNote: "今天的晚餐很温暖，想记住这一刻。",
    savedStyle: "默认风格已保存",
    noText: "未填写文字",
    chars: "{count} / {max}",
    dimensions: "{width} × {height} px",
    brand: "Culipassia 官方品牌水印由程序叠加",
    photoCount: "已选 {count} / {max} 张",
    regenerateNote: "重绘会沿用当前风格、文字和照片，并占用当日额度。"
  },
  "ja-JP": {
    cardTitle: "フードトラベル ポストカード",
    action: "ポストカード",
    cardHelp: "訪問写真と実際の感想から、記念のポストカードを作成します。AI はイラストのみを描き、文字と公式ロゴはプログラムで配置します。原文は変更しません。",
    defaultStyle: "標準スタイル",
    createWithLatest: "最新の訪問記録で作る",
    previewSample: "スタイルをプレビュー",
    empty: "訪問記録はまだありません。まずスタイルをプレビューでき、記録後に写真と文章で作成できます。",
    studioTitle: "フードトラベル ポストカードを作成",
    close: "閉じる",
    style: "アートスタイル",
    text: "メッセージ（原文を保持し、翻訳・添削しません）",
    textPlaceholder: "この食事の思い出を書いてください… 多言語と絵文字に対応",
    photos: "写真（任意、最大 8 枚、長辺 1280px に自動圧縮）",
    photosHelp: "写真は許可されたイラスト生成サービスに送信されます。ローカルプレビューでは AI を呼び出さず、写真を送信しません。",
    role: "写真の内容",
    roleFood: "料理",
    rolePerson: "人物",
    roleEnvironment: "環境",
    remove: "削除",
    generate: "ポストカードを生成",
    regenerate: "再生成",
    download: "PNG をダウンロード",
    generating: "生成中…",
    localPreview: "ローカルプレビュー",
    serverPreview: "クラウド生成",
    localNote: "現在はローカルレイアウトのプレビューです。有料 AI を呼び出さず、クラウドにも保存しません。",
    serverNote: "サーバーでレイアウトと生成が完了しました。",
    authNote: "ログインしてクラウド生成を有効にすると、AI イラストのポストカードを生成できます。",
    imageOnlyNeedText: "画像のみのモードでは文字は不要です。文章を入力すると画像＋文章モードになります。",
    previewAlt: "フードトラベル ポストカードのプレビュー",
    errorDaily: "本日の生成回数上限に達しました。明日もう一度お試しください。",
    errorProvider: "イラスト生成サービスが未設定または利用できません。ローカルプレビューを保持しています。",
    errorGeneration: "生成に失敗しました。後でもう一度お試しください。",
    errorImage: "写真を読み込めません。JPG/PNG/WebP の写真をお試しください。",
    errorTooMany: "写真は最大 8 枚までです。",
    pollTimeout: "生成待ちがタイムアウトしました。もう一度お試しください。",
    pickVisit: "訪問記録を選択してください。",
    registerDetail: "記録の詳細",
    demoVisitName: "サンプルレストラン",
    demoVisitNote: "今日の夕食はあたたかく、この瞬間を残したい。",
    savedStyle: "標準スタイルを保存しました",
    noText: "文章なし",
    chars: "{count} / {max}",
    dimensions: "{width} × {height} px",
    brand: "Culipassia 公式ブランドマークはプログラムで重ねます",
    photoCount: "選択済み {count} / {max} 枚",
    regenerateNote: "再生成は現在のスタイル・文章・写真を引き継ぎ、当日の回数を使用します。"
  },
  "en-US": {
    cardTitle: "Food Travel Postcards",
    action: "Postcard",
    cardHelp: "Turn a check-in photo and your real words into a collectible postcard. AI illustrates only; text and the official logo are typeset by code. Your original text is never translated or rewritten.",
    defaultStyle: "Default style",
    createWithLatest: "Create with latest check-in",
    previewSample: "Preview a postcard",
    empty: "No check-ins yet. Preview a style now; after a check-in you can create one with your own photos and words.",
    studioTitle: "Create a Food Travel Postcard",
    close: "Close",
    style: "Art style",
    text: "Your words (kept verbatim; never translated or polished)",
    textPlaceholder: "Write down a memory from this meal… multilingual and emoji welcome",
    photos: "Photos (optional, up to 8, auto-compressed to 1280px long edge)",
    photosHelp: "Photos are sent to the approved illustration service when cloud generation is enabled. Local preview never calls AI or uploads photos.",
    role: "Photo contains",
    roleFood: "Food",
    rolePerson: "People",
    roleEnvironment: "Environment",
    remove: "Remove",
    generate: "Generate postcard",
    regenerate: "Regenerate",
    download: "Download PNG",
    generating: "Generating…",
    localPreview: "Local preview",
    serverPreview: "Cloud result",
    localNote: "Local layout preview only: no paid AI call and nothing saved to the cloud.",
    serverNote: "Generated and typeset on the server.",
    authNote: "Sign in with cloud generation enabled to create AI-illustrated postcards.",
    imageOnlyNeedText: "Photo-only mode needs no text; add words to create an image-and-text postcard.",
    previewAlt: "Food Travel Postcard preview",
    errorDaily: "Daily generation limit reached. Please try again tomorrow.",
    errorProvider: "Illustration generation is not enabled or unavailable; the local preview is kept.",
    errorGeneration: "Could not generate the postcard. Please try again.",
    errorImage: "Could not read this photo. Try a JPG/PNG/WebP image.",
    errorTooMany: "You can add up to 8 photos.",
    pollTimeout: "Generation timed out. Please try again.",
    pickVisit: "Choose a check-in first.",
    registerDetail: "Record details",
    demoVisitName: "Sample restaurant",
    demoVisitNote: "A warm dinner worth remembering.",
    savedStyle: "Default style saved",
    noText: "No text",
    chars: "{count} / {max}",
    dimensions: "{width} × {height} px",
    brand: "Official Culipassia brand mark is overlaid programmatically",
    photoCount: "{count} / {max} photos selected",
    regenerateNote: "Regenerate reuses the current style, text and photos and uses today's quota."
  }
};
export function postcardCopy(locale) { return COPY[locale] || COPY["zh-CN"]; }

const BRAND_URL = new URL(`./${BRAND_OVERLAY_ASSET}`, document.baseURI).href;
let brandSvgPromise = null;
export function loadBrandSvg() {
  if (!brandSvgPromise) {
    brandSvgPromise = fetch(BRAND_URL, { cache: "force-cache", credentials: "same-origin" })
      .then((response) => response.ok ? response.text() : "")
      .catch(() => "");
  }
  return brandSvgPromise;
}

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const fmt = (template, vars) => template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ""));

export function postcardCardMarkup({ user, visits = [], rows = [], locale, rowName = (row, id) => row?.name || id }) {
  const copy = postcardCopy(locale);
  const styleId = normalizeStyleId(user?.settings?.postcardStyleId);
  const recent = [...visits].reverse().slice(0, 5);
  const options = POSTCARD_STYLES.slice().sort((a, b) => a.order - b.order).map((style) =>
    `<option value="${style.id}"${style.id === styleId ? " selected" : ""}>${esc(style.name[locale] || style.name["zh-CN"])}</option>`).join("");
  const visitRows = recent.map((visit) => {
    const row = rows.find((item) => item.id === visit.restaurantId);
    return `<li><span>${esc(visit.visitedOn || "")} · ${esc(rowName(row, visit.restaurantId))}</span><button type="button" class="v02-quiet postcard-mini-button" data-postcard-visit="${esc(visit.id)}">${esc(copy.generate)}</button></li>`;
  }).join("");
  return `<section id="postcard-card" class="v02-card postcard-card" data-postcard-card>
    <div class="postcard-card-head"><div><span class="v02-kicker">POSTCARDS · V1.0</span><h2>${esc(copy.cardTitle)}</h2></div></div>
    <p class="postcard-card-help">${esc(copy.cardHelp)}</p>
    <label class="postcard-style-label" for="postcard-style-select">${esc(copy.defaultStyle)}<select id="postcard-style-select" data-postcard-style-select>${options}</select></label>
    ${recent.length ? `<ul class="postcard-visit-list">${visitRows}</ul>` : `<p class="v02-empty">${esc(copy.empty)}</p>`}
    <div class="postcard-card-actions">
      <button type="button" class="v02-primary" id="postcard-open-latest" data-postcard-open="latest" ${recent.length ? "" : "hidden"}>${esc(copy.createWithLatest)}</button>
      <button type="button" class="v02-secondary" id="postcard-demo-open" data-postcard-open="sample">${esc(copy.previewSample)}</button>
    </div>
  </section>`;
}

function renderPhotoItems(photos, copy) {
  return photos.map((photo, index) => `<li class="postcard-photo-item" data-photo-index="${index}">
    <img src="${esc(photo.url)}" alt="">
    <div><label>${esc(copy.role)}<select data-photo-role="${index}">${[
      ["food", copy.roleFood], ["person_group", copy.rolePerson], ["environment", copy.roleEnvironment]
    ].map(([value, label]) => `<option value="${value}"${photo.role === value ? " selected" : ""}>${esc(label)}</option>`).join("")}</select></label>
    <button type="button" class="v02-quiet" data-photo-remove="${index}">${esc(copy.remove)}</button></div>
  </li>`).join("");
}

export async function compressImageDataUrl(dataUrl, { maxSide = 1280, quality = 0.86 } = {}) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      try {
        const scale = Math.min(1, maxSide / Math.max(image.naturalWidth || 1, image.naturalHeight || 1));
        const width = Math.max(1, Math.round((image.naturalWidth || 1) * scale));
        const height = Math.max(1, Math.round((image.naturalHeight || 1) * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width; canvas.height = height;
        const context = canvas.getContext("2d");
        context.fillStyle = "#fff"; context.fillRect(0, 0, width, height);
        context.drawImage(image, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      } catch (error) { reject(error); }
    };
    image.onerror = () => reject(new Error("image_decode_failed"));
    image.src = dataUrl;
  });
}
async function compressFile(file) {
  if (!file?.type?.startsWith("image/")) throw new Error("not_an_image");
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(new Error("file_read_failed"));
    reader.readAsDataURL(file);
  });
  if (!dataUrl.startsWith("data:image/")) throw new Error("not_an_image");
  try { return await compressImageDataUrl(dataUrl); }
  catch {
    if (file.size <= 1_500_000 && /^data:image\/(?:png|jpeg|webp);base64,/i.test(dataUrl)) return dataUrl;
    throw new Error("image_decode_failed");
  }
}

export async function svgImageToPngBlob(imageSource, width, height) {
  const image = new Image();
  await new Promise((resolve, reject) => {
    image.onload = resolve; image.onerror = () => reject(new Error("image_load_failed"));
    image.crossOrigin = "anonymous";
    image.src = imageSource;
  });
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff"; context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("png_encode_failed")), "image/png"));
}

export function openPostcardStudio({
  visit, row = null, user, locale, rows = [], getUser = () => user,
  persist = null, requireAccount = () => true, toast = () => {}, onClose = null, localOnly = false
}) {
  const copy = postcardCopy(locale);
  const currentUser = () => getUser() || user || {};
  const rowName = row?.name || visit.restaurantId || copy.demoVisitName;
  const initialStyle = normalizeStyleId(visit.styleId || currentUser().settings?.postcardStyleId);
  const dialog = document.createElement("dialog");
  dialog.className = "postcard-studio";
  dialog.setAttribute("aria-labelledby", "postcard-studio-title");
  const styleOptions = POSTCARD_STYLES.slice().sort((a, b) => a.order - b.order).map((style) =>
    `<option value="${style.id}"${style.id === initialStyle ? " selected" : ""}>${esc(style.name[locale] || style.name["zh-CN"])}</option>`).join("");
  dialog.innerHTML = `<header class="postcard-studio-head">
      <div><span class="v02-kicker">CULIPASSIA · FOOD TRAVEL POSTCARD</span><h2 id="postcard-studio-title">${esc(copy.studioTitle)}</h2></div>
      <button type="button" class="icon-button" data-pc-close aria-label="${esc(copy.close)}">×</button>
    </header>
    <div class="postcard-studio-body">
      <section class="postcard-form">
        <div class="postcard-visit-meta"><strong>${esc(rowName)}</strong><small>${esc(visit.visitedOn || "")} · ${esc(copy.registerDetail)}</small></div>
        <label>${esc(copy.style)}<select data-pc-style>${styleOptions}</select></label>
        <label>${esc(copy.text)}<textarea data-pc-text rows="6" maxlength="${POSTCARD_MAX_TEXT_LENGTH}" placeholder="${esc(copy.textPlaceholder)}"></textarea></label>
        <div class="postcard-char-count" data-pc-count></div>
        <label>${esc(copy.photos)}<input data-pc-photos type="file" accept="image/png,image/jpeg,image/webp,image/*" multiple></label>
        <p class="postcard-help" data-pc-photo-count>${esc(fmt(copy.photoCount, { count: 0, max: 8 }))}</p>
        <p class="postcard-help">${esc(copy.photosHelp)}</p>
        <ul class="postcard-photo-list" data-pc-photo-list></ul>
        <div class="postcard-actions">
          <button type="button" class="v02-primary" data-pc-generate>${esc(copy.generate)}</button>
          <button type="button" class="v02-secondary" data-pc-regenerate hidden>${esc(copy.regenerate)}</button>
          <button type="button" class="v02-secondary" data-pc-download hidden>${esc(copy.download)}</button>
        </div>
        <p class="postcard-status" data-pc-status role="status"></p>
      </section>
      <section class="postcard-preview-pane">
        <div class="postcard-preview-frame"><img data-pc-preview alt="${esc(copy.previewAlt)}"></div>
        <p class="postcard-preview-meta" data-pc-meta></p>
        <p class="postcard-preview-note" data-pc-note>${esc(copy.localNote)}</p>
      </section>
    </div>`;
  const styleSelect = dialog.querySelector("[data-pc-style]");
  const textArea = dialog.querySelector("[data-pc-text]");
  const countNode = dialog.querySelector("[data-pc-count]");
  const photoInput = dialog.querySelector("[data-pc-photos]");
  const photoCount = dialog.querySelector("[data-pc-photo-count]");
  const photoList = dialog.querySelector("[data-pc-photo-list]");
  const previewImage = dialog.querySelector("[data-pc-preview]");
  const metaNode = dialog.querySelector("[data-pc-meta]");
  const noteNode = dialog.querySelector("[data-pc-note]");
  const statusNode = dialog.querySelector("[data-pc-status]");
  const generateButton = dialog.querySelector("[data-pc-generate]");
  const regenerateButton = dialog.querySelector("[data-pc-regenerate]");
  const downloadButton = dialog.querySelector("[data-pc-download]");
  let photos = [];
  let activeJob = null;
  let localToken = 0, serverToken = 0;
  let previewSvg = "", previewWidth = TARGET_CANVAS.width, previewHeight = TARGET_CANVAS.height;
  let serverPreviewUrl = "";

  function normalizeImagesForRequest() {
    return photos.slice(0, POSTCARD_MAX_IMAGES).map((photo, index) => ({ role: photo.role, url: photo.url, order: index + 1 }));
  }
  function textValue() { return textArea.value; }
  function modeForInput() {
    return derivePostcardMode({ images: normalizeImagesForRequest(), userTextRaw: textValue() });
  }
  function setStatus(message, kind = "") {
    statusNode.textContent = message || "";
    statusNode.dataset.state = kind;
  }
  function updateCount() {
    countNode.textContent = fmt(copy.chars, { count: [...textValue()].length, max: POSTCARD_MAX_TEXT_LENGTH });
    photoCount.textContent = fmt(copy.photoCount, { count: photos.length, max: 8 });
  }
  function renderPhotos() {
    photoList.innerHTML = renderPhotoItems(photos, copy);
    updateCount();
  }
  function setPreviewFromRendered(rendered, sourceLabel) {
    previewSvg = rendered.svg;
    previewWidth = rendered.width; previewHeight = rendered.height;
    const dataUrl = svgToDataUrl(rendered.svg);
    previewImage.src = dataUrl;
    window.__FOOD_PASSPORT_POSTCARD_PREVIEW__ = { svg: rendered.svg, width: rendered.width, height: rendered.height, mode: rendered.mode, styleId: rendered.styleId, lines: rendered.lines, textRatio: rendered.textRatio, illustRatio: rendered.illustRatio, source: sourceLabel };
    const style = styleById(rendered.styleId);
    metaNode.textContent = `${style.name[locale] || style.name["zh-CN"]} · ${rendered.mode} · ${fmt(copy.dimensions, { width: rendered.width, height: rendered.height })} · ${sourceLabel}`;
  }
  async function renderLocalPreview() {
    const token = ++localToken;
    try {
      const text = textValue();
      const images = normalizeImagesForRequest();
      let mode = derivePostcardMode({ images, userTextRaw: text });
      if (mode === POSTCARD_MODES.EMPTY) {
        // Keep a styled blank preview for the sample/demo composer.
        previewImage.removeAttribute("src");
        metaNode.textContent = copy.empty;
        noteNode.textContent = copy.localNote;
        return;
      }
      const styleId = normalizeStyleId(styleSelect.value);
      const brandSvg = await loadBrandSvg();
      if (token !== localToken) return;
      const textRatio = mode === POSTCARD_MODES.IMAGE_AND_TEXT ? undefined : null;
      const rendered = renderPostcardSvg({
        styleId, mode, userTextRaw: text,
        baseImageUrl: mode === POSTCARD_MODES.TEXT_ONLY ? "" : images[0].url,
        brandSvg, brandPosition: DEFAULT_BRAND_OVERLAY.position,
        seedText: `${visit.id}|${styleId}|${text}`,
        targetTextRatio: textRatio
      });
      setPreviewFromRendered(rendered, copy.localPreview);
      noteNode.textContent = mode === POSTCARD_MODES.TEXT_ONLY ? copy.localNote : `${copy.localNote} ${copy.imageOnlyNeedText}`;
      serverPreviewUrl = "";
      regenerateButton.hidden = true;
      downloadButton.hidden = false;
      activeJob = null;
    } catch {
      // Empty or unrenderable local draft: keep the form editable.
    }
  }
  async function addPhotoFile(file) {
    if (photos.length >= 8) { setStatus(copy.errorTooMany, "error"); return; }
    try {
      const url = await compressFile(file);
      if (photos.length >= 8) { setStatus(copy.errorTooMany, "error"); return; }
      photos.push({ url, role: "food" });
      renderPhotos();
      await renderLocalPreview();
    } catch { setStatus(copy.errorImage, "error"); }
  }
  async function loadVisitPhoto() {
    if (!visit.photoData || !visit.photoData.startsWith("data:image/")) return;
    try {
      const url = await compressImageDataUrl(visit.photoData).catch(() => visit.photoData);
      photos.push({ url, role: "food" });
      renderPhotos();
      await renderLocalPreview();
    } catch { /* optional */ }
  }
  async function pollJob(jobId, token) {
    const started = Date.now();
    while (Date.now() - started < 60_000 && token === serverToken) {
      const response = await fetch(`/api/v1/postcards/${encodeURIComponent(jobId)}`, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw Object.assign(new Error("job_poll_failed"), { status: response.status });
      const job = await response.json();
      if (job.status === "SUCCEEDED" || job.status === "FAILED") return job;
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    throw Object.assign(new Error("poll_timeout"), { status: 408 });
  }
  async function requestServerGeneration(regenerate = false) {
    if (localOnly) { await renderLocalPreview(); return; }
    const token = ++serverToken;
    const images = normalizeImagesForRequest();
    const text = textValue();
    const mode = derivePostcardMode({ images, userTextRaw: text });
    if (mode === POSTCARD_MODES.EMPTY) { setStatus(copy.pickVisit, "error"); return; }
    const styleId = normalizeStyleId(styleSelect.value);
    const payload = {
      checkin_id: visit.id, style_id: styleId, mode,
      target_canvas: { ...TARGET_CANVAS },
      images, user_text_raw: text,
      brand_overlay: { ...DEFAULT_BRAND_OVERLAY }
    };
    generateButton.disabled = true; regenerateButton.disabled = true;
    setStatus(copy.generating, "busy");
    try {
      const url = regenerate && activeJob?.job_id
        ? `/api/v1/postcards/${encodeURIComponent(activeJob.job_id)}/regenerate`
        : "/api/v1/postcards/generate";
      const response = await fetch(url, {
        method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));
      if ([401, 403, 501, 503].includes(response.status) || data?.error === "postcards_unavailable" || data?.error === "authentication_required") {
        setStatus(copy.errorProvider, "local");
        noteNode.textContent = `${copy.localNote} ${copy.authNote}`;
        await renderLocalPreview();
        return;
      }
      if (response.status === 429 || data?.error === "daily_limit_reached") { setStatus(copy.errorDaily, "error"); return; }
      if (!response.ok && data?.status !== "FAILED") {
        const code = data?.error || "generation_failed";
        setStatus(code === "provider_unavailable" ? copy.errorProvider : code === "provider_no_image" || code === "provider_safety_blocked" ? copy.errorGeneration : copy.errorGeneration, "error");
        await renderLocalPreview();
        return;
      }
      let job = data;
      if (!job.status || job.status === "PENDING" || job.status === "PROCESSING") {
        const jobId = job.job_id || job.jobId;
        if (jobId) job = await pollJob(jobId, token);
      }
      if (token !== serverToken) return;
      if (job.status === "SUCCEEDED") {
        activeJob = job;
        const result = job.result || {};
        const hasSvgUrl = Boolean(result.image_url);
        if (hasSvgUrl) {
          // Cache-bust each new job; image is same-origin authenticated.
          previewImage.src = `${result.image_url}?t=${encodeURIComponent(job.job_id || Date.now())}`;
          serverPreviewUrl = previewImage.src;
          previewWidth = result.width || TARGET_CANVAS.width;
          previewHeight = result.height || TARGET_CANVAS.height;
          const style = styleById(result.style_id || styleId);
          metaNode.textContent = `${style.name[locale] || style.name["zh-CN"]} · ${result.mode} · ${fmt(copy.dimensions, { width: previewWidth, height: previewHeight })} · ${copy.serverPreview}`;
          noteNode.textContent = `${copy.serverNote}${job.degraded ? ` (${job.fallback_reason || "fallback"})` : ""}`;
          regenerateButton.hidden = false;
          downloadButton.hidden = false;
          setStatus("", "");
        }
      } else if (job.status === "FAILED") {
        const code = job.error || "";
        setStatus(code === "provider_no_image" || code === "provider_safety_blocked" ? copy.errorGeneration :
          code === "provider_unavailable" || code === "provider_rate_limited" ? copy.errorProvider : copy.errorGeneration, "error");
        await renderLocalPreview();
      }
    } catch (error) {
      if (token !== serverToken) return;
      setStatus(error?.message === "poll_timeout" ? copy.pollTimeout : copy.errorProvider, "error");
      await renderLocalPreview();
    } finally {
      if (token === serverToken) { generateButton.disabled = false; regenerateButton.disabled = false; }
    }
  }

  styleSelect.addEventListener("change", async () => {
    const styleId = normalizeStyleId(styleSelect.value);
    if (persist) {
      try {
        await persist((current) => ({ ...current, settings: { ...(current.settings || {}), postcardStyleId: styleId } }));
        toast?.(copy.savedStyle);
      } catch { /* preference save failure does not block preview */ }
    }
    await renderLocalPreview();
  });
  textArea.addEventListener("input", () => { updateCount(); void renderLocalPreview(); });
  photoInput.addEventListener("change", async () => {
    const files = [...(photoInput.files || [])];
    photoInput.value = "";
    for (const file of files) {
      if (photos.length >= 8) { setStatus(copy.errorTooMany, "error"); break; }
      await addPhotoFile(file);
    }
  });
  photoList.addEventListener("click", async (event) => {
    const removeIndex = event.target.closest("[data-photo-remove]")?.dataset.photoRemove;
    if (removeIndex == null) return;
    photos.splice(Number(removeIndex), 1);
    renderPhotos();
    await renderLocalPreview();
  });
  photoList.addEventListener("change", async (event) => {
    const select = event.target.closest("[data-photo-role]");
    if (!select) return;
    const index = Number(select.dataset.photoRole);
    if (photos[index]) photos[index].role = select.value;
    await renderLocalPreview();
  });
  generateButton.addEventListener("click", () => {
    if (localOnly) { void renderLocalPreview(); return; }
    void requestServerGeneration(false);
  });
  regenerateButton.addEventListener("click", () => void requestServerGeneration(true));
  downloadButton.addEventListener("click", async () => {
    try {
      const source = serverPreviewUrl || svgToDataUrl(previewSvg);
      if (!source) return;
      const blob = await svgImageToPngBlob(source, previewWidth, previewHeight);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = `culipassia-postcard-${visit.id || "preview"}.png`;
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch { setStatus(copy.errorGeneration, "error"); }
  });
  dialog.querySelector("[data-pc-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); dialog.close(); });
  dialog.addEventListener("close", () => { localToken++; serverToken++; dialog.remove(); onClose?.(); });

  textArea.value = visit.note || (visit.demo ? copy.demoVisitNote : "");
  if (localOnly) regenerateButton.hidden = true;
  renderPhotos();
  updateCount();
  document.body.append(dialog);
  dialog.showModal();
  if (visit.photoData) void loadVisitPhoto();
  else void renderLocalPreview();
  return dialog;
}

export function bindPostcardCard({ card, view, user, locale, visits = [], rows = [], getUser = () => user, persist, requireAccount, toast, onStyleSaved, localOnly = false }) {
  if (!card) return;
  const copy = postcardCopy(locale);
  const styleSelect = card.querySelector("[data-postcard-style-select]");
  styleSelect?.addEventListener("change", async () => {
    const styleId = normalizeStyleId(styleSelect.value);
    try {
      if (persist) await persist((current) => ({ ...current, settings: { ...(current.settings || {}), postcardStyleId: styleId } }));
      toast?.(copy.savedStyle);
      onStyleSaved?.(styleId);
    } catch { /* keep UI usable */ }
  });
  const openVisit = (visit) => {
    if (!visit) return;
    const row = rows.find((item) => item.id === visit.restaurantId) || null;
    openPostcardStudio({
      visit, row, user: getUser(), locale, rows, getUser, persist, requireAccount,
      toast: toast || (() => {}), localOnly
    });
  };
  const latest = [...visits].reverse()[0] || null;
  card.querySelector("[data-postcard-open='latest']")?.addEventListener("click", () => {
    if (!latest) return;
    if (requireAccount && !requireAccount()) return;
    openVisit(latest);
  });
  card.querySelector("[data-postcard-open='sample']")?.addEventListener("click", () => {
    openVisit({
      id: "demo-postcard", restaurantId: "demo-restaurant", visitedOn: new Date().toISOString().slice(0, 10),
      note: copy.demoVisitNote, demo: true
    });
  });
  for (const button of card.querySelectorAll("[data-postcard-visit]")) {
    button.addEventListener("click", () => {
      const visit = visits.find((item) => item.id === button.dataset.postcardVisit);
      if (!visit) return;
      if (requireAccount && !requireAccount()) return;
      openVisit(visit);
    });
  }
  if (view) {
    const dialog = view.querySelector("#mine-visits");
    if (dialog) {
      getVisitButtons(dialog, visits, openVisit, requireAccount);
    }
  }
}
function getVisitButtons(dialog, visits, openVisit, requireAccount) {
  for (const button of dialog.querySelectorAll("[data-postcard-visit]")) {
    button.addEventListener("click", () => {
      const visit = visits.find((item) => item.id === button.dataset.postcardVisit);
      if (!visit) return;
      if (requireAccount && !requireAccount()) return;
      openVisit(visit);
    });
  }
}
