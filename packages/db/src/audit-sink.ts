import type { AnyDatabase } from "./client";
import { auditLog } from "./schema";

interface AuditEventLike {
  actorId?: string;
  orgId?: string;
  action: string;
  resource?: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
  at: Date;
}

/** Implements the AuditSink interface from @agilesaas/security using the audit_log table. */
export class DrizzleAuditSink {
  constructor(private db: AnyDatabase) {}

  async write(e: AuditEventLike): Promise<void> {
    await this.db.insert(auditLog).values({
      organizationId: e.orgId,
      actorId: e.actorId,
      action: e.action,
      resource: e.resource,
      resourceId: e.resourceId,
      metadata: e.metadata,
      ip: e.ip,
      createdAt: e.at,
    });
  }
}
