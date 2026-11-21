import { defineConfig } from "@playwright/test";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const localOrigin = "http://localhost:3100";

export default defineConfig({
  testDir: "./tests",
  testIgnore: ["**/unit/**", "**/integration/**"],
  workers: 1,
  timeout: 90000,
  expect: { timeout: 15000 },
  use: {
    baseURL: testDatabaseUrl ? localOrigin : process.env.TEST_BASE_URL || "http://localhost:3000",
    launchOptions: { executablePath: process.env.TEST_BROWSER_PATH },
    trace: "retain-on-failure",
  },
  webServer: testDatabaseUrl ? {
    command: "npm start -- --hostname 127.0.0.1 --port 3100",
    url: `${localOrigin}/api/shop/quan-ha/menu`,
    env: { DATABASE_URL: testDatabaseUrl, APP_ORIGIN: localOrigin, NEXT_TELEMETRY_DISABLED: "1" },
    reuseExistingServer: false,
    timeout: 45000,
  } : undefined,
});
