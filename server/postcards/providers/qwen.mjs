// Qwen-Image 2.1 Turbo adapter (Alibaba Cloud Model Studio OpenAI-compatible API).
// Omits manual photo roles: all reference photos are sent in order for the
// model to interpret and recompose. No cross-provider fallback is performed.

import { buildPostcardImagePrompt } from "../../../app/postcards/contract.mjs";
import {
  PostcardProviderError, resolveReferenceImages, fetchGeneratedImageAsDataUrl,
  sniffImageMime, providerErrorFromMessage
} from "../core.mjs";
import { resolvePostcardConfig } from "../config.mjs";

function endpointUrl(baseUrl) {
  const trimmed = String(baseUrl || "").replace(/\/+$/, "");
  return trimmed.endsWith("/images/generations") ? trimmed : `${trimmed}/images/generations`;
}

async function qwenRequestOnce({ fetchImpl, apiKey, baseUrl, prompt, images, model, size, timeoutMs }) {
  if (!apiKey || !baseUrl) throw new PostcardProviderError("provider_unavailable", 503, "", { category: "config" });
  const body = {
    model,
    prompt,
    response_format: "b64_json",
    size,
    n: 1,
    prompt_extend: false,
    watermark: false
  };
  if (images.length) body.image = images.map((image) => `data:${image.mimeType};base64,${image.base64}`);
  const signal = typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(timeoutMs) : undefined;
  let response;
  try {
    response = await fetchImpl(endpointUrl(baseUrl), {
      method: "POST", redirect: "manual",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body), signal
    });
  } catch (error) {
    throw new PostcardProviderError("provider_transport_error", 503, "", { retryable: true, category: error?.name === "TimeoutError" ? "timeout" : "transport" });
  }
  if (!response) throw new PostcardProviderError("provider_transport_error", 503, "", { retryable: true, category: "transport" });
  if (response.status === 401 || response.status === 403) {
    throw new PostcardProviderError("provider_auth_error", 502, "", { retryable: false, category: "auth" });
  }
  if (response.status === 402) {
    throw new PostcardProviderError("provider_billing_error", 402, "", { retryable: false, category: "quota_or_billing" });
  }
  if (response.status === 429) throw new PostcardProviderError("provider_rate_limited", 429, "", { retryable: true, category: "rate_limit" });
  if (response.status >= 500) throw new PostcardProviderError("provider_unavailable", 503, "", { retryable: true, category: "upstream_5xx" });
  let data = null;
  try { data = await response.json(); } catch { /* handled below */ }
  if (response.status === 400 || response.status === 422) {
    const message = data?.error?.message || data?.message || data?.code || "";
    throw providerErrorFromMessage("provider_invalid_request", message, "invalid_request");
  }
  if (!response.ok) throw new PostcardProviderError("provider_error", 502, "", { retryable: false, category: `http_${response.status}` });
  if (!data) throw new PostcardProviderError("provider_invalid_json", 502, "", { category: "invalid_json" });
  if (data.error) {
    throw providerErrorFromMessage("provider_error", data.error?.message || data.message || "", "upstream_error");
  }
  const item = Array.isArray(data.data) ? data.data[0] : null;
  if (!item) throw new PostcardProviderError("provider_no_image", 422, "NO_IMAGE_RETURNED", { category: "no_image" });
  if (typeof item.b64_json === "string" && item.b64_json.trim()) {
    const base64 = item.b64_json.replace(/\s+/g, "");
    const mimeType = sniffImageMime(base64) || "image/png";
    return { mimeType, base64, dataUrl: `data:${mimeType};base64,${base64}`, model, provider: "qwen", usage: data.usage || null };
  }
  if (typeof item.url === "string" && item.url.trim()) {
    const fetched = await fetchGeneratedImageAsDataUrl(item.url.trim(), { fetchImpl, timeoutMs });
    return { ...fetched, model, provider: "qwen", usage: data.usage || null };
  }
  throw new PostcardProviderError("provider_no_image", 422, "NO_IMAGE_RETURNED", { category: "no_image" });
}

export async function generateQwenPostcardImage({
  env = {}, fetchImpl = fetch, input, textRatio, config = null, timeoutMs
} = {}) {
  if (env?.POSTCARDS_IMAGE_ENABLED !== "true") {
    throw new PostcardProviderError("provider_unavailable", 503, "", { category: "disabled" });
  }
  const runtime = config || resolvePostcardConfig(env, { provider: "qwen" });
  if (!runtime.ready || !runtime.apiKey || !runtime.baseUrl) {
    throw new PostcardProviderError("provider_unavailable", 503, "", { category: "config" });
  }
  const images = await resolveReferenceImages(input.images, { fetchImpl });
  const prompt = buildPostcardImagePrompt({ styleId: input.style_id, mode: input.mode, textRatio });
  const promptText = `${prompt.systemPrompt}\n\n${prompt.stylePrompt}`;
  const size = runtime.size || runtime.modelInfo?.sizeByResolution?.[runtime.resolution] || "896x1120";
  const activeTimeout = timeoutMs ?? runtime.timeoutMs ?? 120000;
  const result = await qwenRequestOnce({
    fetchImpl, apiKey: runtime.apiKey, baseUrl: runtime.baseUrl, prompt: promptText,
    images, model: runtime.model, size, timeoutMs: activeTimeout
  });
  return { ...result, model: runtime.model, resolution: runtime.resolution, provider: "qwen" };
}

export const QWEN_PROVIDER_ADAPTER = Object.freeze({
  id: "qwen",
  generate: generateQwenPostcardImage
});
