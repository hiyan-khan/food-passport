import { localizedField, translate } from "../i18n.mjs";
import { dietaryEligible } from "./domain.mjs";
import { distanceKm, formatPrice } from "./queries.mjs";

function webUrl(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url : null;
  } catch { return null; }
}

function tabelogBranch(url) {
  if (!/^(www\.)?tabelog\.com$/.test(url.hostname)) return null;
  const branch = url.pathname.match(/^\/(?:[a-z]{2}\/)?([a-z]+\/A\d+\/A\d+\/\d+)(?:\/|$)/i);
  return branch ? `https://tabelog.com/${branch[1]}/` : null;
}

function isGoogleMaps(url) {
  return url && (url.hostname === "maps.app.goo.gl" || url.hostname === "maps.google.com" ||
    /^(www\.)?google\.com$/.test(url.hostname) && /^\/maps(?:\/|$)/.test(url.pathname));
}

export function restaurantLinks(row) {
  const links = [...(row.source_links || []), ...(row.operating_status_sources || []),
    row.source, row.official_source, row.price_source, row.halal_source_url, row.vegetarian_source_url]
    .map(webUrl).filter(Boolean);
  const sources = [...new Map(links.map((url) => [url.href, url])).values()];
  const tabelog = [...new Set(sources.map(tabelogBranch).filter(Boolean))];
  const map = webUrl(row.map_url);
  const official = webUrl(row.official_source);
  const primary = [
    ["googleMaps", isGoogleMaps(map) ? map.href : null],
    ["tabelog", tabelog.length === 1 ? tabelog[0] : null],
    ["officialSite", official && !/^(www\.)?tabelog\.com$/.test(official.hostname) && !isGoogleMaps(official) ? official.href : null]
  ].filter(([, href]) => href);
  const shown = new Set(primary.map(([, href]) => href));
  return { primary, sources: sources.filter((url) => !shown.has(url.href) && !shown.has(tabelogBranch(url))) };
}

export function localizedRestaurantField(row, field, locale, fallback = "") {
  return localizedField(row, field, locale)?.text || row?.[field] || fallback;
}

export function restaurantDetails(row, locale, userLocation) {
  const field = (key) => localizedRestaurantField(row, key, locale);
  const dietary = [
    ["halal", typeof row.halal_status === "object" ? row.halal_status?.status : row.halal_status],
    ["vegetarian", row.vegetarian_vegan_options === true ? "verified_vegan_options" : "verified_friendly"]
  ].filter(([diet]) => dietaryEligible(row, { [diet]: true })).map(([, status]) => translate(locale, `diet.${status}`));
  const distance = distanceKm(userLocation, row);
  const facts = [
    ["address", field("address")], ["nearestStation", field("station_names")],
    ["budget", Number.isFinite(row.min) ? formatPrice(row, locale) : ""],
    ["hours", field("hours")], ["closedDays", field("closed_days")],
    ["distance", Number.isFinite(distance) ? translate(locale, "approximateDistance", { km: distance.toLocaleString(locale, { maximumFractionDigits: 1 }) }) : ""],
    ["dietaryInformation", dietary.join(" · ")]
  ].filter(([, value]) => Array.isArray(value) ? value.some(Boolean) : Boolean(value));
  const venues = (row.venue_services || []).map((key) => translate(locale, `venue.${key}`)).filter(Boolean);
  return { facts, venues, description: field("description") || (locale === "zh-CN" ? row.dish : ""), ...restaurantLinks(row) };
}
