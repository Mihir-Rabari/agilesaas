import { ensurePersonalOrg, schema } from "@agilesaas/db";
import { and, eq } from "drizzle-orm";
import { getDb, getSession, rateLimit } from "@/lib/server";

export interface OrgContext {
  userId: string;
  orgId: string;
  role: string;
}

/** Member roles that may create CRM and ERP records. Other roles are read-only. */
export const WRITE_ROLES = ["owner", "admin"] as const;

/** Better Auth stores several roles as one comma-separated string. */
export function hasRole(role: string, allowed: readonly string[]): boolean {
  return role.split(",").some((r) => allowed.includes(r.trim()));
}

/**
 * Resolves the signed-in user and their active organization, and confirms the user is a member
 * of it. Users without an active organization fall back to their personal one. Returns null when
 * there is no session, and `forbidden` when the active organization is not one the user belongs to.
 */
export async function resolveOrg(headers: Headers): Promise<OrgContext | "forbidden" | null> {
  const session = await getSession(headers);
  if (!session) return null;
  const db = getDb().db;
  // The organization plugin adds activeOrganizationId. The plugin list is built at runtime, so
  // the session type does not carry it.
  const { activeOrganizationId } = session.session as { activeOrganizationId?: string | null };
  const orgId = activeOrganizationId ?? (await ensurePersonalOrg(db, session.user));
  const [membership] = await db
    .select({ id: schema.member.id, role: schema.member.role })
    .from(schema.member)
    .where(and(eq(schema.member.organizationId, orgId), eq(schema.member.userId, session.user.id)))
    .limit(1);
  return membership ? { userId: session.user.id, orgId, role: membership.role } : "forbidden";
}

/**
 * Guard for org-scoped API routes: 401 without a session, 403 for an organization the user is
 * not a member of (or, when `roles` is given, whose member role is not one of them), 429 when
 * over the per-user limit. Returns the context or a Response to send.
 */
export async function requireOrg(
  req: Request,
  name: string,
  opts: { limit: number; windowMs: number } = { limit: 60, windowMs: 60_000 },
  roles?: readonly string[],
): Promise<OrgContext | Response> {
  const ctx = await resolveOrg(req.headers);
  if (!ctx) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (ctx === "forbidden") return Response.json({ error: "forbidden" }, { status: 403 });
  if (roles && !hasRole(ctx.role, roles)) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  const limited = await rateLimit(req, name, opts, `user:${ctx.userId}`);
  return limited ?? ctx;
}

export async function readJson(req: Request): Promise<unknown> {
  return req.json().catch(() => null);
}
