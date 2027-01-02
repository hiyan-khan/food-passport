import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  BRAND_OVERLAY_ASSET, POSTCARD_MODES, POSTCARD_PROVIDER_DEFAULT_MODEL,
  POSTCARD_PROVIDER_FALLBACK_MODEL
} from "../app/postcards/contract.mjs";
import {
  PostcardProviderError, createPostcardHandler, createPostcardStore,
  generateGeminiPostcardImage, parseReferenceImage, pickLargestInlineImage, sanitizeRetryPrompt
} from "../server/postcards.mjs";

const brandSvg = await readFile(new URL(`../${BRAND_OVERLAY_ASSET}`, import.meta.url), "utf8");
const ORIGIN = "https://preview.example.test";
const DATA_URL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X0nL6QAAAABJRU5ErkJggg==";

function request(method, path, body, { origin = ORIGIN, contentType = "application/json" } = {}) {
  const headers = { ...(origin ? { Origin: origin } : {}) };
  if (method !== "GET") headers["Content-Type"] = contentType;
  return new Request(`${ORIGIN}${path}`, { method, headers, body: body === undefined ? undefined : (typeof body === "string" ? body : JSON.stringify(body)) });
}
function makeHandler(overrides = {}) {
  const store = overrides.store || createPostcardStore();
  let clock = overrides.start ?? Date.parse("2026-12-31T10:00:00Z");
  let id = 0;
  const handler = createPostcardHandler({
    env: {}, authenticate: async () => ({ id: "user-1", email: "member@example.invalid" }),
    brandSvg, store, now: () => clock, randomUUID: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    dailyLimit: 2, ...overrides
  });
  return { handler, store, advance: (ms) => { clock += ms; } };
}

test("postcard routes require auth, same-origin JSON and enforce method/ownership", async () => {
  const { handler } = makeHandler();
  const unauth = createPostcardHandler({ env: {}, authenticate: async () => null, brandSvg, store: createPostcardStore() });
  assert.equal((await unauth(request("POST", "/api/v1/postcards/generate", { checkin_id: "chk_1", style_id: "warm_watercolor", user_text_raw: "hi" }))).status, 401);
  assert.equal((await handler(request("POST", "/api/v1/postcards/generate", { checkin_id: "chk_1", style_id: "warm_watercolor", user_text_raw: "hi" }, { origin: "https://evil.example" }))).status, 403);
  assert.equal((await handler(request("POST", "/api/v1/postcards/generate", "{}", { contentType: "text/plain" }))).status, 415);
  assert.equal((await handler(request("GET", "/api/v1/postcards/generate"))).status, 405);
  assert.equal((await handler(request("GET", "/api/v1/postcards/unknown_job"))).status, 404);
  assert.equal((await handler(request("GET", "/api/v1/postcards/nope/image"))).status, 404);
  const otherUser = createPostcardHandler({ env: {}, authenticate: async () => ({ id: "user-2" }), brandSvg, store: createPostcardStore() });
  const created = await handler(request("POST", "/api/v1/postcards/generate", { checkin_id: "chk_1", style_id: "warm_watercolor", user_text_raw: "hi" }));
  assert.equal(created.status, 200);
  const job = await created.json();
  const denied = await otherUser(request("GET", `/api/v1/postcards/${job.job_id}`));
  assert.equal(denied.status, 404);
  const deniedImage = await otherUser(request("GET", `/api/v1/postcards/${job.job_id}/image`));
  assert.equal(deniedImage.status, 404);
  assert.equal((await handler(request("POST", "/api/v1/postcards/generate", "{bad"))).status, 400);
});

test("TEXT_ONLY generates a full SVG postcard without an AI provider and enforces daily quota + regenerate", async () => {
  const { handler } = makeHandler({ dailyLimit: 2 });
  assert.equal((await handler(request("POST", "/api/v1/postcards/generate", { checkin_id: "chk_1", style_id: "warm_watercolor", user_text_raw: "" }))).status, 400);
  const generated = await handler(request("POST", "/api/v1/postcards/generate", {
    checkin_id: "chk_1", style_id: "japanese_manga", mode: "TEXT_ONLY",
    target_canvas: { width: 1080, height: 1350, format: "png" },
    images: [], user_text_raw: "今日の夕食 🍜", brand_overlay: { asset_id: "culipassia_mark_v1", position: "bottom_right" }
  }));
  assert.equal(generated.status, 200);
  assert.equal(generated.headers.get("Cache-Control"), "no-store");
  assert.equal(generated.headers.get("X-Postcards-Quota-Remaining"), "1");
  const job = await generated.json();
  assert.equal(job.status, "SUCCEEDED");
  assert.equal(job.mode, "TEXT_ONLY");
  assert.equal(job.cost_estimate_jpy, 0, "TEXT_ONLY never reserves or reports AI cost");
  assert.equal(job.result.width, 1080);
  assert.equal(job.result.image_url, `/api/v1/postcards/${job.job_id}/image`);
  assert.equal(job.result.image_format, "svg");
  assert.equal(job.result.download_format, "png");
  const fetched = await (await handler(request("GET", `/api/v1/postcards/${job.job_id}`))).json();
  assert.equal(fetched.status, "SUCCEEDED");
  const image = await handler(request("GET", `/api/v1/postcards/${job.job_id}/image`));
  assert.equal(image.status, 200);
  assert.match(image.headers.get("Content-Type"), /^image\/svg\+xml/);
  assert.equal(image.headers.get("Cache-Control"), "no-store");
  const svg = await image.text();
  assert.match(svg, /data-postcard-style="illustrated_travel_journal"/);
  assert.match(svg, /今日の夕食 🍜/);
  assert.match(svg, /class="postcard-brand-overlay postcard-brand-logo"/);
  assert.ok(!svg.includes("postcard-illustration"));
  const regenerate = await handler(request("POST", `/api/v1/postcards/${job.job_id}/regenerate`, { style_id: "modern_storybook" }));
  assert.equal(regenerate.status, 200);
  const second = await regenerate.json();
  assert.equal(second.status, "SUCCEEDED");
  assert.equal(second.result.style_id, "illustrated_travel_journal");
  assert.equal(second.regenerated_from, job.job_id);
  const limited = await handler(request("POST", "/api/v1/postcards/generate", { checkin_id: "chk_2", style_id: "warm_watercolor", user_text_raw: "third" }));
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).error, "daily_limit_reached");
  const list = await (await handler(request("GET", "/api/v1/postcards"))).json();
  assert.equal(list.jobs.length, 2);
  assert.equal(list.used_today, 2);
  assert.equal(list.daily_limit, 2);
  assert.equal(list.budget_spent_jpy, 0, "TEXT_ONLY jobs do not consume the AI budget");
});

test("IMAGE_ONLY calls the configured illustration provider and composites Logo separately", async () => {
  const calls = [];
  const generateImage = async (args) => {
    calls.push(args);
    return { dataUrl: DATA_URL, mimeType: "image/png", base64: DATA_URL.split(",")[1], model: "mock-image-model" };
  };
  const { handler } = makeHandler({ generateImage });
  const response = await handler(request("POST", "/api/v1/postcards/generate", {
    checkin_id: "chk_img_1", style_id: "vintage_engraving", mode: "IMAGE_ONLY",
    images: [{ role: "food", url: DATA_URL, order: 1 }], user_text_raw: ""
  }));
  assert.equal(response.status, 200);
  const job = await response.json();
  assert.equal(job.status, "SUCCEEDED");
  assert.equal(job.mode, "IMAGE_ONLY");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].input.style_id, "illustrated_travel_journal");
  assert.ok(calls[0].textRatio === 0);
  const svg = await (await handler(request("GET", `/api/v1/postcards/${job.job_id}/image`))).text();
  assert.match(svg, /class="postcard-illustration"/);
  assert.ok(!svg.includes("postcard-user-text"));
  assert.match(svg, /class="postcard-brand-overlay postcard-brand-logo"/);
  assert.match(svg, /illustrated_travel_journal/);
});

test("IMAGE_AND_TEXT degrades to programmatic TEXT_ONLY when no image is returned", async () => {
  const generateImage = async () => {
    throw new PostcardProviderError("provider_no_image", 422, "NO_IMAGE_RETURNED", { category: "no_image" });
  };
  const { handler } = makeHandler({ generateImage });
  const response = await handler(request("POST", "/api/v1/postcards/generate", {
    checkin_id: "chk_fallback_1", style_id: "warm_watercolor", mode: "IMAGE_AND_TEXT",
    images: [{ role: "food", url: DATA_URL, order: 1 }], user_text_raw: "Original words survive"
  }));
  assert.equal(response.status, 200);
  const job = await response.json();
  assert.equal(job.status, "SUCCEEDED");
  assert.equal(job.mode, "TEXT_ONLY");
  assert.equal(job.degraded, true);
  assert.equal(job.fallback_reason, "provider_no_image");
  assert.equal(job.result.mode, "TEXT_ONLY");
  assert.equal(job.result.degraded, true);
  const svg = await (await handler(request("GET", `/api/v1/postcards/${job.job_id}/image`))).text();
  assert.ok(!svg.includes("postcard-illustration"));
  assert.match(svg, /Original words survive/);
  assert.match(svg, /class="postcard-brand-overlay postcard-brand-logo"/);
});

test("image modes fail closed when no provider/key is configured, while text-only still works", async () => {
  const { handler } = makeHandler({ env: {} });
  const image = await handler(request("POST", "/api/v1/postcards/generate", {
    checkin_id: "chk_disabled_1", style_id: "warm_watercolor", mode: "IMAGE_ONLY",
    images: [{ role: "food", url: DATA_URL, order: 1 }], user_text_raw: ""
  }));
  assert.equal(image.status, 422);
  const job = await image.json();
  assert.equal(job.status, "FAILED");
  assert.equal(job.error, "provider_unavailable");
  const text = await handler(request("POST", "/api/v1/postcards/generate", { checkin_id: "chk_disabled_2", style_id: "warm_watercolor", user_text_raw: "still works" }));
  assert.equal(text.status, 200);
  assert.equal((await text.json()).status, "SUCCEEDED");
});

test("async ctx returns PENDING and completes after waitUntil", async () => {
  const pending = [];
  const { handler } = makeHandler();
  const ctx = { waitUntil: (promise) => { pending.push(promise); } };
  const response = await handler(request("POST", "/api/v1/postcards/generate", { checkin_id: "chk_async_1", style_id: "modern_storybook", user_text_raw: "Async words" }), ctx);
  assert.equal(response.status, 202);
  const job = await response.json();
  assert.equal(job.status, "PENDING");
  assert.equal(pending.length, 1);
  await Promise.all(pending);
  const done = await (await handler(request("GET", `/api/v1/postcards/${job.job_id}`))).json();
  assert.equal(done.status, "SUCCEEDED");
  assert.equal(done.result.mode, "TEXT_ONLY");
});

test("Gemini provider retries 429/5xx with 1s and 3s backoff and picks the largest inline image", async () => {
  const calls = [], delays = [];
  const responses = [
    () => new Response("{}", { status: 429 }),
    () => new Response("{}", { status: 502 }),
    () => Response.json({ candidates: [{ content: { parts: [
      { inlineData: { mimeType: "image/png", data: "AAAA" } },
      { inlineData: { mimeType: "image/png", data: "AAAAAAAA" } }
    ] } }] })
  ];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    return responses[calls.length - 1]();
  };
  const result = await generateGeminiPostcardImage({
    env: { POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "secret-test-key" },
    fetchImpl, sleep: async (ms) => { delays.push(ms); }, input: {
      style_id: "warm_watercolor", mode: POSTCARD_MODES.IMAGE_AND_TEXT, user_text_raw: "hello",
      images: [{ role: "food", url: DATA_URL, order: 1 }]
    }, textRatio: 30
  });
  assert.deepEqual(delays, [1000, 3000]);
  assert.equal(calls.length, 3);
  assert.equal(result.model, POSTCARD_PROVIDER_DEFAULT_MODEL);
  assert.equal(POSTCARD_PROVIDER_DEFAULT_MODEL, "gemini-nano-banana-2.1");
  assert.equal(result.base64, "AAAAAAAA");
  assert.match(calls[0].url, /models\/gemini-nano-banana-2\.1:generateContent$/);
  assert.equal(calls[0].url.includes("key="), false, "API key is sent in the x-goog-api-key header, not the URL");
  assert.equal(calls[0].headers["x-goog-api-key"], "secret-test-key");
  assert.equal(calls[0].body.generationConfig.imageConfig.imageSize, "1K");
  assert.match(calls[0].body.systemInstruction.parts[0].text, /Do NOT render ANY text/);
  assert.match(calls[0].body.systemInstruction.parts[0].text, /CRITICAL EMPTY TEXT ZONE/);
  assert.match(calls[0].body.systemInstruction.parts[0].text, /0–78% of the width/);
  assert.match(calls[0].body.systemInstruction.parts[0].text, /upper 36% of the height MUST stay 100% empty/);
  assert.match(calls[0].body.contents[0].parts[0].text, /LAYOUT LOCK: the top-left 78% width × 36% height rectangle must be completely blank cream paper/);
  assert.match(calls[0].body.contents[0].parts[0].text, /Culipassia signature Illustrated Travel Journal/);
  assert.deepEqual(calls[0].body.contents[0].parts[1].inlineData, { mimeType: "image/png", data: DATA_URL.split(",")[1] });
  assert.equal(calls[0].body.generationConfig.imageConfig.aspectRatio, "4:5");
  assert.equal(calls[0].body.generationConfig.responseModalities[0], "IMAGE");
});

test("Gemini provider retries empty image with STRICT RETRY and falls back to Pro model when needed", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    if (calls.length <= 2) return Response.json({ candidates: [{ finishReason: "NO_IMAGE_RETURNED", content: { parts: [] } }] });
    return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "BBBB" } }] } }] });
  };
  const result = await generateGeminiPostcardImage({
    env: { POSTCARDS_IMAGE_ENABLED: "true", GEMINI_API_KEY: "secret-test-key", GEMINI_IMAGE_FALLBACK_MODEL: POSTCARD_PROVIDER_FALLBACK_MODEL },
    fetchImpl, sleep: async () => {}, input: {
      style_id: "japanese_manga", mode: POSTCARD_MODES.IMAGE_ONLY, user_text_raw: "",
      images: [{ role: "food", url: DATA_URL, order: 1 }]
    }
  });
  assert.equal(calls.length, 3);
  assert.match(calls[0].url, /models\/gemini-nano-banana-2\.1/);
  assert.match(calls[1].url, /models\/gemini-nano-banana-2\.1/);
  assert.match(calls[2].url, new RegExp(`models/${POSTCARD_PROVIDER_FALLBACK_MODEL}`));
  assert.match(calls[1].body.systemInstruction.parts[0].text, /STRICT RETRY/);
  assert.match(calls[1].body.contents[0].parts[0].text, /STRICT RETRY/);
  assert.equal(result.model, POSTCARD_PROVIDER_FALLBACK_MODEL);
  assert.equal(result.dataUrl, "data:image/png;base64,BBBB");
});

test("provider helpers reject private reference URLs and select largest inline data", () => {
  assert.deepEqual(parseReferenceImage(DATA_URL), {
    mimeType: "image/png", base64: DATA_URL.split(",")[1]
  });
  for (const url of ["http://example.com/a.jpg", "https://localhost/a.jpg", "https://127.0.0.1/a.jpg", "https://192.168.1.4/a.jpg", "https://10.0.0.2/a.jpg", "data:text/plain;base64,AAAA"]) {
    assert.throws(() => parseReferenceImage(url), /invalid_image_url/, url);
  }
  assert.match(sanitizeRetryPrompt("Please beautifully keep it"), /STRICT RETRY/);
  assert.equal(pickLargestInlineImage({ candidates: [{ content: { parts: [
    { inlineData: { mimeType: "image/png", data: "AAA" } },
    { inlineData: { mimeType: "image/png", data: "AAAAAAA" } }
  ] } }] }).data, "AAAAAAA");
  assert.equal(pickLargestInlineImage({ candidates: [{ content: { parts: [] } }] }), null);
});
