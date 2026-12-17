import { featureFlags } from "@agilesaas/config";
import { Badge } from "@agilesaas/ui";
import { DataTable } from "@/components/data-table";
import { getAdminEnv } from "@/lib/env";
import { requireAdmin } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Feature flags" };

export default async function FeatureFlagsPage() {
  await requireAdmin("feature-flags");
  const flags = featureFlags(getAdminEnv().base);
  return (
    <>
      <h1 className="text-2xl font-bold">Feature flags</h1>
      <p className="text-sm text-muted-foreground">
        Flags are read from environment variables (FEATURE_*). Change them in your deployment
        configuration and restart the services.
      </p>
      <DataTable
        columns={["Flag", "State"]}
        rows={Object.entries(flags).map(([name, on]) => [name, on ? "enabled" : "disabled"])}
      />
      <Badge variant="secondary">read-only</Badge>
    </>
  );
}
