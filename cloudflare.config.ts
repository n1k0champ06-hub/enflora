import { bindings, type CloudflareConfig } from "cf/config";

export default {
  worker: {
    name: "en-floral",
    entrypoint: "./worker/index.ts",
    workersDev: true,
    compatibilityDate: "2026-11-30",
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    env: {
      GOOGLE_CLIENT_ID: bindings.secret(),
      GOOGLE_CLIENT_SECRET: bindings.secret(),
      SESSION_SECRET: bindings.secret(),
      GEMINI_API_KEY: bindings.secret(),
      BREVO_API_KEY: bindings.secret(),
      BREVO_SENDER_EMAIL: bindings.secret(),
      BREVO_SENDER_NAME: bindings.secret(),
      VIETQR_BANK_ID: bindings.secret(),
      VIETQR_ACCOUNT_NO: bindings.secret(),
      VIETQR_ACCOUNT_NAME: bindings.secret(),
    },
  },
} satisfies CloudflareConfig;
