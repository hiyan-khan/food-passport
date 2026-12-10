import { accountCopy } from "./copy.mjs";
import { accountSnapshot, attachLocalPhotos, reconcileAccount, sameAccountSnapshot, syncAccount } from "./sync.mjs";
import { createUserState } from "../passport/model.mjs";
import { createUserStore } from "../passport/store.mjs";

const blank = () => accountSnapshot(createUserState());
export function hasGuestData(state) {
  return Boolean(state?.passport || state?.volumes?.length || state?.visits?.length ||
    state?.awards?.length || state?.placements?.length || state?.favorites?.length ||
    state?.settings?.reminders || state?.settings?.dietaryPreferences?.halal ||
    state?.settings?.dietaryPreferences?.vegetarian);
}
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

export function accountStoreFor(current, guest, profile, create = createUserStore) {
  const namespace = `food-passport-account-${profile.id}`;
  return current && current !== guest && current.namespace === namespace ? current : create({ namespace });
}

export function createAccountController({ enabled, guestStore, locale, useAccount, useGuest, onHeaderChange }) {
  let profile = null, store = null, busy = false, job = null, retryTimer = 0, resumeAttempted = false, mergeInFlight = null;
  let screen = enabled ? "welcome" : "disabled", email = "", cooldown = 0, countdown = 0, feedback = "", pending = false, canMerge = true;
  let captchaRequired = false, captchaSiteKey = "", captchaToken = "", captchaScript = null;
  let passwordEnabled = false, googleEnabled = false;
  let registrationStep = "legacy";
  let passwordMode = "change";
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
  const read = () => action("state");
  const write = (snapshot) => action("state", snapshot);
  const renderHeader = () => onHeaderChange(profile?.nickname || null);

  function render() {
    if (!dialog.open) return;
    displayedLocale = locale();
    const t = accountCopy(displayedLocale);
    const form = (name, field, button) => {
      const id = `account-${screen}-${name}-field`;
      return `<form data-account-form="${name}">
      <label for="${id}">${esc(field.label)}</label><input id="${id}" name="value" required ${field.attributes}>
      <button class="v02-primary" type="submit">${esc(button)}</button></form>`;
    };
    const code = { label: t.code, attributes: 'type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"' };
    const name = { label: t.nickname, attributes: `type="text" maxlength="32" autocomplete="nickname" value="${esc(profile?.nickname)}"` };
    const passwordForm = (formName, fields, submit) => {
      const prefix = `account-${screen}-${formName}`;
      return `<form data-account-form="${formName}">${fields.map((field) => {
        const fieldId = `${prefix}-${field.name}`;
        return `<label for="${fieldId}">${esc(field.label)}</label><input id="${fieldId}" name="${field.name}" maxlength="256" ${field.optional ? "" : "required"} ${field.attributes}>`;
      }).join("")}
      ${fields.some((field) => field.attributes?.includes('type="password"')) ? `<button type="button" class="v02-quiet account-password-toggle" data-account-action="toggle-password">${esc(t.showPassword)}</button>` : ""}
      <button class="v02-primary" type="submit">${esc(submit)}</button></form>`;
    };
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
    const hero = (title, body) => `<div class="account-hero"><span class="account-mark" aria-hidden="true">FP</span><div><h3>${esc(title)}</h3><p>${esc(body)}</p></div></div>`;
    const identity = profile ? `<div class="account-identity"><span class="account-avatar" aria-hidden="true">${esc((profile.nickname || profile.email || "FP").slice(0, 1).toUpperCase())}</span><div><strong>${esc(profile.nickname || t.account)}</strong><small>${esc(profile.email || "")}</small>${profile.uid ?
      `<small class="account-uid"><span>${esc(t.uidLabel)}</span> <code>${esc(profile.uid)}</code> <button type="button" class="v02-quiet" data-account-action="copy-uid">${esc(t.copyUid)}</button></small>` : ""}</div></div>` : "";
    const captcha = () => captchaRequired ? `<div class="account-captcha" data-account-captcha></div>` : "";
    const googleButton = () => googleEnabled ? `<div class="account-links">${button("google", t.googleLogin, "primary")}</div>` : "";
    const passwordLinks = () => passwordEnabled ? `<div class="account-links">${button("password-login", t.passwordLogin)}${button("register", t.register)}${button("reset", t.passwordForgot)}</div>` : "";
    const loginLinks = () => passwordEnabled ? `<div class="account-links">${button("register", t.register)}${button("use-code", t.useCode)}${button("reset", t.passwordForgot)}</div>` : "";
    const screens = {
      disabled: () => `<p class="account-empty">${esc(t.unavailable)}</p>`,
      welcome: () => hero(t.welcomeTitle, t.welcomeBody) +
        form("otp", { label: t.email, attributes: `type="email" autocomplete="email" maxlength="254" value="${esc(email)}"` }, t.send) +
        captcha() + googleButton() + passwordLinks() +
        `<p class="account-note">${esc(t.privacyNote)}</p><div class="account-links">${button("policy", t.policy)}</div>`,
      password: () => hero(t.passwordLoginTitle, t.passwordLoginHelp) +
        passwordForm("password-login", [emailInput, passwordInput("password", t.password, "current-password")], t.passwordLogin) +
        captcha() + googleButton() + loginLinks(),
      register: () => hero(t.registerTitle, t.registerHelp) +
        passwordForm("register", [emailInput], t.registerSend) +
        captcha() +
        `<div class="account-inline-actions">${button("password-login", t.passwordLogin)}${button("use-code", t.useCode)}</div>`,
      "register-verify": () => hero(t.registerVerifyTitle, `${t.sentTo} ${email}`) + form("verify", code, t.verify) +
        captcha() +
        `<div class="account-inline-actions">${resend()}${button("change-email", t.changeEmail)}</div>`,
      "register-complete": () => hero(t.registerCompleteTitle, registrationStep === "password_set" ? t.registerNicknameHelp : !passwordEnabled ? t.registerPasswordlessHelp : t.registerCompleteHelp) +
        (registrationStep === "password_set" || !passwordEnabled ?
          passwordForm("register-nickname", [nicknameInput], t.saveName) :
          passwordForm("register-complete", [nicknameInput, passwordCode, newPassword, confirmPassword], t.registerComplete)) +
        `<p class="account-note">${esc(t.passwordHint)}</p>` +
        `${registrationStep !== "password_set" && passwordEnabled ?
          `<div class="account-inline-actions">${button("password-code", t.send)}</div>${captcha()}` : ""}`,
      reset: () => hero(t.passwordResetTitle, t.passwordResetHelp) +
        passwordForm("reset", [emailInput], t.passwordResetSend) +
        captcha() +
        `<div class="account-inline-actions">${button("use-code", t.useCode)}${button("password-login", t.passwordLogin)}</div>`,
      "reset-verify": () => hero(t.passwordResetTitle, `${t.sentTo} ${email}`) + form("reset-verify", code, t.verify) +
        captcha() +
        `<div class="account-inline-actions">${resend()}${button("change-email", t.changeEmail)}</div>`,
      "password-set": () => section(t.passwordSetTitle, passwordForm("password-set",
        [passwordMode === "reset" ? null : profile?.hasPassword ? { ...currentPassword, optional: false } : passwordCode,
          newPassword, confirmPassword].filter(Boolean), t.passwordSave) +
        `<p class="account-note">${esc(t.passwordHint)}</p>` +
        `${passwordMode !== "reset" && !profile?.hasPassword ? `<div class="account-inline-actions">${button("password-code", t.send)}</div>${captcha()}` : ""}`, "account-security") +
        `<div class="account-inline-actions">${button("back", t.back)}</div>`,
      verify: () => hero(t.verifyTitle, `${t.sentTo} ${email}`) + form("verify", code, t.verify) +
        captcha() +
        `<div class="account-inline-actions">${resend()}${button("change-email", t.changeEmail)}</div>`,
      nickname: () => section(t.accountInfo, form("nickname", name, t.saveName), "account-profile"),
      merge: () => section(t.accountInfo, `<p>${esc(t.mergeHelp)}</p><div class="account-actions">${button("use-cloud", t.useCloud)}${button("use-local", t.useLocal)}${button("merge", t.merge)}</div>`, "account-merge"),
      "merge-conflict": () => section(t.mergeConflictTitle, `<p>${esc(t.mergeConflictHelp)}</p><div class="account-actions">${button("use-cloud", t.useCloud)}${button("use-local", t.useLocal)}</div>`, "account-merge"),
      active: () => identity +
        section(t.accountInfo, form("nickname", name, t.saveName) +
          `<p class="account-sync-status" data-account-sync role="status">${esc(pending ? t.pending : t.synced)}</p>`, "account-profile") +
        section(t.dataBackup, `<div class="account-actions">${button("sync", t.sync)}${button("export", t.export)}${canMerge ? button("merge", t.merge) : ""}</div>`, "account-data") +
        section(t.security, `<div class="account-actions">${passwordEnabled ? button("password-set", profile?.hasPassword ? t.passwordChange : t.passwordSet) : ""}${button("logout", t.logout)}</div>`, "account-security") +
        section(t.dangerZone, `<div class="account-actions">${button("delete-code", t.deleteStart)}</div>`, "account-danger") +
        `<div class="account-links">${button("back-home", t.backHome)}</div>`,
      delete: () => hero(t.deleteStart, t.deleteHelp) + form("delete", code, t.deleteConfirm) +
        `<div class="account-inline-actions">${resend()}${button("export", t.export)}${button("back", t.back)}</div>`
    };
    let markup;
    try {
      markup = `<header class="about-header"><h2 id="account-title">${esc(profile ? t.account : t.signIn)}</h2>
      <button class="icon-button" type="button" data-account-action="close" aria-label="${esc(t.close)}">×</button></header>
      <div class="about-body account-body">${screens[screen]()}<p data-account-feedback role="status">${esc(feedback)}</p></div>`;
    } catch (error) {
      // Never leave a modal open with no controls when a screen fails to render.
      console.error("account_render_error", error?.name || "Error");
      feedback = "账户暂时无法显示，请关闭后重试。";
      let title = "Food Passport", closeLabel = "关闭", message = feedback;
      try {
        title = t.signIn || title;
        closeLabel = t.close || closeLabel;
        message = t.genericError || message;
        feedback = message;
      } catch { /* keep literal fallback labels */ }
      markup = `<header class="about-header"><h2 id="account-title">${esc(title)}</h2>
      <button class="icon-button" type="button" data-account-action="close" aria-label="${esc(closeLabel)}">×</button></header>
      <div class="about-body account-body"><p class="account-empty">${esc(message)}</p>
      <div class="account-inline-actions"><button class="v02-secondary" type="button" data-account-action="close">${esc(closeLabel)}</button></div></div>`;
    }
    dialog.innerHTML = markup;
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
    retryTimer = setTimeout(() => void runSync().catch(() => {}), wait);
  }

  async function runSync() {
    if (job) return job;
    const target = store;
    if (!target) return;
    const perform = async () => {
      const local = await target.getState();
      const result = await syncAccount(read, write, local, local.accountBaseline || blank());
      if (store !== target) return;
      let dirty = false;
      const saved = await target.saveAccountState((current) => {
        const next = reconcileAccount(accountSnapshot(local), accountSnapshot(current), result.baseline);
        dirty = !sameAccountSnapshot(next, result.baseline);
        return { ...attachLocalPhotos(next, current, result.state), accountBaseline: result.baseline,
          accountGuestMerged: Boolean(current.accountGuestMerged) };
      });
      if (store !== target) return;
      useAccount(target, saved);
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
    const { remote } = await loadMergeSides();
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
    const snapshot = accountSnapshot(guest);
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
      const { guest } = await loadMergeSides();
      try {
        await joinAccount(true);
      } catch (error) {
        if (error?.message !== "guest_merge_conflict") throw error;
        screen = "merge-conflict";
        feedback = accountCopy(displayedLocale).mergeConflictHelp;
      }
    })().finally(() => { mergeInFlight = null; });
    return mergeInFlight;
  }

  async function joinAccount(includeGuest) {
    if (job) await job.catch(() => {});
    const candidate = accountStoreFor(store, guestStore, profile);
    let cached = await candidate.getState();
    if (includeGuest && !cached.accountGuestMerged) {
      const guest = await guestStore.getState();
      const result = await syncAccount(read, write, cached, cached.accountBaseline || blank(), { guest });
      cached = await candidate.saveAccountState((current) => {
        const next = reconcileAccount(accountSnapshot(cached), accountSnapshot(current), result.baseline);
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
    await action("locale", { locale: locale() });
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
    const local = await createUserStore({ namespace: `food-passport-account-${profile.id}` }).getState();
    const guest = await guestStore.getState();
    if (local.accountBaseline || local.accountGuestMerged || !hasGuestData(guest)) await joinAccount(false);
    else screen = "merge";
  }

  async function leaveAccount(remove) {
    clearTimeout(retryTimer);
    const previous = store;
    store = null;
    profile = null;
    email = "";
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

  async function passwordLogin(password) {
    if (captchaRequired && !captchaToken) {
      feedback = accountCopy(displayedLocale).captchaError;
      return;
    }
    await action("password-login", { email, password, captchaToken: captchaRequired ? captchaToken : undefined });
    captchaToken = "";
    await enterSession(await session());
  }

  async function resetVerify(code) {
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
    if ([...values.password].length < 12) {
      feedback = accountCopy(displayedLocale).passwordTooShort;
      return;
    }
    if (passwordMode === "change" && profile?.hasPassword && !values.currentPassword) {
      feedback = accountCopy(displayedLocale).passwordCurrentRequired;
      return;
    }
    if (passwordMode !== "reset" && !profile?.hasPassword && !values.code) {
      feedback = accountCopy(displayedLocale).reauthRequired;
      return;
    }
    await action("password-set", { password: values.password,
      ...(values.currentPassword ? { currentPassword: values.currentPassword } : {}),
      ...(values.code ? { code: values.code } : {}),
      ...(passwordMode === "reset" ? { reset: true } : {}) });
    if (profile) profile.hasPassword = true;
    if (passwordMode === "reset") {
      await leaveAccount(false);
      feedback = accountCopy(displayedLocale).passwordResetDone;
      screen = "password";
      passwordMode = "change";
      return;
    }
    feedback = accountCopy(displayedLocale).passwordChanged;
    screen = afterPasswordScreen;
  }

  async function completeRegistration(values) {
    const nickname = String(values.nickname || "").trim();
    if (!nickname) {
      feedback = accountCopy(displayedLocale).nicknameError;
      return;
    }
    if (registrationStep === "pending" && passwordEnabled) {
      if (values.password !== values.confirmPassword) {
        feedback = accountCopy(displayedLocale).passwordMismatch;
        return;
      }
      if ([...values.password].length < 12) {
        feedback = accountCopy(displayedLocale).passwordTooShort;
        return;
      }
      if (!values.code) {
        feedback = accountCopy(displayedLocale).reauthRequired;
        return;
      }
      await action("password-set", { password: values.password, code: values.code });
      if (profile) profile.hasPassword = true;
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
  dialog.addEventListener("click", (event) => {
    const key = event.target.closest("[data-account-action]")?.dataset.accountAction;
    if (!key) return;
    if (key === "close") { dialog.close(); return; }
    if (key === "policy") { dialog.close(); document.querySelector("#global-about-open")?.click(); return; }
    if (key === "toggle-password") {
      event.preventDefault();
      const form = event.target.closest("form");
      const inputs = [...form.querySelectorAll('input[type="password"], input[data-revealed="true"]')];
      const reveal = inputs[0]?.type === "password";
      for (const input of inputs) {
        input.type = reveal ? "text" : "password";
        input.dataset.revealed = reveal ? "true" : "false";
      }
      event.target.textContent = accountCopy(displayedLocale)[reveal ? "hidePassword" : "showPassword"];
      return;
    }
    void exclusive(async () => {
      if (key === "resend") {
        if (Date.now() >= cooldown) await (screen === "reset-verify" ? requestReset() :
          requestOtp(screen === "delete", screen === "register-verify" ? "register" : "login"));
      }
      if (key === "merge") await mergeBoth();
      if (key === "use-cloud" || key === "separate") await useCloudData();
      if (key === "use-local") await useLocalData();
      if (key === "sync") await runSync();
      if (key === "logout") { await action("logout", {}); await leaveAccount(false); }
      if (key === "delete-code") await requestOtp(true);
      if (key === "password-login") { screen = "password"; render(); }
      if (key === "google") {
        const result = await action("oauth-start", { locale: displayedLocale });
        window.location.assign(result.url);
        return;
      }
      if (key === "register") { screen = "register"; render(); }
      if (key === "reset") { screen = "reset"; render(); }
      if (key === "use-code") { screen = "welcome"; render(); }
      if (key === "password-set") { passwordMode = "change"; afterPasswordScreen = "active"; screen = "password-set"; render(); }
      if (key === "password-code") await requestPasswordCode();
      if (key === "copy-uid") await copyUid();
      if (key === "back-home") { dialog.close(); return; }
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
        if (!status.available) { screen = "disabled"; return; }
        const current = await session();
        if (current.authenticated) await enterSession(current);
        else if (passwordEnabled) screen = "password";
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
  return {
    resume, localChanged: scheduleSync, nickname: () => profile?.nickname || null,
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
    open() { dialog.showModal(); render(); void resume(); },
    openSettings() {
      if (!dialog.open) dialog.showModal();
      screen = profile ? "active" : "welcome";
      render();
      void resume();
    }
  };
}
