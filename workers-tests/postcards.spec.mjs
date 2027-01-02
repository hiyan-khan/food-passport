import { describe, expect, it } from "vitest";
import brandSvg from "../assets/brand/v1.0/01_Standard_Logo/culipassia_icon_transparent.svg?raw";
import { createPostcardHandler, createPostcardStore } from "../server/postcards.mjs";
import restrictedWorker from "../server/restricted-pages.mjs";

const origin = "https://preview.example.test";
function req(method, path, body) {
  return new Request(origin + path, {
    method,
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}
function handler(overrides = {}) {
  return createPostcardHandler({
    env: {}, brandSvg, store: createPostcardStore(),
    authenticate: async () => ({ id: "worker-user-1" }),
    randomUUID: () => crypto.randomUUID(),
    ...overrides
  });
}

describe("food travel postcards in workerd", () => {
  it("routes /api/v1/postcards through the restricted Pages worker and rejects unauthenticated calls", async () => {
    const response = await restrictedWorker.fetch(req("POST", "/api/v1/postcards/generate", {
      checkin_id: "chk_worker", style_id: "warm_watercolor", user_text_raw: "worker"
    }), {}, {});
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "authentication_required" });
  });

  it("generates text-only SVG, serves the image route and fails closed for image generation", async () => {
    const handle = handler();
    const generated = await handle(req("POST", "/api/v1/postcards/generate", {
      checkin_id: "chk_worker_1", style_id: "modern_storybook",
      user_text_raw: "Worker runtime 明信片 🍜", images: []
    }));
    expect(generated.status).toBe(200);
    const job = await generated.json();
    expect(job.status).toBe("SUCCEEDED");
    expect(job.mode).toBe("TEXT_ONLY");
    expect(job.result.width).toBe(1080);
    const image = await handle(req("GET", `/api/v1/postcards/${job.job_id}/image`));
    expect(image.status).toBe(200);
    expect(image.headers.get("Content-Type")).toContain("image/svg+xml");
    const svg = await image.text();
    expect(svg).toContain("Worker runtime 明信片 🍜");
    expect(svg).toContain("postcard-brand-overlay");
    const embedded = svg.match(/class="postcard-brand-overlay postcard-brand-logo" href="data:image\/svg\+xml;base64,([^"]+)"/);
    expect(embedded).not.toBeNull();
    expect(atob(embedded[1])).toContain("Culipassia");
    expect(svg).toContain("postcard-brand-wordmark");
    expect(svg).toContain("CULIPASSIA");
    const failed = await handle(req("POST", "/api/v1/postcards/generate", {
      checkin_id: "chk_worker_2", style_id: "warm_watercolor", mode: "IMAGE_ONLY",
      images: [{ role: "food", url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X0nL6QAAAABJRU5ErkJggg==", order: 1 }],
      user_text_raw: ""
    }));
    expect(failed.status).toBe(422);
    expect((await failed.json()).error).toBe("provider_unavailable");
  });
});
