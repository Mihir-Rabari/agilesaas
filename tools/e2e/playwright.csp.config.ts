import { defineConfig, devices } from "@playwright/test";
import {
  ADMIN_EMAIL,
  ADMIN_SECRET,
  ADMIN_URL,
  DATABASE_URL,
  MAIL_URL,
  SMTP_URL,
  WEB_SECRET,
  WEB_URL,
} from "./src/env.ts";

// Production-mode run for the CSP checks. Both apps are served by `next start` from a prior
// `pnpm build`, so the policy under test is the one real deployments send (no 'unsafe-inline').
// The SMTP sink delivers verification links because the web app refuses MAIL_PROVIDER=console in
// production. Only the variables listed here are set. Nothing prints the environment.
const shared = {
  LOG_LEVEL: "info",
  DATABASE_URL,
  FEATURE_MFA: "true",
  FEATURE_ORGANIZATIONS: "true",
  FEATURE_MCP: "true",
  FEATURE_SOCIAL_LOGIN: "false",
  FEATURE_PAYMENTS: "false",
  FEATURE_AI: "false",
  AI_PROVIDER: "none",
  MAIL_PROVIDER: "smtp",
  SMTP_URL,
  MAIL_FROM: "noreply@example.test",
  CONTACT_TO_EMAIL: "contact@example.test",
  RATE_LIMIT_STORE: "memory",
  NEXT_TELEMETRY_DISABLED: "1",
};

const startupTimeout = 180_000;

export default defineConfig({
  testDir: "./tests-csp",
  // One shared database and one sink, so tests run in order in one worker.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "playwright-report-csp" }]]
    : [["list"]],
  outputDir: "test-results-csp",
  use: { ...devices["Desktop Chrome"], trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node src/mail-sink.ts",
      cwd: import.meta.dirname,
      url: `${MAIL_URL}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: "pnpm --filter @agilesaas/web start",
      cwd: "../..",
      url: `${WEB_URL}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: startupTimeout,
      env: {
        ...shared,
        APP_URL: WEB_URL,
        NEXT_PUBLIC_SITE_URL: WEB_URL,
        BETTER_AUTH_URL: WEB_URL,
        BETTER_AUTH_SECRET: WEB_SECRET,
      },
    },
    {
      command: "pnpm --filter @agilesaas/admin start",
      cwd: "../..",
      url: `${ADMIN_URL}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: startupTimeout,
      env: {
        ...shared,
        ADMIN_URL,
        ADMIN_AUTH_SECRET: ADMIN_SECRET,
        ADMIN_EMAILS: ADMIN_EMAIL,
        ADMIN_REQUIRE_MFA: "true",
      },
    },
  ],
});
