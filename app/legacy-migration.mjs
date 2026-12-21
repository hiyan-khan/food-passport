import { createUserStore, createBackupEnvelope, importLegacyFavorites } from "./passport/store.mjs";

const button = document.querySelector("#download");
const result = document.querySelector("#result");
const legacyHosts = new Set(["foodpassport.net", "www.foodpassport.net"]);

async function loadFavoriteIndex() {
  const response = await fetch("/data/manifest.json", { cache: "no-store" });
  if (!response.ok) throw new Error("manifest_unavailable");
  const manifest = await response.json();
  const index = {};
  for (const city of manifest.cities.filter(city => city.status === "open")) {
    const catalog = await fetch(new URL(city.catalogUrl, new URL("/data/", location.origin)));
    if (!catalog.ok) throw new Error("catalog_unavailable");
    Object.assign(index, (await catalog.json()).legacyFavorites);
  }
  return index;
}

if (!legacyHosts.has(location.hostname)) {
  result.textContent = "请在原旧域浏览器中导出。 / Open this page on your original old domain.";
} else {
  navigator.serviceWorker?.getRegistration().then(registration => registration?.update()).catch(() => {});
  button.disabled = false;
  button.onclick = async () => {
    button.disabled = true;
    try {
      const store = createUserStore();
      let state = await store.getState({ strict: true });
      const legacyKeys = JSON.parse(localStorage.getItem("tokyo-food-fav") || "[]");
      if (Array.isArray(legacyKeys) && legacyKeys.length && !state.settings?.legacyFavoritesImported) {
        state = importLegacyFavorites(state, legacyKeys, await loadFavoriteIndex());
      }
      const backup = createBackupEnvelope(state);
      if (Array.isArray(legacyKeys) && legacyKeys.length) backup.legacyFavoriteKeys = legacyKeys;
      const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "culipassia-guest-migration.json";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      result.textContent = "备份已生成，原数据仍保留。 / Backup ready; original data retained. / 元のデータは保持されています。";
    } catch {
      result.textContent = "导出失败，请保留原浏览器数据并联系支持。 / Export failed; keep your browser data and contact support. / データを消さずサポートにお問い合わせください。";
    } finally {
      button.disabled = false;
    }
  };
}
