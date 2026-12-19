import { getEnv } from "@agilesaas/config";
import { initTelemetry } from "@agilesaas/observability";

const env = getEnv();

/** Started here so the pg instrumentation is registered before the driver is loaded. */
export const shutdownTelemetry = initTelemetry({
  serviceName: `${env.SERVICE_NAME}-mcp`,
  endpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
});
