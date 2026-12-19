import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { PgInstrumentation } from "@opentelemetry/instrumentation-pg";
import type { ReadableSpan, SpanExporter, TimedEvent } from "@opentelemetry/sdk-trace";
import { randomBytes } from "node:crypto";

export interface TelemetryOptions {
  serviceName: string;
  /**
   * OTLP base endpoint. In ECS this is the ADOT collector sidecar, http://localhost:4318.
   * Telemetry is a no-op when unset.
   */
  endpoint?: string;
  /** Replaces the OTLP exporter. Tests use it to read spans from memory. */
  traceExporter?: SpanExporter;
}

/**
 * Trace ids that start with the epoch seconds, the layout AWS X-Ray requires. The collector's
 * awsxray exporter drops traces whose ids do not follow it.
 */
export const xrayIdGenerator = {
  generateTraceId(): string {
    const seconds = Math.floor(Date.now() / 1000)
      .toString(16)
      .padStart(8, "0");
    return seconds + randomBytes(12).toString("hex");
  },
  generateSpanId(): string {
    let id = randomBytes(8).toString("hex");
    while (/^0+$/.test(id)) id = randomBytes(8).toString("hex");
    return id;
  },
};

/**
 * One span per Postgres query and per pool checkout. The span carries the SQL text with its
 * `$1` placeholders and never the bound values (`enhancedDatabaseReporting` stays false). The
 * response hook is not set, so rows are not recorded either.
 */
export function pgInstrumentation(): PgInstrumentation {
  return new PgInstrumentation({ enhancedDatabaseReporting: false, requireParentSpan: false });
}

const QUERY_PARAMS = /(\bparams: )[\s\S]*$/;
const scrub = (text: string) => text.replace(QUERY_PARAMS, "$1[redacted]");

function scrubEvent(event: TimedEvent): TimedEvent {
  const attrs = event.attributes;
  if (!attrs) return event;
  const out = { ...attrs };
  for (const key of ["exception.message", "exception.stacktrace"]) {
    const value = out[key];
    if (typeof value === "string") out[key] = scrub(value);
  }
  return { ...event, attributes: out };
}

/**
 * Drizzle errors read `Failed query: <sql>\nparams: <values>`. Libraries that trace their own
 * calls (Better Auth does) copy that message into the span status and exception event, so the
 * bound values, such as a user's email, would reach X-Ray. This exporter cuts everything after
 * `params: ` in those fields before export.
 */
export function redactQueryParams(exporter: SpanExporter): SpanExporter {
  const redact = (span: ReadableSpan): ReadableSpan =>
    Object.create(span, {
      status: {
        value: span.status.message
          ? { ...span.status, message: scrub(span.status.message) }
          : span.status,
      },
      events: { value: span.events.map(scrubEvent) },
    });
  return {
    export: (spans, done) => exporter.export(spans.map(redact), done),
    shutdown: () => exporter.shutdown(),
    forceFlush: async () => exporter.forceFlush?.(),
  };
}

/** Start OpenTelemetry tracing. Returns a shutdown function. No-op without an endpoint. */
export function initTelemetry(opts: TelemetryOptions): () => Promise<void> {
  if (!opts.endpoint) return async () => {};
  const sdk = new NodeSDK({
    serviceName: opts.serviceName,
    idGenerator: xrayIdGenerator,
    traceExporter: redactQueryParams(
      opts.traceExporter ??
        new OTLPTraceExporter({ url: `${opts.endpoint.replace(/\/$/, "")}/v1/traces` }),
    ),
    instrumentations: [pgInstrumentation()],
    // The collector sidecar only has a traces pipeline. Without these the SDK would also push
    // OTLP metrics (the pg instrumentation records query durations) and logs to it.
    metricReaders: [],
    logRecordProcessors: [],
  });
  sdk.start();
  return () => sdk.shutdown();
}
