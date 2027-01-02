export const acceptanceNamespace = null;
export const offlineEnabled = false;
export const accountPilot = false;
export const feedbackEmail = "";
export const demoMode = false;
export const demoModuleUrl = null;
export const demoNamespace = null;

export function preferenceKey(key) {
  if (acceptanceNamespace) return `${acceptanceNamespace}:${key}`;
  if (demoNamespace) return `${demoNamespace}:${key}`;
  return key;
}
