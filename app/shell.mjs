import { bindAdminEntry } from "./admin-entry.mjs";
import { brandLockup } from "./brand.mjs";
import { allCountries } from "./catalog/archive.mjs";
import { openReviewDialog } from "./catalog/review.mjs";
import { acceptanceNamespace, accountPilot, feedbackEmail, demoMode, demoModuleUrl, demoNamespace } from "./release-mode.mjs";
import { isPublicRestaurant } from "./catalog/eligibility.mjs";
import { flattenRestaurants } from "./catalog/queries.mjs";
import { localizedRestaurantField } from "./catalog/details.mjs";
import { translate, localePreference, saveLocalePreference, normalizeLocale, localizedTaxonomyLabel } from "./i18n.mjs";
import { createUserStore, importLegacyFavorites, parseBackup } from "./passport/store.mjs";
import { claimPassport, completePassportMigration, createUserState, recordVisit, removeVisit, pendingAwards, activeVolume, selectPassportVolume, setActivePage, placeAward, stampReprintAvailable, toggleFavorite, explorationSummary, localCuisineStampsEnabled } from "./passport/model.mjs";
import { COLLECTION_TYPES, GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS, CONTINENT_COMMEMORATIVE_STAMPS, WORLD_EXPLORER_STAMP, commemorativeStampByAwardId, commemorativeStampTitle } from "./passport/collections.mjs";
import { JOURNEY_BEGINS_ARTWORK, countryStampArtworkPath, countryStampPath } from "./passport/artwork.mjs";
import { continents, emblemPath, starterContinents, themeName, themes, watermarkPath } from "./passport/themes.mjs";
import { bindPassportSwitcher } from "./passport/switcher.mjs";
import { bindPaperTurn } from "./passport/paper-turn.mjs";
import { createAccountController } from "./account/controller.mjs";
import { accountCopy } from "./account/copy.mjs";
import { normalizeStyleId, POSTCARD_MAX_IMAGES } from "./postcards/contract.mjs";
import { bindPostcardCard, deleteCloudPostcard, openCheckInCeremony, postcardCardMarkup, postcardCopy, syncCloudPostcardFavorites } from "./postcards/ui.mjs";

const q = (selector, root = document) => root.querySelector(selector);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
if (demoMode && (!demoModuleUrl || !demoNamespace || acceptanceNamespace)) throw new Error("demo_mode_misconfigured");
const releaseNamespace = demoMode ? demoNamespace : acceptanceNamespace;
window.FoodPassportTheme?.configure(releaseNamespace ? `${releaseNamespace}:` : "");
const countryStampObserver = "IntersectionObserver" in window ? new IntersectionObserver((entries, observer) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    revealCountryStamp(entry.target);
    observer.unobserve(entry.target);
  }
}, { rootMargin: "240px" }) : null;
const watchedCountryStamps = new WeakSet();
function revealCountryStamp(art) {
  art.style.setProperty("--passport-art", `url(${JSON.stringify(new URL(art.dataset.artSrc, document.baseURI).href)})`);
  art.classList.add("is-loaded");
}
function watchCountryStamps(root) {
  const stamps = root.matches?.(".country-stamp-art") ? [root] : root.querySelectorAll?.(".country-stamp-art");
  for (const art of stamps || []) {
    if (watchedCountryStamps.has(art)) continue;
    watchedCountryStamps.add(art);
    if (countryStampObserver) countryStampObserver.observe(art);
    else revealCountryStamp(art);
  }
}
new MutationObserver((records) => {
  for (const record of records) for (const node of record.addedNodes) {
    if (node.nodeType === 1) watchCountryStamps(node);
  }
}).observe(document.documentElement, { childList: true, subtree: true });
watchCountryStamps(document);
const guestStore = createUserStore({ namespace: releaseNamespace });
let store = guestStore, accountController;
let writesInFlight = 0, checkInInFlight = false;

export function updateBlocked() {
  return writesInFlight > 0 || checkInInFlight || importingBackup || Boolean(migratingPassports) ||
    accountController?.updateBlocked() ||
    Boolean(document.querySelector("dialog[open], #detail-overlay:not([hidden]) .v02-checkin[open]"));
}
const acceptanceModule = acceptanceNamespace ? import("./acceptance.mjs") : null;
let config = { prototype: { pageCount: 8, pageCountRange: [1, 64], layout: "free-normalized", allowStampOverlap: true }, awards: { journeyBegins: true, firstCountryVisit: true, firstVerifiedLocalCuisineVisit: true, localCuisineStampsEnabled: false, geographicRegionCommemorativeStamps: false, continentCommemorativeStamps: false, worldExplorationStamp: false } };
const [initialUser, suppliedConfig, acceptance, loadedDemoModule] = await Promise.all([
  store.getState(),
  fetch(new URL("./passport/config.json", import.meta.url)).then((response) => response.ok ? response.json() : null).catch(() => null),
  acceptanceModule,
  demoModuleUrl ? import(demoModuleUrl) : null
]);
const demoModule = loadedDemoModule || null;
if (demoMode && typeof demoModule?.createDemoController !== "function") throw new Error("demo_module_unavailable");
let user = initialUser;
if (suppliedConfig) config = suppliedConfig;
if (!user.locale) user.locale = localePreference();
let activeTab = "explore", renderToken = 0, menuOpen = false, menuReturnFocus = null, passportOpen = false, passportOpening = false;
const checkinDrafts = new Map();
let appliedExploreLocale = null, detailToolsScrollFrame = 0;
let readingArchive = null, paperTurn, switcher;
let aboutCopy, aboutLoading = false;
user.settings = { ...(user.settings || {}), postcardStyleId: normalizeStyleId(user.settings?.postcardStyleId), dietaryPreferences: { halal: user.settings?.dietaryPreferences?.halal === true, vegetarian: user.settings?.dietaryPreferences?.vegetarian === true } };
let restaurantRows = flattenRestaurants(window.__FOOD_DATA || []);
function demoText(key, vars) { return demoModule?.demoText ? demoModule.demoText(user.locale, key, vars) : ""; }
async function migrateFormalFavorites() {
  if (acceptanceNamespace || demoMode || store !== guestStore) return;
  let keys;
  try { keys = JSON.parse(localStorage.getItem("tokyo-food-fav")); } catch { return; }
  const next = importLegacyFavorites(user, keys, window.foodPassportData.getLegacyFavorites());
  if (next !== user) await persist(current => importLegacyFavorites(current, keys, window.foodPassportData.getLegacyFavorites()));
}

let migratingPassports;
async function migrateSavedPassports() {
  if (migratingPassports) await migratingPassports;
  migratingPassports = (async () => {
    const next = completePassportMigration(user, window.__FOOD_TAXONOMY, { config, rows: restaurantRows });
    const changed = next !== user;
    if (changed) await persist(current => completePassportMigration(current, window.__FOOD_TAXONOMY, { config, rows: restaurantRows }));
    await migrateFormalFavorites();
    return changed;
  })();
  try { return await migratingPassports; } finally { migratingPassports = null; }
}

window.addEventListener("food-passport:catalog-loaded", (event) => {
  restaurantRows = flattenRestaurants(window.__FOOD_DATA || []);
  const active = event.detail?.cityId;
  if (active) document.dispatchEvent(new CustomEvent("food-passport:city-changed", { detail: event.detail }));
  applyShellLanguage();
  migrateSavedPassports().then((changed) => {
    if (changed && activeTab === "passport") renderPassport();
    if (activeTab === "mine") renderMine();
  }).catch(console.error);
});

function t(key, vars) { return translate(user.locale, key, vars) || key; }
function toast(message) {
  const node = q("#toast");
  if (!node) return;
  node.textContent = message;
  node.classList.add("is-visible");
  clearTimeout(node._v02Timer);
  node._v02Timer = setTimeout(() => node.classList.remove("is-visible"), 2400);
}
function adoptUser(saved) {
  saved.settings = { ...(saved.settings || {}), reminders: saved.settings?.reminders === true,
    postcardStyleId: normalizeStyleId(saved.settings?.postcardStyleId),
    dietaryPreferences: { halal: saved.settings?.dietaryPreferences?.halal === true,
      vegetarian: saved.settings?.dietaryPreferences?.vegetarian === true } };
  saved.postcards = Array.isArray(saved.postcards) ? saved.postcards : [];
  user = saved;
  updatePassportNav();
  window.foodPassportExplore?.setExplorationAwards(user.awards);
  return saved;
}
function localSaved(target, saved) {
  if (store === target) {
    adoptUser(saved);
    if (target !== guestStore) accountController?.localChanged();
  }
  return saved;
}
async function persist(next = user) {
  const target = store;
  writesInFlight++;
  try { return localSaved(target, await (typeof next === "function" ? target.mutateState(next) : target.saveState(next))); }
  catch (error) {
    if (error.message === "profile_changed_after_import") window.alert(t("backupProfileUpdated"));
    throw error;
  } finally { writesInFlight--; }
}
let cloudPostcardSyncPromise = null, cloudPostcardSyncAt = 0;
function syncCloudPostcards(force = false) {
  if (demoMode || store === guestStore || typeof fetch !== "function") return Promise.resolve(false);
  if (cloudPostcardSyncPromise) return cloudPostcardSyncPromise;
  if (!force && Date.now() - cloudPostcardSyncAt < 5000) return Promise.resolve(false);
  cloudPostcardSyncPromise = syncCloudPostcardFavorites({ getUser: () => user, persist, localOnly: demoMode })
    .then((changed) => { cloudPostcardSyncAt = Date.now(); if (changed && activeTab === "mine") refreshMineSafely(); return changed; })
    .catch(() => false)
    .finally(() => { cloudPostcardSyncPromise = null; });
  return cloudPostcardSyncPromise;
}
// Guests can browse everything public and preview passport/stamp styles, but
// personal records need an account. The standalone acceptance preview build is
// the only isolated exception (it is never part of the public release bundle).
function guestRestricted() { return store === guestStore && !acceptance && !demoMode; }
function requireAccount() {
  if (!guestRestricted()) return true;
  accountController?.requireAccount?.();
  return false;
}
function applyShellLanguage() {
  document.documentElement.lang = user.locale;
  document.querySelectorAll(".bottom-nav .nav-item").forEach((button) => { const span = q(":scope > span:last-child", button); if (span) span.textContent = t(button.dataset.tab); if (button.dataset.tab === "passport") button.setAttribute("aria-label", t("passport")); });
  const explore = q("#explore-view"); if (explore) { const h = q(".world-label h1", explore), p = q(".world-label p", explore); if (h) h.textContent = t("exploreTitle"); if (p) p.textContent = t("exploreSubtitle"); }
  const directory = q("#restaurants-view"); if (directory) { const h = q(".directory-heading h1", directory), input = q("#directory-query", directory), random = q("#directory-random", directory), summary = q("#advanced-title", directory); if (h) h.textContent = t("restaurants"); if (input) { input.placeholder = t("search"); input.setAttribute("aria-label", t("search")); } if (random) random.textContent = t("random"); if (summary) summary.textContent = t("advanced"); }
  const labels = { "global-menu-title":"globalMenu", "global-language-label":"language", "global-theme-label":"appearance" };
  for (const [id,key] of Object.entries(labels)) { const node=q(`#${id}`); if(node)node.textContent=t(key); }
  window.__FOOD_PASSPORT_LOCALE = user.locale;
  window.__FOOD_PASSPORT_TRANSLATE = t;
  window.__FOOD_PASSPORT_LOCALIZE_CATEGORY = (type,id,name,meta) => localizedTaxonomyLabel(user.locale,type,id,name,meta);
  const citySelect=q("#city-select");
  if(citySelect){const cities=window.foodPassportData?.getCities?.()||[];if(cities.length){citySelect.innerHTML=cities.map(city=>{const name=city.names?.[user.locale]||city.names?.["zh-CN"]||city.id;const status=city.status==="open"?t("cityAvailable"):t("cityNotYetAvailable");return `<option value="${esc(city.id)}"${city.status==="open"?"":" disabled"}>${esc(name)} · ${status}</option>`}).join("");}else citySelect.innerHTML='<option value="东京">'+esc(t("cityTokyo"))+'</option><option value="大阪" disabled>'+esc(t("cityOsaka"))+'</option>';citySelect.value=window.foodPassportData?.getCity?.()?.id||window.foodPassportExplore?.getCurrentCity?.()||"东京";const cityLabel=document.querySelector('label[for="city-select"]');if(cityLabel)cityLabel.textContent=t("city");}
  if (window.foodPassportExplore?.setLocale && appliedExploreLocale !== user.locale) {
    appliedExploreLocale = user.locale;
    window.foodPassportExplore.setLocale();
  }
  window.dispatchEvent(new Event("food-passport:language"));
  updatePassportNav();
  q("#global-menu-button")?.setAttribute("aria-label", t("globalMenu"));
  q("#global-menu-close")?.setAttribute("aria-label", t("close"));
  const languageSelect=q("#global-language"); if(languageSelect)languageSelect.value=user.locale;
  const themeSelect=q("#global-theme");
  if(themeSelect){themeSelect.value=window.FoodPassportTheme?.preference?.()||"system";for(const [value,key] of [["system","themeSystem"],["light","themeLight"],["dark","themeDark"]]){const option=themeSelect.querySelector(`option[value="${value}"]`);if(option)option.textContent=t(key);}}
  if (q("#about-page").open) renderAbout();
}

function renderAbout() {
  q("#about-title").textContent = t("aboutFoodPassport");
  q("#about-close").setAttribute("aria-label", t("close"));
  const status = q("#about-status"), retry = q("#about-retry");
  status.hidden = Boolean(aboutCopy);
  status.textContent = t(aboutLoading ? "aboutLoading" : "aboutLoadError");
  retry.hidden = aboutLoading || Boolean(aboutCopy);
  retry.textContent = t("aboutRetry");
  if (!aboutCopy) return;
  const copy = aboutCopy.locales[user.locale];
  const links = (keys) => `<ul>${keys.filter((key) => aboutCopy.links[key] && copy.linkLabels[key]).map((key) => `<li><a href="${esc(aboutCopy.links[key])}" target="_blank" rel="noopener noreferrer">${esc(copy.linkLabels[key])}</a></li>`).join("")}</ul>`;
  const paragraphs = (section) => section.paragraphs.map((text) => `<p>${esc(text)}</p>`).join("");
  const section = (item, extras = "") => `<section><h2>${esc(item.title)}</h2>${paragraphs(item)}${extras}</section>`;
  const [intro, terms, privacy, dining, credits] = copy.sections;
  q("#about-copy").innerHTML = `<p class="about-draft">${esc(t("version"))} ${esc(aboutCopy.version)} · ${esc(copy.draftNotice)}</p>
    ${paragraphs(intro)}${section(terms)}${section(privacy, links(["privacy", "terms", "githubPrivacy"]))}${section(dining)}
    ${section(credits, links(["mapTerms", "codeLicense", "abrSource", "abrTerms", "jageocoderTerms", "overtureTerms", "coordinateLicenses"]))}${section(copy.contact, links(["repository", "issues"]))}`;
}

function prepareFeedback() {
  const version = window.foodPassportData.getManifest()?.manifestVersion || aboutCopy?.version || t("unknown");
  const subject = `[Culipassia ${version}] ${t("bugReport")}`;
  const draft = q("#feedback-template");
  const emailLink = q("#feedback-email");
  q("#feedback-title").textContent = t("bugReport");
  q("#feedback-help").textContent = t(feedbackEmail ? "feedbackEditHelp" : "feedbackEmailUnavailable");
  q("#feedback-copy").textContent = t("copyFeedback");
  q("#feedback-review").textContent = t("reviewFeedback");
  const copyAddress = q("#feedback-copy-address");
  copyAddress.textContent = t("copyFeedbackAddress");
  copyAddress.hidden = !feedbackEmail;
  emailLink.textContent = t("openFeedbackEmail");
  emailLink.hidden = !feedbackEmail;
  q("#feedback-status").textContent = "";
  draft.value = t("feedbackTemplate", { version, page: t(activeTab) });
  emailLink.onclick = () => {
    const body = draft.value.replace(/\r?\n/g, "\r\n");
    emailLink.href = feedbackEmail ? `mailto:${feedbackEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` : "";
  };
  if (feedbackEmail) emailLink.onclick();
}

async function copyFeedback(addressOnly) {
  const field = q("#feedback-template");
  const value = addressOnly ? feedbackEmail : field.value;
  const status = q("#feedback-status");
  try {
    await navigator.clipboard.writeText(value);
    status.textContent = t("feedbackCopied");
  } catch {
    if (addressOnly) {
      status.textContent = value;
    } else {
      field.focus();
      field.select();
      field.setSelectionRange(0, field.value.length);
      status.textContent = t("feedbackSelectCopy");
    }
  }
}

async function loadAbout() {
  if (aboutLoading) return;
  aboutLoading = true;
  renderAbout();
  try { aboutCopy = await window.foodPassportData.getAbout(); }
  catch { aboutCopy = null; }
  finally { aboutLoading = false; renderAbout(); }
}

function closeGlobalMenu(fromPop = false) {
  if (!menuOpen) return;
  if (q("#about-page").open) q("#about-page").close();
  menuOpen = false; q("#global-menu-backdrop").hidden = true; q("#global-menu-button").setAttribute("aria-expanded", "false");
  if (!fromPop && history.state?.foodPassportMenu) history.back();
  menuReturnFocus?.focus?.({ preventScroll: true }); menuReturnFocus = null;
}
function openGlobalMenu() {
  if (menuOpen) return;
  menuOpen = true; menuReturnFocus = document.activeElement; q("#global-menu-backdrop").hidden = false; q("#global-menu-button").setAttribute("aria-expanded", "true");
  history.pushState({ ...(history.state || {}), foodPassportMenu: true }, "", "#menu"); q("#global-menu-close").focus({ preventScroll: true }); applyShellLanguage();
}
function openAbout() {
  const aboutPage = q("#about-page");
  if (!aboutPage || aboutPage.open) return;
  prepareFeedback();
  aboutPage.showModal();
  aboutPage.scrollTop = 0;
  if (aboutCopy) renderAbout(); else loadAbout();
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
  const updateLanguage = async (event) => {
    const requested = event.currentTarget.value;
    if (guestRestricted()) user = { ...user, locale: normalizeLocale(requested) };
    else {
      const locale = saveLocalePreference(requested);
      await persist(current => ({ ...current, locale }));
    }
    applyShellLanguage();
    if (activeTab === "passport") renderPassport();
    else if (activeTab === "mine") renderMine();
    await accountController?.languageChanged();
  };
  q("#global-language").addEventListener("change", updateLanguage);
  q("#global-theme")?.addEventListener("change", (event) => { window.FoodPassportTheme?.set(event.currentTarget.value); });
  const aboutPage = q("#about-page");
  q("#about-close").addEventListener("click", () => aboutPage.close());
  q("#about-retry").addEventListener("click", loadAbout);
  q("#feedback-copy").addEventListener("click", () => copyFeedback(false));
  q("#feedback-review").addEventListener("click", () => openReviewDialog("feedback", null, q("#feedback-template").value));
  q("#feedback-copy-address").addEventListener("click", () => copyFeedback(true));
}

function showOnly(tab) {
  activeTab = tab;
  if (tab !== "explore") window.foodPassportExplore?.cancelGlobeMotion();
  q("#explore-view").hidden = !["explore"].includes(tab);
  q("#restaurants-view").hidden = tab !== "restaurants";
  q("#placeholder-view").hidden = !["passport", "community", "mine"].includes(tab);
  q("#placeholder-view").classList.add("v02-host");
  document.querySelectorAll(".nav-item").forEach((button) => button.classList.toggle("is-active", button.dataset.tab === tab));
}

function stampTitle(award) {
  if (award.titleKey) return t(award.titleKey);
  if (award.type === "country") {
    const country=allCountries(window.__FOOD_TAXONOMY).find(item=>item.id===award.subjectId);
    const translated=localizedTaxonomyLabel(user.locale,"countryCuisines",award.subjectId,"",window.__FOOD_TAXONOMY?.countryCuisines?.[award.subjectId]);
    if(translated)return translated;
    const name=localizedTaxonomyLabel(user.locale,"country",country?.id||award.subjectId,country?.name||award.title||award.subjectId,country);
    return user.locale==="en-US"?name+" cuisine":name+"料理";
  }
  if (award.type === COLLECTION_TYPES.geographicRegion || award.type === COLLECTION_TYPES.continent || award.type === COLLECTION_TYPES.world) {
    const stamp = commemorativeStampByAwardId(award.id);
    if (stamp) return commemorativeStampTitle(stamp, user.locale);
  }
  const region=(window.__FOOD_TAXONOMY?.cuisineRegions||[]).find(item=>item.id===award.subjectId);
  return localizedTaxonomyLabel(user.locale,"cuisines",award.subjectId,region?.culinaryName||region?.name||award.title||award.subjectId,region);
}
function stampRarity(award) {
  const names = {
    common: { "zh-CN": "普通", "ja-JP": "コモン", "en-US": "Common" },
    rare: { "zh-CN": "稀有", "ja-JP": "レア", "en-US": "Rare" },
    epic: { "zh-CN": "史诗", "ja-JP": "エピック", "en-US": "Epic" },
    legendary: { "zh-CN": "传说", "ja-JP": "レジェンド", "en-US": "Legendary" }
  };
  return names[stampRarityKey(award)]?.[user.locale] || "";
}
function stampRarityKey(award) {
  if (award.type === COLLECTION_TYPES.country) return "common";
  if ([COLLECTION_TYPES.geographicRegion, COLLECTION_TYPES.localCuisine].includes(award.type)) return "rare";
  if (award.type === COLLECTION_TYPES.continent) return "epic";
  if (award.type === COLLECTION_TYPES.world) return "legendary";
  return "";
}

function stampVisual(award) {
  if (award.id === "journey:begins") return `<img class="stamp-welcome-art" src="${JOURNEY_BEGINS_ARTWORK}" alt="${esc(stampTitle(award))}">`;
  if (award.type === COLLECTION_TYPES.country) {
    const path = countryStampArtworkPath(award.subjectId);
    if (path) return `<span class="stamp-formal-art passport-art-mask country-stamp-art" data-art-src="${path}" aria-hidden="true"></span>`;
  }
  const stamp = commemorativeStampByAwardId(award.id);
  if (stamp && ['final-signoff', 'candidate-review'].includes(stamp.artworkStatus)) return artworkMask(stamp.artwork, 'stamp-formal-art');
  return '<span>' + esc(stampTitle(award)) + '</span><small>' + esc((award.subjectId || award.type || '').toUpperCase().slice(0,3)) + '</small>';
}
function renderPlacement(placement, interactive = false) {
  const award = user.awards.find((item) => item.id === placement.awardId);
  if (!award) return "";
  const canReprint = interactive && !guestRestricted() && stampReprintAvailable(user, placement);
  const tag = canReprint ? "button" : "span";
  const control = canReprint ? `type="button" data-reprint-id="${esc(placement.id)}" aria-haspopup="dialog"` : "";
  const label = canReprint ? `${stampTitle(award)} · ${t("reprintStamp")}` : stampTitle(award);
  return `<${tag} ${control} class="v02-stamp v02-stamp-placed" data-rarity="${stampRarityKey(award)}" data-placement-id="${esc(placement.id)}" style="left:${placement.x * 100}%;top:${placement.y * 100}%" aria-label="${esc(label)}">${stampVisual(award)}</${tag}>`;
}

function themeStyle(id = "archive") {
  const theme = themes[id] || themes.archive;
  return `--book-cover:${theme.cover};--book-edge:${theme.edge};--book-foil:${theme.foil};--book-paper:${theme.paper};--book-ink:${theme.ink}`;
}
function artworkMask(path, className, emblemTheme) {
  // A relative URL in a CSS custom property resolves at its consuming stylesheet.
  const url = esc(JSON.stringify(new URL(path, document.baseURI).href));
  const theme = emblemTheme ? ` data-emblem-theme="${esc(emblemTheme)}"` : "";
  return `<span class="${className} passport-art-mask"${theme} aria-hidden="true" style="--passport-art:url(${url})"></span>`;
}
function bookIcon(volume) {
  const path = emblemPath(volume?.themeId);
  return path ? artworkMask(path, "passport-art-emblem", volume.themeId) :
    '<svg class="passport-art-emblem" aria-hidden="true" viewBox="0 0 64 64"><use href="./assets/passports/marks.svg#journey"/></svg>';
}
function bookName(volume) { return themeName(volume?.continentId, user.locale) || t("legacyPassport"); }
function displayedVolume() {
  if (readingArchive) return user.volumes.find((volume) => volume.id === readingArchive);
  const volume = activeVolume(user);
  return volume?.continentId ? volume : null;
}
function updatePassportNav() {
  const button = q(".nav-passport"), volume = activeVolume(user);
  if (!button) return;
  q(".passport-nav-theme", button)?.remove();
  const defaultImage = q("img", button);
  defaultImage.hidden = Boolean(volume?.continentId);
  if (volume?.continentId) button.insertAdjacentHTML("afterbegin", `<span class="passport-nav-theme">${bookIcon(volume)}</span>`);
  button.style.cssText = themeStyle(volume?.themeId);
  button.setAttribute("aria-label", volume?.continentId ? `${t("passport")} · ${bookName(volume)}` : t("passport"));
  button.setAttribute("aria-keyshortcuts", "ArrowUp Shift+F10");
}
function coverArtwork(volume) {
  const name = themeName(volume.continentId, user.locale, { cover: true }) || bookName(volume);
  return `<span class="passport-cover-brand">CULIPASSIA</span><span class="passport-emblem">${bookIcon(volume)}</span>
    <span class="passport-cover-name">${esc(name)}</span>
    ${volume.continentId ? '<span class="passport-collector-mark passport-art-mask" aria-hidden="true"></span>' : ""}`;
}
function passportCover(volume) {
  return `<button class="v02-passport-cover passport-themed-cover" id="passport-cover-toggle" type="button" aria-label="${esc(t("openPassport"))}">${coverArtwork(volume)}</button>`;
}
function guestStampPreview() {
  const samples = [];
  samples.push({ award: { id: "journey:begins", type: "journey", subjectId: "journey-begins", titleKey: "journeyBegins" }, title: t("journeyBegins") });
  for (const country of (window.__FOOD_TAXONOMY?.countries || []).filter((item) => countryStampPath(item.id)).slice(0, 4)) {
    const title = localizedTaxonomyLabel(user.locale, "country", country.id, country.name, country);
    samples.push({ award: { id: `country:${country.id}`, type: COLLECTION_TYPES.country, subjectId: country.id, title }, title });
  }
  for (const stamp of [...GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS.slice(0, 1), ...CONTINENT_COMMEMORATIVE_STAMPS.slice(0, 1)]) {
    samples.push({ award: { ...stamp, id: stamp.awardId }, title: commemorativeStampTitle(stamp, user.locale), rarity: stamp.rarity });
  }
  if (!samples.length) return "";
  return `<div class="passport-preview-stamps"><h2>${esc(t("passportStylePreview"))}</h2><div class="regional-stamp-catalog">${samples.map(({ award, title, rarity }) =>
    `<figure data-rarity="${esc(rarity || stampRarityKey(award))}" data-unlocked="true"><div class="v02-stamp-preview">${stampVisual(award)}</div><figcaption>${esc(title || "")}</figcaption></figure>`).join("")}</div></div>`;
}
function starterPicker() {
  const guest = guestRestricted();
  return `<section class="passport-starter" aria-labelledby="passport-starter-title"><h1 id="passport-starter-title" tabindex="-1">${esc(t("chooseStarterPassport"))}</h1>
    ${guest ? `<p class="passport-preview-hint">${esc(t("guestPassportPreviewHelp"))}</p>` : ""}
    <div class="passport-starter-grid">${starterContinents.map((id) => `<button type="button" data-starter="${id}" style="${themeStyle(id)}">${bookIcon({ themeId:id })}<span>${esc(themeName(id, user.locale))}</span></button>`).join("")}</div>
    ${guest ? guestStampPreview() : ""}
    ${guest ? `<button class="v02-primary passport-guest-signin" type="button" data-guest-signin>${esc(t("guestSignInCta"))}</button>` : ""}
    <p class="passport-commemorative">${bookIcon({ themeId:"antarctica" })}<span>${esc(t("antarcticaUnlock"))}</span></p></section>`;
}
function paperDecoration(volume, index) {
  const path = watermarkPath(volume.themeId, index);
  return path ? artworkMask(path, "passport-watermark") : "";
}
function paperContent(volume, index, showPageNumber = true) {
  return `${paperDecoration(volume, index)}${showPageNumber ? `<span class="v02-page-number">${esc(t("pageNumber", { page: index + 1 }))}</span>` : ""}
    <div class="v02-stamp-layer">${user.placements.filter((item) => item.volumeId === volume.id && item.pageIndex === index).map((item) => renderPlacement(item, showPageNumber)).join("")}</div>`;
}

let passportReturnTab = "explore";
let passportReturnFocus = null;

function enterPassport(previous = activeTab, archiveId = null) {
  if (previous !== "passport") {
    passportReturnTab = previous;
    passportReturnFocus = document.activeElement;
  }
  readingArchive = archiveId;
  passportOpen = false;
  passportOpening = false;
  document.body.classList.add("passport-immersive");
  renderV02Screen("passport");
  q("#passport-cover-toggle, #passport-starter-title")?.focus({ preventScroll: true });
}

function leavePassport() {
  if (q("#v02-stamp-dialog") || q("#v02-stamp-drawer") || switcher?.isOpen) return;
  paperTurn?.destroy();
  readingArchive = null;
  passportOpen = false;
  passportOpening = false;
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
  paperTurn?.destroy();
  const host = q("#placeholder-view");
  host.setAttribute("role", "dialog");
  host.setAttribute("aria-modal", "true");
  host.setAttribute("aria-label", t("passport"));
  const volume = displayedVolume();
  const current = volume?.activePage || 0;
  const opened = Boolean(passportOpen && volume);
  const close = `<button id="passport-cover-close" class="passport-exit" type="button" aria-label="${esc(t("close"))}">×</button>`;
  const switchButton = user.volumes.some((book) => book.continentId) ?
    `<button class="passport-reader-switch" type="button" data-passport-switch="reader" aria-haspopup="dialog" aria-label="${esc(t("switchPassport"))}">${bookIcon(volume)}</button>` : "";
  const stampButton = opened && volume?.continentId ?
    `<button id="passport-stamp-open" class="passport-stamp-open" type="button">${esc(t("stampButton"))}</button>` : "";
  const readPage = opened ? `<section class="v02-paper-page v02-single-page" data-page-index="${current}" tabindex="0" aria-label="${esc(t("pageNumber", { page: current + 1 }))}">${paperContent(volume, current)}</section>
    ${passportOpening ? `<div class="v02-passport-flip-cover passport-themed-cover" aria-hidden="true">${coverArtwork(volume)}</div>` : ""}` : "";
  const pageControls = opened ? `<div class="passport-bottom-controls"><button id="page-prev" type="button" aria-label="${esc(t("previousPage"))}" ${passportOpening || current === 0 ? "disabled" : ""}>‹</button>
    ${stampButton}
    <button id="page-next" type="button" aria-label="${esc(t("nextPage"))}" ${passportOpening || current === volume.pageCount - 1 ? "disabled" : ""}>›</button></div>` : "";
  const stageState = opened ? (passportOpening ? "is-opening" : "is-open") : "is-closed";
  const body = volume ? `<div class="v02-passport-stage ${stageState}">${opened ? readPage : passportCover(volume)}</div>` : starterPicker();
  host.innerHTML = `<div class="v02-screen v02-passport-home" data-book-theme="${volume?.themeId || "archive"}" style="${themeStyle(volume?.themeId)}">
    ${close}${switchButton}${body}${pageControls}</div>`;
  if (passportOpening) {
    const cover = q(".v02-passport-flip-cover", host);
    if (cover) {
      const finish = () => {
        if (!cover.isConnected) return;
        passportOpening = false;
        cover.remove();
        q("#page-prev", host).disabled = current === 0;
        q("#page-next", host).disabled = current === volume.pageCount - 1;
      };
      cover.addEventListener("animationend", finish, { once: true });
      setTimeout(finish, 850);
    }
  }
  if (opened) paperTurn = bindPaperTurn(q(".v02-single-page", host), {
    canTurn: (direction) => !passportOpening && !q("#v02-stamp-dialog") && !q("#v02-stamp-drawer") && !switcher?.isOpen && current + direction >= 0 && current + direction < volume.pageCount,
    nextContent: (direction) => paperContent(volume, current + direction, false),
    onTurn: async (direction) => {
      try {
        if (guestRestricted()) adoptUser(setActivePage(user, current + direction, volume.id));
        else await persist(state => setActivePage(state, current + direction, volume.id));
      }
      catch { toast(t("invalidBackup")); return; }
      if (activeTab !== "passport" || displayedVolume()?.id !== volume.id) return;
      renderPassport();
      q(".v02-single-page")?.focus({ preventScroll: true });
    }
  });
  bindPassportActions();
}

async function chooseBook(volumeId) {
  if (!requireAccount()) return;
  const volume = user.volumes.find((book) => book.id === volumeId);
  if (!volume?.continentId) return;
  const next = !user.passport.starterContinentId && volume.continentId !== "antarctica" ?
    claimPassport(user, { config, continentId: volume.continentId }) : selectPassportVolume(user, volumeId);
  if (next !== user) await persist(current => !current.passport.starterContinentId && volume.continentId !== "antarctica" ? claimPassport(current, { config, continentId: volume.continentId }) : selectPassportVolume(current, volumeId));
  if (activeTab === "passport") {
    readingArchive = null;
    passportOpen = false;
    passportOpening = false;
    renderPassport();
    q("#passport-cover-toggle")?.focus({ preventScroll: true });
  }
}

function bindPassportActions() {
  q("#passport-cover-toggle")?.addEventListener("click", async (event) => {
    event.currentTarget.disabled = true;
    if (activeTab !== "passport") return;
    passportOpen = true;
    passportOpening = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderPassport();
    q(".v02-single-page")?.focus({ preventScroll: true });
  });
  q("#passport-cover-close")?.addEventListener("click", leavePassport);
  q("#passport-stamp-open")?.addEventListener("click", () => openStampDrawer(displayedVolume()));
  q("[data-guest-signin]")?.addEventListener("click", () => requireAccount());
  q("#page-prev")?.addEventListener("click", () => paperTurn?.turn(-1));
  q("#page-next")?.addEventListener("click", () => paperTurn?.turn(1));
  for (const button of document.querySelectorAll("[data-starter]")) {
    button.addEventListener("click", async () => {
      if (!requireAccount()) return;
      for (const option of document.querySelectorAll("[data-starter]")) option.disabled = true;
      try {
        await persist(state => claimPassport(state, { config, continentId: button.dataset.starter }));
        if (activeTab === "passport") { renderPassport(); q("#passport-cover-toggle")?.focus({ preventScroll: true }); }
      } catch { renderPassport(); toast(t("invalidBackup")); }
    });
  }
  for (const button of document.querySelectorAll("[data-reprint-id]")) {
    let press;
    const clear = () => { clearTimeout(press?.timer); press = null; };
    const open = () => {
      if (!button.isConnected || passportOpening || switcher?.isOpen || q(".passport-turn-visual")) return;
      if (!requireAccount()) return;
      const placement = user.placements.find((item) => item.id === button.dataset.reprintId);
      if (stampReprintAvailable(user, placement)) openStampPreview(placement.awardId, placement);
    };
    button.addEventListener("pointerdown", (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      clear();
      button.setPointerCapture(event.pointerId);
      press = { x: event.clientX, y: event.clientY, timer: setTimeout(open, 470) };
    });
    button.addEventListener("pointermove", (event) => {
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) clear();
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) button.addEventListener(type, clear);
    for (const type of ["contextmenu", "selectstart", "dragstart"]) button.addEventListener(type, (event) => event.preventDefault());
    button.addEventListener("click", (event) => { if (!event.detail) open(); });
  }
}

document.addEventListener("keydown", (event) => {
  if (activeTab !== "passport" || q("#v02-stamp-dialog") || q("#v02-stamp-drawer") || switcher?.isOpen) return;
  if (event.key === "Escape") { event.preventDefault(); leavePassport(); }
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    paperTurn?.turn(event.key === "ArrowLeft" ? -1 : 1);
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

function openStampDrawer(volume) {
  if (!volume?.continentId || q("#v02-stamp-drawer")) return;
  const pending = pendingAwards(user);
  const placed = user.placements
    .map((item) => ({ placement: item, award: user.awards.find((award) => award.id === item.awardId) }))
    .filter(item => item.award);
  const taxonomy = window.__FOOD_TAXONOMY || {};
  const countries = new Map((taxonomy.countries || []).map((country) => [country.id, country]));
  const awarded = new Set((user.awards || []).map((award) => award.id));
  const availableCountries = [...countries.values()].filter(country => countryStampPath(country.id));
  const countryIds = new Set(availableCountries.map((country) => country.id));
  const regions = localCuisineStampsEnabled(config)
    ? (taxonomy.cuisineRegions || []).filter((region) => countryIds.has(region.countryId))
    : [];
  const unearned = [
    ...availableCountries.filter(country => !awarded.has(`country:${country.id}`)).map(country => ({ id: `country:${country.id}`, type: COLLECTION_TYPES.country, subjectId: country.id, title: localizedTaxonomyLabel(user.locale, "country", country.id, country.name, country) })),
    ...regions.filter(region => !awarded.has(`cuisine-region:${region.id}`)).map(region => ({ id: `cuisine-region:${region.id}`, type: COLLECTION_TYPES.localCuisine, subjectId: region.id, title: localizedTaxonomyLabel(user.locale, "cuisines", region.id, region.culinaryName || region.name, region) }))
  ];
  const item = (award, extra = "") => `<article class="stamp-drawer-item" data-rarity="${stampRarityKey(award)}"><div class="v02-stamp-preview">${stampVisual(award)}</div><div><strong>${esc(stampTitle(award))}</strong><small>${esc([stampRarity(award), extra].filter(Boolean).join(" · "))}</small></div>${award.status === "pending" ?
    `<button class="v02-secondary" type="button" data-stamp-award="${esc(award.id)}">${esc(t("previewStamp"))}</button>` : ""}</article>`;
  const dialog = document.createElement("dialog");
  dialog.id = "v02-stamp-drawer";
  dialog.className = "v02-dialog-backdrop stamp-drawer";
  dialog.innerHTML = `<section class="v02-dialog"><header class="stamp-drawer-head"><div><h2>${esc(t("stampDrawerTitle"))}</h2><p>${esc(bookName(volume))} · ${esc(t("stampDrawerHint"))}</p></div><button class="v02-dialog-close" type="button" data-stamp-close aria-label="${esc(t("close"))}">×</button></header>
    <div class="stamp-drawer-body">
      ${pending.length ? `<h3>${esc(t("stampPending"))}</h3>${pending.map((award) => item(award, t("stampPending"))).join("")}` : `<p class="v02-empty">${esc(t("stampNone"))}</p>`}
      ${placed.length ? `<h3>${esc(t("stampPlaced"))}</h3>${placed.map(({ award, placement }) => `<article class="stamp-drawer-item" data-rarity="${stampRarityKey(award)}"><div class="v02-stamp-preview">${stampVisual(award)}</div><div><strong>${esc(stampTitle(award))}</strong><small>${esc([stampRarity(award), t("stampPlaced"), bookName(user.volumes.find(book => book.id === placement.volumeId)), t("pageNumber", { page: placement.pageIndex + 1 })].filter(Boolean).join(" · "))}</small></div>${!guestRestricted() && stampReprintAvailable(user, placement) ? `<button class="v02-quiet" type="button" data-stamp-reprint="${esc(placement.id)}">${esc(t("reprintStamp"))}</button>` : ""}</article>`).join("")}` : ""}
      <details class="stamp-drawer-unearned"><summary>${esc(({"zh-CN":"地区纪念章目录 · 发放规则待定","ja-JP":"地域記念スタンプ · 配布条件未定","en-US":"Regional stamps · award policy pending"})[user.locale] || "Regional stamps")} · 35</summary><div class="regional-stamp-catalog">${GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS.map(stamp => `<figure data-rarity="rare" data-unlocked="${awarded.has(stamp.awardId)}"><div class="v02-stamp-preview">${stampVisual({ ...stamp, id: stamp.awardId })}</div><figcaption>${esc(commemorativeStampTitle(stamp, user.locale))}</figcaption></figure>`).join("")}</div></details>
      <details class="stamp-drawer-unearned"><summary>${esc(({"zh-CN":"史诗与传说纪念章","ja-JP":"エピックとレジェンド記念スタンプ","en-US":"Epic and legendary stamps"})[user.locale])} · 7</summary><div class="regional-stamp-catalog epic-legendary-catalog">${[...CONTINENT_COMMEMORATIVE_STAMPS, WORLD_EXPLORER_STAMP].map(stamp => `<figure data-rarity="${stamp.rarity}" data-unlocked="${awarded.has(stamp.awardId)}"><div class="v02-stamp-preview">${stamp.goldArtwork ? `<img class="stamp-gold-art" loading="lazy" decoding="async" src="${esc(stamp.goldArtwork)}" alt="">` : stampVisual(stamp)}</div><figcaption>${esc(commemorativeStampTitle(stamp, user.locale))} · ${esc(stampRarity(stamp))}</figcaption></figure>`).join("")}</div></details>
      ${unearned.length ? `<details class="stamp-drawer-unearned"><summary>${esc(t("stampUnobtained"))} · ${unearned.length}</summary><div class="country-stamp-catalog">${unearned.map(award => `<figure data-unlocked="false"><div class="v02-stamp-preview">${stampVisual(award)}</div><figcaption>${esc(award.title)}</figcaption></figure>`).join("")}</div></details>` : ""}
    </div></section>`;
  document.body.append(dialog);
  const close = () => { if (dialog.open) dialog.close(); };
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog || event.target.closest("[data-stamp-close]")) { close(); return; }
    const awardId = event.target.closest("[data-stamp-award]")?.dataset.stampAward;
    const placementId = event.target.closest("[data-stamp-reprint]")?.dataset.stampReprint;
    if (!awardId && !placementId) return;
    if (!requireAccount()) return;
    event.target.closest("button").disabled = true;
    close();
    setTimeout(() => {
      if (awardId) openStampPreview(awardId);
      else {
        const placement = user.placements.find((item) => item.id === placementId);
        if (placement && stampReprintAvailable(user, placement)) openStampPreview(placement.awardId, placement);
      }
    }, 0);
  });
  dialog.addEventListener("close", () => dialog.remove());
  dialog.showModal();
}

function openStampPreview(awardId, previous = null) {
  if (!requireAccount()) return;
  const award = user.awards.find((item) => item.id === awardId), volume = displayedVolume();
  if (!award || !volume || q("#v02-stamp-dialog")) return;
  if (!volume.continentId || (previous ? !stampReprintAvailable(user, previous) : award.status !== "pending")) return;
  const initialPage = previous?.volumeId === volume.id ? previous.pageIndex : volume.activePage;
  const options = Array.from({ length: volume.pageCount }, (_, index) => `<option value="${index}" ${index === initialPage ? "selected" : ""}>${esc(t("pageNumber", { page: index + 1 }))}</option>`).join("");
  const label = t(previous ? "reprintStamp" : "previewStamp");
  const modal = document.createElement("dialog");
  modal.id = "v02-stamp-dialog";
  modal.className = "v02-dialog-backdrop stamp-dialog";
  modal.setAttribute("aria-label", label);
  modal.innerHTML = `<section class="v02-dialog v02-placement-dialog">
    <button id="stamp-preview-close" class="v02-dialog-close" type="button" aria-label="${esc(t("cancel"))}">×</button>
    ${previous ? `<h2>${esc(label)}</h2>` : ""}
    <label>${esc(t("selectPage"))}<select id="stamp-target-page">${options}</select></label>
    <div class="v02-paper-page v02-placement-paper" id="stamp-placement-paper" tabindex="0" aria-label="${esc(t("chooseStampPosition"))}">
      <span class="v02-page-number"></span><div class="v02-stamp-layer" id="stamp-existing-layer"></div>
      <span class="v02-stamp-preview v02-stamp-preview-on-paper" id="stamp-placement-preview" data-rarity="${stampRarityKey(award)}" aria-hidden="true" hidden>
        ${stampVisual(award)}
      </span>
    </div>
    <p class="stamp-placement-status" role="status"></p>
    <div class="v02-placement-actions">
      <button class="v02-quiet" id="stamp-preview-cancel" type="button">${esc(t("cancel"))}</button>
      <button class="v02-primary" id="stamp-place-confirm" type="button" disabled>${esc(t(previous ? "confirmReprint" : "placeStamp"))}</button>
    </div>
  </section>`;
  modal.dataset.bookTheme = volume.themeId;
  modal.style.cssText = themeStyle(volume.themeId);
  document.body.append(modal);
  const opener = document.activeElement;
  const paper = q("#stamp-placement-paper", modal), preview = q("#stamp-placement-preview", modal);
  const confirm = q("#stamp-place-confirm", modal), pages = q("#stamp-target-page", modal);
  const reprintId = previous ? crypto.randomUUID() : null;
  let draft, pointerId = null, saving = false;
  function close() { if (!saving && modal.open) modal.close(); }
  function drawPage() {
    const index = Number(pages.value);
    paper.dataset.pageIndex = String(index);
    q(".passport-watermark", paper)?.remove();
    paper.insertAdjacentHTML("afterbegin", paperDecoration(volume, index));
    q(".v02-page-number", paper).textContent = t("pageNumber", { page: index + 1 });
    q("#stamp-existing-layer", paper).innerHTML = user.placements.filter((item) =>
      item.volumeId === volume.id && item.pageIndex === index).map((item) => renderPlacement(item)).join("");
    draft = null;
    preview.hidden = true;
    confirm.disabled = true;
  }
  function previewAt(x, y) {
    preview.hidden = false;
    const rect = paper.getBoundingClientRect();
    const horizontalMargin = preview.offsetWidth / 2;
    const verticalMargin = preview.offsetHeight / 2;
    const clamp = (value, edge) => Math.max(edge, Math.min(1 - edge, value));
    draft = { x: clamp(x, horizontalMargin / rect.width), y: clamp(y, verticalMargin / rect.height) };
    preview.style.left = `${draft.x * 100}%`;
    preview.style.top = `${draft.y * 100}%`;
    confirm.disabled = false;
  }
  function pointerAt(event) {
    const rect = paper.getBoundingClientRect();
    previewAt((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
  }
  q("#stamp-preview-close", modal).addEventListener("click", close);
  q("#stamp-preview-cancel", modal).addEventListener("click", close);
  modal.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
  modal.addEventListener("close", () => { modal.remove(); opener?.focus({ preventScroll: true }); });
  pages.addEventListener("change", drawPage);
  paper.addEventListener("pointerdown", (event) => {
    if (saving || !event.isPrimary || event.button !== 0) return;
    pointerId = event.pointerId;
    paper.setPointerCapture(pointerId);
    pointerAt(event);
  });
  paper.addEventListener("pointermove", (event) => { if (!saving && pointerId === event.pointerId) pointerAt(event); });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    paper.addEventListener(type, (event) => { if (pointerId === event.pointerId) pointerId = null; });
  }
  paper.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: [-.04, 0], ArrowRight: [.04, 0], ArrowUp: [0, -.04], ArrowDown: [0, .04], " ": [0, 0] }[event.key];
    if (!step || saving) return;
    event.preventDefault();
    previewAt((draft?.x ?? .5) + step[0], (draft?.y ?? .5) + step[1]);
  });
  confirm.addEventListener("click", async () => {
    if (!draft || saving) return;
    saving = confirm.disabled = true;
    let newPlacementId = null;
    try {
      const target = { awardId, volumeId: volume.id, pageIndex: Number(pages.value), ...draft };
      if (previous) {
        const targetStore = store;
        const result = await targetStore.commitReprint({ ...target, placementId: previous.id, reprintId });
        if (store !== targetStore) throw new Error("profile_changed");
        localSaved(targetStore, result.state);
        if (!result.placed) { saving = false; close(); renderPassport(); toast(t("reprintUnavailable")); return; }
      } else {
        await persist(current => {
          const result = placeAward(current, target, { config });
          if (!result.placed) throw new Error("placement_unavailable");
          newPlacementId = result.placement.id;
          return result.state;
        });
      }
      saving = false;
      close();
      passportOpen = true;
      renderPassport();
      if (newPlacementId) document.querySelectorAll("[data-placement-id]").forEach((stamp) => {
        if (stamp.dataset.placementId === newPlacementId) stamp.classList.add("stamp-arrival");
      });
      q(".v02-single-page")?.focus({ preventScroll: true });
      toast(t(previous ? "reprintSaved" : "stampPlaced"));
    } catch {
      saving = confirm.disabled = false;
      q(".stamp-placement-status", modal).textContent = t("saveFailed");
    }
  });
  drawPage();
  modal.showModal();
}
function claimAwardInPassport(awardId) {
  const detailClose = q("#detail-close");
  if (detailClose && !q("#detail-overlay")?.hidden) detailClose.click();
  enterPassport("mine");
  readingArchive = null;
  passportOpen = true;
  passportOpening = false;
  renderPassport();
  const award = user.awards.find((item) => item.id === awardId);
  if (award?.status === "pending" && displayedVolume()) openStampPreview(awardId);
}

function addDetailTools() {
  const row = window.__FOOD_ACTIVE_RESTAURANT, host = q("#detail-content");
  if (!row?.id || !host || q("#v02-detail-tools", host)) return;
  let isFavorite = user.favorites.some((item) => item.restaurantId === row.id);
  const canCheckIn = isPublicRestaurant(row);
  const extra = document.createElement("div"); extra.id = "v02-detail-tools"; extra.className = "v02-detail-tools";
  const visitHelp = store === guestStore && !demoMode ? t("guestVisitHelp") : demoMode ? demoText("visitHelp") : t("accountVisitHelp");
  const checkinPrivacy = postcardCopy(user.locale);
  const privacyNoticeMarkup = demoMode ? "" : `<p class="postcard-photo-privacy">${esc(checkinPrivacy.photoPrivacyNotice)} <a href="./privacy.html" target="_blank" rel="noopener">${esc(checkinPrivacy.privacyLink)}</a></p>`;
  extra.innerHTML = `<button class="v02-secondary" id="v02-favorite-button" type="button">${isFavorite ? esc(t("favorited")) : esc(t("favorite"))}</button>${canCheckIn ? `<details class="v02-checkin"><summary>${esc(t("checkIn"))}</summary><form id="v02-checkin-form"><h2>${esc(t("checkInTitle"))}</h2><label>${esc(t("visitDate"))}<input name="visitedOn" type="date" required value="${new Date().toISOString().slice(0, 10)}"></label><div class="v02-checkin-photos"><div class="v02-checkin-photo-head"><label>${esc(t("photoOptional"))}<input name="photo" type="file" accept="image/*" multiple></label><span class="v02-checkin-photo-count" data-checkin-photo-count>0/${POSTCARD_MAX_IMAGES}</span></div><ul class="v02-checkin-photo-list" data-checkin-photo-list hidden></ul></div>${privacyNoticeMarkup}<label>${esc(t("noteOptional"))}<textarea name="note" maxlength="2000" rows="3"></textarea></label><button class="v02-primary" type="submit">${esc(t("saveCheckIn"))}</button><p>${esc(visitHelp)}</p><p class="v02-checkin-unlocked" role="status" hidden></p></form></details>` : ""}`;
  host.append(extra);
  const detailsEl = q(".v02-checkin", extra);
  const checkinForm = q("#v02-checkin-form", extra);
  const dateInput = checkinForm?.elements.visitedOn || null;
  const noteInput = checkinForm?.elements.note || null;
  const today = new Date().toISOString().slice(0, 10);
  const savedDraft = checkinDrafts.get(row.id);
  const draft = savedDraft && typeof savedDraft === "object" ? {
    open: savedDraft.open === true,
    visitedOn: typeof savedDraft.visitedOn === "string" && savedDraft.visitedOn ? savedDraft.visitedOn : today,
    note: typeof savedDraft.note === "string" ? savedDraft.note : "",
    photos: Array.isArray(savedDraft.photos) ? savedDraft.photos.filter((url) => typeof url === "string" && url.startsWith("data:image/")).slice(0, POSTCARD_MAX_IMAGES) : []
  } : { open: false, visitedOn: today, note: "", photos: [] };
  if (detailsEl) detailsEl.open = draft.open;
  if (dateInput) dateInput.value = draft.visitedOn;
  if (noteInput) noteInput.value = draft.note;
  let pendingPhotos = draft.photos.slice();
  function saveCheckinDraft() {
    if (!detailsEl) return;
    const current = checkinDrafts.get(row.id) || draft;
    current.open = detailsEl.open;
    current.visitedOn = dateInput?.value || current.visitedOn || draft.visitedOn;
    current.note = noteInput ? noteInput.value : (current.note || "");
    current.photos = pendingPhotos.slice();
    checkinDrafts.set(row.id, current);
  }
  detailsEl?.addEventListener("toggle", saveCheckinDraft);
  q("summary", detailsEl)?.addEventListener("click", () => setTimeout(saveCheckinDraft, 0));
  dateInput?.addEventListener("input", saveCheckinDraft);
  dateInput?.addEventListener("change", saveCheckinDraft);
  noteInput?.addEventListener("input", saveCheckinDraft);
  q("#v02-favorite-button", extra).addEventListener("click", async (event) => {
    if (!requireAccount()) return;
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await persist(current => toggleFavorite(current, row.id));
      isFavorite = user.favorites.some((item) => item.restaurantId === row.id);
      button.textContent = t(isFavorite ? "favorited" : "favorite");
      toast(t(isFavorite ? "favoriteAdded" : "favoriteRemoved"));
    } finally { button.disabled = false; }
  });
  const photoInput = checkinForm?.elements.photo || null;
  const photoList = q("[data-checkin-photo-list]", extra);
  const photoCount = q("[data-checkin-photo-count]", extra);
  const photoCopy = postcardCopy(user.locale);
  let photoReadChain = Promise.resolve();
  function renderPendingPhotos() {
    if (photoCount) photoCount.textContent = `${pendingPhotos.length}/${POSTCARD_MAX_IMAGES}`;
    if (!photoList) return;
    photoList.hidden = !pendingPhotos.length;
    photoList.innerHTML = pendingPhotos.map((url, index) =>
      `<li class="v02-checkin-photo-item"><img src="${esc(url)}" alt=""><button type="button" class="v02-checkin-photo-remove" data-checkin-photo-remove="${index}" aria-label="${esc(photoCopy.photoRemove)}">×</button></li>`).join("");
  }
  function readCheckinPhoto(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }
  photoInput?.addEventListener("change", () => {
    const files = [...(photoInput.files || [])];
    photoInput.value = "";
    if (!files.length) return;
    photoReadChain = photoReadChain.then(async () => {
      let overflow = false;
      for (const file of files) {
        if (!file || !file.type?.startsWith("image/")) continue;
        if (pendingPhotos.length >= POSTCARD_MAX_IMAGES) { overflow = true; continue; }
        const dataUrl = await readCheckinPhoto(file);
        if (!dataUrl || !dataUrl.startsWith("data:image/")) continue;
        if (pendingPhotos.length >= POSTCARD_MAX_IMAGES) { overflow = true; continue; }
        pendingPhotos.push(dataUrl);
      }
      saveCheckinDraft();
      renderPendingPhotos();
      if (overflow) toast(photoCopy.photoTooMany);
    }).catch(() => {});
  });
  photoList?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-checkin-photo-remove]");
    if (!button) return;
    const index = Number(button.dataset.checkinPhotoRemove);
    if (!Number.isInteger(index) || index < 0 || index >= pendingPhotos.length) return;
    pendingPhotos.splice(index, 1);
    saveCheckinDraft();
    renderPendingPhotos();
  });
  renderPendingPhotos();
  let pendingRequestId = null;
  checkinForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!requireAccount()) return;
    const form = event.currentTarget, date = form.elements.visitedOn.value, note = form.elements.note.value;
    const submit = q('button[type="submit"]', form);
    if (submit.disabled || checkInInFlight) return;
    submit.disabled = true;
    checkInInFlight = true;
    const target = store;
    const requestId = pendingRequestId || (pendingRequestId = (globalThis.crypto?.randomUUID?.() || `checkin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`));
    try {
      await photoReadChain;
      const photos = pendingPhotos.slice(0, POSTCARD_MAX_IMAGES);
      if (target !== store) throw new Error("profile_changed");
      let result;
      await persist(current => {
        result = recordVisit(current, row, { visitedOn: date, note, photos, requestId }, { config, taxonomy: window.__FOOD_TAXONOMY, rows: restaurantRows });
        return result.state;
      });
      if (!result?.visit) throw new Error("checkin_not_saved");
      pendingRequestId = null;
      if (acceptance) acceptance.markTestVisit(result.visit, row, acceptanceNamespace, config);
      renderPassportIfVisible();
      const unlocked = result.unlocked.length ? t("passportUnlocked", { names: result.unlocked.map(bookName).join(" · ") }) : "";
      const notice = q(".v02-checkin-unlocked", form);
      notice.hidden = !unlocked;
      notice.textContent = unlocked;
      pendingPhotos = [];
      renderPendingPhotos();
      if (noteInput) noteInput.value = "";
      else form.elements.note.value = "";
      checkinDrafts.delete(row.id);
      toast(t("checkInSaved"));
      openCheckInCeremony({
        visit: result.visit, row, newAwards: result.newAwards || [], unlocked: result.unlocked || [],
        locale: user.locale, getUser: () => user, persist, toast,
        localOnly: demoMode,
        onClaimStamp: (awardId) => claimAwardInPassport(awardId),
        onDone: () => q(".v02-checkin", extra)?.setAttribute("open", "")
      });
    }
    catch { toast(t("saveFailed")); }
    finally { checkInInFlight = false; submit.disabled = false; }
  });
}

function renderFavorites() {
  const items = user.favorites.map((entry) => restaurantRows.find((row) => row.id === entry.restaurantId) || { name: entry.legacyName || entry.restaurantId });
  return items.length ? `<ul class="v02-record-list">${items.map((row) => `<li><strong>${esc(localizedRestaurantField(row, "name", user.locale, row.name))}</strong><small>${esc([row.cuisine, row.area].filter(Boolean).join(" · "))}</small></li>`).join("")}</ul>` : `<p class="v02-empty">${esc(t("noRecords"))}</p>`;
}
function renderVisits() {
  const postcardLabel = postcardCopy(user.locale).openPostcard;
  return user.visits.length ? `<ul class="v02-record-list">${[...user.visits].reverse().map((visit) => { const row = restaurantRows.find((item) => item.id === visit.restaurantId); const hasPhotos = (Array.isArray(visit.photos) && visit.photos.length > 0) || Boolean(visit.photoData); const hasPostcard = Boolean(hasPhotos || (typeof visit.note === "string" && visit.note.trim())); return `<li><strong>${esc(localizedRestaurantField(row, "name", user.locale, row?.name || visit.restaurantId))}</strong><small>${esc(visit.visitedOn)}${visit.note ? ` · ${esc(visit.note)}` : ""}${hasPhotos ? ` · ${esc(t("photoOptional"))}` : ""}</small>${hasPostcard ? `<button type="button" class="v02-secondary" data-postcard-visit="${esc(visit.id)}">${esc(postcardLabel)}</button>` : ""}${acceptance && visit.acceptanceNamespace === acceptanceNamespace ? `<button type="button" class="v02-secondary" data-undo-visit="${esc(visit.id)}">${esc(acceptance.acceptanceText(user.locale).undo)}</button>` : ""}<button type="button" class="v02-quiet" data-delete-visit="${esc(visit.id)}">${esc(t("deleteVisit"))}</button></li>`; }).join("")}</ul>` : `<p class="v02-empty">${esc(t("noRecords"))}</p>`;
}

function renderMine(reopenVisits = false) {
  const summary = explorationSummary(user, { rows: restaurantRows, taxonomy: window.__FOOD_TAXONOMY });
  const unresolved = pendingAwards(user).filter((award) => award.type !== "journey" && !award.continentId).length;
  const identity = demoMode || store !== guestStore ? accountController?.identity?.() : null;
  const copy = accountCopy(user.locale);
  const displayName = identity ? (identity.nickname || copy.account) : t("mine");
  const subline = identity ? (identity.uid ? `${copy.uidLabel} ${identity.uid}` : t("accountProfile")) : "";
  const avatar = identity ? esc((identity.nickname || identity.email || "C").slice(0, 1).toUpperCase()) :
    `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3-8 8-8s8 3 8 8"/></svg>`;
  const accountAction = identity ?
    `<button id="mine-settings" class="v02-secondary v02-mine-settings" type="button" aria-haspopup="dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8.5A3.5 3.5 0 1 0 12 15.5 3.5 3.5 0 0 0 12 8.5Z"/><path d="m19 13.5 1.4 1.1-1.8 3.1-1.7-.7a7 7 0 0 1-1.8 1l-.2 1.9h-3.6l-.2-1.9a7 7 0 0 1-1.8-1l-1.7.7-1.8-3.1L8 13.5a7 7 0 0 1 0-2.1L6.6 10.3l1.8-3.1 1.7.7a7 7 0 0 1 1.8-1l.2-1.9h3.6l.2 1.9a7 7 0 0 1 1.8 1l1.7-.7 1.8 3.1-1.4 1.1a7 7 0 0 1 0 2.1Z"/></svg><span>${esc(copy.settings)}</span></button>` :
    `<button id="mine-account" class="v02-secondary v02-mine-login" type="button" aria-haspopup="dialog">${esc(copy.signInRegister)}</button>`;
  q("#placeholder-view").innerHTML = `<div class="v02-screen v02-mine"><header class="v02-mine-head"><div class="v02-mine-profile"><span class="v02-mine-avatar${identity ? "" : " is-guest"}" aria-hidden="true">${avatar}</span><div class="v02-mine-copy"><h1 title="${esc(displayName)}">${esc(displayName)}</h1>${subline ? `<p>${esc(subline)}</p>` : ""}</div></div>${accountAction}</header><section class="v02-stats"><button id="mine-visits-open" type="button" aria-haspopup="dialog"><strong>${summary.visits}</strong><small>${esc(t("visitedRestaurants"))}</small></button><article><strong>${summary.geographicRegions}</strong><small>${esc(t("regionsExplored"))}</small></article><article><strong>${summary.exploredCountries}</strong><small>${esc(t("countriesExplored"))}</small></article></section>${postcardCardMarkup({ user, visits: user.visits, rows: restaurantRows, locale: user.locale })}<section class="v02-card"><h2>${esc(t("passportArchive"))}</h2>${user.volumes.length ? `<ul class="v02-record-list">${user.volumes.map((volume) => `<li><button type="button" class="v02-quiet" data-read-volume="${esc(volume.id)}">${esc(bookName(volume))}</button><small>${esc(t("pageNumber", { page: volume.activePage + 1 }))}</small></li>`).join("")}</ul>` : `<p class="v02-empty">${esc(t("noRecords"))}</p>`}${unresolved ? `<p class="v02-empty">${esc(t("legacyUnassigned", { count: unresolved }))}</p>` : ""}<button id="mine-passport" class="v02-secondary" type="button">${esc(t("passport"))}</button></section><section class="v02-card"><h2>${esc(t("favoritesHeading"))}</h2>${renderFavorites()}</section>${store === guestStore && !demoMode ? `<section class="v02-card v02-backup"><button id="backup-export" class="v02-secondary" type="button">${esc(t("exportBackup"))}</button><button id="backup-import-button" class="v02-secondary" type="button">${esc(t("importBackup"))}</button><input id="backup-import-file" type="file" accept="application/json,.json" hidden><p>${esc(t("localOnly"))}</p></section>` : ""}<dialog id="mine-visits" class="about-page mine-visits" aria-labelledby="mine-visits-title"><header class="about-header"><h2 id="mine-visits-title">${esc(t("visitHistory"))}</h2><button id="mine-visits-close" class="icon-button" type="button" aria-label="${esc(t("close"))}" autofocus>×</button></header><div class="about-body">${renderVisits()}</div></dialog><section class="v02-card v02-mine-links"><button id="mine-about" class="v02-quiet" type="button" aria-haspopup="dialog">${esc(t("aboutFoodPassport"))}</button></section><footer class="mine-brand-footer">${brandLockup}</footer></div>`;
  window.FoodPassportTheme?.sync?.();
  bindPostcardCard({ card: q("#postcard-card"), view: q("#placeholder-view"), user, locale: user.locale,
    visits: user.visits, rows: restaurantRows, getUser: () => user, persist, requireAccount, toast, localOnly: demoMode,
    onCollectionChanged: () => { if (activeTab === "mine") refreshMineSafely(); } });
  void syncCloudPostcards();
  bindAdminEntry(q(".mine-brand-footer .brand-lockup"));
  q("#mine-about")?.addEventListener("click", openAbout);
  q("#mine-settings")?.addEventListener("click", () => accountController.openSettings());
  q("#mine-account")?.addEventListener("click", () => accountController.open());
  q("#mine-passport").addEventListener("click", () => enterPassport("mine"));
  const visits = q("#mine-visits");
  const openVisits = q("#mine-visits-open");
  openVisits.addEventListener("click", () => visits.showModal());
  q("#mine-visits-close").addEventListener("click", () => visits.close());
  visits.addEventListener("close", () => openVisits.focus({ preventScroll: true }));
  if (reopenVisits && activeTab === "mine") visits.showModal();
  for (const button of document.querySelectorAll("[data-read-volume]")) {
    button.addEventListener("click", async () => {
      const volume = user.volumes.find((book) => book.id === button.dataset.readVolume);
      if (volume.continentId && guestRestricted()) { enterPassport("mine", volume.id); return; }
      if (volume.continentId) await chooseBook(volume.id);
      enterPassport("mine", volume.continentId ? null : volume.id);
    });
  }
  const backupHelp = q(".v02-backup p");
  if (backupHelp) {
    const onNewDomain = location.hostname === "culipassia.com";
    backupHelp.textContent = t(acceptance ? "backupPreviewHelp" : onNewDomain ? "backupDomainHelp" : "backupSiteHelp");
    if (!acceptance && onNewDomain) {
      const oldSite = document.createElement("a");
      oldSite.href = "https://foodpassport.net/legacy-migration";
      oldSite.target = "_blank";
      oldSite.rel = "noopener noreferrer";
      oldSite.textContent = t("backupOldSite");
      backupHelp.after(oldSite);
    }
  }
  q("#backup-export")?.addEventListener("click", exportBackup);
  if (q("#backup-import-button")) {
    q("#backup-import-button").hidden = store !== guestStore;
    q("#backup-import-button").addEventListener("click", () => { if (store === guestStore) q("#backup-import-file").click(); });
    q("#backup-import-file").addEventListener("change", importBackupFile);
  }
  for (const button of q("#placeholder-view").querySelectorAll("[data-delete-visit]")) {
    button.onclick = async () => {
      if (!requireAccount()) return;
      const visitId = button.dataset.deleteVisit;
      const cloudJobId = (user.postcards || []).find((item) => item?.visitId === visitId)?.jobId || null;
      const result = removeVisit(user, visitId,
        { rows: restaurantRows, config, taxonomy: window.__FOOD_TAXONOMY });
      if (!result.removed) return;
      const impact = [...result.removedAwards.map(stampTitle), ...result.removedVolumes.map(bookName)]
        .filter(Boolean).join(" · ");
      const message = t("deleteVisitConfirm", { stamps: result.removedAwards.length,
        passports: result.removedVolumes.length }) + (impact ? `\n${impact}` : "");
      if (!window.confirm(message)) return;
      button.disabled = true;
      try {
        await persist(result.state);
        if (cloudJobId && !demoMode) { try { await deleteCloudPostcard(cloudJobId); } catch { /* best-effort cloud cleanup; local visit is already removed */ } }
        renderMine(true);
        toast(t("visitDeleted"));
      } catch { toast(t("deleteVisitFailed")); }
      finally { button.disabled = false; }
    };
  }
  if (acceptance) {
    for (const button of q("#placeholder-view").querySelectorAll("[data-undo-visit]")) {
      button.onclick = async () => {
        const copy = acceptance.acceptanceText(user.locale);
        if (!window.confirm(copy.prompt)) return;
        const next = acceptance.undoTestVisit(user, button.dataset.undoVisit, acceptanceNamespace);
        if (next === user) return;
        button.disabled = true;
        try {
          await persist(next);
          renderMine(true);
          toast(copy.undone);
        } finally { button.disabled = false; }
      };
    }
  }
}

async function exportBackup(event) {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const text = await store.exportJson();
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = t("downloadFilename");
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch { window.alert(t("backupExportFailed")); }
  finally { button.disabled = false; }
}

let importingBackup = false;
async function importBackupFile(event) {
  const input = event.currentTarget, file = input.files?.[0];
  input.value = "";
  if (!file || importingBackup || store !== guestStore) return;
  importingBackup = true;
  try {
    const text = await file.text();
    const preview = parseBackup(text);
    if (!preview.valid) { window.alert(t("invalidBackup")); return; }
    const { volumes, visits, placements, favorites } = preview.data;
    if (!window.confirm(t("backupMergePrompt", { books: volumes.length, visits: visits.length,
      stamps: placements.length, favorites: favorites.length }))) return;
    if (migratingPassports) await migratingPassports;
    if (store !== guestStore) return;
    const result = await guestStore.importJson(text, { merge: true });
    if (!result.imported) {
      window.alert(t(result.errors.includes("backup_conflict") ? "backupConflict" : "backupImportFailed"));
      return;
    }
    if (store !== guestStore) return;
    adoptUser(result.state);
    applyShellLanguage();
    window.foodPassportExplore?.setDietaryFilters(user.settings?.dietaryPreferences || {});
    window.foodPassportExplore?.setExplorationAwards(user.awards);
    renderV02Screen("mine");
    toast(t("importSucceeded"));
    await migrateSavedPassports().catch(console.error);
  } catch { window.alert(t("backupImportFailed")); }
  finally { importingBackup = false; }
}

function renderV02Screen(tab) {
  showOnly(tab); const token = ++renderToken;
  if (tab === "passport") renderPassport();
  else if (tab === "mine") renderMine();
  else q("#placeholder-view").innerHTML = `<div class="v02-screen v02-community">${brandLockup}<h1>${esc(t("community"))}</h1><p>${esc(t("communityUnavailable"))}</p></div>`;
  if (token !== renderToken) return;
}
function renderPassportIfVisible() { if (activeTab === "passport") renderPassport(); if (activeTab === "mine") renderMine(); }

switcher = bindPassportSwitcher({ books: () => [...user.volumes].sort((a, b) => continents.indexOf(a.continentId) - continents.indexOf(b.continentId)),
  activeId: () => activeVolume(user)?.id, icon: bookIcon, name: bookName, text: t, onSelect: (id) => chooseBook(id).catch(() => toast(t("invalidBackup"))) });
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
function userStateSignature(state) {
  return JSON.stringify({
    locale: state.locale,
    passport: state.passport ? [state.passport.id, state.passport.activeVolumeId, state.passport.starterContinentId, state.passport.claimedAt] : null,
    volumes: (state.volumes || []).map((item) => [item.id, item.activePage, item.pageIds?.length || 0, item.unlockedAt]),
    visits: (state.visits || []).map((item) => [item.id, item.restaurantId, item.visitedOn, item.note, item.createdAt]),
    awards: (state.awards || []).map((item) => [item.id, item.status, item.placementId, item.continentId]),
    placements: (state.placements || []).map((item) => [item.id, item.awardId, item.volumeId, item.pageId, item.pageIndex, item.x, item.y]),
    favorites: (state.favorites || []).map((item) => [item.restaurantId, item.addedAt]),
    postcards: (state.postcards || []).map((item) => [item.id, item.visitId, item.jobId, item.generation, item.mode, item.styleId]),
    settings: [state.settings?.reminders === true, state.settings?.postcardStyleId, state.settings?.dietaryPreferences?.halal === true, state.settings?.dietaryPreferences?.vegetarian === true],
    favoriteTombstones: state.favoriteTombstones || [],
    visitTombstones: state.visitTombstones || []
  });
}
function refreshMineSafely(reopenVisits = false) {
  if (activeTab !== "mine") return;
  const view = q("#placeholder-view");
  const scrollTop = view?.scrollTop || 0;
  const visitsOpen = Boolean(q("#mine-visits")?.open);
  renderMine(reopenVisits || visitsOpen);
  if (view) view.scrollTop = scrollTop;
}
function refreshPassportSafely() {
  if (activeTab !== "passport" || document.querySelector("dialog[open]")) return;
  const view = q("#placeholder-view");
  const scrollTop = view?.scrollTop || 0;
  renderPassport();
  if (view) view.scrollTop = scrollTop;
}
function rebuildDetailToolsPreservingState(clearDrafts = false) {
  const overlay = q("#detail-overlay");
  const scrollTop = overlay && !overlay.hidden ? overlay.scrollTop : 0;
  if (clearDrafts) checkinDrafts.clear();
  q("#v02-detail-tools")?.remove();
  if (overlay && !overlay.hidden) {
    addDetailTools();
    if (scrollTop > 0) {
      cancelAnimationFrame(detailToolsScrollFrame);
      overlay.scrollTop = scrollTop;
      detailToolsScrollFrame = requestAnimationFrame(() => {
        detailToolsScrollFrame = 0;
        if (!overlay.hidden) overlay.scrollTop = Math.min(scrollTop, Math.max(0, overlay.scrollHeight - overlay.clientHeight));
      });
    }
  }
}
function updateDetailFavoriteLabel() {
  const row = window.__FOOD_ACTIVE_RESTAURANT, button = q("#v02-favorite-button");
  if (!row || !button) return;
  const favorite = user.favorites.some((item) => item.restaurantId === row.id);
  button.textContent = t(favorite ? "favorited" : "favorite");
}
function displayProfile(target, profile, options = {}) {
  const syncRefresh = options?.source === "sync" && store === target;
  const previousStore = store, previousLocale = user.locale;
  const beforeSignature = syncRefresh ? userStateSignature(user) : "";
  store = target;
  adoptUser(profile);
  void migrateSavedPassports().catch(console.error);
  if (target !== guestStore) void syncCloudPostcards(true);
  window.foodPassportExplore?.setExplorationAwards(user.awards);
  const preferences = user.settings?.dietaryPreferences || {};
  const currentPreferences = window.foodPassportExplore?.getDietaryFilters?.();
  const preferencesChanged = !currentPreferences || currentPreferences.halal !== (preferences.halal === true) || currentPreferences.vegetarian !== (preferences.vegetarian === true);
  if (!syncRefresh || preferencesChanged) window.foodPassportExplore?.setDietaryFilters?.(preferences);
  if (syncRefresh) {
    updateDetailFavoriteLabel();
    if (user.locale !== previousLocale) applyShellLanguage();
    if (beforeSignature !== userStateSignature(user)) {
      if (activeTab === "mine") refreshMineSafely();
      else if (activeTab === "passport") refreshPassportSafely();
    }
    return;
  }
  if (previousStore !== target) checkinDrafts.clear();
  rebuildDetailToolsPreservingState(false);
  if (activeTab === "mine") refreshMineSafely();
  else if (activeTab === "passport") refreshPassportSafely();
  applyShellLanguage();
}
async function resetDemoData() {
  if (!demoMode) throw new Error("demo_mode_required");
  const locale = user.locale;
  await store.clearDemoState();
  const fresh = createUserState();
  fresh.locale = locale;
  readingArchive = null;
  passportOpen = false;
  passportOpening = false;
  paperTurn?.destroy();
  await persist(fresh);
  window.foodPassportExplore?.setDietaryFilters(user.settings?.dietaryPreferences || {});
  window.foodPassportExplore?.setExplorationAwards(user.awards || []);
  checkinDrafts.clear();
  q("#v02-detail-tools")?.remove();
  document.querySelectorAll("dialog.postcard-ceremony, dialog.postcard-viewer").forEach((dialog) => { if (dialog.open) dialog.close(); dialog.remove(); });
  if (!q("#detail-overlay")?.hidden) addDetailTools();
  applyShellLanguage();
  if (activeTab === "passport") renderPassport();
  else if (activeTab === "mine") renderMine();
  updatePassportNav();
}
if (demoMode) {
  window.__FOOD_PASSPORT_DEMO_MODE = true;
  window.__FOOD_PASSPORT_DEMO_REVIEW_MESSAGE = () => demoText("reviewLocal");
  accountController = demoModule.createDemoController({
    locale: () => user.locale,
    reset: resetDemoData,
    toast
  });
} else {
  accountController = createAccountController({
    awardContext: () => ({ rows: restaurantRows, taxonomy: window.__FOOD_TAXONOMY, config }),
    enabled: accountPilot && !acceptanceNamespace, guestStore, locale: () => user.locale,
    useAccount: displayProfile, useGuest: (guest) => displayProfile(guestStore, guest),
    onHeaderChange: () => {
      if (activeTab === "mine") refreshMineSafely();
    }
  });
}
applyShellLanguage();
await migrateSavedPassports().catch(console.error);
window.foodPassportExplore?.setDietaryFilters(user.settings?.dietaryPreferences || {});
window.foodPassportExplore?.setExplorationAwards(user.awards || []);
window.__FOOD_PASSPORT_REQUIRE_ACCOUNT = requireAccount;
window.__FOOD_PASSPORT_OPEN_ABOUT = openAbout;
window.__FOOD_PASSPORT_OPEN_ACCOUNT = () => {
  if (!accountController) return;
  if (guestRestricted()) accountController.openPrompt();
  else accountController.open();
};
const startupParams = new URLSearchParams(location.search);
const oauthReturn = !demoMode && startupParams.get("account") === "oauth";
const inviteReturn = !demoMode && startupParams.get("account_error") === "invite_required";
if (oauthReturn || inviteReturn) {
  history.replaceState(null, "", location.pathname + location.hash);
  if (inviteReturn) accountController.openPrompt("invite");
  else accountController.open();
} else {
  void accountController.resume();
}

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
