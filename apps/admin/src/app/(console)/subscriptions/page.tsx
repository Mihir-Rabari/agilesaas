import { schema } from "@agilesaas/db";
import { desc } from "drizzle-orm";
import { DataTable, fmtDate } from "@/components/data-table";
import { getDb, requireAdmin } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Subscriptions" };

export default async function SubscriptionsPage() {
  await requireAdmin("subscriptions");
  const rows = await getDb()
    .db.select()
    .from(schema.subscriptions)
    .orderBy(desc(schema.subscriptions.createdAt))
    .limit(200);
  return (
    <>
      <h1 className="text-2xl font-bold">Subscriptions</h1>
      <DataTable
        columns={["Organization", "Plan", "Status", "Provider", "Period end", "Created"]}
        rows={rows.map((s) => [
          s.organizationId,
          s.planId,
          s.status,
          s.provider,
          fmtDate(s.currentPeriodEnd),
          fmtDate(s.createdAt),
        ])}
      />
    </>
  );
}
