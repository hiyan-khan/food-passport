export const acceptanceNamespace = null;
export const offlineEnabled = false;
export const accountPilot = false;
export const feedbackEmail = "";

export function preferenceKey(key) {
  return acceptanceNamespace ? `${acceptanceNamespace}:${key}` : key;
}
