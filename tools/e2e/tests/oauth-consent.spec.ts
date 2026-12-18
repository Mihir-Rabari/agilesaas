import { expect, test } from "@playwright/test";
import { seedOAuthClient } from "../src/db.ts";
import { WEB_URL } from "../src/env.ts";

const CLIENT_ID = "https://e2e-client.example.test/meta.json";
const REDIRECT = "https://e2e-client.example.test/callback";

test.beforeAll(async () => {
  await seedOAuthClient({
    clientId: CLIENT_ID,
    name: "E2E Client",
    redirectUris: [REDIRECT],
    scopes: ["openid", "tools:read"],
  });
});

test("shows the stored client name, redirect host and scopes", async ({ page }) => {
  const query = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT,
    scope: "openid tools:read",
  });
  await page.goto(`${WEB_URL}/consent?${query}`);
  await expect(page.getByRole("heading", { name: "Authorize access" })).toBeVisible();
  await expect(page.getByText("E2E Client")).toBeVisible();
  await expect(page.getByText("e2e-client.example.test", { exact: true })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "tools:read" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Allow" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Deny" })).toBeVisible();
});

test("refuses a redirect address the client did not register", async ({ page }) => {
  const query = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: "https://evil.example.test/callback",
    scope: "openid",
  });
  await page.goto(`${WEB_URL}/consent?${query}`);
  await expect(page.locator('p[role="alert"]')).toContainText("redirect address does not match");
  await expect(page.getByRole("button", { name: "Allow" })).toHaveCount(0);
});

test("refuses an unknown client", async ({ page }) => {
  await page.goto(`${WEB_URL}/consent?client_id=unknown&redirect_uri=https://x.example.test/cb`);
  await expect(page.locator('p[role="alert"]')).toContainText("not registered");
});
