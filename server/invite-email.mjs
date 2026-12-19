import zh from "../docs/email-locales/zh-CN.json" with { type: "json" };
import ja from "../docs/email-locales/ja-JP.json" with { type: "json" };
import en from "../docs/email-locales/en-US.json" with { type: "json" };

const messages = Object.freeze({ "zh-CN": zh, "ja-JP": ja, "en-US": en });
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

export const INVITE_SITE_URL = "https://foodpassport.net/";
export const INVITE_FEEDBACK_EMAIL = "feedback@foodpassport.net";

export function inviteEmail(locale, options = {}) {
  const key = ["zh-CN", "ja-JP", "en-US"].includes(locale) ? locale : "zh-CN";
  const part = messages[key].invite;
  if (!part) throw new Error("invite_template_missing");
  const site = options.siteUrl || INVITE_SITE_URL;
  const feedback = options.feedbackEmail || INVITE_FEEDBACK_EMAIL;
  const fill = (value) => String(value).replaceAll("{{site}}", site).replaceAll("{{feedback}}", feedback);
  const intro = fill(part.intro);
  const steps = part.steps.map(fill);
  const alpha = fill(part.alpha);
  const feedbackLine = fill(part.feedback);
  const text = [intro, "", ...steps.map((step, index) => `${index + 1}. ${step}`), "",
    alpha, "", feedbackLine, "", "Food Passport"].join("\n");
  const html = `<!doctype html><html lang="${key}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"></head>` +
    `<body style="margin:0;background:#eef2f5;color:#172b3a;font-family:Arial,sans-serif">` +
    `<main style="max-width:520px;margin:24px auto;background:#fff;border:1px solid #cbd5dc;padding:24px">` +
    `<h1 style="color:#102635">Food Passport</h1>` +
    `<p>${escapeHtml(intro)}</p>` +
    `<ol>${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>` +
    `<p style="color:#405463">${escapeHtml(alpha)}</p>` +
    `<p style="color:#405463">${escapeHtml(feedbackLine)}</p>` +
    `</main></body></html>`;
  return { subject: part.subject, html, text, locale: key };
}
