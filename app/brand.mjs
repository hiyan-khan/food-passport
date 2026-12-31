const darkLockup = new URL(
  "../assets/brand/v1.0/01_Standard_Logo/culipassia_horizontal_for_dark_bg_transparent.svg",
  import.meta.url
);
const icon = new URL(
  "../assets/brand/v1.0/01_Standard_Logo/culipassia_icon_transparent.svg",
  import.meta.url
);

export const brandLockup = `<img class="brand-lockup" src="${darkLockup.href}" width="160" height="52" alt="Culipassia" decoding="async">`;
export function brandIcon(className, size = 64) {
  return `<img class="${className}" src="${icon.href}" width="${size}" height="${size}" alt="" aria-hidden="true" decoding="async">`;
}
