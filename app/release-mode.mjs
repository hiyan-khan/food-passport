export const acceptanceNamespace = null;
export const offlineEnabled = false;

export function preferenceKey(key) {
  return acceptanceNamespace ? `${acceptanceNamespace}:${key}` : key;
}
