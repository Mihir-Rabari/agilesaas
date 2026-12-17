import type { AdminPolicy } from "./env";

export type AccessDecision = "ok" | "forbidden" | "mfa_required";

export interface AdminUser {
  email: string;
  emailVerified?: boolean;
  twoFactorEnabled?: boolean | null;
}

/** Pure admin role check: allowlisted email, then optional MFA enforcement. */
export function decideAccess(user: AdminUser, policy: AdminPolicy): AccessDecision {
  if (!policy.adminEmails.includes(user.email.toLowerCase())) return "forbidden";
  if (policy.requireMfa && !user.twoFactorEnabled) return "mfa_required";
  return "ok";
}
