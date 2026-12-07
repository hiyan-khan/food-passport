export const acceptanceNamespace = null;

export function preferenceKey(key) {
  return acceptanceNamespace ? `${acceptanceNamespace}:${key}` : key;
}
