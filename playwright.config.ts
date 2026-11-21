import { defineConfig } from "@playwright/test";
import { testPaymentSecret } from "./tests/fixtures/test-app";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const localOrigin = "http://localhost:3100";

export default defineConfig({
  testDir: "./tests",
  testIgnore: ["**/unit/**", "**/integration/**"],
  outputDir: "test-results/playwright",
  workers: 1,
  timeout: 90000,
  expect: { timeout: 15000 },
  use: {
    baseURL: testDatabaseUrl ? localOrigin : process.env.TEST_BASE_URL || "http://localhost:3000",
    launchOptions: { executablePath: process.env.TEST_BROWSER_PATH },
    trace: "retain-on-failure",
  },
  webServer: testDatabaseUrl ? {
    command: "npx tsx tests/fixtures/serve-app.ts",
    url: `${localOrigin}/api/shop/quan-ha/menu`,
    env: { DATABASE_URL: testDatabaseUrl, APP_ORIGIN: localOrigin, NEXT_TELEMETRY_DISABLED: "1",
      PAYMENT_MODE: "mock", PAYMENT_WEBHOOK_SECRET: testPaymentSecret },
    reuseExistingServer: false,
    timeout: 45000,
  } : undefined,
});
