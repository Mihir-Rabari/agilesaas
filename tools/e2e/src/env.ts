// Throwaway values for the browser test stack. None of these protect anything real.
export const WEB_URL = "http://localhost:3000";
export const ADMIN_URL = "http://localhost:3001";
export const MAIL_URL = "http://127.0.0.1:2526";
export const SMTP_URL = "smtp://127.0.0.1:2525";
export const DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:5432/postgres";
export const WEB_SECRET = "e2e-web-secret-0123456789abcdef0123456789";
export const ADMIN_SECRET = "e2e-admin-secret-0123456789abcdef012345";
export const ADMIN_EMAIL = "admin-e2e@example.test";
export const PASSWORD = "correct-horse-battery-1";

export function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
}
