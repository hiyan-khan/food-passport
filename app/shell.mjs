import { acceptanceNamespace } from "./release-mode.mjs";
import { isPublicRestaurant } from "./catalog/eligibility.mjs";
import { flattenRestaurants } from "./catalog/queries.mjs";
import { translate, SUPPORTED_LOCALES, localePreference, saveLocalePreference, localizedTaxonomyLabel } from "./i18n.mjs";
import { createUserStore, importLegacyFavorites } from "./passport/store.mjs";
import { claimPassport, recordVisit, pendingAwards, activeVolume, createPassportVolume, setActivePage, placeAward, toggleFavorite, explorationSummary } from "./passport/model.mjs";

const q = (selector, root = document) => root.querySelector(selector);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const store = createUserStore({ namespace: acceptanceNamespace });
const acceptanceModule = acceptanceNamespace ? import("./acceptance.mjs") : null;
let config = { prototype: { pageCount: 8, pageCountRange: [1, 64], layout: "free-normalized", allowStampOverlap: true, coverTheme: "forest-green-gold-paper" }, awards: { journeyBegins: true, firstCountryVisit: true, firstVerifiedLocalCuisineVisit: true } };
const [initialUser, suppliedConfig, acceptance] = await Promise.all([
  store.getState(),
  fetch(new URL("./passport/config.json", import.meta.url)).then((response) => response.ok ? response.json() : null).catch(() => null),
  acceptanceModule
]);
let user = initialUser;
if (suppliedConfig) config = suppliedConfig;
if (!user.locale) user.locale = localePreference();
let activeTab = "explore", renderToken = 0, menuOpen = false, menuReturnFocus = null, passportOpen = false, passportOpening = false, placementDraft = null;
user.settings = { ...(user.settings || {}), dietaryPreferences: { halal: user.settings?.dietaryPreferences?.halal === true, vegetarian: user.settings?.dietaryPreferences?.vegetarian === true } };
let restaurantRows = flattenRestaurants(window.__FOOD_DATA || []);
async function migrateFormalFavorites() {
  if (acceptanceNamespace) return;
  let keys;
  try { keys = JSON.parse(localStorage.getItem("tokyo-food-fav")); } catch { return; }
  const next = importLegacyFavorites(user, keys, window.foodPassportData.getLegacyFavorites());
  if (next !== user) await persist(next);
}

window.addEventListener("food-passport:catalog-loaded", (event) => {
  restaurantRows = flattenRestaurants(window.__FOOD_DATA || []);
  const active = event.detail?.cityId;
  if (active) document.dispatchEvent(new CustomEvent("food-passport:city-changed", { detail: event.detail }));
  applyShellLanguage();
  migrateFormalFavorites().then(renderPassportIfVisible).catch(console.error);
});

function t(key, vars) { return translate(user.locale, key, vars) || key; }
function toast(message) { const node = q("#toast"); if (!node) return; node.textContent = message; node.classList.add("is-visible"); clearTimeout(node._v02Timer); node._v02Timer = setTimeout(() => node.classList.remove("is-visible"), 2400); }
async function persist(next = user) { const saved = await store.saveState(next); user = saved; window.foodPassportExplore?.setExplorationAwards(user.awards); return saved; }
function applyShellLanguage() {
  document.documentElement.lang = user.locale;
  document.querySelectorAll(".bottom-nav .nav-item").forEach((button) => { const span = q("span", button); if (span) span.textContent = t(button.dataset.tab); if (button.dataset.tab === "passport") button.setAttribute("aria-label", t("passport")); });
  const explore = q("#explore-view"); if (explore) { const h = q(".world-label h1", explore), p = q(".world-label p", explore); if (h) h.textContent = t("exploreTitle"); if (p) p.textContent = t("exploreSubtitle"); }
  const directory = q("#restaurants-view"); if (directory) { const h = q(".directory-heading h1", directory), input = q("#directory-query", directory), random = q("#directory-random", directory), summary = q("#directory-advanced summary", directory); if (h) h.textContent = t("restaurants"); if (input) { input.placeholder = t("search"); input.setAttribute("aria-label", t("search")); } if (random) random.textContent = t("random"); if (summary) summary.textContent = t("advanced"); }
  const labels = { "global-menu-title":"globalMenu", "global-language-label":"language", "global-diet-title":"dietaryFilters", "global-halal-label":"halalMode", "global-halal-help":"halalHelp", "global-vegetarian-label":"vegetarianFriendly", "global-vegetarian-help":"vegetarianHelp", "global-filter-clear":"clearDietFilters", "global-locate-label":"useLocation", "global-locate-help":"locationPermissionNote", "global-reset-label":"resetGlobe", "global-reset-help":"resetGlobeHelp", "global-about-label":"aboutFoodPassport", "global-about-help":"aboutFoodPassportHelp", "global-about-title":"aboutFoodPassport", "global-version-label":"version", "global-feedback-placeholder":"feedbackPlaceholder" };
  for (const [id,key] of Object.entries(labels)) { const node=q(`#${id}`); if(node)node.textContent=t(key); }
  window.__FOOD_PASSPORT_LOCALE = user.locale;
  window.__FOOD_PASSPORT_TRANSLATE = t;
  window.__FOOD_PASSPORT_LOCALIZE_CATEGORY = (type,id,name,meta) => localizedTaxonomyLabel(user.locale,type,id,name,meta);
  const citySelect=q("#city-select");
  if(citySelect){const cities=window.foodPassportData?.getCities?.()||[];if(cities.length){citySelect.innerHTML=cities.map(city=>{const name=city.names?.[user.locale]||city.names?.["zh-CN"]||city.id;const status=city.status==="open"?t("cityAvailable"):t("cityNotYetAvailable");return `<option value="${esc(city.id)}"${city.status==="open"?"":" disabled"}>${esc(name)} · ${status}</option>`}).join("");}else citySelect.innerHTML='<option value="东京">'+esc(t("cityTokyo"))+'</option><option value="大阪" disabled>'+esc(t("cityOsaka"))+'</option>';citySelect.value=window.foodPassportData?.getCity?.()?.id||window.foodPassportExplore?.getCurrentCity?.()||"东京";const cityLabel=document.querySelector('label[for="city-select"]');if(cityLabel)cityLabel.textContent=t("city");}
  window.foodPassportExplore?.setLocale?.();
  window.dispatchEvent(new Event("food-passport:language"));
  q("#global-menu-button")?.setAttribute("aria-label", t("globalMenu"));
  q("#global-menu-close")?.setAttribute("aria-label", t("close"));
  q("#global-language") && (q("#global-language").value=user.locale);
  q("#global-halal") && (q("#global-halal").checked=user.settings.dietaryPreferences.halal);
  q("#global-vegetarian") && (q("#global-vegetarian").checked=user.settings.dietaryPreferences.vegetarian);
  const enabled=Object.entries(user.settings.dietaryPreferences).filter(([,value])=>value).map(([key])=>t(key==="halal"?"halalMode":"vegetarianFriendly"));
  const filterStatus=q("#global-filter-status"); if(filterStatus)filterStatus.textContent=enabled.length?t("activeDietFilters",{items:enabled.join(" · ")}):t("noDietFilters");
  const clear=q("#global-filter-clear"); if(clear)clear.hidden=!enabled.length;
  const reset=q("#global-reset-globe"); if(reset)reset.disabled=activeTab!=="explore";
}

function closeGlobalMenu(fromPop = false) {
  if (!menuOpen) return;
  menuOpen = false; q("#global-menu-backdrop").hidden = true; q("#global-menu-button").setAttribute("aria-expanded", "false");
  if (!fromPop && history.state?.foodPassportMenu) history.back();
  menuReturnFocus?.focus?.({ preventScroll: true }); menuReturnFocus = null;
}
function openGlobalMenu() {
  if (menuOpen) return;
  menuOpen = true; menuReturnFocus = document.activeElement; q("#global-menu-backdrop").hidden = false; q("#global-menu-button").setAttribute("aria-expanded", "true");
  history.pushState({ ...(history.state || {}), foodPassportMenu: true }, "", "#menu"); q("#global-menu-close").focus({ preventScroll: true }); applyShellLanguage();
}
async function updateDietaryPreferences() {
  const preferences = { halal: q("#global-halal").checked, vegetarian: q("#global-vegetarian").checked };
  try {
    await persist({ ...user, settings: { ...user.settings, dietaryPreferences: preferences } });
    window.foodPassportExplore?.setDietaryFilters(preferences); applyShellLanguage();
  } catch { q("#global-halal").checked = user.settings.dietaryPreferences.halal; q("#global-vegetarian").checked = user.settings.dietaryPreferences.vegetarian; toast(t("invalidBackup")); }
}
function bindGlobalMenu() {
  q("#global-menu-button")?.addEventListener("click", openGlobalMenu);
  q("#global-menu-close")?.addEventListener("click", () => closeGlobalMenu());
  q("#global-menu-backdrop")?.addEventListener("click", (event) => { if (event.target.id === "global-menu-backdrop") closeGlobalMenu(); });
  q("#global-menu")?.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { event.preventDefault(); closeGlobalMenu(); return; }
    if (event.key !== "Tab") return;
    const items = [...q("#global-menu").querySelectorAll("button:not([disabled]),select,input:not([disabled]),[tabindex]:not([tabindex='-1'])")].filter((node) => !node.hidden && node.getClientRects().length);
    if (!items.length) return;
    const first = items[0], last = items.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  window.addEventListener("popstate", () => { if (menuOpen) closeGlobalMenu(true); });
  q("#global-language")?.addEventListener("change", async (event) => { user.locale = saveLocalePreference(event.currentTarget.value); await persist(); applyShellLanguage(); if (activeTab === "passport") renderPassport(); else if (activeTab === "mine") renderMine(); });
  q("#global-halal")?.addEventListener("change", updateDietaryPreferences);
  q("#global-vegetarian")?.addEventListener("change", updateDietaryPreferences);
  q("#global-filter-clear")?.addEventListener("click", async () => { q("#global-halal").checked = false; q("#global-vegetarian").checked = false; await updateDietaryPreferences(); });
  q("#global-locate")?.addEventListener("click", () => { closeGlobalMenu(); if (window.foodPassportExplore) window.foodPassportExplore.locate(); else toast(t("unknown")); });
  q("#global-reset-globe")?.addEventListener("click", () => { if (activeTab !== "explore") return; closeGlobalMenu(); window.foodPassportExplore?.resetGlobe(); });
  q("#global-about-open")?.addEventListener("click", () => { const panel=q("#global-about"); panel.hidden=!panel.hidden; if(!panel.hidden)panel.setAttribute("tabindex","-1"),panel.focus({preventScroll:true}); });
}

function showOnly(tab) {
  activeTab = tab;
  q("#explore-view").hidden = !["explore"].includes(tab);
  q("#restaurants-view").hidden = tab !== "restaurants";
  q("#placeholder-view").hidden = !["passport", "community", "mine"].includes(tab);
  q("#placeholder-view").classList.add("v02-host");
  document.querySelectorAll(".nav-item").forEach((button) => button.classList.toggle("is-active", button.dataset.tab === tab));
}

function localizedRestaurant(row, field, fallback = "") {
  const localized = row?.localized?.[field] || row?.[field + "_localized"] || {};
  return localized[user.locale] || localized["zh-CN"] || localized["ja-JP"] || localized["en-US"] || row?.[field] || fallback;
}

function stampTitle(award) {
  if (award.titleKey) return t(award.titleKey);
  if (award.type === "country") {
    const country=(window.__FOOD_TAXONOMY?.countries||[]).find(item=>item.id===award.subjectId);
    const translated=localizedTaxonomyLabel(user.locale,"countryCuisines",award.subjectId,"",window.__FOOD_TAXONOMY?.countryCuisines?.[award.subjectId]);
    if(translated)return translated;
    const name=localizedTaxonomyLabel(user.locale,"country",country?.id||award.subjectId,country?.name||award.title||award.subjectId,country);
    return user.locale==="en-US"?name+" cuisine":name+"料理";
  }
  const region=(window.__FOOD_TAXONOMY?.cuisineRegions||[]).find(item=>item.id===award.subjectId);
  return localizedTaxonomyLabel(user.locale,"cuisines",award.subjectId,region?.culinaryName||region?.name||award.title||award.subjectId,region);
}
function renderPlacement(placement) {
  const award = user.awards.find((item) => item.id === placement.awardId);
  if (!award) return "";
  return `<span class="v02-stamp v02-stamp-placed" data-placement-id="${esc(placement.id)}" style="left:${placement.x * 100}%;top:${placement.y * 100}%" aria-label="${esc(stampTitle(award))}"><span>${esc(stampTitle(award))}</span><small>${esc(award.type === "journey" ? "FP" : award.subjectId.toUpperCase().slice(0, 3))}</small></span>`;
}

function passportCover() {
  return `<button class="v02-passport-cover" id="passport-cover-toggle" type="button" aria-label="${esc(t("openPassport"))}"><img src="./assets/branding/food-passport-logo-transparent.png" alt=""><span>Food Passport</span></button>`;
}

let passportReturnTab = "explore";
let passportReturnFocus = null;
let turningPage = false;
let pageDirection = 0;

function enterPassport(previous = activeTab) {
  if (previous !== "passport") {
    passportReturnTab = previous;
    passportReturnFocus = document.activeElement;
  }
  passportOpen = false;
  passportOpening = false;
  document.body.classList.add("passport-immersive");
  renderV02Screen("passport");
  q("#passport-cover-toggle")?.focus({ preventScroll: true });
}

function leavePassport() {
  if (q("#v02-stamp-dialog")) return;
  passportOpen = false;
  passportOpening = false;
  pageDirection = 0;
  document.body.classList.remove("passport-immersive");
  q("#placeholder-view").removeAttribute("role");
  q("#placeholder-view").removeAttribute("aria-modal");
  q("#placeholder-view").removeAttribute("aria-label");
  if (["mine", "community"].includes(passportReturnTab)) renderV02Screen(passportReturnTab);
  else q(`.nav-item[data-tab="${passportReturnTab}"]`)?.click();
  if (passportReturnFocus?.isConnected) passportReturnFocus.focus({ preventScroll: true });
  else q(`.nav-item[data-tab="${passportReturnTab}"]`)?.focus({ preventScroll: true });
}

function renderPassport() {
  const host = q("#placeholder-view");
  host.setAttribute("role", "dialog");
  host.setAttribute("aria-modal", "true");
  host.setAttribute("aria-label", t("passport"));
  const volume = activeVolume(user);
  const current = volume?.activePage || 0;
  const opened = Boolean(passportOpen && volume);
  const placements = opened ? user.placements.filter((item) => item.volumeId === volume.id && item.pageIndex === current).map(renderPlacement).join("") : "";
  const close = `<button id="passport-cover-close" class="passport-exit" type="button" aria-label="${esc(t("close"))}">×</button>`;
  const readPage = `
    <section class="v02-paper-page v02-single-page" data-page-index="${current}" tabindex="0" aria-label="${esc(t("pageNumber", { page: current + 1 }))}">
      <span class="v02-page-number">${esc(t("pageNumber", { page: current + 1 }))}</span><div class="v02-stamp-layer">${placements}</div>
    </section>
    ${passportOpening ? '<div class="v02-passport-flip-cover" aria-hidden="true"><img src="./assets/branding/food-passport-logo-transparent.png" alt=""></div>' : ""}`;
  const pageControls = opened ? `<div class="passport-page-controls"><button id="page-prev" type="button" aria-label="${esc(t("previousPage"))}" ${current <= 0 ? "disabled" : ""}>‹</button>
    <button id="page-next" type="button" aria-label="${esc(t("nextPage"))}" ${current >= volume.pageCount - 1 ? "disabled" : ""}>›</button></div>` : "";
  const stageState = opened ? (passportOpening ? "is-opening" : "is-open") : "is-closed";
  const turn = pageDirection > 0 ? "turn-next" : pageDirection < 0 ? "turn-prev" : "";
  host.innerHTML = `<div class="v02-screen v02-passport-home">
    ${close}<div class="v02-passport-stage ${stageState} ${turn}">${opened ? readPage : passportCover()}</div>
    ${pageControls}${opened ? renderPendingSection() : ""}</div>`;
  if (passportOpening) {
    const cover = q(".v02-passport-flip-cover", host);
    const finish = () => { passportOpening = false; cover?.remove(); };
    cover?.addEventListener("animationend", finish, { once: true });
    setTimeout(finish, 850);
  }
  bindPassportActions();
}

async function turnPage(direction) {
  const volume = activeVolume(user);
  if (!passportOpen || !volume || turningPage || q("#v02-stamp-dialog")) return;
  const index = (volume.activePage || 0) + direction;
  if (index < 0 || index >= volume.pageCount) return;
  turningPage = true;
  try {
    await persist(setActivePage(user, index));
    if (activeTab !== "passport") return;
    pageDirection = direction;
    renderPassport();
    q(".v02-single-page")?.focus({ preventScroll: true });
  } finally {
    turningPage = false;
    pageDirection = 0;
  }
}

function bindPageSwipe() {
  const page = q(".v02-single-page");
  if (!page) return;
  let start;
  page.onpointerdown = (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    start = { id: event.pointerId, x: event.clientX, y: event.clientY };
    page.setPointerCapture(event.pointerId);
  };
  page.onpointermove = (event) => {
    if (start?.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > Math.abs(dy) * 1.3) page.style.setProperty("--page-drag", `${dx * .22}px`);
  };
  page.onpointerup = (event) => {
    if (start?.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    start = null;
    page.style.removeProperty("--page-drag");
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.5) turnPage(dx < 0 ? 1 : -1);
  };
  page.onpointercancel = () => { start = null; page.style.removeProperty("--page-drag"); };
}

function renderPendingSection() {
  const pending = pendingAwards(user);
  const entries = pending.map((award) => `<article class="v02-pending-item"><div class="v02-stamp-preview"><span>${esc(stampTitle(award))}</span><small>${esc(award.type === "journey" ? "FP" : award.subjectId.toUpperCase().slice(0, 3))}</small></div><div class="v02-pending-copy"><strong>${esc(stampTitle(award))}</strong></div><button class="v02-secondary" data-preview-award="${esc(award.id)}" type="button">${esc(t("previewStamp"))}</button></article>`).join("");
  return pending.length ? `<details class="v02-pending"><summary>${esc(t("pendingStamps"))} · ${pending.length}</summary>${entries}</details>` : "";
}

function bindPassportActions() {
  q("#passport-cover-toggle")?.addEventListener("click", async (event) => {
    event.currentTarget.disabled = true;
    if (!user.passport) await persist(claimPassport(user, { config }));
    if (activeTab !== "passport") return;
    passportOpen = true;
    passportOpening = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderPassport();
    q(".v02-single-page")?.focus({ preventScroll: true });
  });
  q("#passport-cover-close")?.addEventListener("click", leavePassport);
  q("#page-prev")?.addEventListener("click", () => turnPage(-1));
  q("#page-next")?.addEventListener("click", () => turnPage(1));
  bindPageSwipe();
  for (const button of document.querySelectorAll("[data-preview-award]")) {
    button.addEventListener("click", () => openStampPreview(button.dataset.previewAward));
  }
}

document.addEventListener("keydown", (event) => {
  if (activeTab !== "passport" || q("#v02-stamp-dialog")) return;
  if (event.key === "Escape") { event.preventDefault(); leavePassport(); }
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    turnPage(event.key === "ArrowLeft" ? -1 : 1);
  }
  if (event.key === "Tab") {
    const items = [...q("#placeholder-view").querySelectorAll("button:not([disabled]), summary, [tabindex='0']")].filter(el => el.getClientRects().length);
    const extremity = event.shiftKey ? items.at(0) : items.at(-1);
    if (extremity && document.activeElement === extremity) {
      event.preventDefault();
      (event.shiftKey ? items.at(-1) : items.at(0))?.focus();
    }
  }
});

function openStampPreview(awardId) {
  const award=user.awards.find((item)=>item.id===awardId), volume=activeVolume(user);
  if(!award||award.status!=="pending"||!volume)return;
  if (q("#v02-stamp-dialog")) return;
  placementDraft=null;
  const count=volume.pageCount,options=Array.from({length:count},(_,index)=>`<option value="${index}" ${index===(volume.activePage||0)?"selected":""}>${esc(t("pageNumber",{page:index+1}))}</option>`).join("");
  const modal=document.createElement("div");modal.id="v02-stamp-dialog";modal.className="v02-dialog-backdrop";modal.setAttribute("role","dialog");modal.setAttribute("aria-modal","true");modal.setAttribute("aria-label",t("previewStamp"));
  modal.innerHTML=`<section class="v02-dialog v02-placement-dialog"><button id="stamp-preview-close" class="v02-dialog-close" type="button" aria-label="${esc(t("cancel"))}">×</button><label>${esc(t("selectPage"))}<select id="stamp-target-page">${options}</select></label><div class="v02-paper-page v02-placement-paper" id="stamp-placement-paper" data-page-index="${volume.activePage||0}"><span class="v02-page-number">${esc(t("pageNumber",{page:(volume.activePage||0)+1}))}</span><div class="v02-stamp-layer" id="stamp-existing-layer">${user.placements.filter(item=>item.volumeId===volume.id&&item.pageIndex===(volume.activePage||0)).map(renderPlacement).join("")}</div><button class="v02-stamp-preview v02-stamp-preview-on-paper" id="stamp-placement-preview" type="button" hidden><span>${esc(stampTitle(award))}</span><small>${esc(award.type==="journey"?"FP":award.subjectId.toUpperCase().slice(0,3))}</small></button></div><div class="v02-placement-actions"><button class="v02-quiet" id="stamp-preview-cancel" type="button">${esc(t("cancel"))}</button><button class="v02-primary" id="stamp-place-confirm" type="button" disabled>${esc(t("placeStamp"))}</button></div></section>`;
  document.body.append(modal);
  const close=()=>{modal.remove();placementDraft=null;};
  q("#stamp-preview-close",modal).addEventListener("click",close);q("#stamp-preview-cancel",modal).addEventListener("click",close);modal.addEventListener("click",event=>{if(event.target===modal)close()});
  q("#stamp-target-page",modal).addEventListener("change",event=>{const index=Number(event.target.value);const page=q("#stamp-placement-paper",modal);page.dataset.pageIndex=String(index);page.querySelector(".v02-page-number").textContent=t("pageNumber",{page:index+1});const layer=q("#stamp-existing-layer",modal);if(layer)layer.innerHTML=user.placements.filter(item=>item.volumeId===volume.id&&item.pageIndex===index).map(renderPlacement).join("");placementDraft=null;preview.hidden=true;confirm.disabled=true;});
  const paper=q("#stamp-placement-paper",modal),preview=q("#stamp-placement-preview",modal),confirm=q("#stamp-place-confirm",modal);
  const setPoint=(event)=>{preview.hidden=false;const rect=paper.getBoundingClientRect(),stampSize=preview.offsetWidth/2;placementDraft={x:Math.max(stampSize/rect.width,Math.min(1-stampSize/rect.width,(event.clientX-rect.left)/rect.width)),y:Math.max(stampSize/rect.height,Math.min(1-stampSize/rect.height,(event.clientY-rect.top)/rect.height))};preview.style.left=(placementDraft.x*100)+"%";preview.style.top=(placementDraft.y*100)+"%";preview.hidden=false;confirm.disabled=false;};
  let pointerId=null;paper.addEventListener("pointerdown",event=>{if(event.target===confirm)return;pointerId=event.pointerId;paper.setPointerCapture(pointerId);setPoint(event)});paper.addEventListener("pointermove",event=>{if(pointerId===event.pointerId)setPoint(event)});paper.addEventListener("pointerup",event=>{if(pointerId===event.pointerId)pointerId=null});paper.addEventListener("pointercancel",()=>{pointerId=null});
  confirm.addEventListener("click",async()=>{if(!placementDraft||confirm.disabled)return;confirm.disabled=true;const pageIndex=Number(q("#stamp-target-page",modal).value),result=placeAward(user,{awardId,volumeId:volume.id,pageIndex,x:placementDraft.x,y:placementDraft.y},{config});if(!result.placed){close();return}await persist(result.state);close();passportOpen=true;renderPassport();toast(t("stampPlaced"))});
}
function localizedDetailFacts(row) {
  const items = [];
  const add = (label, value) => { if (value != null && value !== "" && value !== false) items.push(`<div class="v02-detail-fact"><small>${esc(label)}</small><span>${esc(value === true ? "✓" : value)}</span></div>`); };
  add(user.locale === "en-US" ? "Original name" : user.locale === "ja-JP" ? "原語店名" : "原文店名", row.name_original);
  add(t("officialEnglishName"), row.official_name_en);
  add(user.locale === "en-US" ? "Nearest station" : user.locale === "ja-JP" ? "最寄り駅" : "最近车站", localizedRestaurant(row, "station_names"));
  add(t("lunchBudget"), row.lunch_min_jpy != null ? `${row.lunch_min_jpy}–${row.lunch_max_jpy ?? row.lunch_min_jpy}` : null);
  add(t("dinnerBudget"), row.dinner_min_jpy != null ? `${row.dinner_min_jpy}–${row.dinner_max_jpy ?? row.dinner_min_jpy}` : null);
  const venueLabels = {
    "zh-CN": { restaurant: "餐厅", cafe: "咖啡厅", izakaya: "居酒屋", wineBar: "葡萄酒吧", shishaBar: "水烟吧", bar: "酒吧", regionalShop: "地方特产销售" },
    "ja-JP": { restaurant: "レストラン", cafe: "カフェ", izakaya: "居酒屋", wineBar: "ワインバー", shishaBar: "シーシャバー", bar: "バー", regionalShop: "物産販売" },
    "en-US": { restaurant: "Restaurant", cafe: "Café", izakaya: "Izakaya", wineBar: "Wine bar", shishaBar: "Shisha bar", bar: "Bar", regionalShop: "Regional goods shop" }
  };
  const venues = (row.venue_services || []).map((key) => venueLabels[user.locale]?.[key]).filter(Boolean);
  if (venues.length) add("◆ " + t("venueServices"), venues.join(" · "));
  add(user.locale === "en-US" ? "Closed days" : user.locale === "ja-JP" ? "定休日" : "定休日", localizedRestaurant(row, "closed_days"));
  add(user.locale === "en-US" ? "Seats" : user.locale === "ja-JP" ? "席数" : "席位", row.seat_count);
  add(user.locale === "en-US" ? "English menu" : user.locale === "ja-JP" ? "英語メニュー" : "英文菜单", row.english_menu);
  const halalStatus=typeof row.halal_status==="object"?row.halal_status?.status:row.halal_status;
  const halalText={certified:user.locale==="en-US"?"Certified":user.locale==="ja-JP"?"認証済み":"已认证",whole_store_claim:user.locale==="en-US"?"Whole-store statement":user.locale==="ja-JP"?"店舗全体の表示":"店家整店声明",partial_menu:user.locale==="en-US"?"Some menu items only":user.locale==="ja-JP"?"一部メニューのみ":"仅部分菜品",not_halal:user.locale==="en-US"?"Not halal":user.locale==="ja-JP"?"ハラールではない":"不符合",unknown:t("unknown")};
  add(t("halalMode"), halalText[halalStatus] || t("unknown"));
  const vegetarianStatus=row.vegetarian_friendly?.status||row.vegetarian_status||(row.vegetarian_friendly===true?"verified_friendly":null);
  const vegetarianText={verified_friendly:user.locale==="en-US"?"Menu options verified":user.locale==="ja-JP"?"対応メニューを確認済み":"已核实有素食选项",not_friendly:user.locale==="en-US"?"Not listed as friendly":user.locale==="ja-JP"?"対応情報なし":"未列为友好",unknown:t("unknown")};
  add(t("vegetarianFriendly"), vegetarianText[vegetarianStatus] || t("unknown"));
  const ratings = [];
  for (const [source, label] of [["google_maps", "Google Maps"], ["tabelog", "食べログ"]]) {
    const rating = row.ratings?.[source];
    if (rating?.value != null) ratings.push(`${label}: ${rating.value}${rating.count != null ? ` (${rating.count})` : ""}${rating.checked_on ? ` · ${rating.checked_on}` : ""}`);
  }
  add(user.locale === "en-US" ? "Ratings by source" : user.locale === "ja-JP" ? "評価（出典別）" : "评分（分来源）", ratings.join(" · "));
  const fieldSources = row.field_sources || {};
  const sourceList = Object.entries(fieldSources).flatMap(([field, source]) => (Array.isArray(source) ? source : [source]).filter(Boolean).map((item) => ({ field, url: typeof item === "string" ? item : item.url, checked: typeof item === "object" ? item.checked_on : null }))).filter((item) => /^https:\/\//.test(item.url || ""));
  if(/^https:\/\//.test(row.halal_source_url||""))sourceList.push({field:"halal_status",url:row.halal_source_url,checked:row.halal_checked_on||null});
  if(/^https:\/\//.test(row.vegetarian_source_url||""))sourceList.push({field:"vegetarian_status",url:row.vegetarian_source_url,checked:row.vegetarian_checked_on||null});
  const sources = sourceList.map((item) => `<a href="${esc(item.url)}" target="_blank" rel="noopener">${esc(item.field)}${item.checked ? ` · ${esc(item.checked)}` : ""} ↗</a>`).join("");
  return `${items.length ? `<section class="v02-detail-fields">${items.join("")}</section>` : ""}${sources ? `<section class="v02-detail-sources"><h2>${user.locale === "en-US" ? "Verified field sources" : user.locale === "ja-JP" ? "項目別の確認資料" : "字段核验来源"}</h2>${sources}</section>` : ""}`;
}

function addDetailTools() {
  const row = window.__FOOD_ACTIVE_RESTAURANT, host = q("#detail-content");
  if (!row?.id || !host || q("#v02-detail-tools", host)) return;
  let isFavorite = user.favorites.some((item) => item.restaurantId === row.id);
  const canCheckIn = isPublicRestaurant(row);
  const extra = document.createElement("div"); extra.id = "v02-detail-tools"; extra.className = "v02-detail-tools";
  extra.innerHTML = `${localizedDetailFacts(row)}<button class="v02-secondary" id="v02-favorite-button" type="button">${isFavorite ? esc(t("favorited")) : esc(t("favorite"))}</button>${canCheckIn ? `<details class="v02-checkin"><summary>${esc(t("checkIn"))}</summary><form id="v02-checkin-form"><h2>${esc(t("checkInTitle"))}</h2><label>${esc(t("visitDate"))}<input name="visitedOn" type="date" required value="${new Date().toISOString().slice(0, 10)}"></label><label>${esc(t("photoOptional"))}<input name="photo" type="file" accept="image/*"></label><label>${esc(t("noteOptional"))}<textarea name="note" maxlength="2000" rows="3"></textarea></label><button class="v02-primary" type="submit">${esc(t("saveCheckIn"))}</button></form></details>` : ""}`;
  host.append(extra);
  q("#v02-favorite-button", extra).addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await persist(toggleFavorite(user, row.id));
      isFavorite = user.favorites.some((item) => item.restaurantId === row.id);
      button.textContent = t(isFavorite ? "favorited" : "favorite");
      toast(t(isFavorite ? "favoriteAdded" : "favoriteRemoved"));
    } finally { button.disabled = false; }
  });
  q("#v02-checkin-form", extra)?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget, date = form.elements.visitedOn.value, note = form.elements.note.value;
    const submit = q('button[type="submit"]', form);
    if (submit.disabled) return;
    submit.disabled = true;
    let photoData = null; const file = form.elements.photo.files?.[0];
    if (file && file.type.startsWith("image/")) photoData = await new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null); reader.onerror = () => resolve(null); reader.readAsDataURL(file); });
    try { const result = recordVisit(user, row, { visitedOn: date, note, photoData }, { config }); if (acceptance) acceptance.markTestVisit(result.visit, row, acceptanceNamespace, config); await persist(result.state); renderPassportIfVisible(); toast(t("checkInSaved")); }
    catch { toast(t("invalidBackup")); }
    finally { submit.disabled = false; }
  });
}

function renderFavorites() {
  const items = user.favorites.map((entry) => restaurantRows.find((row) => row.id === entry.restaurantId) || { name: entry.legacyName || entry.restaurantId });
  return items.length ? `<ul class="v02-record-list">${items.map((row) => `<li><strong>${esc(localizedRestaurant(row, "name", row.name))}</strong><small>${esc([row.cuisine, row.area].filter(Boolean).join(" · "))}</small></li>`).join("")}</ul>` : `<p class="v02-empty">${esc(t("noRecords"))}</p>`;
}
function renderVisits() {
  return user.visits.length ? `<ul class="v02-record-list">${[...user.visits].reverse().map((visit) => { const row = restaurantRows.find((item) => item.id === visit.restaurantId); return `<li><strong>${esc(localizedRestaurant(row, "name", row?.name || visit.restaurantId))}</strong><small>${esc(visit.visitedOn)}${visit.note ? ` · ${esc(visit.note)}` : ""}${visit.photoData ? ` · ${esc(t("photoOptional"))}` : ""}</small>${acceptance && visit.acceptanceNamespace === acceptanceNamespace ? `<button type="button" class="v02-secondary" data-undo-visit="${esc(visit.id)}">${esc(acceptance.acceptanceText(user.locale).undo)}</button>` : ""}</li>`; }).join("")}</ul>` : `<p class="v02-empty">${esc(t("noRecords"))}</p>`;
}

function renderMine() {
  const summary = explorationSummary(user);
  q("#placeholder-view").innerHTML = `<div class="v02-screen v02-mine"><header class="v02-screen-head"><div><span class="v02-kicker">FOOD PASSPORT</span><h1>${esc(t("mine"))}</h1><p>${esc(t("localOnly"))}</p></div></header><section class="v02-card"><label class="v02-language-label" for="v02-language">${esc(t("language"))}<select id="v02-language">${SUPPORTED_LOCALES.map((locale) => `<option value="${locale}" ${locale === user.locale ? "selected" : ""}>${locale === "zh-CN" ? "简体中文" : locale === "ja-JP" ? "日本語" : "English"}</option>`).join("")}</select></label></section><section class="v02-stats"><article><strong>${summary.visits}</strong><small>${esc(t("visitedRestaurants"))}</small></article><article><strong>${summary.countries}</strong><small>${esc(t("countriesExplored"))}</small></article><article><strong>${summary.cuisineRegions}</strong><small>${esc(t("regionsExplored"))}</small></article></section><section class="v02-card"><h2>${esc(t("passportArchive"))}</h2>${user.volumes.length ? `<ul class="v02-record-list">${user.volumes.map((volume) => `<li><strong>${esc(t("passportBooks"))} ${volume.number}</strong><small>${esc(t("prototypePages", { count: volume.pageCount }))}</small></li>`).join("")}</ul>` : `<p class="v02-empty">${esc(t("noRecords"))}</p>`}<button id="mine-passport" class="v02-secondary" type="button">${esc(t("passport"))}</button></section><section class="v02-card"><h2>${esc(t("favorite"))}</h2>${renderFavorites()}</section><section class="v02-card"><h2>${esc(t("visitHistory"))}</h2>${renderVisits()}</section><section class="v02-card v02-backup"><button id="backup-export" class="v02-secondary" type="button">${esc(t("exportBackup"))}</button><button id="backup-import-button" class="v02-secondary" type="button">${esc(t("importBackup"))}</button><input id="backup-import-file" type="file" accept="application/json,.json" hidden><p>${esc(t("localOnly"))}</p></section></div>`;
  q("#v02-language").addEventListener("change", async (event) => { user.locale = saveLocalePreference(event.currentTarget.value); await persist(); applyShellLanguage(); renderV02Screen("mine"); });
  q("#mine-passport").addEventListener("click", () => enterPassport("mine"));
  if (acceptance) {
    q(".v02-backup")?.remove();
    for (const button of q("#placeholder-view").querySelectorAll("[data-undo-visit]")) {
      button.onclick = async () => {
        const copy = acceptance.acceptanceText(user.locale);
        if (!window.confirm(copy.prompt)) return;
        const next = acceptance.undoTestVisit(user, button.dataset.undoVisit, acceptanceNamespace);
        if (next === user) return;
        button.disabled = true;
        try {
          await persist(next);
          renderMine();
          toast(copy.undone);
        } finally { button.disabled = false; }
      };
    }
  } else {
    q("#backup-export").addEventListener("click", exportBackup);
    q("#backup-import-button").addEventListener("click", () => q("#backup-import-file").click());
    q("#backup-import-file").addEventListener("change", importBackupFile);
  }
}

function exportBackup() {
  store.exportJson().then((text) => { const url = URL.createObjectURL(new Blob([text], { type: "application/json" })), link = document.createElement("a"); link.href = url; link.download = t("downloadFilename"); link.click(); URL.revokeObjectURL(url); }).catch(() => toast(t("invalidBackup")));
}
async function importBackupFile(event) {
  const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (!file) return;
  const text = await file.text(), locale = user.locale;
  if (!window.confirm(t("importWarning") + "\n\n" + t("confirmRestore"))) return;
  const result = await store.importJson(text, { replace: true });
  if (!result.imported) { window.alert(t("invalidBackup")); return; }
  user = result.state; saveLocalePreference(user.locale); applyShellLanguage(); renderV02Screen("mine"); toast(t("importSucceeded"));
}

function renderV02Screen(tab) {
  showOnly(tab); const token = ++renderToken;
  if (tab === "passport") renderPassport();
  else if (tab === "mine") renderMine();
  else q("#placeholder-view").innerHTML = `<div class="v02-screen v02-community"><span class="v02-kicker">FOOD PASSPORT</span><h1>${esc(t("community"))}</h1><p>${esc(t("communityUnavailable"))}</p></div>`;
  if (token !== renderToken) return;
}
function renderPassportIfVisible() { if (activeTab === "passport") renderPassport(); if (activeTab === "mine") renderMine(); }

document.addEventListener("click", (event) => {
  const button = event.target.closest(".nav-item"); if (!button) return;
  const tab = button.dataset.tab;
  if (["passport", "mine", "community"].includes(tab)) { event.preventDefault(); event.stopImmediatePropagation(); if (tab === "passport") enterPassport(); else renderV02Screen(tab); }
  else if (["explore", "restaurants"].includes(tab)) { q("#placeholder-view").classList.remove("v02-host"); activeTab = tab; applyShellLanguage(); setTimeout(applyShellLanguage, 0); }
}, true);

const detailHost = q("#detail-content");
if (detailHost && "MutationObserver" in globalThis) new MutationObserver(() => { if (!q("#detail-overlay").hidden) addDetailTools(); }).observe(detailHost, { childList: true });
q("#detail-overlay")?.addEventListener("click", (event) => { if (event.target?.id === "detail-close") setTimeout(() => { window.__FOOD_ACTIVE_RESTAURANT = null; }, 0); });
bindGlobalMenu();
applyShellLanguage();
await migrateFormalFavorites().catch(console.error);
window.foodPassportExplore?.setDietaryFilters(user.settings?.dietaryPreferences || {});
window.foodPassportExplore?.setExplorationAwards(user.awards || []);

window.addEventListener("food-passport:ui-ready", async () => {
  applyShellLanguage();
  window.foodPassportExplore?.setDietaryFilters(user.settings.dietaryPreferences);
  window.foodPassportExplore?.setExplorationAwards(user.awards);
  if (acceptance) {
    const { globeDiagnostics } = await import("./explore.mjs");
    acceptance.mountDebug({
      namespace: acceptanceNamespace,
      globe: globeDiagnostics,
      labels: () => acceptance.acceptanceText(user.locale),
      catalog: () => ({
        version: window.foodPassportData.getCity()?.dataVersion,
        count: restaurantRows.filter(isPublicRestaurant).length
      })
    });
  }
}, { once: true });
