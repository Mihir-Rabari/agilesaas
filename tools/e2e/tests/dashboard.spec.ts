import { expect, test, type Page } from "@playwright/test";
import { PASSWORD, WEB_URL, uniqueEmail } from "../src/env.ts";
import { waitForLink } from "../src/mail.ts";

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await signUpVerifyAndSignIn(page);
});

async function signUpVerifyAndSignIn(page: Page) {
  const email = uniqueEmail("dash");
  const signUp = await page.request.post(`${WEB_URL}/api/auth/sign-up/email`, {
    headers: { origin: WEB_URL },
    data: { email, password: PASSWORD, name: "Dash User" },
  });
  expect(signUp.ok()).toBe(true);
  await page.goto(await waitForLink(email));
  await page.goto(`${WEB_URL}/sign-in?next=/dashboard`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${WEB_URL}/dashboard`);
}

test("redirects an anonymous visitor to sign-in", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${WEB_URL}/dashboard/crm`);
  await expect(page).toHaveURL(/\/sign-in/);
  await context.close();
});

test("CRM page lists a contact after it is added", async ({ page }) => {
  await page.goto(`${WEB_URL}/dashboard/crm`);
  await expect(page.getByRole("heading", { name: "CRM", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Deals" })).toBeVisible();
  await page.getByLabel("Name").fill("Ada Lovelace");
  await page.getByLabel("Email").fill("ada@example.test");
  await page.getByRole("button", { name: "Add contact" }).click();
  await expect(page.getByRole("cell", { name: "Ada Lovelace" })).toBeVisible();
});

test("Invoices page renders for a new organization", async ({ page }) => {
  await page.goto(`${WEB_URL}/dashboard/invoices`);
  await expect(page.getByRole("heading", { name: "Invoices", exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Number" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Status" })).toBeVisible();
});

test("Inventory page lists an item after it is saved", async ({ page }) => {
  await page.goto(`${WEB_URL}/dashboard/inventory`);
  await expect(page.getByRole("heading", { name: "Inventory", exact: true })).toBeVisible();
  await page.getByLabel("SKU").fill("E2E-001");
  await page.getByLabel("Name").fill("Widget");
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(page.getByRole("cell", { name: "E2E-001" })).toBeVisible();
});

test("Invoice takes a partial payment and settles to paid", async ({ page }) => {
  await page.goto(`${WEB_URL}/dashboard/invoices`);
  await page.getByLabel("Description").fill("Consulting");
  await page.getByLabel("Quantity").fill("1");
  await page.getByLabel("Unit price").fill("100");
  await page.getByRole("button", { name: "Create invoice" }).click();
  const row = page.getByRole("row", { name: /INV-00001/ });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Issue" }).click();
  await expect(row.getByText("issued")).toBeVisible();

  await row.getByLabel("Payment amount").fill("40");
  await row.getByRole("button", { name: "Record payment" }).click();
  await expect(row.getByText("partially_paid")).toBeVisible();
  await expect(row.getByRole("cell", { name: "INR 40.00" })).toBeVisible();
  await expect(row.getByRole("cell", { name: "INR 60.00" })).toBeVisible();
  await expect(row.getByRole("button", { name: "Void" })).toHaveCount(0);

  await row.getByLabel("Payment amount").fill("60.01");
  await row.getByRole("button", { name: "Record payment" }).click();
  await expect(row.getByRole("alert")).toContainText("more than the outstanding");

  await row.getByLabel("Payment amount").fill("60");
  await row.getByRole("button", { name: "Record payment" }).click();
  await expect(row.getByText("paid", { exact: true })).toBeVisible();
  // Cells: number, status, tax, total, paid, outstanding.
  await expect(row.getByRole("cell").nth(4)).toHaveText("INR 100.00");
  await expect(row.getByRole("cell").nth(5)).toHaveText("INR 0.00");
  await expect(row.getByRole("button", { name: "Record payment" })).toHaveCount(0);
});
