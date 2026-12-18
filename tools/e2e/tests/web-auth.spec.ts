import { expect, test } from "@playwright/test";
import { PASSWORD, WEB_URL, uniqueEmail } from "../src/env.ts";
import { waitForLink } from "../src/mail.ts";

test("signs up, verifies the email from the mail link, then signs in", async ({ page }) => {
  const email = uniqueEmail("web-user");

  await page.goto(`${WEB_URL}/sign-up`);
  await page.getByLabel("Name").fill("Web User");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  // No session yet: the dashboard sends the visitor to sign-in.
  await expect(page).toHaveURL(/\/sign-in/);

  // Signing in before verifying is refused.
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator('p[role="alert"]')).toContainText(/verif/i);

  // Mail provider is SMTP into the sink, so the link is the one a user would receive.
  const link = await waitForLink(email);
  expect(new URL(link).origin).toBe(WEB_URL);
  await page.goto(link);

  await page.goto(`${WEB_URL}/sign-in`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${WEB_URL}/dashboard`);
  await expect(page.getByRole("heading", { name: /Welcome, Web User/ })).toBeVisible();
});

test("rejects a wrong password", async ({ page }) => {
  await page.goto(`${WEB_URL}/sign-in`);
  await page.getByLabel("Email").fill(uniqueEmail("nobody"));
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator('p[role="alert"]')).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in/);
});
