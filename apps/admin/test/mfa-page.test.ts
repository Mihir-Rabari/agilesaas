import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  session: null as null | { user: { id: string; email: string } },
  dbUser: null as null | {
    email: string;
    emailVerified: boolean;
    twoFactorEnabled: boolean;
    role: string;
  },
}));

class Redirect extends Error {
  constructor(public to: string) {
    super(`redirect:${to}`);
  }
}

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));
vi.mock("@/components/mfa-enroll", () => ({ MfaEnroll: () => null }));
vi.mock("@/lib/env", () => ({
  getAdminEnv: () => ({
    policy: { adminEmails: ["boss@example.com"], ipAllowlist: [], requireMfa: true },
  }),
}));
vi.mock("@/lib/fresh-user", () => ({ loadFreshAdminUser: async () => state.dbUser }));
vi.mock("@/lib/server", () => ({
  getDb: () => ({ db: {} }),
  getAuth: () => ({ api: { getSession: async () => state.session } }),
}));

async function run() {
  const { default: MfaPage } = await import("../src/app/security/mfa/page");
  try {
    return await MfaPage();
  } catch (e) {
    if (e instanceof Redirect) return e.to;
    throw e;
  }
}

beforeEach(() => {
  state.session = { user: { id: "u1", email: "boss@example.com" } };
  state.dbUser = {
    email: "boss@example.com",
    emailVerified: true,
    twoFactorEnabled: false,
    role: "admin",
  };
});

describe("/security/mfa page guard", () => {
  it("sends anonymous visitors to sign-in", async () => {
    state.session = null;
    expect(await run()).toBe("/sign-in");
  });

  it("denies a signed-in user who is not allowlisted", async () => {
    state.dbUser = {
      email: "eve@example.com",
      emailVerified: true,
      twoFactorEnabled: false,
      role: "admin",
    };
    expect(await run()).toBe("/access-denied");
  });

  it("denies an allowlisted user with an unverified email", async () => {
    state.dbUser = {
      email: "boss@example.com",
      emailVerified: false,
      twoFactorEnabled: false,
      role: "admin",
    };
    expect(await run()).toBe("/access-denied");
  });

  it("denies an allowlisted, verified user without the admin role", async () => {
    state.dbUser = {
      email: "boss@example.com",
      emailVerified: true,
      twoFactorEnabled: false,
      role: "user",
    };
    expect(await run()).toBe("/access-denied");
  });

  it("lets an allowlisted, verified user enroll without MFA, and passes the enrolled state", async () => {
    const el = (await run()) as { props: { children: { props: { enabled: boolean } }[] } };
    expect(typeof el).toBe("object");
    const enroll = el.props.children[1]!;
    expect(enroll.props.enabled).toBe(false);
    state.dbUser = {
      email: "boss@example.com",
      emailVerified: true,
      twoFactorEnabled: true,
      role: "admin",
    };
    const again = (await run()) as typeof el;
    expect(again.props.children[1]!.props.enabled).toBe(true);
  });
});
