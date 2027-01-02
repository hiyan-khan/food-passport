import { localePreference, translate } from "../i18n.mjs";
import { localizedRestaurantField } from "./details.mjs";

const titles = { correction: "reviewCorrection", merchant: "reviewMerchant", feedback: "reviewFeedback" };

export function openReviewDialog(kind, restaurant = null, initialMessage = "") {
  if (!titles[kind]) return;
  const language = window.__FOOD_PASSPORT_LOCALE || localePreference();
  const t = (key) => translate(language, key);
  const restaurantId = restaurant?.id || null;
  const restaurantName = restaurant ? localizedRestaurantField(restaurant, "name", language) : "";
  const dialog = document.createElement("dialog");
  dialog.className = "review-dialog";
  dialog.setAttribute("aria-labelledby", "review-dialog-title");
  const form = document.createElement("form");
  const heading = document.createElement("h2");
  heading.id = "review-dialog-title";
  heading.textContent = t(titles[kind]);
  const subtitle = document.createElement("p");
  subtitle.textContent = restaurantName;
  subtitle.hidden = !restaurantName;
  const help = document.createElement("p");
  help.textContent = t(kind === "merchant" ? "reviewMerchantHelp" : "reviewHelp");
  const label = document.createElement("label");
  label.textContent = t("reviewMessage");
  const field = document.createElement("textarea");
  field.rows = 6;
  field.required = true;
  field.minLength = 8;
  field.maxLength = 2000;
  field.value = initialMessage.slice(0, 2000);
  label.append(field);
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const actions = document.createElement("div");
  actions.className = "detail-review-actions";
  const makeButton = (text, type = "button") => {
    const button = document.createElement("button");
    button.type = type;
    button.className = "v02-secondary";
    button.textContent = t(text);
    return button;
  };
  const submit = makeButton("reviewSubmit", "submit");
  const signIn = makeButton("reviewSignInAction");
  signIn.hidden = true;
  const cancel = makeButton("cancel");
  const mail = document.createElement("a");
  mail.className = "v02-secondary";
  mail.textContent = t("reviewEmail");
  function updateEmail() {
    const body = [restaurantName, restaurantId, field.value].filter(Boolean).join("\n\n");
    mail.href = "mailto:feedback@culipassia.com?subject=" + encodeURIComponent(t(titles[kind])) + "&body=" + encodeURIComponent(body);
  }
  let requestId = crypto.randomUUID();
  let previousMessage = null;
  field.addEventListener("input", updateEmail);
  updateEmail();
  cancel.addEventListener("click", () => dialog.close());
  signIn.addEventListener("click", () => globalThis.__FOOD_PASSPORT_OPEN_ACCOUNT?.());
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const message = field.value.trim();
    if (message.length < 8) { field.focus(); return; }
    const requireAccount = globalThis.__FOOD_PASSPORT_REQUIRE_ACCOUNT;
    if (typeof requireAccount === "function" && requireAccount() === false) {
      status.textContent = t("reviewSignIn");
      signIn.hidden = false;
      return;
    }
    if (previousMessage !== null && previousMessage !== message) requestId = crypto.randomUUID();
    previousMessage = message;
    if (globalThis.__FOOD_PASSPORT_DEMO_MODE === true) {
      status.textContent = globalThis.__FOOD_PASSPORT_DEMO_REVIEW_MESSAGE?.(kind) || "";
      return;
    }
    submit.disabled = true;
    field.disabled = true;
    cancel.disabled = true;
    try {
      const response = await fetch("/api/account/review", { method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, kind, restaurantId, message }) });
      if (response.ok) {
        const result = await response.json();
        if (result.requestId !== requestId) throw Error("unexpected_review");
        status.textContent = t("reviewSent");
        field.disabled = true;
        mail.hidden = true;
        return;
      }
      const needsAccount = response.status === 401 || response.status === 403;
      if (needsAccount) signIn.hidden = false;
      status.textContent = t(needsAccount ? "reviewSignIn" :
        response.status === 429 ? "reviewRate" : "reviewUnavailable");
    } catch { status.textContent = t("reviewUnavailable"); }
    finally {
      cancel.disabled = false;
      if (!mail.hidden) { field.disabled = false; submit.disabled = false; }
    }
  });
  actions.append(submit, signIn, mail, cancel);
  form.append(heading, subtitle, help, label, status, actions);
  dialog.append(form);
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.showModal();
}
