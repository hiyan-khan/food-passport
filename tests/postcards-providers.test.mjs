import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import test from "node:test";
import { BRAND_OVERLAY_ASSET, POSTCARD_MODES, POSTCARD_PROVIDER_DEFAULT_MODEL } from "../app/postcards/contract.mjs";
import {
  POSTCARD_PHASE2_DEFAULT_FX_USD_JPY, POSTCARD_PHASE2_GEMINI_BUDGET_JPY, POSTCARD_PROVIDER_CATALOG,
  POSTCARD_PROVIDER_IDS, budgetAvailableJpy, canAffordPostcardImage, consumePostcardBudget,
  inspectPostcardProviders, publicPostcardConfig, resolvePostcardConfig
} from "../server/postcards/config.mjs";
import {
  PostcardProviderError, createPostcardHandler, createPostcardStore, generateGeminiPostcardImage,
  generatePostcardImage, generateQwenPostcardImage, generateWanPostcardImage
} from "../server/postcards.mjs";

const brandSvg = await readFile(new URL(`../${BRAND_OVERLAY_ASSET}`, import.meta.url), "utf8");
const ORIGIN = "https://preview.example.test";
const DATA_URL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X0nL6QAAAABJRU5ErkJggg==";
const QWEN_BASE = "https://ws-1.ap-northeast-1.maas.aliyuncs.com/compatible-mode/v1";
const WAN_BASE = "https://ws-1.ap-northeast-1.maas.aliyuncs.com";

function request(method, path, body) {
  return new Request(`${ORIGIN}${path}`, {
    method, headers: { Origin: ORIGIN, ...(method === "GET" ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}
function providerInput(styleId = "illustrated_travel_journal", mode = POSTCARD_MODES.IMAGE_AND_TEXT, text = "Warm dinner 東京") {
  return { style_id: styleId, mode, user_text_raw: text, images: [{ role: "food", url: DATA_URL, order: 1 }] };
}
async function rejection(promise) {
  try { await promise; assert.fail("expected rejection"); }
  catch (error) { return error; }
}

test("Phase 2 provider catalog and runtime config keep secrets private and support admin overrides", () => {
  assert.deepEqual(POSTCARD_PROVIDER_IDS, ["gemini", "qwen", "wan"]);
  assert.equal(POSTCARD_PROVIDER_DEFAULT_MODEL, "gemini-nano-banana-2.1");
  assert.equal(POSTCARD_PROVIDER_CATALOG.gemini.defaultModel, "gemini-nano-banana-2.1");
  assert.equal(POSTCARD_PROVIDER_CATALOG.qwen.defaultModel, "qwen-image-2.1-turbo");
  assert.equal(POSTCARD_PROVIDER_CATALOG.wan.defaultModel, "wan2.7-image");
  assert.equal(POSTCARD_PHASE2_DEFAULT_FX_USD_JPY, 150);
  assert.equal(POSTCARD_PHASE2_GEMINI_BUDGET_JPY, 300);

  const defaults = resolvePostcardConfig({});
  assert.equal(defaults.providerId, "gemini");
  assert.equal(defaults.model, "gemini-nano-banana-2.1");
  assert.equal(defaults.resolution, "1K");
  assert.equal(defaults.estimateUsd, 0.0386);
  assert.equal(defaults.estimateJpy, 5.79);
  assert.equal(defaults.ready, false);
  assert.ok(defaults.errors.includes("missing_api_key"));
  assert.ok(defaults.errors.includes("image_generation_disabled"));
  assert.equal(publicPostcardConfig(defaults).apiKey, undefined);
  assert.equal(publicPostcardConfig(defaults).baseUrl, undefined);

  const gemini = resolvePostcardConfig({
    POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "secret", POSTCARDS_TOTAL_BUDGET_JPY: "300",
    POSTCARDS_FX_USD_JPY: "150", GEMINI_IMAGE_MODEL: "gemini-nano-banana-2.1"
  });
  assert.equal(gemini.ready, true);
  assert.equal(gemini.totalBudgetJpy, 300);
  assert.equal(gemini.estimateJpy, 5.79);
  const gemini2K = resolvePostcardConfig({ POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "secret", POSTCARDS_RESOLUTION: "2K" });
  assert.equal(gemini2K.estimateJpy, 8.31);
  assert.equal(gemini2K.estimateUsd, 0.0554);
  const gemini4K = resolvePostcardConfig({ POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "secret", POSTCARDS_RESOLUTION: "4K" });
  assert.equal(gemini4K.estimateJpy, 17.7);

  const qwen = resolvePostcardConfig({
    POSTCARDS_IMAGE_ENABLED: "true", POSTCARDS_PROVIDER: "qwen", QWEN_API_KEY: "qwen-secret",
    QWEN_BASE_URL: QWEN_BASE, POSTCARDS_RESOLUTION: "2K", POSTCARDS_FX_USD_JPY: "160"
  });
  assert.equal(qwen.ready, true);
  assert.equal(qwen.model, "qwen-image-2.1-turbo");
  assert.equal(qwen.size, "1536x1920");
  assert.equal(qwen.estimateUsd, 0.016);
  assert.equal(qwen.estimateJpy, 2.56);
  assert.equal(qwen.apiKey, "qwen-secret");
  assert.equal(publicPostcardConfig(qwen).baseUrl, undefined);
  const qwenMissingBase = resolvePostcardConfig({ POSTCARDS_IMAGE_ENABLED: "true", POSTCARDS_PROVIDER: "qwen", DASHSCOPE_API_KEY: "k" });
  assert.equal(qwenMissingBase.ready, false);
  assert.ok(qwenMissingBase.errors.includes("missing_base_url"));
  assert.equal(qwenMissingBase.credentialsConfigured, true, "DASHSCOPE_API_KEY compatibility fallback is supported");
  assert.equal(resolvePostcardConfig({ POSTCARDS_IMAGE_ENABLED: "true", POSTCARDS_PROVIDER: "qwen", QWEN_API_KEY: "k", QWEN_BASE_URL: QWEN_BASE, POSTCARDS_RESOLUTION: "4K" }).errors.includes("unsupported_resolution"), true);

  const wan = resolvePostcardConfig({
    POSTCARDS_IMAGE_ENABLED: "true", POSTCARDS_PROVIDER: "wan", DASHSCOPE_API_KEY: "dash-secret",
    WAN_BASE_URL: WAN_BASE, POSTCARDS_RESOLUTION: "1K"
  });
  assert.equal(wan.ready, true);
  assert.equal(wan.model, "wan2.7-image");
  assert.equal(wan.size, "896*1120");
  assert.equal(wan.estimateUsd, 0.03);
  assert.equal(wan.estimateJpy, 4.5);
  assert.equal(resolvePostcardConfig({ POSTCARDS_IMAGE_ENABLED: "true", POSTCARDS_PROVIDER: "wan", WAN_API_KEY: "k", WAN_BASE_URL: WAN_BASE, POSTCARDS_RESOLUTION: "4K" }).ready, false);

  // Future admin override shape: provider, model, resolution, dailyLimit, totalBudgetJpy, fxUsdJpy.
  const overridden = resolvePostcardConfig({
    POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "gem-secret", POSTCARDS_PROVIDER: "gemini",
    QWEN_API_KEY: "qwen-secret", QWEN_BASE_URL: QWEN_BASE
  }, { provider: "qwen", resolution: "2K", dailyLimit: 7, totalBudgetJpy: 42, fxUsdJpy: 160 });
  assert.equal(overridden.ready, true);
  assert.equal(overridden.providerId, "qwen");
  assert.equal(overridden.model, "qwen-image-2.1-turbo");
  assert.equal(overridden.resolution, "2K");
  assert.equal(overridden.dailyLimit, 7);
  assert.equal(overridden.totalBudgetJpy, 42);
  assert.equal(overridden.fxUsdJpy, 160);
  assert.equal(overridden.estimateJpy, 2.56);
  assert.equal(resolvePostcardConfig({}, { provider: "unknown" }).errors.includes("invalid_provider"), true);
  assert.equal(resolvePostcardConfig({}, { totalBudgetJpy: -1 }).errors.includes("invalid_total_budget"), true);
  assert.equal(resolvePostcardConfig({}, { dailyLimit: 0 }).errors.includes("invalid_daily_limit"), true);

  const inspected = inspectPostcardProviders({});
  assert.equal(inspected.length, 3);
  assert.equal(inspected.find((item) => item.provider === "gemini").models[0].resolutions.join(","), "1K,2K,4K");
  assert.equal(inspected.find((item) => item.provider === "qwen").models[0].sizes["1K"], "896x1120");
  assert.equal(inspected.find((item) => item.provider === "wan").models[0].sizes["1K"], "896*1120");
  assert.match(inspected.find((item) => item.provider === "qwen").notes, /Tokyo/);
  assert.match(inspected.find((item) => item.provider === "qwen").notes, /does not apply to the Tokyo workspace/);
  assert.match(inspected.find((item) => item.provider === "wan").notes, /Tokyo/);
});

test("Phase 2 budget guard reserves estimates in JPY and stops when exhausted", () => {
  const store = createPostcardStore();
  const config = resolvePostcardConfig({
    POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "secret", POSTCARDS_TOTAL_BUDGET_JPY: "12", POSTCARDS_FX_USD_JPY: "150"
  });
  assert.equal(canAffordPostcardImage(store, config), true);
  consumePostcardBudget(store, config, { jobId: "pc_1", nowMs: Date.parse("2027-01-02T00:00:00Z") });
  assert.equal(store.budget.spentJpy, 5.79);
  assert.equal(budgetAvailableJpy(store, config), 6.21);
  assert.equal(canAffordPostcardImage(store, config), true);
  consumePostcardBudget(store, config, { jobId: "pc_2", nowMs: Date.parse("2027-01-02T00:01:00Z") });
  assert.equal(store.budget.spentJpy, 11.58);
  assert.equal(canAffordPostcardImage(store, config), false, "third request would exceed the 12 JPY cap");
  assert.equal(store.budget.entries.length, 2);
  assert.equal(store.budget.entries[0].provider, "gemini");
  const zero = resolvePostcardConfig({ POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "secret" });
  assert.equal(canAffordPostcardImage(createPostcardStore(), zero), false, "missing/zero budget fails closed");
});

test("Gemini adapter uses Nano Banana 2.1 defaults, header authentication and explicit-only fallback", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "AAAA" } }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2, totalTokenCount: 12 } });
  };
  const result = await generateGeminiPostcardImage({
    env: { POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "secret-gemini", POSTCARDS_RESOLUTION: "2K" },
    fetchImpl, input: providerInput(), textRatio: 24
  });
  assert.equal(result.provider, "gemini");
  assert.equal(result.model, "gemini-nano-banana-2.1");
  assert.equal(result.resolution, "2K");
  assert.deepEqual(result.usage, { promptTokenCount: 10, candidatesTokenCount: 2, totalTokenCount: 12 }, "Gemini usageMetadata is captured for audit");
  assert.match(calls[0].url, /models\/gemini-nano-banana-2\.1:generateContent$/);
  assert.equal(calls[0].url.includes("secret-gemini"), false);
  assert.equal(calls[0].headers["x-goog-api-key"], "secret-gemini");
  assert.equal(calls[0].body.generationConfig.imageConfig.aspectRatio, "4:5");
  assert.equal(calls[0].body.generationConfig.imageConfig.imageSize, "2K");

  const noFallbackCalls = [];
  const noFallbackFetch = async (url) => {
    noFallbackCalls.push(String(url));
    return Response.json({ candidates: [{ finishReason: "NO_IMAGE_RETURNED", content: { parts: [] } }] });
  };
  const error = await rejection(generateGeminiPostcardImage({
    env: { POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "secret-gemini" },
    fetchImpl: noFallbackFetch, sleep: async () => {}, input: providerInput(undefined, POSTCARD_MODES.IMAGE_ONLY, "")
  }));
  assert.equal(error.code, "provider_no_image");
  assert.equal(noFallbackCalls.length, 2, "default does not silently call Gemini Pro fallback");
  assert.ok(noFallbackCalls.every((url) => url.includes("gemini-nano-banana-2.1")));

  for (const [status, code, category] of [[402, "provider_billing_error", "prepay_depleted"], [403, "provider_auth_error", "auth"]]) {
    const mapped = await rejection(generateGeminiPostcardImage({
      env: { POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "secret-gemini" },
      fetchImpl: async () => new Response("{}", { status }), sleep: async () => {}, input: providerInput()
    }));
    assert.equal(mapped.code, code);
    assert.equal(mapped.category, category);
  }
});

test("POSTCARDS_NO_AUTO_RETRY disables Gemini transport and empty-image retries for controlled test budgets", async () => {
  const calls = [];
  const delays = [];
  const error = await rejection(generateGeminiPostcardImage({
    env: { POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "secret-test-key", POSTCARDS_NO_AUTO_RETRY: "true" },
    fetchImpl: async (url, init) => { calls.push({ url: String(url), body: JSON.parse(init.body) }); return new Response("{}", { status: 503 }); },
    sleep: async (ms) => { delays.push(ms); }, input: providerInput()
  }));
  assert.equal(error.code, "provider_unavailable");
  assert.equal(calls.length, 1, "one failed provider call, no automatic retry");
  assert.deepEqual(delays, []);
  const emptyCalls = [];
  const emptyError = await rejection(generateGeminiPostcardImage({
    env: { POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "secret-test-key", POSTCARDS_NO_AUTO_RETRY: "true" },
    fetchImpl: async (url) => { emptyCalls.push(String(url)); return Response.json({ candidates: [{ finishReason: "NO_IMAGE_RETURNED", content: { parts: [] } }] }); },
    sleep: async () => {}, input: providerInput()
  }));
  assert.equal(emptyError.code, "provider_no_image");
  assert.equal(emptyCalls.length, 1, "one empty-image attempt, no automatic retry");
});

test("Qwen-Image 2.1 Turbo adapter sends all reference photos through the OpenAI-compatible endpoint", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    return Response.json({ data: [{ b64_json: "AAAA" }], usage: { input_image_count: 1 } });
  };
  const env = { POSTCARDS_IMAGE_ENABLED: "true", QWEN_API_KEY: "qwen-secret", QWEN_BASE_URL: QWEN_BASE + "/", POSTCARDS_RESOLUTION: "1K" };
  const result = await generateQwenPostcardImage({ env, fetchImpl, input: providerInput("vintage_engraving"), textRatio: 24 });
  assert.equal(result.provider, "qwen");
  assert.equal(result.model, "qwen-image-2.1-turbo");
  assert.equal(result.resolution, "1K");
  assert.equal(result.dataUrl, "data:image/png;base64,AAAA");
  assert.equal(calls[0].url, `${QWEN_BASE}/images/generations`);
  assert.equal(calls[0].headers.Authorization, "Bearer qwen-secret");
  assert.equal(calls[0].body.model, "qwen-image-2.1-turbo");
  assert.equal(calls[0].body.response_format, "b64_json");
  assert.equal(calls[0].body.n, 1);
  assert.equal(calls[0].body.size, "896x1120");
  assert.equal(calls[0].body.prompt_extend, false);
  assert.equal(calls[0].body.watermark, false);
  assert.deepEqual(calls[0].body.image, [DATA_URL]);
  assert.match(calls[0].body.prompt, /Do NOT render ANY text/);
  assert.match(calls[0].body.prompt, /Culipassia signature Illustrated Travel Journal/);
  assert.match(calls[0].body.prompt, /30–40%/);

  const calls2K = [];
  const result2K = await generateQwenPostcardImage({
    env: { ...env, POSTCARDS_RESOLUTION: "2K" },
    fetchImpl: async (url, init) => { calls2K.push(JSON.parse(init.body)); return Response.json({ data: [{ b64_json: "AAAA" }] }); },
    input: providerInput(), textRatio: 24
  });
  assert.equal(result2K.resolution, "2K");
  assert.equal(calls2K[0].size, "1536x1920");

  const urlCalls = [];
  const urlResult = await generateQwenPostcardImage({
    env, fetchImpl: async (url, init) => {
      urlCalls.push(String(url));
      if (urlCalls.length === 1) return Response.json({ data: [{ url: "https://cdn.example.com/qwen.png" }] });
      return new Response(new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), { headers: { "Content-Type": "image/png" } });
    },
    input: providerInput(), textRatio: 24
  });
  assert.match(urlResult.dataUrl, /^data:image\/png;base64,/);
  assert.equal(urlCalls.length, 2);

  const authError = await rejection(generateQwenPostcardImage({ env, fetchImpl: async () => new Response("{}", { status: 401 }), input: providerInput() }));
  assert.equal(authError.code, "provider_auth_error");
  const rateError = await rejection(generateQwenPostcardImage({ env, fetchImpl: async () => new Response("{}", { status: 429 }), input: providerInput() }));
  assert.equal(rateError.code, "provider_rate_limited");
  assert.equal(rateError.retryable, true);
  const missing = await rejection(generateQwenPostcardImage({
    env: { POSTCARDS_IMAGE_ENABLED: "true", QWEN_API_KEY: "k" }, fetchImpl, input: providerInput()
  }));
  assert.equal(missing.code, "provider_unavailable");
});

test("Wan 2.7 image adapter uses DashScope multimodal endpoint, downloads output URL and rejects private output URLs", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers, body: init.body ? JSON.parse(init.body) : null });
    if (calls.length === 1) {
      return Response.json({
        output: { choices: [{ finish_reason: "stop", message: { role: "assistant", content: [{ image: "https://cdn.example.com/wan.png", type: "image" }] } }] },
        usage: { image_count: 1, size: "896*1120" }
      });
    }
    return new Response(new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), { headers: { "Content-Type": "image/png" } });
  };
  const env = { POSTCARDS_IMAGE_ENABLED: "true", WAN_API_KEY: "wan-secret", WAN_BASE_URL: WAN_BASE + "/", POSTCARDS_RESOLUTION: "1K" };
  const result = await generateWanPostcardImage({ env, fetchImpl, input: providerInput("modern_storybook"), textRatio: 30 });
  assert.equal(result.provider, "wan");
  assert.equal(result.model, "wan2.7-image");
  assert.equal(result.resolution, "1K");
  assert.equal(result.mimeType, "image/png");
  assert.match(result.dataUrl, /^data:image\/png;base64,/);
  assert.equal(calls[0].url, `${WAN_BASE}/api/v1/services/aigc/multimodal-generation/generation`);
  assert.equal(calls[0].headers.Authorization, "Bearer wan-secret");
  assert.equal(calls[0].body.model, "wan2.7-image");
  assert.equal(calls[0].body.parameters.size, "896*1120");
  assert.equal(calls[0].body.parameters.n, 1);
  assert.equal(calls[0].body.parameters.watermark, false);
  assert.equal(calls[0].body.input.messages[0].role, "user");
  assert.equal(calls[0].body.input.messages[0].content[0].image, DATA_URL);
  assert.match(calls[0].body.input.messages[0].content[1].text, /Culipassia signature Illustrated Travel Journal/);
  assert.match(calls[0].body.input.messages[0].content[1].text, /upper 36% of the height MUST stay 100% empty/);
  assert.match(calls[0].body.input.messages[0].content[1].text, /lower-right corner for the programmatic three-tier brand signature/);
  assert.equal(calls[1].url, "https://cdn.example.com/wan.png");

  const calls2K = [];
  let phase2NetworkCalls = 0;
  await generateWanPostcardImage({
    env: { ...env, POSTCARDS_RESOLUTION: "2K" },
    fetchImpl: async (url, init) => {
      if (init.body) calls2K.push(JSON.parse(init.body));
      phase2NetworkCalls += 1;
      if (phase2NetworkCalls === 1) return Response.json({ output: { choices: [{ message: { content: [{ image: "https://cdn.example.com/wan.png" }] } }] } });
      return new Response(new Uint8Array([0x89, 0x50, 0x4E, 0x47]), { headers: { "Content-Type": "image/png" } });
    },
    input: providerInput(), textRatio: 24
  });
  assert.equal(calls2K[0].parameters.size, "1536*1920");

  const privateCalls = [];
  const privateError = await rejection(generateWanPostcardImage({
    env, fetchImpl: async (url, init) => {
      privateCalls.push(String(url));
      return Response.json({ output: { choices: [{ message: { content: [{ image: "https://127.0.0.1/private.png" }] } }] } });
    },
    input: providerInput(), textRatio: 24
  }));
  assert.equal(privateError.code, "provider_invalid_image_url");
  assert.equal(privateCalls.length, 1, "private output URL is not fetched");
  const missing = await rejection(generateWanPostcardImage({ env: { POSTCARDS_IMAGE_ENABLED: "true", WAN_API_KEY: "k" }, fetchImpl, input: providerInput() }));
  assert.equal(missing.code, "provider_unavailable");
});

test("unified provider dispatcher never retries on another vendor", async () => {
  const env = {
    POSTCARDS_IMAGE_ENABLED: "true", POSTCARDS_PROVIDER: "gemini", GEMINI_API_KEY: "g", POSTCARDS_TOTAL_BUDGET_JPY: "300",
    QWEN_API_KEY: "q", QWEN_BASE_URL: QWEN_BASE, WAN_API_KEY: "w", WAN_BASE_URL: WAN_BASE
  };
  const config = resolvePostcardConfig(env);
  const urls = [];
  const error = await rejection(generatePostcardImage({
    env, config, fetchImpl: async (url) => {
      urls.push(String(url));
      return new Response("{}", { status: 401 });
    },
    input: providerInput(), textRatio: 24
  }));
  assert.equal(error.code, "provider_auth_error");
  assert.equal(urls.length, 1);
  assert.match(urls[0], /generativelanguage\.googleapis\.com/);
  assert.equal(urls.some((url) => url.includes("aliyuncs.com")), false);
  const unknown = await rejection(generatePostcardImage({ env, config: { ...config, ready: true, providerId: "missing" }, input: providerInput() }));
  assert.equal(unknown.code, "provider_unavailable");
});

test("postcard handler enforces total budget, exposes safe config, and accepts admin overrides", async () => {
  const env = {
    POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "gem-secret", POSTCARDS_TOTAL_BUDGET_JPY: "10",
    POSTCARDS_DAILY_LIMIT: "3", POSTCARDS_FX_USD_JPY: "150"
  };
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "AAAA" } }] } }] });
  };
  let id = 0;
  const handler = createPostcardHandler({
    env, fetchImpl, brandSvg, store: createPostcardStore(), authenticate: async () => ({ id: "user-1" }),
    randomUUID: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`
  });
  const body = { checkin_id: "chk_budget", style_id: "warm_watercolor", mode: "IMAGE_ONLY", images: [{ role: "food", url: DATA_URL, order: 1 }], user_text_raw: "" };
  const first = await handler(request("POST", "/api/v1/postcards/generate", body));
  assert.equal(first.status, 200);
  const firstJob = await first.json();
  assert.equal(firstJob.provider, "gemini");
  assert.equal(firstJob.model, "gemini-nano-banana-2.1");
  assert.equal(firstJob.resolution, "1K");
  assert.equal(firstJob.cost_estimate_jpy, 5.79);
  assert.equal(firstJob.result.provider, "gemini");
  assert.equal(firstJob.result.provider_model, "gemini-nano-banana-2.1");
  const list = await (await handler(request("GET", "/api/v1/postcards"))).json();
  assert.equal(list.config.provider, "gemini");
  assert.equal(list.config.apiKey, undefined);
  assert.equal(list.total_budget_jpy, 10);
  assert.equal(list.budget_spent_jpy, 5.79);
  assert.equal(list.budget_remaining_jpy, 4.21);
  assert.equal(list.estimated_cost_jpy, 5.79);
  const blocked = await handler(request("POST", "/api/v1/postcards/generate", { ...body, checkin_id: "chk_budget_2" }));
  assert.equal(blocked.status, 402);
  assert.deepEqual(await blocked.json(), { error: "budget_exhausted" });
  assert.equal(calls.length, 1, "budget block happens before any provider request");

  const zeroHandler = createPostcardHandler({
    env: { POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "gem-secret" }, fetchImpl, brandSvg,
    store: createPostcardStore(), authenticate: async () => ({ id: "user-2" }), randomUUID: () => "00000000-0000-4000-8000-000000000099"
  });
  const zeroImage = await zeroHandler(request("POST", "/api/v1/postcards/generate", { ...body, checkin_id: "chk_zero" }));
  assert.equal(zeroImage.status, 402);
  const textOnly = await zeroHandler(request("POST", "/api/v1/postcards/generate", { checkin_id: "chk_text", style_id: "warm_watercolor", user_text_raw: "free text only" }));
  assert.equal(textOnly.status, 200);

  // Admin override selects Qwen and changes resolution/daily limit/budget without touching env keys.
  const overrideHandler = createPostcardHandler({
    env: {
      POSTCARDS_IMAGE_ENABLED: "true", POSTCARDS_PROVIDER: "gemini", GEMINI_API_KEY: "gem",
      QWEN_API_KEY: "qwen", QWEN_BASE_URL: QWEN_BASE
    },
    config: { provider: "qwen", resolution: "2K", dailyLimit: 2, totalBudgetJpy: 50 },
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), body: JSON.parse(init.body) });
      return Response.json({ data: [{ b64_json: "AAAA" }] });
    },
    brandSvg, store: createPostcardStore(), authenticate: async () => ({ id: "user-3" }),
    randomUUID: () => "00000000-0000-4000-8000-000000000077"
  });
  const callsBefore = calls.length;
  const qwenResponse = await overrideHandler(request("POST", "/api/v1/postcards/generate", { ...body, checkin_id: "chk_override" }));
  assert.equal(qwenResponse.status, 200);
  const qwenJob = await qwenResponse.json();
  assert.equal(qwenJob.provider, "qwen");
  assert.equal(qwenJob.model, "qwen-image-2.1-turbo");
  assert.equal(qwenJob.resolution, "2K");
  assert.equal(qwenJob.cost_estimate_jpy, 2.4);
  assert.equal(calls.length, callsBefore + 1);
  assert.match(calls.at(-1).url, /compatible-mode\/v1\/images\/generations$/);
  assert.equal(calls.at(-1).body.size, "1536x1920");
  const overrideList = await (await overrideHandler(request("GET", "/api/v1/postcards"))).json();
  assert.equal(overrideList.daily_limit, 2);
  assert.equal(overrideList.config.provider, "qwen");
  assert.equal(overrideList.config.resolution, "2K");
  assert.equal(overrideList.total_budget_jpy, 50);
  assert.equal(overrideList.budget_spent_jpy, 2.4);
});

test("local Gemini key intake is one-time, localhost-only, never echoes the key and preserves existing config", async () => {
  const script = fileURLToPath(new URL("../scripts/postcards-key-intake.mjs", import.meta.url));
  const temp = await mkdtemp(join(tmpdir(), "postcards-key-intake-"));
  const target = join(temp, "postcards-phase2.env");
  await writeFile(target, "# existing local config\nQWEN_API_KEY=keep-qwen-test\nGEMINI_IMAGE_MODEL=gemini-nano-banana-2.1\n", "utf8");
  const child = spawn(process.execPath, [script], {
    cwd: process.cwd(), env: { ...process.env, FOOD_PASSPORT_POSTCARDS_ENV_FILE: target, FOOD_PASSPORT_INTAKE_HOST: "0.0.0.0" }, stdio: ["ignore", "pipe", "pipe"]
  });
  let stdout = "", stderr = "";
  let exitResolve;
  const exited = new Promise((resolve) => { exitResolve = resolve; });
  child.stdout.on("data", (chunk) => { stdout += chunk.toString("utf8"); });
  child.stderr.on("data", (chunk) => { stderr += chunk.toString("utf8"); });
  child.on("exit", (code) => exitResolve(code));
  try {
    const deadline = Date.now() + 10000;
    let match = null;
    while (Date.now() < deadline && !(match = stdout.match(/OPEN_ON_THIS_COMPUTER: (http:\/\/127\.0\.0\.1:\d+\/\S+)/))) {
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    assert.ok(match, `intake URL was not printed: ${stdout} ${stderr}`);
    const url = match[1];
    assert.equal(url.includes("0.0.0.0"), false, "intake must bind 127.0.0.1 only");
    const page = await fetch(url);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /Gemini API Key/);
    assert.match(html, /confirm_probe/);
    const rejected = await fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ GEMINI_API_KEY: "test-only-fake-key-123456", confirm_probe: "no" }) });
    assert.equal(rejected.status, 400);
    assert.equal((await readFile(target, "utf8")).includes("test-only-fake-key-123456"), false);
    const saved = await fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ GEMINI_API_KEY: "test-only-fake-key-123456", confirm_probe: "yes" }) });
    assert.equal(saved.status, 200);
    const savedHtml = await saved.text();
    assert.match(savedHtml, /已安全保存/);
    assert.equal(savedHtml.includes("test-only-fake-key-123456"), false, "the key is never echoed");
    const code = await Promise.race([exited, new Promise((resolve) => setTimeout(() => resolve("timeout"), 5000))]);
    assert.equal(code, 0);
    const content = await readFile(target, "utf8");
    assert.match(content, /GEMINI_API_KEY=test-only-fake-key-123456/);
    assert.match(content, /POSTCARDS_IMAGE_ENABLED=true/);
    assert.match(content, /POSTCARDS_PROVIDER=gemini/);
    assert.match(content, /POSTCARDS_RESOLUTION=1K/);
    assert.match(content, /POSTCARDS_TOTAL_BUDGET_JPY=300/);
    assert.match(content, /POSTCARDS_FX_USD_JPY=150/);
    assert.match(content, /QWEN_API_KEY=keep-qwen-test/, "existing non-Gemini lines are preserved");
    assert.match(content, /GEMINI_IMAGE_MODEL=gemini-nano-banana-2\.1/);
    assert.equal(stdout.includes("test-only-fake-key-123456"), false);
  } finally {
    if (child.exitCode == null) child.kill();
    await rm(temp, { recursive: true, force: true });
  }
});

test("dry-run preflight prints the Phase 2 plan without keys, photos, network calls or real spending", async () => {
  const script = fileURLToPath(new URL("../scripts/postcards-provider-benchmark.mjs", import.meta.url));
  const missingEnv = join(tmpdir(), `no-such-postcards-env-${Date.now()}.env`);
  const { stdout } = await promisify(execFile)(process.execPath, [script, "--dry-run", "--provider-env-file", missingEnv], {
    cwd: process.cwd(), env: { ...process.env, POSTCARDS_IMAGE_ENABLED: "", GEMINI_API_KEY: "", QWEN_API_KEY: "", WAN_API_KEY: "" }
  });
  assert.match(stdout, /DRY RUN – no network calls/);
  assert.match(stdout, /gemini-nano-banana-2\.1/);
  assert.match(stdout, /qwen-image-2\.1-turbo/);
  assert.match(stdout, /wan2\.7-image/);
  assert.match(stdout, /illustrated_travel_journal \(手绘旅行手账\)/);
  assert.match(stdout, /300 JPY/);
  assert.match(stdout, /No automatic cross-provider retry/);
  assert.match(stdout, /Tokyo/);
  assert.match(stdout, /does not apply to Tokyo/);
  assert.match(stdout, /no real calls made/i);

  const failure = await promisify(execFile)(process.execPath, [script, "--execute", "--provider", "gemini"], {
    cwd: process.cwd(), env: { ...process.env, POSTCARDS_IMAGE_ENABLED: "", GEMINI_API_KEY: "" }
  }).then(() => null, (error) => error);
  assert.ok(failure, "execute without --approve must fail");
  assert.match(`${failure.stderr || ""}${failure.stdout || ""}`, /--execute --approve/);
  const temp = await mkdtemp(join(tmpdir(), "postcards-phase2-empty-"));
  const noPhotos = await promisify(execFile)(process.execPath, [script, "--execute", "--approve", "--provider", "gemini", "--photos", temp, "--provider-env-file", missingEnv], {
    cwd: process.cwd(), env: { ...process.env, POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "test-only-not-real" }
  }).then(() => null, (error) => error);
  await rm(temp, { recursive: true, force: true });
  assert.ok(noPhotos, "empty photo directory must fail before any provider call");
  assert.match(`${noPhotos.stderr || ""}${noPhotos.stdout || ""}`, /No PNG\/JPG\/WebP reference photos found/);
});
