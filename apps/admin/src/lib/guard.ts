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
  // The web app shares the user table and lets anyone register any email, so an unverified
  // account must never reach admin. Only a verified email (OAuth or set by an operator) counts.
  if (user.emailVerified !== true) return "forbidden";
  if (policy.requireMfa && !user.twoFactorEnabled) return "mfa_required";
  return "ok";
}
