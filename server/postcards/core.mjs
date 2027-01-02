// Shared postcard provider primitives: errors, reference-image safety helpers,
// response parsing and prompt cleanup. Kept dependency-free so adapters and
// Node tests share one implementation.

export class PostcardError extends Error {
  constructor(code, status = 400, detail = "") {
    super(code);
    this.name = "PostcardError";
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

export class PostcardProviderError extends PostcardError {
  constructor(code, status = 503, detail = "", { retryable = false, category = "" } = {}) {
    super(code, status, detail);
    this.name = "PostcardProviderError";
    this.retryable = retryable;
    this.category = category;
  }
}

const JPEG_PNG_WEBP = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/i;

export function validHttpsReference(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (["localhost", "127.0.0.1", "::1", "0.0.0.0"].includes(host) || host.endsWith(".local") ||
        /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host) ||
        /^172\.(?:1[6-9]|2\d|3[01])\./.test(host)) return false;
    return true;
  } catch { return false; }
}

function base64ToBytes(base64) {
  if (typeof Buffer !== "undefined") return Uint8Array.from(Buffer.from(base64, "base64"));
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function bytesToBase64(bytes) {
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

export function sniffImageMime(base64) {
  const bytes = base64ToBytes(String(base64 || "").replace(/\s+/g, "").slice(0, 24));
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) return "image/png";
  if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return "image/jpeg";
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp";
  return "";
}

export function parseReferenceImage(url, { maxBytes = 8 * 1024 * 1024 } = {}) {
  const value = String(url || "").trim();
  const data = value.match(JPEG_PNG_WEBP);
  if (data) {
    const base64 = data[2].replace(/\s+/g, "");
    const byteLength = Math.floor(base64.length * 3 / 4);
    if (!base64 || byteLength > maxBytes) throw new PostcardError("invalid_image_url", 400);
    return { mimeType: data[1].toLowerCase(), base64 };
  }
  if (!validHttpsReference(value)) throw new PostcardError("invalid_image_url", 400);
  return { remoteUrl: value };
}

export async function resolveReferenceImages(images, { fetchImpl = fetch, timeoutMs = 15000, maxBytes = 8 * 1024 * 1024 } = {}) {
  const resolved = [];
  for (const image of images || []) {
    const parsed = parseReferenceImage(image.url, { maxBytes });
    if (parsed.base64) { resolved.push({ ...parsed, role: image.role }); continue; }
    const signal = typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(timeoutMs) : undefined;
    let response;
    try {
      response = await fetchImpl(parsed.remoteUrl, { redirect: "manual", signal });
    } catch {
      throw new PostcardError("reference_image_fetch_failed", 400);
    }
    if (!response?.ok || response.type === "opaqueredirect") throw new PostcardError("reference_image_fetch_failed", 400);
    const type = String(response.headers?.get?.("content-type") || "").split(";")[0].toLowerCase();
    if (!["image/png", "image/jpeg", "image/webp"].includes(type)) throw new PostcardError("reference_image_type_unsupported", 400);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > maxBytes) throw new PostcardError("reference_image_too_large", 413);
    resolved.push({ mimeType: type, base64: bytesToBase64(bytes), role: image.role });
  }
  return resolved;
}

export async function fetchGeneratedImageAsDataUrl(url, { fetchImpl = fetch, timeoutMs = 30000, maxBytes = 20 * 1024 * 1024 } = {}) {
  if (!validHttpsReference(url)) {
    throw new PostcardProviderError("provider_invalid_image_url", 502, "", { category: "invalid_image" });
  }
  const signal = typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(timeoutMs) : undefined;
  let response;
  try {
    response = await fetchImpl(url, { redirect: "manual", signal });
  } catch (error) {
    throw new PostcardProviderError("provider_transport_error", 503, "", { retryable: true, category: error?.name === "TimeoutError" ? "timeout" : "transport" });
  }
  if (!response?.ok || response.type === "opaqueredirect") {
    throw new PostcardProviderError("provider_output_download_failed", 502, "", { category: `http_${response?.status || 0}` });
  }
  const type = String(response.headers?.get?.("content-type") || "").split(";")[0].toLowerCase();
  if (!["image/png", "image/jpeg", "image/webp"].includes(type)) {
    throw new PostcardProviderError("provider_invalid_image_type", 502, "", { category: "invalid_image" });
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > maxBytes) throw new PostcardProviderError("provider_output_too_large", 502, "", { category: "image_too_large" });
  const base64 = bytesToBase64(bytes);
  return { mimeType: type, base64, dataUrl: `data:${type};base64,${base64}` };
}

export function pickLargestInlineImage(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const images = parts.filter((part) => part?.inlineData?.data && part.inlineData.mimeType);
  if (!images.length) return null;
  return images.sort((left, right) => right.inlineData.data.length - left.inlineData.data.length)[0].inlineData;
}

export function sanitizeRetryPrompt(prompt) {
  // Keep the zero-text rule explicit while removing polite/redundant phrasing
  // on the single safety/empty-image retry.
  const cleaned = String(prompt || "")
    .replace(/\b(?:please|kindly|beautifully|gorgeously|nicely)\b/gi, " ")
    .replace(/\s+/g, " ").trim();
  return `${cleaned}\nSTRICT RETRY: Return exactly one image with zero text, zero letters, zero numbers, zero logos, zero stamps and zero frames.`;
}

export function providerErrorFromMessage(code, message, category = "") {
  const text = String(message || "");
  if (/safety|policy|prohibited|blocked|content[_\s-]?filter|sensitive/i.test(text)) {
    return new PostcardProviderError("provider_safety_blocked", 422, "", { category: "safety" });
  }
  return new PostcardProviderError(code, 502, "", { category });
}
