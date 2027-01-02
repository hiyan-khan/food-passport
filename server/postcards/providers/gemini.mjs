// Google Gemini image provider adapter (Phase 2 default: Nano Banana 2.1).
// Selected provider only: any same-provider fallback model must be explicitly
// configured with GEMINI_IMAGE_FALLBACK_MODEL; it never falls back to Qwen/Wan.

import {
  POSTCARD_PROVIDER_DEFAULT_MODEL, buildPostcardImagePrompt
} from "../../../app/postcards/contract.mjs";
import {
  PostcardProviderError, resolveReferenceImages, pickLargestInlineImage,
  sanitizeRetryPrompt, providerErrorFromMessage
} from "../core.mjs";
import { resolvePostcardConfig } from "../config.mjs";

const DEFAULT_TIMEOUT_MS = 30000;

async function geminiRequestOnce({ fetchImpl, apiKey, prompt, images, model, resolution = "1K", timeoutMs = DEFAULT_TIMEOUT_MS }) {
  if (!apiKey) throw new PostcardProviderError("provider_unavailable", 503, "", { category: "config" });
  const refParts = images.map((image) => ({ inlineData: { mimeType: image.mimeType, data: image.base64 } }));
  const layoutLock = prompt.mode === "IMAGE_AND_TEXT"
    ? `LAYOUT LOCK: the top-left 78% width × ${Math.max(36, Math.min(50, Number(prompt.textRatio || 24) + 4))}% height rectangle must be completely blank cream paper — draw nothing inside it.`
    : "";
  const brandLock = "BRAND CORNER LOCK: the lower-right corner (right-most 38% width × bottom 20% height) must be completely blank cream paper — draw nothing inside it.";
  const userText = [
    prompt.combinedLayoutClause || "",
    layoutLock,
    brandLock,
    prompt.stylePrompt || "",
    `Input images: ${images.length}. Use each uploaded person/dish once; never add unuploaded people, dishes, scenery, text, logos or frames.`,
    "Return only the 4:5 illustration image."
  ].filter(Boolean).join("\n\n");
  const parts = [{ text: userText }, ...refParts];
  const body = {
    systemInstruction: { parts: [{ text: prompt.systemPrompt }] },
    contents: [{ role: "user", parts }],
    generationConfig: {
      responseModalities: ["IMAGE"],
      imageConfig: { aspectRatio: "4:5", imageSize: resolution }
    }
  };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const signal = typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(timeoutMs) : undefined;
  let response;
  try {
    response = await fetchImpl(url, {
      method: "POST", redirect: "manual", headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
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
    throw new PostcardProviderError("provider_billing_error", 402, "", { retryable: false, category: "prepay_depleted" });
  }
  if (response.status === 429) throw new PostcardProviderError("provider_rate_limited", 429, "", { retryable: true, category: "rate_limit" });
  if (response.status >= 500) throw new PostcardProviderError("provider_unavailable", 503, "", { retryable: true, category: "upstream_5xx" });
  if (response.status === 400 || response.status === 422) {
    let data = null;
    try { data = await response.json(); } catch { /* optional error body */ }
    const message = data?.error?.message || data?.message || "";
    throw providerErrorFromMessage("provider_invalid_request", message, "invalid_request");
  }
  if (!response.ok) throw new PostcardProviderError("provider_error", 502, "", { retryable: false, category: `http_${response.status}` });
  let data;
  try { data = await response.json(); } catch { throw new PostcardProviderError("provider_invalid_json", 502, "", { category: "invalid_json" }); }
  const best = pickLargestInlineImage(data);
  if (!best) {
    const finish = data?.candidates?.[0]?.finishReason || data?.promptFeedback?.blockReason || "NO_IMAGE_RETURNED";
    throw new PostcardProviderError(finish === "SAFETY" || finish === "PROHIBITED_CONTENT" ? "provider_safety_blocked" : "provider_no_image", 422, String(finish), { category: "no_image" });
  }
  if (!/^image\/(?:png|jpeg|webp)$/i.test(best.mimeType)) throw new PostcardProviderError("provider_invalid_image_type", 502, "", { category: "invalid_image" });
  const base64 = String(best.data).replace(/\s+/g, "");
  const mimeType = best.mimeType.toLowerCase();
  return {
    mimeType, base64, dataUrl: `data:${mimeType};base64,${base64}`, model, provider: "gemini", resolution,
    usage: data.usageMetadata || null
  };
}

export async function generateGeminiPostcardImage({
  env = {}, fetchImpl = fetch, input, textRatio,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  model, fallbackModel, timeoutMs,
  size, resolution, config = null
} = {}) {
  if (env?.POSTCARDS_IMAGE_ENABLED !== "true") {
    throw new PostcardProviderError("provider_unavailable", 503, "", { category: "disabled" });
  }
  const runtime = config || resolvePostcardConfig(env, { provider: "gemini" });
  if (!runtime.ready || !runtime.apiKey) throw new PostcardProviderError("provider_unavailable", 503, "", { category: "config" });
  const activeModel = model || runtime.model || POSTCARD_PROVIDER_DEFAULT_MODEL;
  const activeResolution = String(size || resolution || runtime.resolution || "1K").toUpperCase();
  const activeTimeout = timeoutMs ?? runtime.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fallback = fallbackModel !== undefined ? fallbackModel : runtime.fallbackModel;
  const images = await resolveReferenceImages(input.images, { fetchImpl });
  const prompt = buildPostcardImagePrompt({ styleId: input.style_id, mode: input.mode, textRatio });
  const layoutClause = prompt.systemPrompt.split("3. Layout Adaptation Mode (injected by backend)").at(-1)?.trim() || "";
  const requestPrompt = { ...prompt, combinedLayoutClause: layoutClause };
  const noAutoRetry = env?.POSTCARDS_NO_AUTO_RETRY === "true";
  const maxAttempts = noAutoRetry ? 1 : 3;
  const tryWithRetry = async (targetModel, promptToUse) => {
    let lastError;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        return await geminiRequestOnce({
          fetchImpl, apiKey: runtime.apiKey, prompt: promptToUse, images, model: targetModel,
          resolution: activeResolution, timeoutMs: activeTimeout
        });
      } catch (error) {
        lastError = error;
        const retryable = error instanceof PostcardProviderError && error.retryable;
        const noImage = error instanceof PostcardProviderError && ["no_image", "safety"].includes(error.category);
        if (noImage && attempt === 0 && !noAutoRetry) {
          promptToUse = {
            ...promptToUse,
            stylePrompt: sanitizeRetryPrompt(promptToUse.stylePrompt),
            systemPrompt: `${promptToUse.systemPrompt}\nSTRICT RETRY: Return exactly one image with zero text, zero letters, zero numbers, zero logos, zero stamps and zero frames.`
          };
          continue;
        }
        if (!retryable || noAutoRetry || attempt >= maxAttempts - 1) break;
        await sleep(attempt === 0 ? 1000 : 3000);
      }
    }
    throw lastError;
  };
  try {
    return await tryWithRetry(activeModel, requestPrompt);
  } catch (firstError) {
    if (fallback && typeof fallback === "string" && fallback.trim() && fallback.trim() !== activeModel &&
        firstError instanceof PostcardProviderError && ["no_image", "safety"].includes(firstError.category)) {
      try {
        return await tryWithRetry(fallback.trim(), requestPrompt);
      } catch { /* report the primary failure below */ }
    }
    throw firstError;
  }
}

export const GEMINI_PROVIDER_ADAPTER = Object.freeze({
  id: "gemini",
  generate: generateGeminiPostcardImage
});
