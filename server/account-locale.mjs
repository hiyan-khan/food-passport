export const ACCOUNT_EMAIL_LOCALES = Object.freeze(["zh-CN", "ja-JP", "en-US"]);

export function accountEmailLocale(value) {
  return ACCOUNT_EMAIL_LOCALES.includes(value) ? value : "en-US";
}
