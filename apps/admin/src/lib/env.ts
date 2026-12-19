import { parseEnv, type Env } from "@agilesaas/config";
import { z } from "zod";
import { splitList } from "./ip";

const adminSchema = z.object({
  ADMIN_AUTH_SECRET: z.string().min(32, "ADMIN_AUTH_SECRET must be at least 32 characters"),
  ADMIN_URL: z.string().url().default("http://localhost:3001"),
  ADMIN_EMAILS: z.string().default(""),
  ADMIN_IP_ALLOWLIST: z.string().default(""),
  ADMIN_REQUIRE_MFA: z.enum(["true", "false", "1", "0", ""]).default(""),
});

export interface AdminPolicy {
  /** Lower-cased emails that may use the admin app. Empty denies everyone. */
  adminEmails: string[];
  /** IPs or IPv4 CIDRs. Empty disables the IP check. */
  ipAllowlist: string[];
  requireMfa: boolean;
}

export interface AdminEnv {
  base: Env;
  url: string;
  policy: AdminPolicy;
}

/**
 * The admin app has its own secret and URL, so a leaked web secret cannot mint admin sessions.
 * Everything else (database, feature flags) comes from the shared base env.
 */
export function parseAdminEnv(source: Record<string, string | undefined> = process.env): AdminEnv {
  const admin = adminSchema.parse(source);
  const base = parseEnv({
    ...source,
    BETTER_AUTH_SECRET: admin.ADMIN_AUTH_SECRET,
    BETTER_AUTH_URL: admin.ADMIN_URL,
  });
  return {
    base,
    url: admin.ADMIN_URL,
    policy: {
      adminEmails: splitList(admin.ADMIN_EMAILS).map((e) => e.toLowerCase()),
      ipAllowlist: splitList(admin.ADMIN_IP_ALLOWLIST),
      // Unset means on in production, off elsewhere. An explicit value always wins.
      requireMfa:
        admin.ADMIN_REQUIRE_MFA === ""
          ? base.NODE_ENV === "production"
          : admin.ADMIN_REQUIRE_MFA === "true" || admin.ADMIN_REQUIRE_MFA === "1",
    },
  };
}

let cached: AdminEnv | undefined;
export function getAdminEnv(): AdminEnv {
  cached ??= parseAdminEnv();
  return cached;
}
