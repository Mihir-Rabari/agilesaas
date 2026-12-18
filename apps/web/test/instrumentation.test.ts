import { afterEach, describe, expect, it, vi } from "vitest";

const base = {
  DATABASE_URL: "postgres://u:p@localhost:5432/db",
  BETTER_AUTH_SECRET: "x".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function boot(env: Record<string, string>, runtime = "nodejs", phase = "") {
  vi.resetModules();
  for (const [k, v] of Object.entries({ ...base, ...env })) vi.stubEnv(k, v);
  vi.stubEnv("NEXT_RUNTIME", runtime);
  vi.stubEnv("NEXT_PHASE", phase);
  vi.stubEnv("LOG_LEVEL", "info");
  const { resetEnvCache } = await import("@agilesaas/config");
  resetEnvCache();
  const { register } = await import("../src/instrumentation");
  return register();
}

describe("instrumentation register", () => {
  it("refuses to start in production with the console mail provider", async () => {
    await expect(boot({ NODE_ENV: "production", MAIL_PROVIDER: "console" })).rejects.toThrow(
      /MAIL_PROVIDER must be smtp or ses/,
    );
  });

  it("starts in production with a real mail provider", async () => {
    await expect(
      boot({
        NODE_ENV: "production",
        MAIL_PROVIDER: "smtp",
        SMTP_URL: "smtp://localhost:25",
        MAIL_FROM: "a@x.test",
        CONTACT_TO_EMAIL: "b@x.test",
      }),
    ).resolves.toBeUndefined();
  });

  it("starts outside production with the console provider", async () => {
    await expect(
      boot({ NODE_ENV: "development", MAIL_PROVIDER: "console" }),
    ).resolves.toBeUndefined();
  });

  it("does not check during next build", async () => {
    await expect(
      boot(
        { NODE_ENV: "production", MAIL_PROVIDER: "console" },
        "nodejs",
        "phase-production-build",
      ),
    ).resolves.toBeUndefined();
  });
});
