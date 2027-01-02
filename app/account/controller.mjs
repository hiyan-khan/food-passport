import { brandIcon, brandLockup } from "../brand.mjs";
import { accountCopy } from "./copy.mjs";
import { accountSnapshot, attachLocalPhotos, guestMergeConflicts, hasAccountData, mergeGuestIntoAccount, reconcileAccount, replaceAccountWithGuest, resolveGuestMerge, sameAccountSnapshot, syncAccount } from "./sync.mjs";
import { createUserState } from "../passport/model.mjs";
import { createUserStore } from "../passport/store.mjs";

const blank = () => accountSnapshot(createUserState());
export function hasGuestData(state) {
  const awards = (state?.awards || []).filter((award) =>
    award.type !== "journey" || award.subjectId !== "journey-begins" || award.status === "placed");
  const volumes = (state?.volumes || []).filter((volume) =>
    volume.sourceVisitId || (volume.unlockReason && volume.unlockReason !== "starter"));
  return Boolean(state?.visits?.length || state?.favorites?.length ||
    state?.placements?.length || awards.length || volumes.length);
}

export function accountMergePlan(guest, cloud) {
  if (!hasGuestData(guest)) return "cloud";
  if (!hasAccountData(cloud)) return "migrate";
  try {
    const merged = mergeGuestIntoAccount(accountSnapshot(guest), cloud);
    return sameAccountSnapshot(merged, cloud) ? "dedupe" : "choose";
  } catch {
    return "choose";
  }
}
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

export function accountStoreFor(current, guest, profile, create = createUserStore) {
  const namespace = `food-passport-account-${profile.id}`;
  return current && current !== guest && current.namespace === namespace ? current : create({ namespace });
}

export function createAccountController({ enabled, guestStore, locale, useAccount, useGuest, onHeaderChange, awardContext = () => undefined }) {
  let profile = null, store = null, busy = false, job = null, retryTimer = 0, resumeAttempted = false, mergeInFlight = null;
  let screen = enabled ? "welcome" : "disabled", email = "", cooldown = 0, countdown = 0, feedback = "", pending = false, canMerge = true;
  let captchaRequired = false, captchaSiteKey = "", captchaToken = "", captchaScript = null;
  let passwordEnabled = false, googleEnabled = false, emailUiEnabled = true, emailRecovery = false;
  let registrationStep = "legacy";
  let passwordMode = "change", resetEmail = "";
  let mergeConflicts = [], mergeChoices = {};
  let afterPasswordScreen = "active";
  let displayedLocale = locale();
  const dialog = document.createElement("dialog");
  dialog.className = "about-page account-dialog";
  dialog.setAttribute("aria-labelledby", "account-title");
  document.body.append(dialog);

  const action = async (path, input) => {
    if (!enabled) throw new Error("account_unavailable");
    const response = await fetch(new URL(`./api/account/${path}`, document.baseURI), {
      ...(input === undefined ? {} : { method: "POST", body: JSON.stringify(input), headers: { "Content-Type": "application/json" } }),
      credentials: "same-origin", cache: "no-store", redirect: "error"
    });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(value.error || "account_unavailable");
    return value;
  };
  const session = () => action("session");
  function diagnose(stage, detail = {}) {
    try { console.warn("account_flow", JSON.stringify({ stage, ...detail })); } catch { /* diagnostics are optional */ }
  }

  async function confirmedSession() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const next = await session();
      diagnose("password_confirm", { attempt, authenticated: Boolean(next?.authenticated),
        hasPassword: Boolean(next?.hasPassword), passwordRequired: Boolean(next?.passwordRequired) });
      if (next?.authenticated && next.hasPassword && !next.passwordRequired) return next;
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 150));
    }
    return null;
  }
  async function confirmOrReauthenticate(password) {
    const confirmed = await confirmedSession();
    if (confirmed) return confirmed;
    const address = profile?.email || email;
    if (!address) return null;
    diagnose("password_session_lost", { hasAddress: true });
    let next;
    try {
      next = await passwordLoginSession(address, password);
    } catch (error) {
      diagnose("password_reauth_failed", { code: error?.message || "unknown" });
      return null;
    }
    diagnose("password_reauth", { authenticated: Boolean(next?.authenticated),
      hasPassword: Boolean(next?.hasPassword), passwordRequired: Boolean(next?.passwordRequired) });
    return next?.authenticated && next.hasPassword && !next.passwordRequired ? next : null;
  }

  const read = () => action("state");
  const write = (snapshot) => action("state", snapshot);
  const renderHeader = () => onHeaderChange(profile?.nickname || null);

  function updatePasswordForm(form) {
    const status = form.querySelector("[data-password-status]");
    const submit = form.querySelector(".account-submit");
    if (!submit) return;
    if (!status) { submit.disabled = false; return; }
    const t = accountCopy(displayedLocale);
    const password = form.querySelector('input[name="password"]');
    const confirm = form.querySelector('input[name="confirmPassword"]');
    const current = form.querySelector('input[name="currentPassword"]');
    const code = form.querySelector('input[name="code"]');
    const nickname = form.querySelector('input[name="nickname"]');
    if (form.dataset.accountForm === "password-login") {
      const email = form.querySelector('input[name="email"]');
      const valid = Boolean(email?.value.trim() && password?.value);
      status.textContent = "";
      status.dataset.state = "";
      submit.disabled = !valid || busy;
      return;
    }
    const lengthOk = [...(password?.value || "")].length >= 8;
    const matchOk = !confirm || password?.value === confirm.value;
    const currentOk = !current || current.value.length > 0;
    const codeOk = !code || /^\d{6}$/.test(code.value);
    const nicknameOk = !nickname || nickname.value.trim().length > 0;
    const valid = lengthOk && matchOk && currentOk && codeOk && nicknameOk;
    status.textContent = !lengthOk ? t.passwordTooShort : !matchOk ? t.passwordMismatch
      : !currentOk ? t.passwordCurrentRequired : !codeOk ? t.codeError : valid ? t.passwordReady : "";
    status.dataset.state = valid ? "ok" : "error";
    submit.disabled = !valid || busy;
  }

  function render() {
    if (!dialog.open) return;
    displayedLocale = locale();
    const t = accountCopy(displayedLocale);
    const eyeIcon = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.8"/></svg>`;
    const fieldMarkup = (field, formName) => {
      const fieldId = `account-${screen}-${formName}-${field.name || "value"}`;
      const inputName = field.name || "value";
      const isPassword = /type="password"/.test(field.attributes || "");
      const input = `<input id="${fieldId}" name="${inputName}"${isPassword ? ' maxlength="256"' : ""} ${field.optional ? "" : "required"} ${field.attributes}>`;
      return `<div class="account-field"><label for="${fieldId}">${esc(field.label)}</label>${
        isPassword ? `<div class="account-password-field">${input}<button type="button" class="account-eye" data-account-action="toggle-password" aria-label="${esc(t.showPassword)}">${eyeIcon}</button></div>` : input
      }${field.after || ""}</div>`;
    };
    const submitButton = (label) => `<button class="account-submit" type="submit">${esc(label)}</button>`;
    const form = (name, field, button) =>
      `<form data-account-form="${name}" class="account-auth-form">${fieldMarkup(field, name)}${submitButton(button)}</form>`;
    const passwordForm = (formName, fields, submit) => {
      const hasPassword = fields.some((field) => /type="password"/.test(field.attributes || ""));
      return `<form data-account-form="${formName}" class="account-auth-form">${fields.map((field) => fieldMarkup(field, formName)).join("")}${hasPassword ? `<p class="account-password-status" data-password-status role="status"></p>` : ""}${submitButton(submit)}</form>`;
    };
    const authHero = (title, body) => `<div class="account-auth-hero"><span class="account-auth-mark" aria-hidden="true">${brandIcon("account-auth-logo", 60)}</span><h3>${esc(title)}</h3><p>${esc(body)}</p></div>`;
    const authTabs = (active) => `<div class="account-auth-tabs" role="tablist">
      <button type="button" role="tab" aria-selected="${active === "password"}" class="account-auth-tab${active === "password" ? " is-active" : ""}" data-account-action="auth-password">${esc(t.authPasswordTab)}</button>
      <button type="button" role="tab" aria-selected="${active === "code"}" class="account-auth-tab${active === "code" ? " is-active" : ""}" data-account-action="auth-code">${esc(t.authCodeTab)}</button></div>`;
    const authDivider = () => `<div class="account-auth-divider"><span>${esc(t.or)}</span></div>`;
    const legalLinks = () => `<div class="account-legal"><a href="./privacy.html" target="_blank" rel="noopener">${esc(t.privacyPolicy)}</a><span aria-hidden="true">·</span><a href="./terms.html" target="_blank" rel="noopener">${esc(t.termsOfService)}</a></div>`;
    const authFooter = () => `<div class="account-auth-footer">${emailUiEnabled ? `<button type="button" class="account-auth-link" data-account-action="register">${esc(t.registerNow)}</button>` : ""}${legalLinks()}</div>`;
    const signInFooter = () => `<div class="account-auth-footer"><span>${esc(t.haveAccount)}</span><button type="button" class="account-auth-link" data-account-action="password-login">${esc(t.signInAction)}</button>${legalLinks()}</div>`;
    const forgot = `<div class="account-field-after"><button type="button" class="account-auth-link" data-account-action="reset">${esc(t.forgotPasswordQuestion)}</button></div>`;
    const code = { label: t.code, attributes: 'type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"' };
    const name = { label: t.nickname, attributes: `type="text" maxlength="32" autocomplete="nickname" value="${esc(profile?.nickname)}"` };
    const passwordInput = (key, label, autocomplete) => ({ name: key, label, attributes: `type="password" autocomplete="${autocomplete}"` });
    const emailInput = { name: "email", label: t.email, attributes: `type="email" autocomplete="email" maxlength="254" value="${esc(email)}"` };
    const currentPassword = { ...passwordInput("currentPassword", t.passwordCurrent, "current-password"), optional: true };
    const newPassword = passwordInput("password", t.passwordNew, "new-password");
    const confirmPassword = passwordInput("confirmPassword", t.passwordConfirm, "new-password");
    const passwordCode = { name: "code", label: t.code,
      attributes: 'type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"' };
    const nicknameInput = { name: "nickname", label: t.nickname,
      attributes: `type="text" maxlength="32" autocomplete="nickname" value="${esc(profile?.nickname || "")}"` };
    const button = (key, label, kind = "secondary") => `<button class="v02-${kind}${key.startsWith("delete") ? " account-danger-button" : ""}" type="button" data-account-action="${key}">${esc(label)}</button>`;
    const resend = () => `<button type="button" class="v02-quiet" data-account-action="resend" ${cooldown > Date.now() ? "disabled" : ""}>${esc(t.resend)}</button>`;
    const section = (title, body, className = "") => `<section class="account-section ${className}"><h3>${esc(title)}</h3>${body}</section>`;
    const hero = (title, body) => `<div class="account-hero"><span class="account-mark" aria-hidden="true">${brandIcon("account-mark-logo", 44)}</span><div><h3>${esc(title)}</h3><p>${esc(body)}</p></div></div>`;
    const identity = profile ? `<div class="account-identity"><span class="account-avatar" aria-hidden="true">${esc((profile.nickname || profile.email || "C").slice(0, 1).toUpperCase())}</span><div><strong>${esc(profile.nickname || t.account)}</strong><small>${esc(profile.email || "")}</small>${profile.uid ?
      `<small class="account-uid"><span>${esc(t.uidLabel)}</span> <code>${esc(profile.uid)}</code> <button type="button" class="v02-quiet" data-account-action="copy-uid">${esc(t.copyUid)}</button></small>` : ""}</div></div>` : "";
    const captcha = () => captchaRequired ? `<div class="account-captcha" data-account-captcha></div>` : "";
    const googleButton = () => googleEnabled ? `<button type="button" class="account-google" data-account-action="google">
      <svg class="account-google-icon" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65Z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19Z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"/></svg>
      <span>${esc(t.googleLogin)}</span></button>` : "";
    const screens = {
      disabled: () => `<p class="account-empty">${esc(t.unavailable)}</p>` +
        `<div class="account-inline-actions"><button class="v02-secondary" type="button" data-account-action="close">${esc(t.returnToExplore)}</button></div>`,
      guest: () => authHero(t.guestLoginTitle, t.guestLoginHelp) + googleButton() +
        (googleEnabled
          ? `<div class="account-inline-actions"><button type="button" class="account-auth-link" data-account-action="email-recovery">${esc(t.emailRecovery)}</button></div>`
          : `<div class="account-inline-actions"><button type="button" class="account-auth-link" data-account-action="auth-code">${esc(t.signInAction)}</button></div>`) +
        legalLinks() +
        `<div class="account-inline-actions"><button class="v02-secondary" type="button" data-account-action="close">${esc(t.returnToExplore)}</button></div>`,
      invite: () => authHero(t.inviteRequiredTitle, t.inviteRequired) +
        `<div class="account-inline-actions"><button class="v02-primary" type="button" data-account-action="close">${esc(t.returnToExplore)}</button></div>` +
        legalLinks(),
      googleOnly: () => authHero(t.googleFirstTitle, t.googleFirstHelp) + googleButton() +
        `<div class="account-inline-actions"><button type="button" class="account-auth-link" data-account-action="email-recovery">${esc(t.emailRecovery)}</button></div>` +
        legalLinks(),
      welcome: () => authHero(t.welcomeBack, t.welcomeBackHelp) + authTabs("code") +
        form("otp", { label: t.email, attributes: `type="email" autocomplete="email" maxlength="254" value="${esc(email)}"` }, t.sendCodeAction) +
        captcha() + authDivider() + googleButton() + authFooter() +
        `<p class="account-note">${esc(t.privacyNote)}</p>`,
      password: () => authHero(t.welcomeBack, t.welcomeBackHelp) + authTabs("password") +
        passwordForm("password-login", [emailInput, { ...passwordInput("password", t.password, "current-password"), after: forgot }], t.signInAction) +
        captcha() + authDivider() + googleButton() + authFooter(),
      register: () => authHero(t.registerTitle, t.registerHelp) +
        passwordForm("register", [emailInput], t.registerSend) +
        captcha() + signInFooter(),
      "register-verify": () => authHero(t.registerVerifyTitle, `${t.sentTo} ${email}`) + form("verify", code, t.verify) +
        captcha() +
        `<div class="account-inline-actions">${resend()}${button("change-email", t.changeEmail)}</div>` + legalLinks(),
      "register-complete": () => {
        if (registrationStep === "password_set" || !passwordEnabled || profile?.hasPassword) {
          return authHero(t.registerCompleteTitle, profile?.hasPassword || registrationStep === "password_set"
            ? t.registerNicknameHelp : t.registerPasswordlessHelp) +
            passwordForm("register-nickname", [nicknameInput], t.saveName) + legalLinks();
        }
        const fields = profile?.passwordSetup
          ? [nicknameInput, newPassword, confirmPassword]
          : [nicknameInput, passwordCode, newPassword, confirmPassword];
        return authHero(t.registerCompleteTitle, profile?.passwordSetup ? t.passwordSetupHelp : t.registerCompleteHelp) +
          passwordForm("register-complete", fields, t.registerComplete) +
          `<p class="account-note">${esc(t.passwordHint)}</p>` +
          `${profile?.passwordSetup ? "" : `<div class="account-inline-actions">${button("password-code", t.send)}</div>${captcha()}`}` + legalLinks();
      },
      "password-set": () => {
        const firstSet = !profile?.hasPassword;
        const fields = passwordMode === "reset" ? [newPassword, confirmPassword]
          : profile?.hasPassword ? [{ ...currentPassword, optional: false }, newPassword, confirmPassword]
          : profile?.passwordSetup ? [newPassword, confirmPassword]
          : [passwordCode, newPassword, confirmPassword];
        const help = passwordMode === "reset" ? t.passwordResetVerified
          : firstSet && profile?.passwordSetup ? t.passwordSetupHelp : t.passwordHint;
        return authHero(firstSet ? t.passwordSetTitle : t.passwordChange, help) +
          passwordForm("password-set", fields, t.passwordSave) +
          `<p class="account-note">${esc(t.passwordHint)}</p>` +
          `${firstSet && passwordMode !== "reset" && !profile?.passwordSetup
            ? `<div class="account-inline-actions">${button("password-code", t.send)}</div>${captcha()}` : ""}` +
          legalLinks();
      },
      reset: () => authHero(t.passwordResetTitle, t.passwordResetHelp) +
        passwordForm("reset", [emailInput], t.passwordResetSend) +
        captcha() + signInFooter(),
      "reset-verify": () => authHero(t.passwordResetTitle, `${t.sentTo} ${email}`) + form("reset-verify", code, t.verify) +
        captcha() +
        `<div class="account-inline-actions">${resend()}${button("change-email", t.changeEmail)}</div>` + legalLinks(),
      verify: () => authHero(t.verifyTitle, `${t.sentTo} ${email}`) + form("verify", code, t.verify) +
        captcha() +
        `<div class="account-inline-actions">${resend()}${button("change-email", t.changeEmail)}</div>` + legalLinks(),
      nickname: () => section(t.accountInfo, form("nickname", name, t.saveName), "account-profile"),
      merge: () => section(t.accountInfo, `<p>${esc(t.mergeHelp)}</p><div class="account-actions">${button("use-cloud", t.useCloud)}${button("use-local", t.useLocal)}${button("merge", t.merge)}</div>`, "account-merge"),
      "merge-conflict": () => section(t.mergeConflictTitle, `<p>${esc(t.mergeConflictHelp)}</p>${
        mergeConflicts.length ? `<ul class="account-conflict-list">${mergeConflicts.map((conflict) => {
          const label = conflict.kind === "visit" ? t.mergeVisitConflict
            : conflict.kind === "placement" ? t.mergePlacementConflict : t.mergeFavoriteConflict;
          const choice = mergeChoices[conflict.key] || "cloud";
          return `<li><strong>${esc(label)}</strong><small>${esc(conflict.label)}</small>
            <div class="account-actions">
              <button type="button" class="v02-quiet${choice === "cloud" ? " is-active" : ""}" data-account-action="merge-choice" data-merge-key="${esc(conflict.key)}" data-merge-choice="cloud">${esc(t.mergeKeepCloud)}</button>
              <button type="button" class="v02-quiet${choice === "local" ? " is-active" : ""}" data-account-action="merge-choice" data-merge-key="${esc(conflict.key)}" data-merge-choice="local" ${conflict.locked ? "disabled" : ""}>${esc(t.mergeUseLocal)}</button>
            </div></li>`;
        }).join("")}</ul>` : ""
      }<div class="account-actions">${button("merge-resolve", t.mergeContinue, "primary")}${button("use-cloud", t.useCloud)}${button("use-local", t.useLocal)}</div>`, "account-merge"),
      active: () => identity +
        section(t.accountInfo, form("nickname", name, t.saveName) +
          `<p class="account-sync-status" data-account-sync role="status">${esc(pending ? t.pending : t.synced)}</p>`, "account-profile") +
        section(t.dataBackup, `<div class="account-actions">${button("sync", t.sync)}${button("export", t.export)}${canMerge ? button("merge", t.merge) : ""}</div>`, "account-data") +
        section(t.security, `<div class="account-actions">${passwordEnabled ? button("password-set", profile?.hasPassword ? t.passwordChange : t.passwordSet) : ""}${button("logout", t.logout)}</div>`, "account-security") +
        section(t.dangerZone, `<div class="account-actions">${button("delete-code", t.deleteStart)}</div>`, "account-danger"),
      delete: () => hero(t.deleteStart, t.deleteHelp) + form("delete", code, t.deleteConfirm) +
        `<div class="account-inline-actions">${resend()}${button("export", t.export)}${button("back", t.back)}</div>`
    };
    const previousValues = new Map();
    for (const input of dialog.querySelectorAll("form[data-account-form] input")) {
      if (input.type !== "password" && input.name && input.form?.dataset.accountForm) {
        previousValues.set(`${input.form.dataset.accountForm}:${input.name}`, input.value);
      }
    }
    let markup;
    try {
      const view = !emailUiEnabled && googleEnabled && !emailRecovery &&
        ["welcome", "password", "register", "register-verify"].includes(screen) ? "googleOnly" : screen;
      markup = `<header class="about-header"><h2 id="account-title">${esc(profile ? t.account : t.signIn)}</h2>
      <button class="icon-button" type="button" data-account-action="close" aria-label="${esc(t.close)}">×</button></header>
      <div class="about-body account-body">${profile ? "" : brandLockup}${screens[view]()}<p data-account-feedback role="status">${esc(feedback)}</p></div>`;
    } catch (error) {
      // Never leave a modal open with no controls when a screen fails to render.
      console.error("account_render_error", error?.name || "Error");
      feedback = "账户暂时无法显示，请关闭后重试。";
      let title = "Culipassia", closeLabel = "关闭", message = feedback;
      try {
        title = t.signIn || title;
        closeLabel = t.close || closeLabel;
        message = t.genericError || message;
        feedback = message;
      } catch { /* keep literal fallback labels */ }
      markup = `<header class="about-header"><h2 id="account-title">${esc(title)}</h2>
      <button class="icon-button" type="button" data-account-action="close" aria-label="${esc(closeLabel)}">×</button></header>
      <div class="about-body account-body">${brandLockup}<p class="account-empty">${esc(message)}</p>
      <div class="account-inline-actions"><button class="v02-secondary" type="button" data-account-action="close">${esc(closeLabel)}</button></div></div>`;
    }
    dialog.innerHTML = markup;
    for (const input of dialog.querySelectorAll("form[data-account-form] input")) {
      const key = `${input.form?.dataset.accountForm}:${input.name}`;
      if (input.type !== "password" && previousValues.has(key)) input.value = previousValues.get(key);
    }
    for (const formNode of dialog.querySelectorAll("form[data-account-form]")) updatePasswordForm(formNode);
    try {
      updateCountdown();
      mountCaptcha();
    } catch (error) {
      console.error("account_render_error", error?.name || "Error");
    }
  }

  // Load Turnstile only when the server reports that it is enabled, so the
  // existing OTP flow keeps working unchanged while the pilot is not gated.
  function mountCaptcha() {
    const target = dialog.querySelector("[data-account-captcha]");
    if (!target || !captchaRequired || !captchaSiteKey) return;
    const renderWidget = () => {
      if (!target.isConnected || !globalThis.turnstile?.render) return;
      try {
        globalThis.turnstile.render(target, {
          sitekey: captchaSiteKey,
          callback: (token) => { captchaToken = String(token || ""); },
          "expired-callback": () => { captchaToken = ""; },
          "error-callback": () => {
            captchaToken = "";
            feedback = accountCopy(displayedLocale).captchaError;
            const node = dialog.querySelector("[data-account-feedback]");
            if (node) node.textContent = feedback;
          }
        });
      } catch {
        feedback = accountCopy(displayedLocale).captchaUnavailable;
      }
    };
    if (globalThis.turnstile?.render) { renderWidget(); return; }
    if (!captchaScript) {
      captchaScript = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.onload = resolve;
        script.onerror = () => reject(new Error("captcha_unavailable"));
        document.head.append(script);
      });
    }
    captchaScript.then(renderWidget).catch(() => {
      captchaScript = null;
      if (!target.isConnected) return;
      feedback = accountCopy(displayedLocale).captchaUnavailable;
      const node = dialog.querySelector("[data-account-feedback]");
      if (node) node.textContent = feedback;
    });
  }

  function updateCountdown() {
    clearTimeout(countdown);
    const button = dialog.querySelector('[data-account-action="resend"]');
    if (!dialog.open || !button) return;
    const seconds = Math.max(0, Math.ceil((cooldown - Date.now()) / 1000));
    button.disabled = Boolean(seconds) || busy;
    const label = accountCopy(displayedLocale).resend;
    button.textContent = seconds ? `${label} (${seconds}s)` : label;
    if (seconds) countdown = setTimeout(updateCountdown, 1000);
  }

  function setPending(value) {
    pending = value;
    const status = dialog.querySelector("[data-account-sync]");
    const t = accountCopy(displayedLocale);
    if (status) status.textContent = value ? t.pending : t.synced;
  }

  function scheduleSync(wait = 450) {
    if (!store || !enabled) return;
    setPending(true);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      retryTimer = 0;
      void runSync().catch(() => {});
    }, wait);
  }

  async function runSync() {
    if (job) return job;
    const target = store;
    if (!target) return;
    const perform = async () => {
      const local = await target.getState();
      const result = await syncAccount(read, write, local, local.accountBaseline || blank(), { context: awardContext() });
      if (store !== target) return;
      let dirty = false;
      const saved = await target.saveAccountState((current) => {
        const next = reconcileAccount(accountSnapshot(local), accountSnapshot(current), result.baseline, awardContext());
        dirty = !sameAccountSnapshot(next, result.baseline);
        return { ...attachLocalPhotos(next, current, result.state), accountBaseline: result.baseline,
          accountGuestMerged: Boolean(current.accountGuestMerged) };
      });
      if (store !== target) return;
      useAccount(target, saved, { source: "sync" });
      setPending(dirty);
      if (dirty) scheduleSync();
    };
    job = (navigator.locks ? navigator.locks.request(`fp-account-sync:${profile.id}`, perform) : perform())
      .catch((error) => { if (store === target) setPending(true); throw error; })
      .finally(() => { job = null; });
    return job;
  }

  async function saveMergeBackup(remote, guest) {
    const id = `${profile.id}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
    try {
      localStorage.setItem(`food-passport-merge-backup:${id}`, JSON.stringify({
        format: "food-passport-merge-backup", version: 1, createdAt: new Date().toISOString(),
        profileId: profile.id, cloud: remote, local: guest
      }));
    } catch {
      throw new Error("merge_backup_failed");
    }
    return id;
  }

  async function loadMergeSides() {
    const remote = await read();
    const guest = await guestStore.getState();
    await saveMergeBackup(remote, guest);
    return { remote, guest };
  }

  async function useCloudData() {
    if (!globalThis.confirm || !globalThis.confirm(accountCopy(displayedLocale).confirmUseCloud)) return;
    const { remote, guest } = await loadMergeSides();
    await saveMergeBackup(remote, guest);
    const candidate = accountStoreFor(store, guestStore, profile);
    const local = await candidate.getState();
    const snapshot = remote.snapshot || blank();
    const saved = await candidate.saveAccountState(() => ({
      ...attachLocalPhotos(snapshot, local), accountBaseline: snapshot, accountGuestMerged: true
    }));
    canMerge = false;
    store = candidate;
    useAccount(candidate, saved);
    screen = "active";
    feedback = accountCopy(displayedLocale).mergeComplete;
  }

  async function useLocalData() {
    if (!globalThis.confirm || !globalThis.confirm(accountCopy(displayedLocale).confirmUseLocal)) return;
    const { remote, guest } = await loadMergeSides();
    await saveMergeBackup(remote, guest);
    let snapshot;
    try {
      snapshot = replaceAccountWithGuest(remote.snapshot || blank(), accountSnapshot(guest));
    } catch {
      feedback = accountCopy(displayedLocale).mergeConflictHelp;
      screen = "merge";
      return;
    }
    let result;
    try {
      result = await write({ expectedRevision: remote.revision, snapshot });
    } catch {
      feedback = accountCopy(displayedLocale).mergeWriteFailed;
      screen = "merge";
      return;
    }
    if (result.conflict) {
      feedback = accountCopy(displayedLocale).mergeRemoteChanged;
      screen = "merge";
      return;
    }
    const candidate = accountStoreFor(store, guestStore, profile);
    const saved = await candidate.saveAccountState(() => ({
      ...attachLocalPhotos(snapshot, guest), accountBaseline: snapshot, accountGuestMerged: true
    }));
    canMerge = false;
    store = candidate;
    useAccount(candidate, saved);
    screen = "active";
    feedback = accountCopy(displayedLocale).mergeComplete;
  }

  async function mergeBoth() {
    if (mergeInFlight) return mergeInFlight;
    mergeInFlight = (async () => {
      const { remote, guest } = await loadMergeSides();
      const conflicts = guestMergeConflicts(accountSnapshot(guest), remote.snapshot || blank());
      if (conflicts.length) {
        mergeConflicts = conflicts;
        mergeChoices = Object.fromEntries(conflicts.map((conflict) => [conflict.key, "cloud"]));
        screen = "merge-conflict";
        feedback = accountCopy(displayedLocale).mergeConflictHelp;
        return;
      }
      await joinAccount(true);
    })().finally(() => { mergeInFlight = null; });
    return mergeInFlight;
  }

  async function resolveMergeConflicts() {
    const { remote, guest } = await loadMergeSides();
    let snapshot;
    try {
      snapshot = resolveGuestMerge(accountSnapshot(guest), remote.snapshot || blank(), mergeChoices);
    } catch {
      feedback = accountCopy(displayedLocale).mergeConflictHelp;
      screen = "merge-conflict";
      return;
    }
    let result;
    try {
      result = await write({ expectedRevision: remote.revision, snapshot });
    } catch {
      feedback = accountCopy(displayedLocale).mergeWriteFailed;
      screen = "merge-conflict";
      return;
    }
    if (result.conflict) {
      feedback = accountCopy(displayedLocale).mergeRemoteChanged;
      screen = "merge";
      return;
    }
    const candidate = accountStoreFor(store, guestStore, profile);
    const saved = await candidate.saveAccountState(() => ({
      ...attachLocalPhotos(snapshot, guest), accountBaseline: snapshot, accountGuestMerged: true
    }));
    mergeConflicts = [];
    mergeChoices = {};
    canMerge = false;
    store = candidate;
    useAccount(candidate, saved);
    screen = "active";
    feedback = accountCopy(displayedLocale).mergeComplete;
  }

  async function joinAccount(includeGuest) {
    if (job) await job.catch(() => {});
    const candidate = accountStoreFor(store, guestStore, profile);
    let cached = await candidate.getState();
    if (includeGuest && !cached.accountGuestMerged) {
      const guest = await guestStore.getState();
      const result = await syncAccount(read, write, cached, cached.accountBaseline || blank(), { guest, context: awardContext() });
      cached = await candidate.saveAccountState((current) => {
        const next = reconcileAccount(accountSnapshot(cached), accountSnapshot(current), result.baseline, awardContext());
        return { ...attachLocalPhotos(next, current, result.state, guest), accountBaseline: result.baseline, accountGuestMerged: true };
      });
    }
    canMerge = !cached.accountGuestMerged;
    store = candidate;
    useAccount(candidate, cached);
    screen = "active";
    await runSync();
  }

  async function enterSession(next) {
    if (!next.authenticated) throw new Error("authentication_required");
    // Locale is account metadata, not authentication. Do not lose a valid
    // session just because this optional update failed.
    try { await action("locale", { locale: locale() }); } catch { /* keep session */ }
    profile = next;
    registrationStep = next.registration || "legacy";
    email = "";
    renderHeader();
    if (registrationStep === "pending" || registrationStep === "password_set") {
      screen = "register-complete";
      return;
    }
    if (next.passwordRequired) {
      afterPasswordScreen = "active";
      passwordMode = "change";
      screen = "password-set";
      return;
    }
    if (!profile.nickname) { screen = "nickname"; return; }
    try {
      const localStore = createUserStore({ namespace: `food-passport-account-${profile.id}` });
      const local = await localStore.getState();
      const guest = await guestStore.getState();
      if (local.accountBaseline || local.accountGuestMerged) { await joinAccount(false); return; }
      const remote = await read();
      const cloud = remote.snapshot || blank();
      const plan = accountMergePlan(guest, cloud);
      if (plan === "cloud") { await joinAccount(false); return; }
      if (plan === "migrate") {
        // Only the guest has meaningful data: migrate it automatically, keeping
        // both sides backed up before the write.
        await saveMergeBackup(remote, guest);
        await joinAccount(true);
        return;
      }
      if (plan === "choose") {
        screen = "merge";
        feedback = accountCopy(displayedLocale).mergeHelp;
        return;
      }
      if (plan === "dedupe") {
        // The guest copy is already contained in the cloud (or both sides are
        // identical). Deduplicate silently instead of asking the user.
        const candidate = accountStoreFor(store, guestStore, profile);
        const saved = await candidate.saveAccountState(() => ({
          ...attachLocalPhotos(cloud, guest, local), accountBaseline: cloud, accountGuestMerged: true
        }));
        canMerge = false;
        store = candidate;
        useAccount(candidate, saved);
        screen = "active";
        await runSync();
        return;
      }
      screen = "merge";
    } catch (error) {
      // Authentication succeeded even if the cloud snapshot write did not.
      // Keep the account session and the user's local data, then retry safely.
      if (error?.message === "merge_backup_failed") throw error;
      console.warn("account_sync_deferred", error?.message || "unknown");
      const candidate = accountStoreFor(store, guestStore, profile);
      let cached = await candidate.getState();
      try {
        const guest = await guestStore.getState();
        const localSnapshot = accountSnapshot(guest);
        cached = await candidate.saveAccountState((current) => ({
          ...current,
          ...attachLocalPhotos(localSnapshot, current, guest),
          accountBaseline: current.accountBaseline || null,
          accountGuestMerged: false
        }));
      } catch { /* keep the cached local copy */ }
      store = candidate;
      useAccount(candidate, cached);
      screen = "active";
      setPending(true);
      feedback = accountCopy(displayedLocale).syncFailed;
      scheduleSync(1500);
    }
  }

  async function leaveAccount(remove) {
    clearTimeout(retryTimer);
    retryTimer = 0;
    const previous = store;
    store = null;
    profile = null;
    email = "";
    emailRecovery = false;
    cooldown = 0;
    setPending(false);
    useGuest(await guestStore.getState());
    try { navigator.serviceWorker?.controller?.postMessage({ type: "FOOD_PASSPORT_SIGNED_OUT" }); } catch { /* optional */ }
    renderHeader();
    screen = passwordEnabled ? "password" : "welcome";
    feedback = accountCopy(displayedLocale)[remove ? "removed" : "loggedOut"];
    if (remove) {
      await job?.catch(() => {});
      await previous?.clearAccountState();
    }
  }

  async function exclusive(run) {
    if (busy) return;
    busy = true;
    feedback = "";
    for (const node of dialog.querySelectorAll("button:not([data-account-action=close])")) node.disabled = true;
    try { await run(); }
    catch (error) {
      const key = error?.name === "TypeError" ? "networkError" : ({
        invalid_code: "codeError", guest_merge_conflict: "mergeConflict",
        account_unavailable: "serviceError", authentication_required: "sessionExpired",
        invalid_origin: "originError", rate_limited: "rateLimited",
        captcha_required: "captchaError", captcha_unavailable: "captchaUnavailable", invalid_credentials: "credentialsError",
        weak_password: "passwordTooShort", password_rejected: "passwordRejected", password_unavailable: "passwordUnavailable",
        oauth_unavailable: "googleUnavailable", registration_incomplete: "reauthRequired",
        reauthentication_required: "reauthRequired",
        invalid_email: "emailError", invalid_nickname: "nicknameError",
        merge_backup_failed: "mergeBackupFailed", merge_write_failed: "mergeWriteFailed"
      }[error?.message] || "genericError");
      console.warn("account_ui_error", error?.message || "unknown");
      feedback = accountCopy(displayedLocale)[key];
    } finally { busy = false; render(); }
  }

  async function requestOtp(removal, purpose = "login") {
    if (!removal && captchaRequired && !captchaToken) {
      feedback = accountCopy(displayedLocale).captchaError;
      return;
    }
    const result = await action(removal ? "delete-code" : purpose === "register" ? "register" : "otp", {
      ...(removal ? {} : { email, captchaToken: captchaRequired ? captchaToken : undefined }),
      locale: displayedLocale
    });
    captchaToken = "";
    cooldown = Date.now() + 1000 * (result.retryAfter || 60);
    screen = removal ? "delete" : purpose === "register" ? "register-verify" : "verify";
    feedback = accountCopy(displayedLocale)[purpose === "register" ? "registerSent" : "requested"];
  }

  async function requestReset() {
    if (captchaRequired && !captchaToken) {
      feedback = accountCopy(displayedLocale).captchaError;
      return;
    }
    const result = await action("reset", { email, captchaToken: captchaRequired ? captchaToken : undefined, locale: displayedLocale });
    captchaToken = "";
    cooldown = Date.now() + 1000 * (result.retryAfter || 60);
    screen = "reset-verify";
    feedback = accountCopy(displayedLocale).passwordResetSent;
  }

  async function passwordLoginSession(address, password) {
    if (captchaRequired && !captchaToken) throw new Error("captcha_required");
    await action("password-login", { email: address, password,
      captchaToken: captchaRequired ? captchaToken : undefined });
    captchaToken = "";
    return await session();
  }

  async function passwordLogin(password) {
    if (captchaRequired && !captchaToken) {
      feedback = accountCopy(displayedLocale).captchaError;
      return;
    }
    const next = await passwordLoginSession(email, password);
    await enterSession(next);
  }

  async function resetVerify(code) {
    resetEmail = email;
    await action("reset-verify", { email, code });
    captchaToken = "";
    await enterSession(await session());
    afterPasswordScreen = screen;
    passwordMode = "reset";
    feedback = accountCopy(displayedLocale).passwordResetVerified;
    screen = "password-set";
  }

  async function setPassword(values) {
    if (values.password !== values.confirmPassword) {
      feedback = accountCopy(displayedLocale).passwordMismatch;
      return;
    }
    if ([...values.password].length < 8) {
      feedback = accountCopy(displayedLocale).passwordTooShort;
      return;
    }
    if (passwordMode === "change" && profile?.hasPassword && !values.currentPassword) {
      feedback = accountCopy(displayedLocale).passwordCurrentRequired;
      return;
    }
    if (passwordMode !== "reset" && !profile?.hasPassword && !profile?.passwordSetup && !values.code) {
      feedback = accountCopy(displayedLocale).reauthRequired;
      return;
    }
    try {
      await action("password-set", { password: values.password,
        ...(values.currentPassword ? { currentPassword: values.currentPassword } : {}),
        ...(values.code ? { code: values.code } : {}),
        ...(passwordMode === "reset" ? { reset: true } : {}) });
    } catch (error) {
      if (passwordMode !== "reset" && error?.message === "reauthentication_required") {
        if (profile) profile.passwordSetup = false;
        feedback = accountCopy(displayedLocale).reauthRequired;
        return;
      }
      throw error;
    }
    if (passwordMode === "reset") {
      // The reset response signs out every session. Sign back in with the new
      // password so the user lands in the account instead of the login screen.
      const resetAddress = resetEmail || email;
      try {
        email = resetAddress;
        await passwordLogin(values.password);
        feedback = accountCopy(displayedLocale).passwordSetupSuccess;
        return;
      } catch {
        await leaveAccount(false);
        feedback = accountCopy(displayedLocale).passwordResetDone;
        screen = "password";
        passwordMode = "change";
        return;
      }
    }
    // Confirm the server actually persisted password + account metadata before
    // reporting success or leaving the form.
    const next = await confirmOrReauthenticate(values.password);
    if (!next) {
      feedback = accountCopy(displayedLocale).passwordSaveFailed;
      return;
    }
    profile = next;
    feedback = accountCopy(displayedLocale).passwordSetupSuccess;
    if (!store) {
      await enterSession(next);
      return;
    }
    screen = afterPasswordScreen;
  }

  async function completeRegistration(values) {
    const nickname = String(values.nickname || "").trim();
    if (!nickname) {
      feedback = accountCopy(displayedLocale).nicknameError;
      return;
    }
    if (registrationStep === "pending" && passwordEnabled && !profile?.hasPassword) {
      if (values.password !== values.confirmPassword) {
        feedback = accountCopy(displayedLocale).passwordMismatch;
        return;
      }
      if ([...values.password].length < 8) {
        feedback = accountCopy(displayedLocale).passwordTooShort;
        return;
      }
      if (!profile?.passwordSetup && !values.code) {
        feedback = accountCopy(displayedLocale).reauthRequired;
        return;
      }
      try {
        await action("password-set", { password: values.password,
          ...(values.code ? { code: values.code } : {}) });
      } catch (error) {
        if (error?.message === "reauthentication_required") {
          if (profile) profile.passwordSetup = false;
          feedback = accountCopy(displayedLocale).reauthRequired;
          return;
        }
        throw error;
      }
      const next = await confirmOrReauthenticate(values.password);
      if (!next) {
        feedback = accountCopy(displayedLocale).passwordSaveFailed;
        return;
      }
      profile = next;
    }
    await action("nickname", { nickname });
    registrationStep = "complete";
    feedback = accountCopy(displayedLocale).registerCompleteDone;
    await enterSession(await session());
  }

  async function requestPasswordCode() {
    if (captchaRequired && !captchaToken) {
      feedback = accountCopy(displayedLocale).captchaError;
      return;
    }
    await action("password-code", { locale: displayedLocale,
      captchaToken: captchaRequired ? captchaToken : undefined });
    captchaToken = "";
    feedback = accountCopy(displayedLocale).passwordCodeSent;
  }

  async function copyUid() {
    const uid = profile?.uid;
    if (!uid) return;
    try {
      await navigator.clipboard.writeText(uid);
      feedback = accountCopy(displayedLocale).uidCopied;
    } catch {
      const field = document.createElement("textarea");
      field.value = uid;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.append(field);
      field.select();
      const copied = document.execCommand?.("copy");
      field.remove();
      feedback = accountCopy(displayedLocale)[copied ? "uidCopied" : "copyFailed"];
    }
  }

  dialog.addEventListener("submit", (event) => {
    const form = event.target;
    if (!form.dataset.accountForm) return;
    event.preventDefault();
    const data = new FormData(form);
    const value = data.get("value");
    void exclusive(async () => {
      switch (form.dataset.accountForm) {
        case "otp": email = String(value).trim(); await requestOtp(false); break;
        case "verify": await action("verify", { email, code: value }); await enterSession(await session()); break;
        case "register": email = String(data.get("email") || "").trim(); await requestOtp(false, "register"); break;
        case "register-verify": await action("verify", { email, code: value }); await enterSession(await session()); break;
        case "register-complete":
        case "register-nickname":
          await completeRegistration({
            nickname: String(data.get("nickname") || ""),
            password: String(data.get("password") || ""),
            confirmPassword: String(data.get("confirmPassword") || ""),
            code: String(data.get("code") || "")
          });
          break;
        case "password-login":
          email = String(data.get("email") || "").trim();
          await passwordLogin(String(data.get("password") || ""));
          break;
        case "reset":
          email = String(data.get("email") || "").trim();
          await requestReset();
          break;
        case "reset-verify": await resetVerify(String(value || "")); break;
        case "password-set":
          await setPassword({
            currentPassword: String(data.get("currentPassword") || ""),
            password: String(data.get("password") || ""),
            confirmPassword: String(data.get("confirmPassword") || ""),
            code: String(data.get("code") || "")
          });
          break;
        case "nickname": {
          const result = await action("nickname", { nickname: value });
          profile.nickname = result.nickname;
          if (!store) screen = "merge";
          renderHeader();
          break;
        }

        case "delete": await action("delete", { code: value }); await leaveAccount(true); break;
      }
    });
  });
  dialog.addEventListener("input", (event) => {
    const form = event.target.closest("form[data-account-form]");
    if (form) updatePasswordForm(form);
  });
  dialog.addEventListener("click", (event) => {
    const key = event.target.closest("[data-account-action]")?.dataset.accountAction;
    if (!key) return;
    if (key === "close") { dialog.close(); return; }
    if (key === "policy") { dialog.close(); window.__FOOD_PASSPORT_OPEN_ABOUT?.(); return; }
    if (key === "toggle-password") {
      event.preventDefault();
      const wrapper = event.target.closest(".account-password-field");
      const input = wrapper?.querySelector("input");
      if (!input) return;
      const reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      event.target.setAttribute("aria-label", accountCopy(displayedLocale)[reveal ? "hidePassword" : "showPassword"]);
      event.target.classList.toggle("is-revealed", reveal);
      return;
    }
    void exclusive(async () => {
      if (key === "resend") {
        if (Date.now() >= cooldown) await (screen === "reset-verify" ? requestReset() :
          requestOtp(screen === "delete", screen === "register-verify" ? "register" : "login"));
      }
      if (key === "merge") await mergeBoth();
      if (key === "merge-choice") {
        mergeChoices[event.target.dataset.mergeKey] = event.target.dataset.mergeChoice;
        render();
        return;
      }
      if (key === "merge-resolve") await resolveMergeConflicts();
      if (key === "use-cloud" || key === "separate") await useCloudData();
      if (key === "use-local") await useLocalData();
      if (key === "sync") await runSync();
      if (key === "logout") { await action("logout", {}); await leaveAccount(false); }
      if (key === "delete-code") await requestOtp(true);
      if (key === "password-login") { screen = "password"; render(); }
      if (key === "auth-password") { screen = "password"; render(); }
      if (key === "auth-code") { screen = "welcome"; render(); }
      if (key === "google") {
        const result = await action("oauth-start", { locale: displayedLocale });
        window.location.assign(result.url);
        return;
      }
      if (key === "register") { if (!emailUiEnabled) { emailRecovery = false; screen = "welcome"; render(); return; } screen = "register"; render(); }
      if (key === "reset") { screen = "reset"; render(); }
      if (key === "use-code") { screen = "welcome"; render(); }
      if (key === "password-set") { passwordMode = "change"; afterPasswordScreen = "active"; screen = "password-set"; render(); }
      if (key === "password-code") await requestPasswordCode();
      if (key === "copy-uid") await copyUid();
      if (key === "email-recovery") { emailRecovery = true; screen = "password"; render(); return; }
      if (key === "change-email") { screen = screen === "reset-verify" ? "reset" : screen === "register-verify" ? "register" : "welcome"; render(); }
      if (key === "back") { screen = profile ? "active" : "welcome"; render(); }
      if (key === "export" && store) {
        const url = URL.createObjectURL(new Blob([await store.exportJson()], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "food-passport-account-backup.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    });
  });
  async function resume() {
    if (!enabled || resumeAttempted || busy) return;
    resumeAttempted = true;
    await exclusive(async () => {
      try {
        const status = await action("status");
        captchaRequired = Boolean(status.captchaRequired);
        captchaSiteKey = String(status.captchaSiteKey || "");
        passwordEnabled = Boolean(status.passwordEnabled);
        googleEnabled = Boolean(status.googleEnabled);
        emailUiEnabled = status.emailUiEnabled !== false;
        if (!status.available) { screen = "disabled"; return; }
        const current = await session();
        if (current.authenticated) await enterSession(current);
        else if (passwordEnabled && screen !== "guest" && screen !== "invite") screen = "password";
      } catch (error) {
        resumeAttempted = false;
        throw error;
      }
    });
  }
  if (enabled) {
    window.addEventListener("online", () => store ? scheduleSync() : void resume());
    document.addEventListener("visibilitychange", () => { if (!document.hidden) scheduleSync(); });
    setInterval(() => {
      if (store && !document.hidden && navigator.onLine) void runSync().catch(() => {});
    }, 30000);
  }
  dialog.addEventListener("close", () => document.querySelector("#mine-account")?.focus({ preventScroll: true }));
  function openPrompt(mode = "guest") {
    if (!dialog.open) dialog.showModal();
    if (mode === "invite" || mode === "invite_required") {
      screen = "invite";
      feedback = "";
      render();
      return;
    }
    screen = enabled ? "guest" : "disabled";
    feedback = "";
    render();
    void resume();
  }
  return {
    resume, localChanged: scheduleSync,
    updateBlocked: () => Boolean(busy || job || mergeInFlight || retryTimer),
    nickname: () => profile?.nickname || null,
    identity: () => profile ? { nickname: profile.nickname || "", uid: profile.uid || null,
      email: profile.email || "" } : null,
    async languageChanged() {
      if (dialog.open) {
        const fieldValue = dialog.querySelector('input[name="value"]')?.value;
        render();
        if (fieldValue != null) dialog.querySelector('input[name="value"]').value = fieldValue;
      }
      if (enabled && profile) await action("locale", { locale: locale() });
    },
    openPrompt,
    requireAccount() { openPrompt("guest"); return false; },
    open() {
      if (!dialog.open) dialog.showModal();
      if (screen === "guest" || screen === "invite") screen = enabled ? "welcome" : "disabled";
      render();
      void resume();
    },
    openSettings() {
      if (!dialog.open) dialog.showModal();
      if (screen !== "merge" && screen !== "merge-conflict" &&
          screen !== "register-complete" && screen !== "password-set" && screen !== "nickname") {
        screen = profile ? "active" : "welcome";
      }
      render();
      void resume();
    }
  };
}
