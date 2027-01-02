export const DEMO_BRANCH = "development/food-travel-postcards-v1";
export const DEMO_NAMESPACE = "food-passport-demo-preview";
const PREVIEW_SUFFIX = ".food-passport-preview.pages.dev";

export function isDemoPreviewUrl(value) {
  if (typeof value !== "string" || !value) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const hostname = url.hostname.toLowerCase();
  if (!hostname.endsWith(PREVIEW_SUFFIX)) return false;
  const label = hostname.slice(0, -PREVIEW_SUFFIX.length);
  return /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label);
}

export function resolveDemoMode(env = process.env) {
  const raw = env.FOOD_PASSPORT_DEMO_MODE;
  if (raw !== undefined && raw !== "" && raw !== "0" && raw !== "1") {
    throw new Error("FOOD_PASSPORT_DEMO_MODE must be 1 or 0.");
  }
  const explicit = raw === "1" ? true : raw === "0" ? false : null;
  const cfPages = env.CF_PAGES === "1";
  const cfPreviewDemo = cfPages && env.CF_PAGES_BRANCH === DEMO_BRANCH && isDemoPreviewUrl(env.CF_PAGES_URL);
  if (cfPages && explicit === true && !cfPreviewDemo) {
    throw new Error("Demo Mode is only allowed on the exact postcards preview branch and *.food-passport-preview.pages.dev host.");
  }
  return {
    demoMode: explicit === false ? false : explicit === true || cfPreviewDemo,
    auto: explicit === null && cfPreviewDemo
  };
}
