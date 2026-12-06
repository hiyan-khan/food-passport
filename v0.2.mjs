import { flattenRestaurants } from "./v0.1-core.mjs?fp=fp9";
import { translate, SUPPORTED_LOCALES, localePreference, saveLocalePreference, localizedTaxonomyLabel } from "./v0.2-i18n.mjs";
import { createUserStore } from "./v0.2-store.mjs";
import { claimPassport, recordVisit, pendingAwards, activeVolume, createPassportVolume, setActivePage, placeAward, toggleFavorite, explorationSummary } from "./v0.2-passport.mjs";

const q = (selector, root = document) => root.querySelector(selector);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const store = createUserStore();
let config = { prototype: { pageCount: 8, pageCountRange: [1, 64], layout: "free-normalized", allowStampOverlap: true, coverTheme: "forest-green-gold-paper" }, awards: { journeyBegins: true, firstCountryVisit: true, firstVerifiedLocalCuisineVisit: true } };
try { config = await fetch(new URL("./passport.config.json", import.meta.url)).then((response) => response.ok ? response.json() : config); } catch { /* prototype defaults remain available offline */ }
let user = await store.getState();
if (!user.locale) user.locale = localePreference();
let activeTab = "explore", selectedAwardId = null, previewOpen = false, renderToken = 0, menuOpen = false, menuReturnFocus = null, passportOpen = false, passportOpening = false, placementDraft = null;
user.settings = { ...(user.settings || {}), dietaryPreferences: { halal: user.settings?.dietaryPreferences?.halal === true, vegetarian: user.settings?.dietaryPreferences?.vegetarian === true } };
const restaurantRows = flattenRestaurants(window.__FOOD_DATA || []);
const idbReady = store.ready();

function t(key, vars) { return translate(user.locale, key, vars) || key; }
function toast(message) { const node = q("#toast"); if (!node) return; node.textContent = message; node.classList.add("is-visible"); clearTimeout(node._v02Timer); node._v02Timer = setTimeout(() => node.classList.remove("is-visible"), 2400); }
async function persist(next = user) { const saved = await store.saveState(next); user = saved; window.foodPassportV01?.setExplorationAwards(user.awards); return saved; }
function applyShellLanguage() {
  document.documentElement.lang = user.locale;
  document.querySelectorAll(".bottom-nav .nav-item").forEach((button) => { const span = q("span", button); if (span) span.textContent = t(button.dataset.tab); if (button.dataset.tab === "passport") button.setAttribute("aria-label", t("passport")); });
  const explore = q("#explore-view"); if (explore) { const h = q(".world-label h1", explore), p = q(".world-label p", explore); if (h) h.textContent = t("exploreTitle"); if (p) p.textContent = t("exploreSubtitle"); }
  const directory = q("#restaurants-view"); if (directory) { const h = q(".directory-heading h1", directory), input = q("#directory-query", directory), random = q("#directory-random", directory), summary = q("#directory-advanced summary", directory); if (h) h.textContent = t("restaurants"); if (input) { input.placeholder = t("search"); input.setAttribute("aria-label", t("search")); } if (random) random.textContent = t("random"); if (summary) summary.textContent = t("advanced"); }
  const labels = { "global-menu-title":"globalMenu", "global-language-label":"language", "global-diet-title":"dietaryFilters", "global-halal-label":"halalMode", "global-halal-help":"halalHelp", "global-vegetarian-label":"vegetarianFriendly", "global-vegetarian-help":"vegetarianHelp", "global-filter-clear":"clearDietFilters", "global-locate-label":"useLocation", "global-locate-help":"locationPermissionNote", "global-reset-label":"resetGlobe", "global-reset-help":"resetGlobeHelp", "global-about-label":"aboutFoodPassport", "global-about-title":"aboutFoodPassport", "global-version-label":"version", "global-feedback-placeholder":"feedbackPlaceholder" };
  for (const [id,key] of Object.entries(labels)) { const node=q(`#${id}`); if(node)node.textContent=t(key); }
  window.__FOOD_PASSPORT_LOCALE = user.locale;
  window.__FOOD_PASSPORT_TRANSLATE = t;
  window.__FOOD_PASSPORT_LOCALIZE_CATEGORY = (type,id,name,meta) => localizedTaxonomyLabel(user.locale,type,id,name,meta);
  const citySelect=q("#city-select");
  if(citySelect){citySelect.innerHTML='<option value="东京">'+esc(t("cityTokyo"))+'</option><option value="大阪" disabled>'+esc(t("cityOsaka"))+'</option>';citySelect.value=window.foodPassportV01?.getCurrentCity?.()||"东京";const cityLabel=document.querySelector('label[for="city-select"]');if(cityLabel)cityLabel.textContent=t("city");}
  window.foodPassportV01?.setLocale?.();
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
    window.foodPassportV01?.setDietaryFilters(preferences); applyShellLanguage();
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
  q("#global-locate")?.addEventListener("click", () => { closeGlobalMenu(); if (window.foodPassportV01) window.foodPassportV01.locate(); else toast(t("unknown")); });
  q("#global-reset-globe")?.addEventListener("click", () => { if (activeTab !== "explore") return; closeGlobalMenu(); window.foodPassportV01?.resetGlobe(); });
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
  const localized = row?.localized?.[field] || {};
  return localized[user.locale] || localized["zh-CN"] || localized["ja-JP"] || localized["en-US"] || row?.[field] || fallback;
}

function stampTitle(award) {
  if (award.titleKey) return t(award.titleKey);
  if (award.type === "country") {
    const country = (window.__FOOD_TAXONOMY?.countries || []).find((item) => item.id === award.subjectId);
    return country?.culinaryName || country?.name || award.title || award.subjectId;
  }
  const region = (window.__FOOD_TAXONOMY?.cuisineRegions || []).find((item) => item.id === award.subjectId);
  return region?.culinaryName || region?.name || award.title || award.subjectId;
}

function renderPlacement(placement) {
  const award = user.awards.find((item) => item.id === placement.awardId);
  if (!award) return "";
  return `<span class="v02-stamp v02-stamp-placed" data-placement-id="${esc(placement.id)}" style="left:${placement.x * 100}%;top:${placement.y * 100}%" aria-label="${esc(stampTitle(award))}"><span>${esc(stampTitle(award))}</span><small>${esc(award.type === "journey" ? "FP" : award.subjectId.toUpperCase().slice(0, 3))}</small></span>`;
}

function passportCover() {
  const pageCount = activeVolume(user)?.pageCount || config.prototype.pageCount || 8;
  return `<article class="v02-passport-cover"><img src="./assets/branding/food-passport-logo-transparent.png" alt="Food Passport"><span class="v02-kicker">${esc(t("passportKicker"))}</span><h1>Food Passport</h1><p>${esc(t("passportWelcome"))}</p><p class="v02-prototype-note">${esc(t("prototypeNotice"))}</p><button class="v02-primary" id="claim-passport" type="button">${esc(t("claimPassport"))}</button><small>${esc(t("prototypePages", { count: pageCount }))}</small></article>`;
}

function renderPassport() {
  const host = q("#placeholder-view");
  if (!user.passport) { host.innerHTML = `<div class="v02-screen v02-passport-home">${passportCover()}${renderPendingSection()}</div>`; bindPassportActions(); return; }
  const volume = activeVolume(user);
  if (!volume) { user = claimPassport(user, { config }); persist(); return renderPassport(); }
  const current = Math.max(0, Math.min(volume.pageCount - 1, volume.activePage || 0));
  const displayed = [Math.max(0, current - 1), current].filter((page, index, all) => all.indexOf(page) === index);
  const spread = displayed.map((page) => `<section class="v02-paper-page" data-page-index="${page}" aria-label="${esc(t("pageNumber", { page: page + 1 }))}"><span class="v02-page-number">${esc(t("pageNumber", { page: page + 1 }))}</span><div class="v02-stamp-layer">${user.placements.filter((item) => item.volumeId === volume.id && item.pageIndex === page).map(renderPlacement).join("")}</div></section>`).join("");
  host.innerHTML = `<div class="v02-screen v02-passport-home"><header class="v02-screen-head"><div><span class="v02-kicker">${esc(t("passportKicker"))}</span><h1>${esc(t("passport"))}</h1><p>${esc(t("prototypeNotice"))}</p></div><button class="v02-quiet" id="passport-cover-toggle" type="button">${esc(t("openPassport"))}</button></header><div class="v02-book-meta"><span>${esc(t("passportBooks"))} ${volume.number}</span><span>${esc(t("prototypePages", { count: volume.pageCount }))}</span></div><div class="v02-book-controls"><button class="v02-quiet" id="page-prev" type="button" ${current <= 0 ? "disabled" : ""}>‹ ${esc(t("previousPage"))}</button><span>${esc(t("pageNumber", { page: current + 1 }))} / ${volume.pageCount}</span><button class="v02-quiet" id="page-next" type="button" ${current >= volume.pageCount - 1 ? "disabled" : ""}>${esc(t("nextPage"))} ›</button></div><div class="v02-book-spread">${spread}</div><button class="v02-quiet v02-volume-button" id="new-volume" type="button">＋ ${esc(t("createVolume"))}</button>${renderPendingSection()}</div>`;
  bindPassportActions();
}

function renderPendingSection() {
  const pending = pendingAwards(user);
  const entries = pending.map((award) => `<article class="v02-pending-item"><div class="v02-stamp-preview"><span>${esc(stampTitle(award))}</span><small>${esc(award.type === "journey" ? "FP" : award.subjectId.toUpperCase().slice(0, 3))}</small></div><div class="v02-pending-copy"><strong>${esc(stampTitle(award))}</strong><small>${esc(award.type)}</small></div><button class="v02-secondary" data-preview-award="${esc(award.id)}" type="button">${esc(t("previewStamp"))}</button></article>`).join("");
  return `<section class="v02-pending"><h2>${esc(t("pendingStamps"))} <span>${pending.length}</span></h2>${entries || `<p class="v02-empty">${esc(t("noPendingStamps"))}</p>`}</section>`;
}

function bindPassportActions() {
  q("#claim-passport")?.addEventListener("click", async () => { await persist(claimPassport(user, { config })); renderPassport(); });
  q("#page-prev")?.addEventListener("click", async () => { const volume = activeVolume(user); await persist(setActivePage(user, Math.max(0, volume.activePage - 1))); renderPassport(); });
  q("#page-next")?.addEventListener("click", async () => { const volume = activeVolume(user); await persist(setActivePage(user, Math.min(volume.pageCount - 1, volume.activePage + 1))); renderPassport(); });
  q("#new-volume")?.addEventListener("click", async () => { const result = createPassportVolume(user, { config }); await persist(result.state); renderPassport(); toast(t("volumeCreated")); });
  q("#passport-cover-toggle")?.addEventListener("click", () => { const book = q(".v02-book-spread"); book?.scrollIntoView({ behavior: "smooth", block: "start" }); });
  document.querySelectorAll("[data-preview-award]").forEach((button) => button.addEventListener("click", () => openStampPreview(button.dataset.previewAward)));
}

function openStampPreview(awardId) {
  selectedAwardId = awardId; previewOpen = true;
  const volume = activeVolume(user);
  const count = volume?.pageCount || config.prototype.pageCount || 8;
  const options = Array.from({ length: count }, (_, index) => `<option value="${index}" ${index === (volume?.activePage || 0) ? "selected" : ""}>${esc(t("pageNumber", { page: index + 1 }))}</option>`).join("");
  const award = user.awards.find((item) => item.id === awardId);
  const modal = document.createElement("div"); modal.id = "v02-stamp-dialog"; modal.className = "v02-dialog-backdrop"; modal.setAttribute("role", "dialog"); modal.setAttribute("aria-modal", "true");
  modal.innerHTML = `<section class="v02-dialog"><button id="stamp-preview-close" class="v02-dialog-close" type="button" aria-label="${esc(t("close"))}">×</button><span class="v02-kicker">${esc(t("previewStamp"))}</span><div class="v02-stamp-preview v02-stamp-preview-large"><span>${esc(stampTitle(award || {}))}</span><small>${esc(award?.type === "journey" ? "FP" : (award?.subjectId || "").toUpperCase().slice(0, 3))}</small></div><label>${esc(t("selectPage"))}<select id="stamp-target-page">${options}</select></label><p>${esc(t("moveStamp"))}</p><button class="v02-primary" id="stamp-place-confirm" type="button">${esc(t("placeStamp"))}</button></section>`;
  document.body.append(modal);
  q("#stamp-preview-close", modal).addEventListener("click", () => { modal.remove(); previewOpen = false; });
  q("#stamp-place-confirm", modal).addEventListener("click", async () => {
    const pageIndex = Number(q("#stamp-target-page", modal).value), volume = activeVolume(user);
    const result = placeAward(user, { awardId, volumeId: volume?.id, pageIndex }, { config });
    if (!result.placed) { modal.remove(); previewOpen = false; return; }
    await persist(result.state); modal.remove(); previewOpen = false; renderPassport(); toast(t("stampPlaced"));
  });
}

function localizedDetailFacts(row) {
  const items = [];
  const add = (label, value) => { if (value != null && value !== "" && value !== false) items.push(`<div class="v02-detail-fact"><small>${esc(label)}</small><span>${esc(value === true ? "✓" : value)}</span></div>`); };
  add(user.locale === "en-US" ? "Original name" : user.locale === "ja-JP" ? "原語店名" : "原文店名", row.name_original);
  add("Official English name", row.official_name_en);
  add(user.locale === "en-US" ? "Address" : user.locale === "ja-JP" ? "住所" : "完整地址", localizedRestaurant(row, "address"));
  add(user.locale === "en-US" ? "Nearest station" : user.locale === "ja-JP" ? "最寄り駅" : "最近车站", localizedRestaurant(row, "station_names"));
  add("Lunch (JPY)", row.lunch_min_jpy != null ? `${row.lunch_min_jpy}–${row.lunch_max_jpy ?? row.lunch_min_jpy}` : null);
  add("Dinner (JPY)", row.dinner_min_jpy != null ? `${row.dinner_min_jpy}–${row.dinner_max_jpy ?? row.dinner_min_jpy}` : null);
  add(user.locale === "en-US" ? "Opening hours" : user.locale === "ja-JP" ? "営業時間" : "营业时间", localizedRestaurant(row, "hours"));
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
  const extra = document.createElement("div"); extra.id = "v02-detail-tools"; extra.className = "v02-detail-tools";
  extra.innerHTML = `${localizedDetailFacts(row)}<button class="v02-secondary" id="v02-favorite-button" type="button">${isFavorite ? esc(t("favorited")) : esc(t("favorite"))}</button><details class="v02-checkin"><summary>${esc(t("checkIn"))}</summary><form id="v02-checkin-form"><h2>${esc(t("checkInTitle"))}</h2><label>${esc(t("visitDate"))}<input name="visitedOn" type="date" required value="${new Date().toISOString().slice(0, 10)}"></label><label>${esc(t("photoOptional"))}<input name="photo" type="file" accept="image/*"></label><label>${esc(t("noteOptional"))}<textarea name="note" maxlength="2000" rows="3"></textarea></label><button class="v02-primary" type="submit">${esc(t("saveCheckIn"))}</button></form></details>`;
  host.append(extra);
  q("#v02-favorite-button", extra).addEventListener("click", async (event) => { isFavorite = !isFavorite; await persist(toggleFavorite(user, row.id)); event.currentTarget.textContent = t(isFavorite ? "favorited" : "favorite"); toast(t(isFavorite ? "favoriteAdded" : "favoriteRemoved")); });
  q("#v02-checkin-form", extra).addEventListener("submit", async (event) => {
    event.preventDefault(); const form = event.currentTarget, date = form.elements.visitedOn.value, note = form.elements.note.value;
    let photoData = null; const file = form.elements.photo.files?.[0];
    if (file && file.type.startsWith("image/")) photoData = await new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null); reader.onerror = () => resolve(null); reader.readAsDataURL(file); });
    try { const result = recordVisit(user, row, { visitedOn: date, note, photoData }, { config }); await persist(result.state); renderPassportIfVisible(); toast(t("checkInSaved")); }
    catch { toast(t("invalidBackup")); }
  });
}

function renderFavorites() {
  const items = user.favorites.map((entry) => restaurantRows.find((row) => row.id === entry.restaurantId)).filter(Boolean);
  return items.length ? `<ul class="v02-record-list">${items.map((row) => `<li><strong>${esc(localizedRestaurant(row, "name", row.name))}</strong><small>${esc(row.cuisine || "")} · ${esc(row.area || "")}</small></li>`).join("")}</ul>` : `<p class="v02-empty">${esc(t("noRecords"))}</p>`;
}
function renderVisits() {
  return user.visits.length ? `<ul class="v02-record-list">${[...user.visits].reverse().map((visit) => { const row = restaurantRows.find((item) => item.id === visit.restaurantId); return `<li><strong>${esc(localizedRestaurant(row, "name", row?.name || t("unknown")))}</strong><small>${esc(visit.visitedOn)}${visit.note ? ` · ${esc(visit.note)}` : ""}${visit.photoData ? ` · ${esc(t("photoOptional"))}` : ""}</small></li>`; }).join("")}</ul>` : `<p class="v02-empty">${esc(t("noRecords"))}</p>`;
}

function renderMine() {
  const summary = explorationSummary(user);
  q("#placeholder-view").innerHTML = `<div class="v02-screen v02-mine"><header class="v02-screen-head"><div><span class="v02-kicker">FOOD PASSPORT</span><h1>${esc(t("mine"))}</h1><p>${esc(t("localOnly"))}</p></div></header><section class="v02-card"><label class="v02-language-label" for="v02-language">${esc(t("language"))}<select id="v02-language">${SUPPORTED_LOCALES.map((locale) => `<option value="${locale}" ${locale === user.locale ? "selected" : ""}>${locale === "zh-CN" ? "简体中文" : locale === "ja-JP" ? "日本語" : "English"}</option>`).join("")}</select></label></section><section class="v02-stats"><article><strong>${summary.visits}</strong><small>${esc(t("visitedRestaurants"))}</small></article><article><strong>${summary.countries}</strong><small>${esc(t("countriesExplored"))}</small></article><article><strong>${summary.cuisineRegions}</strong><small>${esc(t("regionsExplored"))}</small></article></section><section class="v02-card"><h2>${esc(t("passportArchive"))}</h2>${user.volumes.length ? `<ul class="v02-record-list">${user.volumes.map((volume) => `<li><strong>${esc(t("passportBooks"))} ${volume.number}</strong><small>${esc(t("prototypePages", { count: volume.pageCount }))}</small></li>`).join("")}</ul>` : `<p class="v02-empty">${esc(t("noRecords"))}</p>`}<button id="mine-passport" class="v02-secondary" type="button">${esc(t("passport"))}</button></section><section class="v02-card"><h2>${esc(t("favorite"))}</h2>${renderFavorites()}</section><section class="v02-card"><h2>${esc(t("visitHistory"))}</h2>${renderVisits()}</section><section class="v02-card v02-backup"><button id="backup-export" class="v02-secondary" type="button">${esc(t("exportBackup"))}</button><button id="backup-import-button" class="v02-secondary" type="button">${esc(t("importBackup"))}</button><input id="backup-import-file" type="file" accept="application/json,.json" hidden><p>${esc(t("localOnly"))}</p></section></div>`;
  q("#v02-language").addEventListener("change", async (event) => { user.locale = saveLocalePreference(event.currentTarget.value); await persist(); applyShellLanguage(); renderV02Screen("mine"); });
  q("#mine-passport").addEventListener("click", () => renderV02Screen("passport"));
  q("#backup-export").addEventListener("click", exportBackup);
  q("#backup-import-button").addEventListener("click", () => q("#backup-import-file").click());
  q("#backup-import-file").addEventListener("change", importBackupFile);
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
  if (["passport", "mine", "community"].includes(tab)) { event.preventDefault(); event.stopImmediatePropagation(); renderV02Screen(tab); }
  else if (["explore", "restaurants"].includes(tab)) { q("#placeholder-view").classList.remove("v02-host"); activeTab = tab; applyShellLanguage(); setTimeout(applyShellLanguage, 0); }
}, true);

const detailHost = q("#detail-content");
if (detailHost && "MutationObserver" in globalThis) new MutationObserver(() => { if (!q("#detail-overlay").hidden) addDetailTools(); }).observe(detailHost, { childList: true });
q("#detail-overlay")?.addEventListener("click", (event) => { if (event.target?.id === "detail-close") setTimeout(() => { window.__FOOD_ACTIVE_RESTAURANT = null; }, 0); });
bindGlobalMenu();
applyShellLanguage();
await idbReady;
window.foodPassportV01?.setDietaryFilters(user.settings?.dietaryPreferences || {});
window.foodPassportV01?.setExplorationAwards(user.awards || []);
