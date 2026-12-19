import { schema } from "@agilesaas/db";
import { desc } from "drizzle-orm";
import { DataTable, fmtDate } from "@/components/data-table";
import { getDb, requireAdmin } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Organizations" };

export default async function OrganizationsPage() {
  await requireAdmin("organizations");
  const rows = await getDb()
    .db.select()
    .from(schema.organization)
    .orderBy(desc(schema.organization.createdAt))
    .limit(200);
  return (
    <>
      <h1 className="text-2xl font-bold">Organizations</h1>
      <DataTable
        columns={["Name", "Slug", "ID", "Created"]}
        rows={rows.map((o) => [o.name, o.slug, o.id, fmtDate(o.createdAt)])}
      />
    </>
  );
}
