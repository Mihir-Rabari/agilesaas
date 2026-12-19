/**
 * Runs once when the Next server starts. Refuses to boot with a configuration that would
 * otherwise fail on the first sign-in request. Skipped during `next build`, which has no
 * production environment variables.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { getEnv } = await import("@agilesaas/config");
  const { assertProductionMail } = await import("./lib/auth-options");
  const env = getEnv();
  assertProductionMail(env);
  await startObservability(env);
}

async function startObservability(env: ReturnType<typeof import("@agilesaas/config").getEnv>) {
  const { createLogger, initTelemetry, installProcessErrorHandlers } =
    await import("@agilesaas/observability");
  // Traces go to the ADOT collector sidecar when OTEL_EXPORTER_OTLP_ENDPOINT is set.
  initTelemetry({ serviceName: env.SERVICE_NAME, endpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT });
  if (env.OTEL_EXPORTER_OTLP_ENDPOINT) {
    const { registerAiTelemetry } = await import("@agilesaas/ai");
    registerAiTelemetry();
  }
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
