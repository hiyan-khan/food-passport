// Wan 2.7 Image adapter (Alibaba Cloud Model Studio DashScope synchronous API).
// Uses all reference photos in order and one unified prompt; never retries a
// different provider. Output URLs are downloaded immediately as data URLs.

import { buildPostcardImagePrompt } from "../../../app/postcards/contract.mjs";
import {
  PostcardProviderError, resolveReferenceImages, fetchGeneratedImageAsDataUrl,
  providerErrorFromMessage
} from "../core.mjs";
import { resolvePostcardConfig } from "../config.mjs";

const WAN_ENDPOINT_PATH = "/api/v1/services/aigc/multimodal-generation/generation";

function endpointUrl(baseUrl) {
  const trimmed = String(baseUrl || "").replace(/\/+$/, "");
  return trimmed.endsWith(WAN_ENDPOINT_PATH) ? trimmed : `${trimmed}${WAN_ENDPOINT_PATH}`;
}

async function wanRequestOnce({ fetchImpl, apiKey, baseUrl, prompt, images, model, size, timeoutMs }) {
  if (!apiKey || !baseUrl) throw new PostcardProviderError("provider_unavailable", 503, "", { category: "config" });
  const content = [
    ...images.map((image) => ({ image: `data:${image.mimeType};base64,${image.base64}` })),
    { text: prompt }
  ];
  const body = {
    model,
    input: { messages: [{ role: "user", content }] },
    parameters: { size, n: 1, watermark: false }
  };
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
    const message = data?.message || data?.error?.message || data?.code || "";
    throw providerErrorFromMessage("provider_invalid_request", message, "invalid_request");
  }
  if (!response.ok) throw new PostcardProviderError("provider_error", 502, "", { retryable: false, category: `http_${response.status}` });
  if (!data) throw new PostcardProviderError("provider_invalid_json", 502, "", { category: "invalid_json" });
  if (!data.output) {
    const message = data.message || data.error?.message || "";
    if (data.code) throw providerErrorFromMessage("provider_error", `${data.code} ${message}`, "upstream_error");
    throw new PostcardProviderError("provider_no_image", 422, "NO_IMAGE_RETURNED", { category: "no_image" });
  }
  const choices = data.output?.choices || [];
  let imageUrl = "";
  for (const choice of choices) {
    const contentParts = choice?.message?.content || [];
    const found = contentParts.find((part) => typeof part?.image === "string" && part.image.trim());
    if (found) { imageUrl = found.image.trim(); break; }
  }
  if (!imageUrl) throw new PostcardProviderError("provider_no_image", 422, "NO_IMAGE_RETURNED", { category: "no_image" });
  const fetched = await fetchGeneratedImageAsDataUrl(imageUrl, { fetchImpl, timeoutMs });
  return { ...fetched, model, provider: "wan", usage: data.usage || null };
}

export async function generateWanPostcardImage({
  env = {}, fetchImpl = fetch, input, textRatio, config = null, timeoutMs
} = {}) {
  if (env?.POSTCARDS_IMAGE_ENABLED !== "true") {
    throw new PostcardProviderError("provider_unavailable", 503, "", { category: "disabled" });
  }
  const runtime = config || resolvePostcardConfig(env, { provider: "wan" });
  if (!runtime.ready || !runtime.apiKey || !runtime.baseUrl) {
    throw new PostcardProviderError("provider_unavailable", 503, "", { category: "config" });
  }
  const images = await resolveReferenceImages(input.images, { fetchImpl });
  const prompt = buildPostcardImagePrompt({ styleId: input.style_id, mode: input.mode, textRatio });
  const promptText = `${prompt.systemPrompt}\n\n${prompt.stylePrompt}`;
  const size = runtime.size || runtime.modelInfo?.sizeByResolution?.[runtime.resolution] || "896*1120";
  const activeTimeout = timeoutMs ?? runtime.timeoutMs ?? 120000;
  const result = await wanRequestOnce({
    fetchImpl, apiKey: runtime.apiKey, baseUrl: runtime.baseUrl, prompt: promptText,
    images, model: runtime.model, size, timeoutMs: activeTimeout
  });
  return { ...result, model: runtime.model, resolution: runtime.resolution, provider: "wan" };
}

export const WAN_PROVIDER_ADAPTER = Object.freeze({
  id: "wan",
  generate: generateWanPostcardImage
});
