import { expect, test, type Browser, type Page } from "@playwright/test";
import { bootstrapAdmin, deleteUser } from "../src/db.ts";
import { ADMIN_EMAIL, ADMIN_URL, PASSWORD, WEB_URL } from "../src/env.ts";
import { nextCode, secretFromUri } from "../src/totp.ts";

// The tests share state on purpose: enrollment produces the secret and backup codes that the
// later sign-in tests use.
test.describe.configure({ mode: "serial" });

let secret = "";
let backupCodes: string[] = [];

async function signIn(page: Page) {
  await page.goto(`${ADMIN_URL}/sign-in`);
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function freshPage(browser: Browser) {
  const context = await browser.newContext();
  return { context, page: await context.newPage() };
}

test.beforeAll(async ({ request }) => {
  await deleteUser(ADMIN_EMAIL);
  // Admin sign-up is disabled, so the account is created on the web app first.
  const res = await request.post(`${WEB_URL}/api/auth/sign-up/email`, {
    headers: { origin: WEB_URL },
    data: { email: ADMIN_EMAIL, password: PASSWORD, name: "E2E Admin" },
  });
  expect(res.ok()).toBe(true);
  bootstrapAdmin(ADMIN_EMAIL);
});

test("enrolls an authenticator app from the QR code", async ({ page }) => {
  await signIn(page);
  // Without two-factor the console sends the admin to the setup notice.
  await expect(page).toHaveURL(`${ADMIN_URL}/mfa-required`);
  await page.getByRole("link", { name: "Set up an authenticator app" }).click();
  await expect(page.getByRole("heading", { name: "Two-factor authentication" })).toBeVisible();

  await page.getByLabel("Password").fill(PASSWORD);
  const enable = page.waitForResponse(
    (r) => r.url().endsWith("/api/auth/two-factor/enable") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Start setup" }).click();
  const body = (await (await enable).json()) as { totpURI: string };
  secret = secretFromUri(body.totpURI);

  await expect(page.locator("svg title", { hasText: "Authenticator QR code" })).toBeAttached();
  const codes = await page.locator("ul.font-mono li").allTextContents();
  expect(codes.length).toBeGreaterThanOrEqual(2);
  backupCodes = codes.map((c) => c.trim());

  await page.getByLabel("Authenticator code").fill(await nextCode(secret));
  await page.getByRole("button", { name: "Verify and enable" }).click();
  await expect(page.getByText("Two-factor authentication is enabled")).toBeVisible();
  await page.getByRole("button", { name: "Continue to console" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
});

test("signs in with a TOTP code", async ({ browser }) => {
  const { context, page } = await freshPage(browser);
  await signIn(page);
  await expect(page.getByLabel("Authenticator code")).toBeVisible();

  await page.getByLabel("Authenticator code").fill("000000");
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.locator('p[role="alert"]')).toBeVisible();

  await page.getByLabel("Authenticator code").fill(await nextCode(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await context.close();
});

test("signs in with a backup code, once", async ({ browser }) => {
  const code = backupCodes[0];
  expect(code).toBeTruthy();

  const first = await freshPage(browser);
  await signIn(first.page);
  await first.page.getByRole("button", { name: "Use a backup code instead" }).click();
  await expect(first.page.getByLabel("Backup code")).toBeVisible();
  await first.page.getByLabel("Backup code").fill(code!);
  await first.page.getByRole("button", { name: "Verify" }).click();
  await expect(first.page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await first.context.close();

  // The same code must not work a second time.
  const second = await freshPage(browser);
  await signIn(second.page);
  await second.page.getByRole("button", { name: "Use a backup code instead" }).click();
  await second.page.getByLabel("Backup code").fill(code!);
  await second.page.getByRole("button", { name: "Verify" }).click();
  await expect(second.page.locator('p[role="alert"]')).toBeVisible();
  await expect(second.page).toHaveURL(/\/sign-in/);
  await second.context.close();
});

test("can go back to the authenticator step from the backup step", async ({ browser }) => {
  const { context, page } = await freshPage(browser);
  await signIn(page);
  await page.getByRole("button", { name: "Use a backup code instead" }).click();
  await page.getByRole("button", { name: "Use an authenticator code instead" }).click();
  await expect(page.getByLabel("Authenticator code")).toBeVisible();
  await context.close();
});
