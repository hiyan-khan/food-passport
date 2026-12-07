export const acceptanceNamespace = null;
export const offlineEnabled = false;
export const cloudCatalogKey = null;

export function preferenceKey(key) {
  return acceptanceNamespace ? `${acceptanceNamespace}:${key}` : key;
}
