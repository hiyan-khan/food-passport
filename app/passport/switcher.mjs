import { continents, themes } from "./themes.mjs";

const holdMs = 460;
const triggerSelector = "[data-passport-switch]";

export function bindPassportSwitcher({ books, activeId, icon, name, text, onSelect }) {
  const dialog = document.createElement("dialog");
  dialog.className = "passport-fan";
  dialog.setAttribute("aria-labelledby", "passport-fan-title");
  const title = document.createElement("p");
  title.id = "passport-fan-title";
  dialog.append(title);
  document.body.append(dialog);

  let gesture, swallowed, opener;
  function close(fromHistory = false) {
    if (!dialog.open) return;
    dialog.close();
    opener?.focus({ preventScroll: true });
    if (!fromHistory && history.state?.foodPassportFan) history.back();
  }

  function show(button) {
    if (dialog.open) return;
    const owned = books().filter((volume) => continents.includes(volume.continentId));
    if (!owned.length) return;
    opener = button;
    const anchor = button.getBoundingClientRect();
    const viewport = window.visualViewport;
    const width = Math.min(window.innerWidth, viewport?.width || Infinity);
    const radius = Math.min(145, (width - 62) / 2);
    const x = Math.max(radius + 26, Math.min(width - radius - 26, anchor.left + anchor.width / 2));
    const y = anchor.top + anchor.height / 2;
    const away = y < window.innerHeight / 2 ? 1 : -1;
    title.textContent = text("switchPassport");
    title.style.left = `${x}px`;
    title.style.top = `${y + away * 35}px`;
    dialog.replaceChildren(title);
    owned.forEach((volume, index) => {
      const slot = document.createElement("button");
      const selected = volume.id === activeId();
      const label = name(volume);
      const angle = (owned.length === 1 ? 90 : 16 + 148 * index / (owned.length - 1)) * Math.PI / 180;
      slot.type = "button";
      slot.className = "passport-fan-slot";
      slot.title = label;
      slot.setAttribute("aria-label", label);
      slot.setAttribute("aria-pressed", String(selected));
      slot.style.setProperty("--slot-size", `${Math.min(42, radius * .298)}px`);
      slot.style.setProperty("--slot-cover", themes[volume.continentId].cover);
      slot.style.setProperty("--slot-foil", themes[volume.continentId].foil);
      slot.style.left = `${x - Math.cos(angle) * radius}px`;
      slot.style.top = `${y + away * Math.sin(angle) * radius}px`;
      slot.innerHTML = icon(volume);
      slot.addEventListener("focus", () => { title.textContent = label; });
      slot.addEventListener("pointerenter", () => { title.textContent = label; });
      slot.addEventListener("click", () => { close(); onSelect(volume.id); });
      dialog.append(slot);
    });
    history.pushState({ ...history.state, foodPassportFan: true }, "", location.href);
    dialog.showModal();
    (dialog.querySelector('[aria-pressed="true"]') || dialog.querySelector("button"))?.focus({ preventScroll: true });
  }

  function clearHold() {
    clearTimeout(gesture?.timer);
    gesture = null;
  }
  document.addEventListener("pointerdown", (event) => {
    const button = event.target.closest(triggerSelector);
    if (event.isPrimary) swallowed = null;
    if (!button || !event.isPrimary || event.button !== 0) return;
    clearHold();
    gesture = { button, id: event.pointerId, x: event.clientX, y: event.clientY, timer: setTimeout(() => {
      if (!button.isConnected || !books().some((volume) => volume.continentId)) return;
      swallowed = button;
      show(button);
    }, holdMs) };
  });
  document.addEventListener("pointermove", (event) => {
    if (gesture?.id === event.pointerId && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 11) {
      swallowed = gesture.button;
      clearHold();
    }
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    document.addEventListener(type, (event) => { if (gesture?.id === event.pointerId) clearHold(); });
  }
  for (const type of ["contextmenu", "selectstart", "dragstart"]) {
    document.addEventListener(type, (event) => {
      const target = event.target instanceof Element ? event.target : event.target?.parentElement;
      if (target?.closest(`${triggerSelector}, .passport-fan`)) event.preventDefault();
    });
  }
  document.addEventListener("click", (event) => {
    const button = event.target.closest(triggerSelector);
    // A touch release can be retargeted to a slot, the backdrop, or the trigger.
    // A fresh pointerdown clears this guard before a deliberate tap.
    if ((event.detail || event.pointerType) && swallowed && (swallowed === button || dialog.contains(event.target))) {
      swallowed = null;
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (button?.dataset.passportSwitch === "reader") show(button);
  }, true);
  document.addEventListener("keydown", (event) => {
    const button = event.target.closest(triggerSelector);
    if (!button || !(event.key === "ArrowUp" || event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))) return;
    event.preventDefault();
    show(button);
  });
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    close();
  });
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
  window.addEventListener("popstate", () => close(true));
  window.addEventListener("resize", () => close());
  return { get isOpen() { return dialog.open; } };
}
