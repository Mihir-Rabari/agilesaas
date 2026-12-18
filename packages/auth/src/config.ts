import { featureFlags, type Env } from "@agilesaas/config";

export interface OAuthCredentials {
  clientId: string;
  clientSecret: string;
}

export interface VerificationEmail {
  user: { id: string; email: string; name: string };
  /** Link the user opens to verify. Treat as a secret: do not log it in production. */
  url: string;
  token: string;
}

export interface AuthConfig {
  appName: string;
  secret: string;
  baseURL: string;
  trustedOrigins: string[];
  emailPassword: { enabled: boolean; requireEmailVerification: boolean; disableSignUp?: boolean };
  /**
   * Sends the email verification link. When set, a link is sent on sign-up and on a sign-in
   * attempt by an unverified user. Without it no verification email is sent.
   */
  sendVerificationEmail?: (data: VerificationEmail) => Promise<void>;
  socialProviders: { google?: OAuthCredentials; github?: OAuthCredentials };
  organizations: boolean;
  mfa: boolean;
  passkey: boolean;
  /** Cookie name prefix. Use a distinct value per app that shares a host (for example the admin app). */
  cookiePrefix?: string;
  /**
   * When set, Better Auth acts as the OAuth 2.1 provider for MCP clients (`@better-auth/mcp`).
   * `resource` is the public URL of the MCP endpoint. Issued tokens are bound to it.
   */
  mcp:
    | false
    | {
        loginPage: string;
        consentPage: string;
        resource: string;
        /** Scopes clients may request. Defaults to `DEFAULT_MCP_SCOPES` (identity plus `tools:*`). */
        scopes?: string[];
        /**
         * Transport used to fetch client metadata documents. Test only: `createAuth` throws if
         * this is set while `NODE_ENV` is `production`, because it replaces the default that
         * pins the resolved address and refuses private and loopback hosts (SSRF protection).
         */
        fetchClientMetadataResource?: typeof import("@better-auth/cimd/node").fetchClientMetadataResource;
      };
}

/** Sensible defaults. Override any part per product. */
export function defineAuthConfig(
  required: Pick<AuthConfig, "secret" | "baseURL">,
  overrides: Partial<AuthConfig> = {},
): AuthConfig {
  return {
    appName: "AgileSaaS",
    trustedOrigins: [required.baseURL],
    emailPassword: { enabled: true, requireEmailVerification: false },
    socialProviders: {},
    organizations: true,
    mfa: false,
    passkey: false,
    mcp: false,
    ...overrides,
    ...required,
  };
}

/** Derive an AuthConfig from validated env. Social providers need both id and secret. */
export function authConfigFromEnv(env: Env, overrides: Partial<AuthConfig> = {}): AuthConfig {
  const flags = featureFlags(env);
  const socialProviders: AuthConfig["socialProviders"] = {};
  if (flags.socialLogin) {
    if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
      socialProviders.google = {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
      };
    }
    if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) {
      socialProviders.github = {
        clientId: env.GITHUB_CLIENT_ID,
        clientSecret: env.GITHUB_CLIENT_SECRET,
      };
    }
  }
  return defineAuthConfig(
    { secret: env.BETTER_AUTH_SECRET, baseURL: env.BETTER_AUTH_URL },
    {
      socialProviders,
      organizations: flags.organizations,
      mfa: flags.mfa,
      passkey: flags.passkey,
      mcp: flags.mcp
        ? {
            loginPage: `${env.BETTER_AUTH_URL}/sign-in`,
            consentPage: `${env.BETTER_AUTH_URL}/consent`,
            resource: `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/mcp`,
          }
        : false,
      ...overrides,
    },
  );
}
