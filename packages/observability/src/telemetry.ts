import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";

export interface TelemetryOptions {
  serviceName: string;
  /** OTLP base endpoint, e.g. http://localhost:4318. Telemetry is a no-op when unset. */
  endpoint?: string;
}

/** Start OpenTelemetry tracing. Returns a shutdown function. No-op without an endpoint. */
export function initTelemetry(opts: TelemetryOptions): () => Promise<void> {
  if (!opts.endpoint) return async () => {};
  const sdk = new NodeSDK({
    serviceName: opts.serviceName,
    traceExporter: new OTLPTraceExporter({ url: `${opts.endpoint.replace(/\/$/, "")}/v1/traces` }),
  });
  sdk.start();
  return () => sdk.shutdown();
}
