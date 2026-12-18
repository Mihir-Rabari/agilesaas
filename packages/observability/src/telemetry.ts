import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { randomBytes } from "node:crypto";

export interface TelemetryOptions {
  serviceName: string;
  /**
   * OTLP base endpoint. In ECS this is the ADOT collector sidecar, http://localhost:4318.
   * Telemetry is a no-op when unset.
   */
  endpoint?: string;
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

/** Start OpenTelemetry tracing. Returns a shutdown function. No-op without an endpoint. */
export function initTelemetry(opts: TelemetryOptions): () => Promise<void> {
  if (!opts.endpoint) return async () => {};
  const sdk = new NodeSDK({
    serviceName: opts.serviceName,
    idGenerator: xrayIdGenerator,
    traceExporter: new OTLPTraceExporter({ url: `${opts.endpoint.replace(/\/$/, "")}/v1/traces` }),
  });
  sdk.start();
  return () => sdk.shutdown();
}
