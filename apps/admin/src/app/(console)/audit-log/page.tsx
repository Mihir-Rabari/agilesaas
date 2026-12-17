import { schema } from "@agilesaas/db";
import { desc } from "drizzle-orm";
import { DataTable, fmtDate } from "@/components/data-table";
import { getDb, requireAdmin } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Audit log" };

export default async function AuditLogPage() {
  await requireAdmin("audit-log");
  const rows = await getDb()
    .db.select()
    .from(schema.auditLog)
    .orderBy(desc(schema.auditLog.createdAt))
    .limit(200);
  return (
    <>
      <h1 className="text-2xl font-bold">Audit log</h1>
      <DataTable
        columns={["Time (UTC)", "Actor", "Action", "Resource", "Resource ID", "IP"]}
        rows={rows.map((r) => [
          fmtDate(r.createdAt),
          r.actorId,
          r.action,
          r.resource,
          r.resourceId,
          r.ip,
        ])}
      />
    </>
  );
}
