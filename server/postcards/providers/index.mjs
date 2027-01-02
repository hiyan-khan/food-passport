// Unified Phase 2 postcard provider interface.
// Business logic selects exactly one configured provider/model; this dispatcher
// never retries or falls back to another vendor.

import { PostcardProviderError } from "../core.mjs";
import { POSTCARD_PROVIDER_CATALOG, resolvePostcardConfig } from "../config.mjs";
import { GEMINI_PROVIDER_ADAPTER, generateGeminiPostcardImage } from "./gemini.mjs";
import { QWEN_PROVIDER_ADAPTER, generateQwenPostcardImage } from "./qwen.mjs";
import { WAN_PROVIDER_ADAPTER, generateWanPostcardImage } from "./wan.mjs";

export const POSTCARD_PROVIDER_ADAPTERS = Object.freeze({
  gemini: GEMINI_PROVIDER_ADAPTER,
  qwen: QWEN_PROVIDER_ADAPTER,
  wan: WAN_PROVIDER_ADAPTER
});

export function getPostcardProvider(providerId) {
  return POSTCARD_PROVIDER_ADAPTERS[providerId] || null;
}

export async function generatePostcardImage({
  env = {}, config = null, fetchImpl = fetch, input, textRatio, sleep, timeoutMs, ...rest
} = {}) {
  const runtime = config || resolvePostcardConfig(env);
  if (!runtime?.ready) {
    throw new PostcardProviderError("provider_unavailable", 503, "", { category: "config" });
  }
  const adapter = getPostcardProvider(runtime.providerId);
  if (!adapter || !POSTCARD_PROVIDER_CATALOG[runtime.providerId]) {
    throw new PostcardProviderError("provider_unavailable", 503, "", { category: "config" });
  }
  return adapter.generate({
    env, config: runtime, fetchImpl, input, textRatio, sleep,
    timeoutMs: timeoutMs ?? runtime.timeoutMs, ...rest
  });
}

export {
  GEMINI_PROVIDER_ADAPTER, QWEN_PROVIDER_ADAPTER, WAN_PROVIDER_ADAPTER,
  generateGeminiPostcardImage, generateQwenPostcardImage, generateWanPostcardImage
};
