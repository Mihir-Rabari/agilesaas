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
  assertProductionMail(getEnv());
}
