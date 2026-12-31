import { defineConfig } from "vitest/config";
import { cloudflareTest } from "@cloudflare/vitest-plugin";

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: "workers-tests/entry.mjs",
      miniflare: {
        compatibilityDate: "2026-12-08"
      }
    })
  ],
  test: {
    include: ["workers-tests/account-otp.spec.mjs", "workers-tests/account-password.spec.mjs",
      "workers-tests/account-oauth.spec.mjs", "workers-tests/account-native.spec.mjs",
      "workers-tests/invite-admin.spec.mjs", "workers-tests/admin-password.spec.mjs",
      "workers-tests/postcards.spec.mjs"]
  }
});
