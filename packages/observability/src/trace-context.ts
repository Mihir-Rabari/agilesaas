import { SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";

export interface TraceFields {
  trace_id?: string;
  span_id?: string;
  trace_flags?: string;
}

/** Trace fields of the active span, or an empty object when there is none. Used as the pino mixin. */
export function getTraceContext(): TraceFields {
  const span = trace.getActiveSpan();
  if (!span) return {};
  const ctx = span.spanContext();
  if (!trace.isSpanContextValid(ctx)) return {};
  return {
    trace_id: ctx.traceId,
    span_id: ctx.spanId,
    trace_flags: ctx.traceFlags.toString(16).padStart(2, "0"),
  };
}

/**
 * X-Ray trace id for a W3C trace id, for example `1-5759e988-bd862e3fe1be46a994272793`.
 * Use it to search the X-Ray console or to link from a log line.
 */
export function toXRayTraceId(traceId: string): string {
  return `1-${traceId.slice(0, 8)}-${traceId.slice(8)}`;
}

interface ResponseLike {
  statusCode: number;
  once(event: "close", listener: () => void): unknown;
}

/**
 * Run a plain `node:http` handler inside a server span that ends when the response closes. Next.js
 * traces its own requests, the MCP server uses this. A no-op without a registered tracer provider.
 */
export function traceHttp<T>(
  request: { method: string; path: string },
  res: ResponseLike,
  fn: () => Promise<T>,
): Promise<T> {
  return trace.getTracer("@agilesaas/observability").startActiveSpan(
    `${request.method} ${request.path}`,
    {
      kind: SpanKind.SERVER,
      attributes: { "http.request.method": request.method, "url.path": request.path },
    },
    (span) => {
      res.once("close", () => {
        span.setAttribute("http.response.status_code", res.statusCode);
        if (res.statusCode >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
        span.end();
      });
      return fn();
    },
  );
}
