import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  use: {
    baseURL: "http://localhost:3106",
    ...devices["Desktop Chrome"],
    ...(process.env.PLAYWRIGHT_CHANNEL
      ? { channel: process.env.PLAYWRIGHT_CHANNEL }
      : {}),
  },
  webServer: {
    command: "node node_modules/next/dist/bin/next start -p 3106",
    env: {
      AUTH_URL: "http://localhost:3106",
      AUTH_SECRET: "local-browser-test-secret-not-for-production",
    },
    url: "http://localhost:3106",
    reuseExistingServer: false,
    timeout: 60000,
  },
});
