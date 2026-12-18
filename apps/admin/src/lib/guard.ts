import type { AdminPolicy } from "./env";

export type AccessDecision = "ok" | "forbidden" | "mfa_required";

export interface AdminUser {
  email: string;
  emailVerified?: boolean;
  /** Database `user.role`. Only `admin` passes. */
  role?: string | null;
  twoFactorEnabled?: boolean | null;
}

/** Pure admin check: allowlisted email, verified email, admin role, then optional MFA. */
export function decideAccess(user: AdminUser, policy: AdminPolicy): AccessDecision {
  if (!policy.adminEmails.includes(user.email.toLowerCase())) return "forbidden";
  // The web app shares the user table and lets anyone register any email, so an unverified
  // account must never reach admin. Only a verified email (OAuth or set by an operator) counts.
  if (user.emailVerified !== true) return "forbidden";
  // The allowlist is defense in depth. The role is granted by an operator (bootstrap-admin), so
  // editing ADMIN_EMAILS alone does not make someone an admin.
  if (user.role !== "admin") return "forbidden";
  if (policy.requireMfa && !user.twoFactorEnabled) return "mfa_required";
  return "ok";
}
