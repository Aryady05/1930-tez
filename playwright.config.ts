import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:18080",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...devices["Desktop Chrome"],
  },
  ...(process.env.E2E_BASE_URL ? {} : {
    webServer: {
      command: "npm run start -w @1930-tez/server",
      url: "http://127.0.0.1:18080/api/health",
      reuseExistingServer: false,
      timeout: 60_000,
      env: { ...process.env, NODE_ENV: "test", PORT: "18080", DATA_DIR: "./test-data", LLM_MODE: "mock", GEMINI_API_KEY: "" },
    },
  }),
});
