// Coordinates are held only by the caller, never written to storage or sent.
// Only the automatic-request marker survives reloads to prevent repeat prompts.
export function createLocationController({ geolocation, permissions, storage, onChange = () => {} }) {
  let pending = null;
  let attempted = false;
  const key = "culipassia-location-auto-requested";
  try { attempted = storage?.getItem(key) === "1"; } catch { /* Storage may be blocked. */ }
  async function perform({ automatic = false } = {}) {
    let permission = "unknown";
    try { permission = (await permissions?.query({ name: "geolocation" }))?.state || "unknown"; } catch { /* Safari may not expose this permission. */ }
    if (permission === "denied") { onChange({ status: "denied" }); return null; }
    if (automatic && attempted && permission !== "granted") return null;
    if (!geolocation) { onChange({ status: "unavailable" }); return null; }
    attempted = true;
    try { storage?.setItem(key, "1"); } catch { /* Memory-only fallback. */ }
    onChange({ status: "requesting" });
    return new Promise(resolve => {
      try {
      geolocation.getCurrentPosition(position => {
        const { latitude: lat, longitude: lon } = position.coords;
        const valid = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
        const location = valid ? { lat, lon } : null;
        onChange({ status: valid ? "ready" : "unavailable", location });
        resolve(location);
      }, error => { onChange({ status: error.code === 1 ? "denied" : error.code === 3 ? "timeout" : "unavailable" }); resolve(null); }, { enableHighAccuracy: false, maximumAge: 60000, timeout: 8000 });
      } catch { onChange({ status: "unavailable" }); resolve(null); }
    });
  }
  function request(options) {
    if (!pending) pending = perform(options).finally(() => { pending = null; });
    return pending;
  }
  return { request };
}
