import { SELF } from "cloudflare:test";
import { expect, it } from "vitest";

const password = "a".repeat(36);
const authorization = "Basic " + btoa(`foodpassport:${password}`);

it("built artifact keeps anonymous access protected", async () => {
  const response = await SELF.fetch("https://foodpassport.net/api/account/status");
  expect(response.status).toBe(401);
  expect(response.headers.get("X-Robots-Tag")).toContain("noindex");
});

it("built artifact reports available account status after Basic Auth", async () => {
  const response = await SELF.fetch("https://foodpassport.net/api/account/status", {
    headers: { Authorization: authorization }
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ available: true, captchaRequired: false, captchaSiteKey: "", passwordEnabled: false });
});
