import { defineConfig } from "vitest/config";
import { cloudflareTest } from "@cloudflare/vitest-plugin";

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: "dist/_worker.js",
      miniflare: {
        compatibilityDate: "2025-01-01",
        assets: { directory: "dist", binding: "ASSETS" },
        bindings: {
          RESTRICTED_SITE_PASSWORD: "a".repeat(36),
          ACCOUNT_ENABLED: "true",
          ACCOUNT_RATE_SECRET: "built-artifact-smoke-secret-1234567890",
          ACCOUNT_PILOT_EMAILS: "member@example.invalid",
          SUPABASE_URL: "https://ntlovpzuiurbhfnxgbql.supabase.co",
          SUPABASE_PUBLISHABLE_KEY: "test-publishable",
          SUPABASE_SERVICE_ROLE_KEY: "test-service-only",
          ACCOUNT_EMAIL_DELIVERY: "resend-api",
          ACCOUNT_AUTH_MAIL_HOOK_READY: "true",
          RESEND_API_KEY: "test-resend-key"
        }
      }
    })
  ],
  test: { include: ["workers-tests/built-smoke.spec.mjs"] }
});
