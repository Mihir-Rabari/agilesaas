import { expect, test, type Page, type Response } from "@playwright/test";
import { bootstrapAdmin, deleteUser } from "../src/db.ts";
import { ADMIN_EMAIL, ADMIN_URL, PASSWORD, WEB_URL, uniqueEmail } from "../src/env.ts";
import { waitForLink } from "../src/mail.ts";

// Runs against production builds (see playwright.csp.config.ts). Each page must load with a
// script-src that has no 'unsafe-inline', report zero CSP violations, and still hydrate. Next.js
// defines `self.__next_f` from an inline script, so a blocked script leaves it undefined.

type CspWindow = Window & { __csp?: string[]; __next_f?: unknown[] };

async function watchViolations(page: Page): Promise<string[]> {
  const consoleHits: string[] = [];
  page.on("console", (m) => {
    if (/content security policy|refused to (execute|load|apply)/i.test(m.text())) {
      consoleHits.push(m.text());
    }
  });
  await page.addInitScript(() => {
    const w = window as CspWindow;
    w.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      w.__csp?.push(`${e.violatedDirective} ${e.blockedURI} ${e.sample}`);
    });
  });
  return consoleHits;
}

async function expectClean(page: Page, response: Response | null, consoleHits: string[]) {
  const csp = response?.headers()["content-security-policy"] ?? "";
  const scriptSrc = csp.split(";").find((d) => d.trim().startsWith("script-src")) ?? "";
  expect(scriptSrc, "script-src present").not.toBe("");
  expect(scriptSrc).not.toContain("'unsafe-inline'");
  expect(scriptSrc).not.toContain("'unsafe-eval'");
  await page.waitForLoadState("networkidle");
  const violations = await page.evaluate(() => (window as CspWindow).__csp ?? []);
  expect(violations).toEqual([]);
  expect(consoleHits).toEqual([]);
  const hydrated = await page.evaluate(() => Array.isArray((window as CspWindow).__next_f));
  expect(hydrated, "Next.js inline bootstrap ran").toBe(true);
}

async function visit(page: Page, url: string) {
  const hits = await watchViolations(page);
  const response = await page.goto(url);
  await expectClean(page, response, hits);
  return response;
}

for (const path of ["/", "/pricing", "/features", "/about", "/contact", "/blog", "/docs"]) {
  test(`marketing page ${path} has no CSP violations`, async ({ page }) => {
    await visit(page, `${WEB_URL}${path}`);
  });
}

for (const path of ["/blog/launching-agilesaas", "/blog/seo-and-aeo-for-saas"]) {
  test(`blog post ${path} has no CSP violations`, async ({ page }) => {
    await visit(page, `${WEB_URL}${path}`);
  });
}

test("the 404 page has no CSP violations", async ({ page }) => {
  const response = await visit(page, `${WEB_URL}/no-such-page`);
  expect(response?.status()).toBe(404);
});

test("prerendered pages are served without a per-request nonce", async ({ page }) => {
  const response = await page.goto(`${WEB_URL}/`);
  expect(response?.headers()["content-security-policy"]).not.toContain("'nonce-");
});

test("sign-in and dashboard pages have no CSP violations", async ({ page }) => {
  const signIn = await visit(page, `${WEB_URL}/sign-in`);
  expect(signIn?.headers()["content-security-policy"]).toContain("'nonce-");

  const email = uniqueEmail("csp");
  const signUp = await page.request.post(`${WEB_URL}/api/auth/sign-up/email`, {
    headers: { origin: WEB_URL },
    data: { email, password: PASSWORD, name: "Csp User" },
  });
  expect(signUp.ok()).toBe(true);
  await page.goto(await waitForLink(email));
  await page.goto(`${WEB_URL}/sign-in?next=/dashboard`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${WEB_URL}/dashboard`);

  for (const path of ["/dashboard", "/dashboard/crm", "/dashboard/invoices"]) {
    await visit(page, `${WEB_URL}${path}`);
  }
});

test("admin sign-in and console pages have no CSP violations", async ({ page, request }) => {
  await deleteUser(ADMIN_EMAIL);
  const res = await request.post(`${WEB_URL}/api/auth/sign-up/email`, {
    headers: { origin: WEB_URL },
    data: { email: ADMIN_EMAIL, password: PASSWORD, name: "E2E Admin" },
  });
  expect(res.ok()).toBe(true);
  bootstrapAdmin(ADMIN_EMAIL);

  const signIn = await visit(page, `${ADMIN_URL}/sign-in`);
  expect(signIn?.headers()["content-security-policy"]).toContain("'nonce-");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${ADMIN_URL}/mfa-required`);
  await visit(page, `${ADMIN_URL}/mfa-required`);
  await visit(page, `${ADMIN_URL}/security/mfa`);
});
