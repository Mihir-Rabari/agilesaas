export interface AuditEvent {
  actorId?: string;
  orgId?: string;
  action: string;
  resource?: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
  at?: Date;
}

export interface AuditSink {
  write(event: Required<Pick<AuditEvent, "action" | "at">> & AuditEvent): Promise<void>;
}

const SENSITIVE = /(password|secret|token|authorization|api[_-]?key|cookie)/i;

/** Recursively redact values whose key looks sensitive. */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([k, v]) => [
      k,
      SENSITIVE.test(k) ? "[REDACTED]" : redact(v, depth + 1),
    ]),
  );
}

export class AuditLogger {
  constructor(private sink: AuditSink) {}

  async log(event: AuditEvent): Promise<void> {
    await this.sink.write({
      ...event,
      at: event.at ?? new Date(),
      metadata: event.metadata ? (redact(event.metadata) as Record<string, unknown>) : undefined,
    });
  }
}

/** Useful for tests and local dev. */
export class MemoryAuditSink implements AuditSink {
  events: Parameters<AuditSink["write"]>[0][] = [];
  async write(event: Parameters<AuditSink["write"]>[0]): Promise<void> {
    this.events.push(event);
  }
}
