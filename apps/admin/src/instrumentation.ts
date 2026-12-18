/** Runs once when the Next server starts. Starts tracing and process-level error logging. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { getAdminEnv } = await import("./lib/env");
  const { createLogger, initTelemetry, installProcessErrorHandlers } =
    await import("@agilesaas/observability");
  const env = getAdminEnv().base;
  // Traces go to the ADOT collector sidecar when OTEL_EXPORTER_OTLP_ENDPOINT is set.
  initTelemetry({ serviceName: env.SERVICE_NAME, endpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT });
  if (env.NODE_ENV === "production") {
    installProcessErrorHandlers(createLogger({ service: env.SERVICE_NAME, level: env.LOG_LEVEL }));
  }
}

/** Next.js calls this for errors in routes, server components and actions. */
export async function onRequestError(
  error: unknown,
  request: { path: string; method: string },
  context: { routePath?: string; routeType?: string; routerKind?: string },
): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { createLogger, logRequestError } = await import("@agilesaas/observability");
  logRequestError(createLogger(), error, request, context);
}
