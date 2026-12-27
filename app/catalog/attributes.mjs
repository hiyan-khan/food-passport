// Evidence is location-specific. Missing entries are unknown, never inferred.
export const DIETARY_KEYS = ["halal_certified", "halal_friendly", "vegetarian_restaurant", "vegan_restaurant", "vegetarian_options", "vegan_options", "gluten_free_options", "no_pork", "alcohol_free"];
export const METHOD_KEYS = ["grilled", "fried", "boiled", "braised", "stir_fried", "steamed", "stewed", "raw", "baked", "cold_mixed", "smoked", "hot_pot"];
export function validEvidence(item) {
  if (!item || !/^\d{4}-\d{2}-\d{2}$/.test(item.checked_on || "")) return false;
  const date = new Date(item.checked_on);
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== item.checked_on) return false;
  return Array.isArray(item.sources) && item.sources.length > 0 && item.sources.every(source => {
    try { return new URL(source.url).protocol === "https:" && Boolean(source.name?.trim()) && ["official", "menu", "official_social", "certifier"].includes(source.type); } catch { return false; }
  });
}
export function verifiedDiet(row, key) {
  const item = row.dietary_attributes?.[key];
  if (!DIETARY_KEYS.includes(key) || item?.status !== "verified_yes" || !validEvidence(item)) return null;
  if (!["whole_restaurant", "menu_options", "on_request"].includes(item.scope)) return null;
  if (["halal_certified", "vegetarian_restaurant", "vegan_restaurant", "no_pork", "alcohol_free"].includes(key) && item.scope !== "whole_restaurant") return null;
  if (key === "halal_certified" && (!item.certification?.authority || !item.certification?.reference || !item.sources.some(s => s.type === "certifier"))) return null;
  return item;
}
export function verifiedMethods(row) {
  return (Array.isArray(row.cooking_methods) ? row.cooking_methods : []).filter(item => METHOD_KEYS.includes(item?.method) && item.status === "verified_yes" && validEvidence(item) && Array.isArray(item.dish_ids) && item.dish_ids.length && item.dish_ids.every(id => (row.verified_menu_items || []).some(dish => dish.id === id && dish.source && dish.checked_on)));
}
export function matchesAttributes(row, diets = [], methods = []) {
  const evidence = diets.map(key => verifiedDiet(row, key));
  if (evidence.some(item => !item)) return false;
  const selectedMethods = verifiedMethods(row).filter(item => methods.includes(item.method));
  // Partial dietary claims must intersect on ONE verified dish, also satisfying
  // at least one selected cooking method. Unrelated labels are not sufficient.
  const partial = evidence.filter(item => item.scope !== "whole_restaurant");
  if (methods.length && !selectedMethods.length) return false;
  if (!partial.length) return true;
  if (!methods.length && partial.length === 1) return true;
  return (partial[0].dish_ids || []).some(id => partial.every(item => item.dish_ids?.includes(id)) && (!methods.length || selectedMethods.some(item => item.dish_ids.includes(id))));
}
export function verifiedPrice(row) {
  const item = row.price_evidence;
  return item?.status === "verified_yes" && validEvidence(item) && item.currency === "JPY" && ["lunch", "dinner", "all_day"].includes(item.period) && Number.isFinite(item.min) && item.min > 0 && Number.isFinite(item.max) && item.max >= item.min ? item : null;
}
export function validateAttributes(row) {
  const errors = [];
  for (const [key, item] of Object.entries(row.dietary_attributes || {})) {
    if (!DIETARY_KEYS.includes(key) || !["verified_yes", "verified_no", "unknown"].includes(item?.status)) errors.push(`invalid dietary attribute ${key}`);
    else if (item.status !== "unknown" && !validEvidence(item)) errors.push(`missing dietary evidence ${key}`);
    else if (item.status === "verified_yes" && !verifiedDiet(row, key)) errors.push(`invalid dietary scope ${key}`);
    if (item?.dish_ids !== undefined && (!Array.isArray(item.dish_ids) || item.dish_ids.some(id => !(row.verified_menu_items || []).some(dish => dish.id === id)))) errors.push(`unknown dietary dish ${key}`);
  }
  if (row.cooking_methods && (!Array.isArray(row.cooking_methods) || row.cooking_methods.some(item => !METHOD_KEYS.includes(item?.method) || !["verified_yes", "verified_no", "unknown"].includes(item.status) || (item.status !== "unknown" && !validEvidence(item)) || (item.status === "verified_yes" && !verifiedMethods(row).includes(item))))) errors.push("invalid cooking evidence");
  if (row.price_evidence?.status === "verified_yes" && !verifiedPrice(row)) errors.push("invalid price evidence");
  return errors;
}
