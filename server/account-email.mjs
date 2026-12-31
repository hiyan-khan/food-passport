import zh from "../docs/email-locales/zh-CN.json" with { type: "json" };
import ja from "../docs/email-locales/ja-JP.json" with { type: "json" };
import en from "../docs/email-locales/en-US.json" with { type: "json" };
import { accountEmailLocale } from "./account-locale.mjs";

const messages = Object.freeze({ "zh-CN": zh, "ja-JP": ja, "en-US": en });
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

// Opt in to the verified sending domain only in the intended environment.
// staging.culipassia.com is an isolated test-only sending domain; its emails
// still point to the canonical culipassia.com site and feedback mailbox.
export function accountMailProfile(env = {}) {
  const requested = env.ACCOUNT_EMAIL_FROM_DOMAIN;
  const staging = requested === "staging.culipassia.com" && env.ACCOUNT_TEST_MODE === "true";
  const domain = requested === "culipassia.com" ? "culipassia.com" : staging ? "staging.culipassia.com" : "foodpassport.net";
  const identityDomain = domain === "staging.culipassia.com" ? "culipassia.com" : domain;
  return {
    from: `Culipassia <noreply@${domain}>`,
    siteUrl: `https://${identityDomain}/`,
    feedbackEmail: `feedback@${identityDomain}`
  };
}

export function accountEmail(locale, purpose, token) {
  if (!/^\d{6}$/.test(token)) throw new Error("invalid_provider_otp");
  const copy = messages[accountEmailLocale(locale)];
  const part = copy[purpose];
  if (!part || !["signup", "login", "reset", "delete"].includes(purpose)) throw new Error("invalid_email_purpose");
  const text = `${part.intro}\n\n${token}\n\n${copy.expiry}\n\n${copy.security}\n\nCulipassia`;
  const html = `<!doctype html><html lang="${copy.locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#eef2f5;color:#172b3a;font-family:Arial,sans-serif"><main style="max-width:520px;margin:24px auto;background:#fff;border:1px solid #cbd5dc;padding:24px"><h1 style="color:#102635">Culipassia</h1><p>${escapeHtml(part.intro)}</p><p style="padding:14px;background:#f5f2e9;font-size:32px;font-weight:bold;letter-spacing:5px">${token}</p><p>${escapeHtml(copy.expiry)}</p><p style="color:#405463">${escapeHtml(copy.security)}</p></main></body></html>`;
  return { subject: part.subject, html, text };
}
