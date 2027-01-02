// Food Travel Postcards V1.0 – check-in ceremony and finished-postcard viewer.
// The check-in flow never asks for a style or photo role: it reads the user's
// saved default style and automatically prepares a finished postcard when a
// photo and/or note was supplied. Demo Mode renders locally only and clearly
// states that no real AI image generation was used.

import {
  BRAND_OVERLAY_ASSET, DEFAULT_BRAND_OVERLAY, POSTCARD_MAX_IMAGES, POSTCARD_MODES,
  POSTCARD_STYLES, TARGET_CANVAS, derivePostcardMode, normalizeStyleId, styleById
} from "./contract.mjs";
import { renderPostcardSvg, svgToDataUrl, backgroundVariantFor } from "./render.mjs";
import { removePostcardFavorite, upsertPostcardFavorite } from "../passport/model.mjs";

const COPY = {
  "zh-CN": {
    cardTitle: "美食旅行明信片",
    action: "明信片",
    openPostcard: "查看明信片",
    cardHelp: "每一次打卡，都可能成为一张值得收藏的美食旅行明信片。",
    flowHint: "打卡时添加照片或写下感想，会自动生成明信片；无需在打卡页选择风格或分类照片。",
    defaultStyle: "明信片默认风格",
    styleHint: "打卡成功后将自动使用此风格生成明信片。",
    savedStyle: "默认风格已保存",
    savedTitle: "收藏的明信片",
    galleryEmpty: "还没有收藏的明信片。打卡生成后点击「收藏」，就会出现在这里。",
    viewPostcard: "查看明信片",
    noPostcard: "这次打卡没有照片或感想，因此没有生成明信片。",
    viewerTitle: "我的美食旅行明信片",
    viewerKicker: "CULIPASSIA · FOOD TRAVEL POSTCARD",
    close: "关闭",
    previewAlt: "美食旅行明信片成品",
    ceremonyKicker: "CULIPASSIA · CHECK-IN",
    ceremonyTitle: "打卡成功！",
    ceremonySubtitle: "这一刻已经收进你的美食护照。",
    ceremonyUnlocked: "已解锁新的护照册",
    ceremonyStamps: "获得 {count} 枚新印章",
    ceremonyEmpty: "这次没有添加照片或感想，因此不生成明信片；打卡与印章权益已保存。",
    claimStamp: "盖章",
    photoRemove: "移除这张照片",
    photoTooMany: "最多可添加 4 张照片。",
    done: "完成",
    preparing: "正在为你制作明信片…",
    regenerating: "正在重新生成…",
    resultReadyNote: "你的美食旅行明信片已完成。",
    localNote: "本地排版模拟生成 · 未使用真实 AI",
    localSimulationNote: "演示模式：本地排版模拟生成，未使用真实 AI。",
    localFallbackNote: "当前由本地排版生成，未使用真实 AI 生图。",
    saveImage: "保存图片",
    share: "分享",
    favorite: "收藏",
    favorited: "已收藏",
    regenerate: "重新生成",
    skipPostcard: "跳过明信片",
    retry: "重试",
    savedToast: "已收藏明信片。",
    removedToast: "已取消收藏明信片。",
    shareTitle: "我的 Culipassia 美食旅行明信片",
    shareText: "来自 Culipassia 的美食旅行明信片。",
    shareDone: "已打开系统分享。",
    shareFallback: "当前浏览器不支持系统分享，已为你保存图片，可用于分享。",
    saveFailed: "保存图片失败，请重试。",
    errorDaily: "今日生成次数已达上限，请稍后再试；打卡与印章权益不受影响。",
    errorGeneration: "本次未能生成明信片，打卡与印章权益已保存。",
    errorRegenerate: "重新生成失败，已保留当前明信片。",
    errorEmpty: "没有可生成明信片的内容。",
    errorBudget: "今日明信片服务额度已用完，请稍后再试。",
    errorConcurrency: "已有一张明信片正在生成，请稍候完成后再试。",
    errorRestricted: "当前测试环境尚未向此账户开放 AI 明信片生成。",
    errorConsent: "请先阅读照片处理说明后再生成明信片。",
    errorBusy: "明信片生成任务暂时不可用，请稍后再试。",
    deleteSaved: "删除",
    deleteConfirm: "确定删除这张云端明信片？删除后其他设备也将无法查看，且无法恢复。",
    deleteFailed: "删除失败，请稍后重试。",
    deletedToast: "明信片已删除。",
    photoPrivacyNotice: "照片仅保存在本设备；生成明信片时会临时发送至 AI 服务绘制插画，不会保存原始照片。收藏的成品将私密保存到账户云端，可随时删除。",
    privacyLink: "隐私政策"
  },
  "ja-JP": {
    cardTitle: "フードトラベル ポストカード",
    action: "ポストカード",
    openPostcard: "ポストカードを見る",
    cardHelp: "訪問のたびに、記念に残したい旅のポストカードになります。",
    flowHint: "訪問時に写真を追加するか感想を書くと、自動でポストカードを生成します。訪問画面でのスタイル選択や写真分類は不要です。",
    defaultStyle: "ポストカードの標準スタイル",
    styleHint: "訪問記録の保存後、このスタイルで自動的に生成されます。",
    savedStyle: "標準スタイルを保存しました",
    savedTitle: "お気に入りのポストカード",
    galleryEmpty: "お気に入りのポストカードはまだありません。生成後に「お気に入り」を押すとここに表示されます。",
    viewPostcard: "ポストカードを見る",
    noPostcard: "今回は写真も感想もないため、ポストカードは生成されません。",
    viewerTitle: "マイ・フードトラベル ポストカード",
    viewerKicker: "CULIPASSIA · FOOD TRAVEL POSTCARD",
    close: "閉じる",
    previewAlt: "フードトラベル ポストカードの完成イメージ",
    ceremonyKicker: "CULIPASSIA · CHECK-IN",
    ceremonyTitle: "チェックイン完了！",
    ceremonySubtitle: "この瞬間をフードパスポートに記録しました。",
    ceremonyUnlocked: "新しいパスポートを獲得しました",
    ceremonyStamps: "新しいスタンプを {count} 個獲得",
    ceremonyEmpty: "写真も感想もないため、ポストカードは生成しません。訪問記録とスタンプの権利は保存されています。",
    claimStamp: "押印",
    photoRemove: "この写真を削除",
    photoTooMany: "写真は最大 4 枚まで追加できます。",
    done: "完了",
    preparing: "ポストカードを作成しています…",
    regenerating: "再生成しています…",
    resultReadyNote: "フードトラベル ポストカードが完成しました。",
    localNote: "ローカルレイアウトによる模擬生成 · 実際の AI は未使用",
    localSimulationNote: "デモモード：ローカルレイアウトで模擬生成しており、実際の AI は使用していません。",
    localFallbackNote: "現在はローカルレイアウトで生成しており、実際の AI 画像生成は使用していません。",
    saveImage: "画像を保存",
    share: "共有",
    favorite: "お気に入り",
    favorited: "お気に入り済み",
    regenerate: "再生成",
    skipPostcard: "ポストカードをスキップ",
    retry: "再試行",
    savedToast: "ポストカードをお気に入りに追加しました。",
    removedToast: "ポストカードをお気に入りから外しました。",
    shareTitle: "Culipassia フードトラベル ポストカード",
    shareText: "Culipassia のフードトラベル ポストカードです。",
    shareDone: "共有画面を開きました。",
    shareFallback: "このブラウザはシステム共有に対応していないため、画像を保存しました。保存した画像を共有できます。",
    saveFailed: "画像を保存できませんでした。もう一度お試しください。",
    errorDaily: "本日の生成回数上限に達しました。後でもう一度お試しください。訪問記録とスタンプの権利は影響を受けません。",
    errorGeneration: "今回はポストカードを生成できませんでした。訪問記録とスタンプの権利は保存されています。",
    errorRegenerate: "再生成に失敗しました。現在のポストカードを保持しています。",
    errorEmpty: "生成できる内容がありません。",
    errorBudget: "本日のポストカード生成枠を使い切りました。後でもう一度お試しください。",
    errorConcurrency: "別のポストカードを生成中です。完了してから再度お試しください。",
    errorRestricted: "このテスト環境では、このアカウントの AI ポストカード生成はまだ許可されていません。",
    errorConsent: "写真の取り扱いについて確認してから生成してください。",
    errorBusy: "ポストカード生成を一時的に利用できません。後でもう一度お試しください。",
    deleteSaved: "削除",
    deleteConfirm: "このクラウドのポストカードを削除しますか？他の端末からも表示できなくなり、元に戻せません。",
    deleteFailed: "削除に失敗しました。後でもう一度お試しください。",
    deletedToast: "ポストカードを削除しました。",
    photoPrivacyNotice: "写真はこの端末にのみ保存されます。ポストカード生成時のみ AI サービスへ一時的に送信し、元の写真は保存しません。お気に入りの完成品はアカウントのクラウドに非公開で保存され、いつでも削除できます。",
    privacyLink: "プライバシーポリシー"
  },
  "en-US": {
    cardTitle: "Food Travel Postcards",
    action: "Postcard",
    openPostcard: "View postcard",
    cardHelp: "Every check-in can become a collectible food travel postcard.",
    flowHint: "Add a photo or write a note when you check in, and a postcard is created automatically. No style choice or photo sorting is needed during check-in.",
    defaultStyle: "Default postcard style",
    styleHint: "Your next check-in postcard will use this style automatically.",
    savedStyle: "Default style saved",
    savedTitle: "Saved postcards",
    galleryEmpty: "No saved postcards yet. After a check-in creates one, tap Save to collect it here.",
    viewPostcard: "View postcard",
    noPostcard: "This check-in had no photo or note, so no postcard was created.",
    viewerTitle: "My Food Travel Postcard",
    viewerKicker: "CULIPASSIA · FOOD TRAVEL POSTCARD",
    close: "Close",
    previewAlt: "Finished food travel postcard",
    ceremonyKicker: "CULIPASSIA · CHECK-IN",
    ceremonyTitle: "Check-in complete!",
    ceremonySubtitle: "This moment is now part of your food passport.",
    ceremonyUnlocked: "A new passport was unlocked",
    ceremonyStamps: "{count} new stamp(s) earned",
    ceremonyEmpty: "No photo or note was added, so no postcard is created. Your check-in and stamp rights are saved.",
    claimStamp: "Stamp",
    photoRemove: "Remove this photo",
    photoTooMany: "You can add up to 4 photos.",
    done: "Done",
    preparing: "Preparing your postcard…",
    regenerating: "Regenerating…",
    resultReadyNote: "Your food travel postcard is ready.",
    localNote: "Local layout simulation · no real AI used",
    localSimulationNote: "Demo mode: simulated with local layout; no real AI was used.",
    localFallbackNote: "Generated with local layout; no real AI image generation was used.",
    saveImage: "Save image",
    share: "Share",
    favorite: "Save",
    favorited: "Saved",
    regenerate: "Regenerate",
    skipPostcard: "Skip postcard",
    retry: "Try again",
    savedToast: "Postcard saved to your collection.",
    removedToast: "Postcard removed from your collection.",
    shareTitle: "My Culipassia Food Travel Postcard",
    shareText: "A Food Travel Postcard from Culipassia.",
    shareDone: "System share opened.",
    shareFallback: "System sharing isn't available, so the image was saved for you to share.",
    saveFailed: "Could not save the image. Please try again.",
    errorDaily: "Today's generation limit has been reached. Please try later; your check-in and stamp rights are unaffected.",
    errorGeneration: "The postcard could not be generated this time. Your check-in and stamp rights are saved.",
    errorRegenerate: "Regeneration failed. The current postcard was kept.",
    errorEmpty: "There is nothing to generate a postcard from.",
    errorBudget: "Today's postcard service budget is exhausted. Please try again later.",
    errorConcurrency: "Another postcard is already being generated. Please wait for it to finish.",
    errorRestricted: "AI postcard generation is not enabled for this account in the current test environment.",
    errorConsent: "Please review the photo processing notice before generating a postcard.",
    errorBusy: "Postcard generation is temporarily unavailable. Please try again later.",
    deleteSaved: "Delete",
    deleteConfirm: "Delete this cloud postcard? It will disappear on other devices and cannot be recovered.",
    deleteFailed: "Could not delete the postcard. Please try again.",
    deletedToast: "Postcard deleted.",
    photoPrivacyNotice: "Photos stay on this device. During postcard creation they are sent temporarily to the AI service to paint the illustration; original photos are not stored. Saved postcards are kept privately in your account cloud and can be deleted at any time.",
    privacyLink: "Privacy policy"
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
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

export async function svgImageToPngBlob(imageSource, width, height) {
  const image = new Image();
  await new Promise((resolve, reject) => {
    image.onload = resolve; image.onerror = () => reject(new Error("image_load_failed"));
    image.crossOrigin = "anonymous";
    image.src = imageSource;
  });
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff"; context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("png_encode_failed")), "image/png"));
}

function visitPhotos(visit) {
  const list = Array.isArray(visit?.photos) && visit.photos.length
    ? visit.photos
    : (visit?.photoData ? [visit.photoData] : []);
  return list.filter((photo) => typeof photo === "string" && photo.startsWith("data:image/")).slice(0, POSTCARD_MAX_IMAGES);
}
function visitMode(visit) {
  const images = visitPhotos(visit).map((url) => ({ role: "food", url }));
  return derivePostcardMode({ images, userTextRaw: visit?.note || "" });
}

function resultPaneMarkup(copy, { variant = "viewer" } = {}) {
  const ceremony = variant === "ceremony";
  return `<section class="postcard-result-pane" data-postcard-pane>
    <div class="postcard-result-frame" data-postcard-frame>
      <img data-postcard-preview alt="${esc(copy.previewAlt)}" hidden>
      <div class="postcard-result-loading" data-postcard-loading>
        <span class="postcard-spinner" aria-hidden="true"></span>
        <p data-postcard-loading-text>${esc(copy.preparing)}</p>
      </div>
    </div>
    <p class="postcard-result-note" data-postcard-note hidden></p>
    <p class="postcard-result-status" data-postcard-status role="status"></p>
    <div class="postcard-result-error" data-postcard-error hidden>
      <p data-postcard-error-text></p>
    </div>
    <div class="postcard-result-actions${ceremony ? " is-ceremony" : ""}" data-postcard-actions hidden>
      ${ceremony ? "" : `<button type="button" class="v02-primary" data-postcard-save>${esc(copy.saveImage)}</button>`}
      <button type="button" class="${ceremony ? "v02-secondary" : "v02-secondary"}" data-postcard-share>${esc(copy.share)}</button>
      <button type="button" class="v02-secondary" data-postcard-favorite aria-pressed="false">${esc(copy.favorite)}</button>
      ${ceremony ? "" : `<button type="button" class="v02-secondary" data-postcard-regenerate>${esc(copy.regenerate)}</button>`}
    </div>
  </section>`;
}

function createPostcardResultController({
  root, visit, row = null, locale, getUser, persist, toast = () => {},
  localOnly = false, initialStyleId = null, initialGeneration = 0, onCollectionChanged = null
}) {
  const copy = postcardCopy(locale);
  const styleId = normalizeStyleId(initialStyleId || getUser()?.settings?.postcardStyleId);
  const previewImage = root.querySelector("[data-postcard-preview]");
  const frame = root.querySelector("[data-postcard-frame]");
  const loadingNode = root.querySelector("[data-postcard-loading]");
  const loadingText = root.querySelector("[data-postcard-loading-text]");
  const noteNode = root.querySelector("[data-postcard-note]");
  const statusNode = root.querySelector("[data-postcard-status]");
  const errorBox = root.querySelector("[data-postcard-error]");
  const errorText = root.querySelector("[data-postcard-error-text]");
  const actions = root.querySelector("[data-postcard-actions]");
  const saveButton = root.querySelector("[data-postcard-save]");
  const shareButton = root.querySelector("[data-postcard-share]");
  const favoriteButton = root.querySelector("[data-postcard-favorite]");
  const regenerateButton = root.querySelector("[data-postcard-regenerate]");

  let mode = visitMode(visit);
  let generation = Number.isInteger(initialGeneration) && initialGeneration >= 0 ? initialGeneration : 0;
  let destroyed = false, token = 0, loading = false, hasResult = false;
  let errorState = false, errorMessage = "", statusMessage = "", statusKind = "";
  let previewSvg = "", previewWidth = TARGET_CANVAS.width, previewHeight = TARGET_CANVAS.height;
  let previewLines = [], textRatio = null, illustRatio = null;
  let serverPreviewUrl = "", previewSourceUrl = "", activeJob = null, localFallback = false;
  let pendingClientRequestId = null, cloudJobId = null;
  let shareBusy = false, saveBusy = false, completedGeneration = -1;

  function isFavorite() {
    return (getUser()?.postcards || []).some((item) => item?.visitId === visit.id);
  }
  function setStatus(message, kind = "") {
    statusMessage = message || "";
    statusKind = kind;
    if (statusNode) { statusNode.textContent = statusMessage; statusNode.dataset.state = kind; }
  }
  function publishPreview(source) {
    if (!hasResult) return;
    window.__FOOD_PASSPORT_POSTCARD_PREVIEW__ = {
      svg: previewSvg, width: previewWidth, height: previewHeight, mode, styleId,
      lines: previewLines, textRatio, illustRatio, source: source || (localOnly ? "local" : "cloud"),
      visitId: visit.id, generation, favorite: isFavorite(), photoCount: visitPhotos(visit).length
    };
  }
  function renderState() {
    if (destroyed) return;
    if (loadingNode) loadingNode.hidden = !loading;
    if (loadingText) loadingText.textContent = copy.preparing;
    if (frame) frame.classList.toggle("is-loading", loading);
    if (previewImage) previewImage.hidden = !hasResult;
    if (errorBox) errorBox.hidden = !errorState || loading;
    if (errorText) errorText.textContent = errorMessage;
    if (actions) actions.hidden = !hasResult;
    for (const button of [saveButton, shareButton, favoriteButton, regenerateButton]) {
      if (button) button.disabled = loading || shareBusy || saveBusy;
    }
    if (favoriteButton) {
      const favorite = isFavorite();
      favoriteButton.textContent = favorite ? copy.favorited : copy.favorite;
      favoriteButton.setAttribute("aria-pressed", String(favorite));
    }
    if (noteNode) {
      const note = !hasResult ? "" : (localOnly ? copy.localSimulationNote
        : (localFallback ? copy.localFallbackNote : copy.resultReadyNote));
      noteNode.hidden = !note;
      noteNode.textContent = note;
    }
    if (statusNode) { statusNode.textContent = statusMessage; statusNode.dataset.state = statusKind; }
    if (root) root.dataset.state = loading ? "loading" : errorState ? "error" : hasResult ? "ready" : "idle";
  }
  function failGeneration(code, regenerate) {
    const messages = {
      daily_limit_reached: copy.errorDaily, concurrency_limit_reached: copy.errorConcurrency,
      image_generation_restricted: copy.errorRestricted, photo_consent_required: copy.errorConsent,
      budget_exhausted: copy.errorBudget, postcards_unavailable: copy.errorBusy,
      postcard_storage_unavailable: copy.errorBusy, generation_failed: copy.errorGeneration
    };
    const message = messages[code] || copy.errorGeneration;
    if (hasResult && regenerate) {
      setStatus(copy.errorRegenerate, "error");
      return;
    }
    errorState = true;
    errorMessage = message;
    setStatus("", "");
  }

  async function renderLocalPreview({ immediate = false } = {}) {
    const myToken = token;
    const delay = immediate ? 0 : Math.max(0, Number(globalThis.__FOOD_PASSPORT_POSTCARD_TEST_DELAY__ ?? 260));
    if (delay) await wait(delay);
    if (myToken !== token || destroyed) return;
    if (globalThis.__FOOD_PASSPORT_POSTCARD_FORCE_ERROR__ === true) throw new Error("forced_postcard_error");
    const brandSvg = await loadBrandSvg();
    if (myToken !== token || destroyed) return;
    const photoUrls = [];
    for (const photo of visitPhotos(visit)) {
      const url = await compressImageDataUrl(photo).catch(() => photo);
      if (myToken !== token || destroyed) return;
      if (typeof url === "string" && url.startsWith("data:image/")) photoUrls.push(url);
    }
    const images = photoUrls.map((url) => ({ role: "food", url }));
    mode = derivePostcardMode({ images, userTextRaw: visit.note || "" });
    if (mode === POSTCARD_MODES.EMPTY) throw new Error("empty_postcard");
    const baseVariant = backgroundVariantFor(styleId, visit.id);
    const backgroundVariant = (baseVariant + generation) % 4;
    const rendered = renderPostcardSvg({
      styleId, mode, userTextRaw: visit.note || "",
      baseImageUrls: mode === POSTCARD_MODES.TEXT_ONLY ? [] : photoUrls,
      brandSvg, brandPosition: DEFAULT_BRAND_OVERLAY.position,
      locale, backgroundVariant, seedText: `${visit.id}|${generation}`,
      simulationVariant: mode === POSTCARD_MODES.TEXT_ONLY ? null : generation
    });
    if (myToken !== token || destroyed) return;
    previewSvg = rendered.svg;
    previewWidth = rendered.width; previewHeight = rendered.height;
    previewLines = rendered.lines; textRatio = rendered.textRatio; illustRatio = rendered.illustRatio;
    previewSourceUrl = svgToDataUrl(rendered.svg);
    serverPreviewUrl = ""; activeJob = null;
    previewImage.src = previewSourceUrl;
    hasResult = true; errorState = false; errorMessage = ""; completedGeneration = generation;
    setStatus("", "");
    publishPreview("local");
  }

  async function pollJob(jobId, myToken) {
    const started = Date.now();
    while (Date.now() - started < 60_000 && myToken === token && !destroyed) {
      const response = await fetch(`/api/v1/postcards/${encodeURIComponent(jobId)}`, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw Object.assign(new Error("job_poll_failed"), { status: response.status });
      const job = await response.json();
      if (job.status === "SUCCEEDED" || job.status === "FAILED") return job;
      await wait(700);
    }
    throw Object.assign(new Error("poll_timeout"), { status: 408 });
  }

  function applyCompletedJob(job) {
    if (!job || job.status !== "SUCCEEDED") throw new Error(job?.error || "generation_failed");
    activeJob = job;
    cloudJobId = job.job_id || job.jobId || null;
    const result = job.result || {};
    if (!result.image_url) throw new Error("missing_result_image");
    serverPreviewUrl = `${result.image_url}?t=${encodeURIComponent(job.job_id || Date.now())}`;
    previewSourceUrl = serverPreviewUrl;
    previewWidth = result.width || TARGET_CANVAS.width;
    previewHeight = result.height || TARGET_CANVAS.height;
    previewSvg = ""; previewLines = []; textRatio = result.text_ratio ?? null; illustRatio = result.illust_ratio ?? null;
    mode = result.mode || mode;
    previewImage.src = serverPreviewUrl;
    hasResult = true; errorState = false; errorMessage = ""; localFallback = false; completedGeneration = generation;
    setStatus("", "");
    publishPreview("cloud");
  }

  async function fetchCloudJob(jobId, myToken) {
    const response = await fetch(`/api/v1/postcards/${encodeURIComponent(jobId)}`, { credentials: "same-origin", cache: "no-store" });
    if (myToken !== token || destroyed) return null;
    if (response.status === 404) return null;
    if (!response.ok) throw Object.assign(new Error("job_poll_failed"), { status: response.status });
    return response.json();
  }

  async function recoverExistingJob(myToken) {
    // Reconnect recovery: reuse a saved job, an in-flight job, or a finished
    // job for this visit instead of charging for a duplicate generation.
    const savedJobId = (getUser()?.postcards || []).find((item) => item?.visitId === visit.id)?.jobId || null;
    if (savedJobId) {
      const existing = await fetchCloudJob(savedJobId, myToken);
      if (myToken !== token || destroyed) return true;
      if (existing) {
        let job = existing;
        if (["PENDING", "PROCESSING"].includes(job.status)) job = await pollJob(savedJobId, myToken);
        if (myToken !== token || destroyed) return true;
        if (job.status === "SUCCEEDED") { applyCompletedJob(job); return true; }
      }
    }
    const response = await fetch(`/api/v1/postcards?checkin_id=${encodeURIComponent(visit.id)}&limit=10`, {
      credentials: "same-origin", cache: "no-store"
    });
    if (myToken !== token || destroyed) return true;
    if (!response.ok) return false;
    const data = await response.json().catch(() => ({}));
    if (myToken !== token || destroyed) return true;
    const jobs = Array.isArray(data.jobs) ? data.jobs : [];
    const active = jobs.find((job) => ["PENDING", "PROCESSING"].includes(job.status));
    if (active?.job_id) {
      const done = await pollJob(active.job_id, myToken);
      if (myToken !== token || destroyed) return true;
      if (done.status === "SUCCEEDED") { applyCompletedJob(done); return true; }
      throw new Error(done.error || "generation_failed");
    }
    const succeeded = jobs.find((job) => job.status === "SUCCEEDED" && job.result?.image_url);
    if (succeeded) { applyCompletedJob(succeeded); return true; }
    return false;
  }

  async function requestServerGeneration(regenerate, myToken) {
    if (!regenerate) {
      const recovered = await recoverExistingJob(myToken);
      if (myToken !== token || destroyed || recovered) return;
    }
    const images = [];
    const photos = visitPhotos(visit);
    for (let index = 0; index < photos.length; index++) {
      const url = await compressImageDataUrl(photos[index]).catch(() => photos[index]);
      if (myToken !== token || destroyed) return;
      if (typeof url === "string" && url.startsWith("data:image/")) images.push({ role: "food", url, order: index + 1 });
    }
    mode = derivePostcardMode({ images, userTextRaw: visit.note || "" });
    if (mode === POSTCARD_MODES.EMPTY) throw new Error("empty_postcard");
    if (regenerate) pendingClientRequestId = null;
    if (!pendingClientRequestId) {
      const suffix = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      pendingClientRequestId = `req-${String(visit.id).replace(/[^A-Za-z0-9._:-]/g, "-").slice(0, 48)}-${generation}-${suffix}`.slice(0, 100);
    }
    const payload = {
      checkin_id: visit.id, style_id: styleId, mode,
      target_canvas: { ...TARGET_CANVAS }, images, user_text_raw: visit.note || "",
      brand_overlay: { ...DEFAULT_BRAND_OVERLAY }, locale,
      photo_processing_consent: images.length > 0 ? true : undefined,
      client_request_id: pendingClientRequestId
    };
    const url = regenerate && activeJob?.job_id
      ? `/api/v1/postcards/${encodeURIComponent(activeJob.job_id)}/regenerate`
      : "/api/v1/postcards/generate";
    let response;
    try {
      response = await fetch(url, {
        method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
      });
    } catch (error) {
      // Keep pendingClientRequestId so a retry can be idempotent.
      throw error;
    }
    const data = await response.json().catch(() => ({}));
    if (myToken !== token || destroyed) return;
    const code = data?.error;
    if (response.status === 403 && code === "image_generation_restricted") throw new Error(code);
    if (response.status === 400 && ["photo_consent_required", "reference_images_required"].includes(code)) throw new Error(code);
    if (response.status === 429 || ["daily_limit_reached", "concurrency_limit_reached"].includes(code)) throw new Error(code || "daily_limit_reached");
    if (response.status === 402 || code === "budget_exhausted") throw new Error("budget_exhausted");
    if ([401, 501, 503].includes(response.status) || ["postcards_unavailable", "authentication_required", "postcards_not_configured"].includes(code)) {
      localFallback = true;
      await renderLocalPreview({ immediate: true });
      return;
    }
    if (code === "postcard_storage_unavailable") throw new Error(code);
    if (!response.ok && data?.status !== "FAILED") throw new Error(code || "generation_failed");
    let job = data;
    if (!job.status || job.status === "PENDING" || job.status === "PROCESSING") {
      const jobId = job.job_id || job.jobId;
      if (jobId) job = await pollJob(jobId, myToken);
    }
    if (myToken !== token || destroyed) return;
    if (job.status !== "SUCCEEDED") throw new Error(job.error || "generation_failed");
    pendingClientRequestId = null;
    applyCompletedJob(job);
  }

  async function requestGeneration(regenerate = false) {
    if (loading || destroyed) return;
    if (regenerate) generation += 1;
    const myToken = ++token;
    loading = true; errorState = false; errorMessage = ""; setStatus("", ""); renderState();
    try {
      if (localOnly) { await renderLocalPreview(); return; }
      await requestServerGeneration(regenerate, myToken);
    } catch (error) {
      if (myToken !== token || destroyed) return;
      failGeneration(error?.message || "generation_failed", regenerate);
    } finally {
      if (myToken === token && !destroyed) {
        loading = false;
        renderState();
        if (regenerate && hasResult && completedGeneration === generation && isFavorite()) await syncFavoriteRecord();
        publishPreview(localOnly ? "local" : (serverPreviewUrl ? "cloud" : "local"));
      }
    }
  }

  async function syncFavoriteToCloud(jobId) {
    if (localOnly || !jobId) return jobId || null;
    const response = await fetch(`/api/v1/postcards/${encodeURIComponent(jobId)}/favorite`, {
      method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visit_id: visit.id, restaurant_id: visit.restaurantId || null, style_id: styleId, mode, generation })
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data?.error || "favorite_failed");
    }
    return jobId;
  }

  async function syncFavoriteRecord() {
    try {
      let jobId = cloudJobId || activeJob?.job_id || null;
      if (jobId) {
        try { await syncFavoriteToCloud(jobId); } catch { /* local favorite still records the moment */ }
      }
      await persist((current) => upsertPostcardFavorite(current, {
        visitId: visit.id, restaurantId: visit.restaurantId, styleId, mode, generation, jobId: jobId || undefined
      }));
      onCollectionChanged?.();
    } catch { /* favorite metadata failure never blocks the postcard */ }
  }

  async function toggleFavorite() {
    if (loading || destroyed) return;
    const favorite = isFavorite();
    try {
      const jobId = cloudJobId || activeJob?.job_id || activeJob?.jobId || null;
      if (favorite) {
        if (!localOnly && jobId) {
          const response = await fetch(`/api/v1/postcards/${encodeURIComponent(jobId)}`, {
            method: "DELETE", credentials: "same-origin", cache: "no-store", redirect: "error"
          });
          if (!response.ok && response.status !== 404) {
            const data = await response.json().catch(() => ({}));
            throw new Error(data?.error || "delete_failed");
          }
        }
        await persist((current) => removePostcardFavorite(current, visit.id));
        cloudJobId = null;
      } else {
        if (!localOnly && jobId) {
          try { await syncFavoriteToCloud(jobId); } catch { /* keep local favorite when cloud sync is temporarily unavailable */ }
        }
        await persist((current) => upsertPostcardFavorite(current, {
          visitId: visit.id, restaurantId: visit.restaurantId, styleId, mode, generation, jobId: jobId || undefined
        }));
      }
      onCollectionChanged?.();
      toast(favorite ? copy.removedToast : copy.savedToast);
      publishPreview(localOnly ? "local" : (serverPreviewUrl ? "cloud" : "local"));
    } catch (error) { setStatus(error?.message === "delete_failed" || error?.message?.includes("storage") ? copy.deleteFailed : copy.saveFailed, "error"); }
    renderState();
  }

  async function currentPngBlob() {
    if (!hasResult) throw new Error("no_result");
    const source = serverPreviewUrl || previewSourceUrl || svgToDataUrl(previewSvg);
    return svgImageToPngBlob(source, previewWidth, previewHeight);
  }
  function filename() {
    const safe = String(visit.id || "preview").replace(/[^A-Za-z0-9._-]+/g, "-");
    return `culipassia-postcard-${safe}.png`;
  }

  async function saveImage() {
    if (loading || saveBusy || !hasResult) return;
    saveBusy = true; renderState();
    try {
      const blob = await currentPngBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = filename();
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setStatus("", "");
    } catch { setStatus(copy.saveFailed, "error"); }
    finally { saveBusy = false; renderState(); }
  }

  function downloadBlob(blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = filename();
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  async function shareImage() {
    if (loading || shareBusy || !hasResult) return;
    shareBusy = true; renderState();
    try {
      const blob = await currentPngBlob();
      const file = new File([blob], filename(), { type: "image/png" });
      const title = copy.shareTitle;
      const text = [row?.name, visit.visitedOn, copy.shareText].filter(Boolean).join(" · ");
      let shared = false, cancelled = false;
      if (typeof navigator.share === "function") {
        try {
          const data = { files: [file], title, text };
          if (typeof navigator.canShare !== "function" || navigator.canShare(data)) {
            await navigator.share(data);
            shared = true;
          }
        } catch (error) {
          if (error?.name === "AbortError") cancelled = true;
        }
      }
      if (cancelled) return;
      if (shared) { setStatus(copy.shareDone, "success"); return; }
      // Share fallback doubles as the save-image path for browsers without system share.
      downloadBlob(blob);
      setStatus(copy.shareFallback, "success");
    } catch {
      setStatus(copy.saveFailed, "error");
    } finally {
      shareBusy = false; renderState();
    }
  }

  saveButton?.addEventListener("click", () => void saveImage());
  shareButton?.addEventListener("click", () => void shareImage());
  favoriteButton?.addEventListener("click", () => void toggleFavorite());
  regenerateButton?.addEventListener("click", () => { if (!loading) void requestGeneration(true); });
  renderState();
  return {
    start() { return requestGeneration(false); },
    regenerate() { return requestGeneration(true); },
    toggleFavorite,
    saveImage,
    shareImage,
    isFavorite,
    destroy() { destroyed = true; token += 1; },
    get result() { return { hasResult, generation, mode, styleId }; }
  };
}

export async function syncCloudPostcardFavorites({ getUser, persist, localOnly = false }) {
  if (localOnly || typeof fetch !== "function") return false;
  let response;
  try {
    response = await fetch("/api/v1/postcards/favorites", { credentials: "same-origin", cache: "no-store" });
  } catch { return false; }
  if (!response.ok) return false;
  const data = await response.json().catch(() => ({}));
  if (!Array.isArray(data.favorites)) return false;
  const cloudByVisit = new Map(data.favorites.filter((item) => item?.visit_id && item?.job_id).map((item) => [item.visit_id, item]));
  const mergeInto = (current) => {
    const before = JSON.stringify(current?.postcards || []);
    let next = current;
    for (const item of Array.isArray(current?.postcards) ? current.postcards : []) {
      if (item?.jobId && !cloudByVisit.has(item.visitId)) next = removePostcardFavorite(next, item.visitId);
    }
    for (const favorite of cloudByVisit.values()) {
      const existing = (next.postcards || []).find((item) => item?.visitId === favorite.visit_id) || null;
      const desired = {
        visitId: favorite.visit_id,
        restaurantId: favorite.restaurant_id || existing?.restaurantId || null,
        styleId: normalizeStyleId(favorite.style_id),
        mode: [POSTCARD_MODES.TEXT_ONLY, POSTCARD_MODES.IMAGE_ONLY, POSTCARD_MODES.IMAGE_AND_TEXT].includes(favorite.mode) ? favorite.mode : (existing?.mode || POSTCARD_MODES.TEXT_ONLY),
        generation: Number.isInteger(favorite.generation) && favorite.generation >= 0 ? favorite.generation : 0,
        jobId: favorite.job_id
      };
      if (!existing || existing.jobId !== desired.jobId || existing.styleId !== desired.styleId || existing.mode !== desired.mode || existing.generation !== desired.generation) {
        next = upsertPostcardFavorite(next, desired);
      }
    }
    const changed = JSON.stringify(next?.postcards || []) !== before;
    return { next: changed ? next : current, changed };
  };
  if (!mergeInto(getUser()).changed) return false;
  let updated = false;
  await persist((current) => { const result = mergeInto(current); updated = result.changed; return result.next; });
  return updated;
}

export async function deleteCloudPostcard(jobId) {
  if (!jobId || typeof fetch !== "function") return true;
  const response = await fetch(`/api/v1/postcards/${encodeURIComponent(jobId)}`, {
    method: "DELETE", credentials: "same-origin", cache: "no-store", redirect: "error"
  });
  if (response.ok || response.status === 404) return true;
  const data = await response.json().catch(() => ({}));
  throw new Error(data?.error || "delete_failed");
}

export function openCheckInCeremony({
  visit, row = null, newAwards = [], unlocked = [], locale, getUser, persist, toast = () => {},
  localOnly = false, onClaimStamp = null, onDone = null
}) {
  if (!visit || document.querySelector("dialog.postcard-ceremony")) return null;
  const copy = postcardCopy(locale);
  const mode = visitMode(visit);
  const user = getUser() || {};
  const pending = (user.awards || []).filter((award) => award.status === "pending");
  const preferred = pending.find((award) => newAwards.some((item) => item?.id === award.id)) || pending[0] || null;
  const newAwardCount = Math.max(0, newAwards.length || 0);
  const dialog = document.createElement("dialog");
  dialog.id = "v02-checkin-ceremony";
  dialog.className = "postcard-ceremony";
  dialog.setAttribute("aria-labelledby", "postcard-ceremony-title");
  dialog.innerHTML = `<div class="postcard-ceremony-shell">
    <header class="postcard-ceremony-hero">
      <div class="postcard-ceremony-emblem" aria-hidden="true"><span>✓</span></div>
      <h2 id="postcard-ceremony-title">${esc(copy.ceremonyTitle)}</h2>
      <p class="postcard-ceremony-meta"><strong>${esc(row?.name || visit.restaurantId || "")}</strong><span>${esc(visit.visitedOn || "")}</span></p>
      ${(unlocked.length || newAwardCount) ? `<div class="postcard-ceremony-badges">${unlocked.length ? `<span class="postcard-ceremony-unlocked">${esc(copy.ceremonyUnlocked)}</span>` : ""}${newAwardCount ? `<span class="postcard-ceremony-awards">${esc(fmt(copy.ceremonyStamps, { count: newAwardCount }))}</span>` : ""}</div>` : ""}
    </header>
    ${mode === POSTCARD_MODES.EMPTY
      ? `<p class="postcard-ceremony-empty" data-ceremony-empty>${esc(copy.ceremonyEmpty)}</p>`
      : `<div class="postcard-ceremony-postcard" data-ceremony-postcard>${resultPaneMarkup(copy, { variant: "ceremony" })}</div>`}
    <footer class="postcard-ceremony-actions">
      <button type="button" class="v02-quiet" data-ceremony-done>${esc(copy.done)}</button>
      ${preferred ? `<button type="button" class="v02-primary" data-ceremony-claim data-award-id="${esc(preferred.id)}">${esc(copy.claimStamp)}</button>` : ""}
    </footer>
  </div>`;
  document.body.append(dialog);
  let controller = null;
  if (mode !== POSTCARD_MODES.EMPTY) {
    controller = createPostcardResultController({
      root: dialog.querySelector("[data-postcard-pane]"), visit, row, locale, getUser, persist, toast,
      localOnly
    });
  }
  let claimRequested = false, claimedAwardId = null;
  const close = () => { if (dialog.open) dialog.close(); };
  dialog.querySelector("[data-ceremony-done]")?.addEventListener("click", close);
  dialog.querySelector("[data-ceremony-claim]")?.addEventListener("click", (event) => {
    if (claimRequested) return;
    claimRequested = true;
    claimedAwardId = event.currentTarget.dataset.awardId || null;
    event.currentTarget.disabled = true;
    close();
  });
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) close(); });
  let closed = false;
  dialog.addEventListener("close", () => {
    if (closed) return;
    closed = true;
    controller?.destroy();
    dialog.remove();
    if (claimRequested && claimedAwardId) onClaimStamp?.(claimedAwardId);
    else onDone?.();
  });
  dialog.showModal();
  controller?.start();
  return dialog;
}

export function openPostcardViewer({
  visit, row = null, locale, getUser, persist, toast = () => {},
  localOnly = false, onClose = null, onCollectionChanged = null
}) {
  if (!visit || visitMode(visit) === POSTCARD_MODES.EMPTY) return null;
  if (document.querySelector("dialog.postcard-viewer")) return null;
  const copy = postcardCopy(locale);
  const current = getUser() || {};
  const saved = (current.postcards || []).find((item) => item?.visitId === visit.id) || null;
  const styleId = normalizeStyleId(saved?.styleId || current.settings?.postcardStyleId);
  const generation = Number.isInteger(saved?.generation) && saved.generation >= 0 ? saved.generation : 0;
  const dialog = document.createElement("dialog");
  dialog.id = "postcard-viewer";
  dialog.className = "postcard-viewer";
  dialog.setAttribute("aria-labelledby", "postcard-viewer-title");
  dialog.innerHTML = `<header class="postcard-viewer-head">
      <div><span class="v02-kicker">${esc(copy.viewerKicker)}</span><h2 id="postcard-viewer-title">${esc(copy.viewerTitle)}</h2></div>
      <button type="button" class="icon-button" data-postcard-viewer-close aria-label="${esc(copy.close)}">×</button>
    </header>
    <p class="postcard-viewer-meta"><strong>${esc(row?.name || visit.restaurantId || "")}</strong><span>${esc(visit.visitedOn || "")}</span></p>
    ${resultPaneMarkup(copy, { variant: "viewer" })}
  </dialog>`;
  document.body.append(dialog);
  let collectionDirty = false;
  const controller = createPostcardResultController({
    root: dialog, visit, row, locale, getUser, persist, toast, localOnly,
    initialStyleId: styleId, initialGeneration: generation,
    onCollectionChanged: () => { collectionDirty = true; }
  });
  const close = () => { if (dialog.open) dialog.close(); };
  dialog.querySelector("[data-postcard-viewer-close]")?.addEventListener("click", close);
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) close(); });
  dialog.addEventListener("close", () => {
    controller.destroy();
    dialog.remove();
    if (collectionDirty) onCollectionChanged?.();
    onClose?.();
  });
  dialog.showModal();
  controller.start();
  return dialog;
}

export function postcardCardMarkup({ user, visits = [], rows = [], locale, rowName = (row, id) => row?.name || id }) {
  const copy = postcardCopy(locale);
  const styleId = normalizeStyleId(user?.settings?.postcardStyleId);
  const options = POSTCARD_STYLES.slice().sort((a, b) => a.order - b.order).map((style) =>
    `<option value="${style.id}"${style.id === styleId ? " selected" : ""}>${esc(style.name[locale] || style.name["zh-CN"])}</option>`).join("");
  const visitsById = new Map(visits.filter((visit) => visit?.id).map((visit) => [visit.id, visit]));
  const savedRecords = (user?.postcards || []).filter((record) => visitsById.has(record?.visitId));
  const gallery = savedRecords.map((record) => {
    const visit = visitsById.get(record.visitId);
    const row = rows.find((item) => item.id === visit.restaurantId);
    return `<li class="postcard-gallery-item" data-postcard-record="${esc(visit.id)}">
      <div><strong>${esc(rowName(row, visit.restaurantId))}</strong><small>${esc(visit.visitedOn || "")}</small></div>
      <div class="postcard-gallery-actions"><button type="button" class="v02-secondary postcard-mini-button" data-postcard-saved="${esc(visit.id)}">${esc(copy.viewPostcard)}</button><button type="button" class="v02-quiet postcard-mini-button" data-postcard-delete="${esc(visit.id)}">${esc(copy.deleteSaved)}</button></div>
    </li>`;
  }).join("");
  return `<section id="postcard-card" class="v02-card postcard-card" data-postcard-card>
    <div class="postcard-card-head"><div><span class="v02-kicker">FOOD TRAVEL POSTCARD</span><h2>${esc(copy.cardTitle)}</h2></div></div>
    <p class="postcard-card-help">${esc(copy.cardHelp)}</p>
    <p class="postcard-flow-hint">${esc(copy.flowHint)}</p>
    <label class="postcard-style-label" for="postcard-style-select"><span>${esc(copy.defaultStyle)}</span><select id="postcard-style-select" data-postcard-style-select>${options}</select><small>${esc(copy.styleHint)}</small></label>
    <div class="postcard-gallery-head"><h3>${esc(copy.savedTitle)}</h3><span>${savedRecords.length}</span></div>
    ${gallery ? `<ul class="postcard-gallery">${gallery}</ul>` : `<p class="v02-empty postcard-gallery-empty">${esc(copy.galleryEmpty)}</p>`}
  </section>`;
}

export function bindPostcardCard({
  card, view, user, locale, visits = [], rows = [], getUser = () => user,
  persist, requireAccount, toast, onStyleSaved, localOnly = false, onCollectionChanged = null
}) {
  if (!card) return;
  const copy = postcardCopy(locale);
  const styleSelect = card.querySelector("[data-postcard-style-select]");
  styleSelect?.addEventListener("change", async () => {
    const styleId = normalizeStyleId(styleSelect.value);
    try {
      if (persist) await persist((current) => ({ ...current, settings: { ...(current.settings || {}), postcardStyleId: styleId } }));
      toast?.(copy.savedStyle);
      onStyleSaved?.(styleId);
    } catch { /* preference save failure keeps the UI usable */ }
  });
  const openVisit = (visit) => {
    if (!visit) return;
    const row = rows.find((item) => item.id === visit.restaurantId) || null;
    openPostcardViewer({
      visit, row, locale, getUser, persist, toast: toast || (() => {}), localOnly,
      onCollectionChanged
    });
  };
  const findVisit = (id) => visits.find((item) => item.id === id);
  for (const button of card.querySelectorAll("[data-postcard-delete]")) {
    button.addEventListener("click", async () => {
      const visitId = button.dataset.postcardDelete;
      if (requireAccount && !requireAccount()) return;
      if (!window.confirm(copy.deleteConfirm)) return;
      const record = (getUser()?.postcards || []).find((item) => item?.visitId === visitId) || null;
      button.disabled = true;
      try {
        if (!localOnly && record?.jobId) await deleteCloudPostcard(record.jobId);
        if (persist) await persist((current) => removePostcardFavorite(current, visitId));
        toast?.(copy.deletedToast);
        onCollectionChanged?.();
      } catch { toast?.(copy.deleteFailed); button.disabled = false; }
    });
  }
  for (const button of card.querySelectorAll("[data-postcard-saved], [data-postcard-visit]")) {
    button.addEventListener("click", () => {
      const visit = findVisit(button.dataset.postcardSaved || button.dataset.postcardVisit);
      if (!visit) return;
      if (requireAccount && !requireAccount()) return;
      openVisit(visit);
    });
  }
  if (view) {
    const dialog = view.querySelector("#mine-visits");
    if (dialog) {
      for (const button of dialog.querySelectorAll("[data-postcard-visit]")) {
        if (button.dataset.postcardBound === "true") continue;
        button.dataset.postcardBound = "true";
        button.addEventListener("click", () => {
          const visit = findVisit(button.dataset.postcardVisit);
          if (!visit) return;
          if (requireAccount && !requireAccount()) return;
          openVisit(visit);
        });
      }
    }
  }
}
