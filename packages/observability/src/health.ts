export type CheckResult = { ok: boolean; detail?: string };
export type HealthCheck = () => Promise<CheckResult | boolean>;

export interface HealthReport {
  status: "ok" | "degraded";
  uptimeSeconds: number;
  checks: Record<string, CheckResult>;
}

/** Liveness: process is up. No dependency checks. */
export function liveness(): Response {
  return Response.json({ status: "ok" });
}

/** Readiness: runs checks (db, redis, ...) and returns 503 if any fail. */
export async function readiness(
  checks: Record<string, HealthCheck> = {},
  timeoutMs = 2000,
): Promise<Response> {
  const entries = await Promise.all(
    Object.entries(checks).map(async ([name, fn]): Promise<[string, CheckResult]> => {
      try {
        const r = await Promise.race([
          fn(),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), timeoutMs)),
        ]);
        return [name, typeof r === "boolean" ? { ok: r } : r];
      } catch (e) {
        return [name, { ok: false, detail: e instanceof Error ? e.message : "error" }];
      }
    }),
  );
  const results = Object.fromEntries(entries);
  const ok = entries.every(([, r]) => r.ok);
  const body: HealthReport = {
    status: ok ? "ok" : "degraded",
    uptimeSeconds: Math.round(process.uptime()),
    checks: results,
  };
  return Response.json(body, { status: ok ? 200 : 503 });
}
