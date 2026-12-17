import { schema } from "@agilesaas/db";
import { desc } from "drizzle-orm";
import { DataTable, fmtDate } from "@/components/data-table";
import { getDb, requireAdmin } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "CRM" };

export default async function CrmPage() {
  await requireAdmin("crm");
  const { db } = getDb();
  const [contacts, deals] = await Promise.all([
    db.select().from(schema.crmContacts).orderBy(desc(schema.crmContacts.createdAt)).limit(100),
    db.select().from(schema.crmDeals).orderBy(desc(schema.crmDeals.createdAt)).limit(100),
  ]);
  return (
    <>
      <h1 className="text-2xl font-bold">CRM</h1>
      <h2 className="text-lg font-semibold">Contacts</h2>
      <DataTable
        columns={["Name", "Email", "Company", "Organization", "Created"]}
        rows={contacts.map((c) => [
          c.name,
          c.email,
          c.company,
          c.organizationId,
          fmtDate(c.createdAt),
        ])}
      />
      <h2 className="text-lg font-semibold">Deals</h2>
      <DataTable
        columns={["Title", "Stage", "Amount", "Currency", "Organization", "Created"]}
        rows={deals.map((d) => [
          d.title,
          d.stage,
          d.amount,
          d.currency,
          d.organizationId,
          fmtDate(d.createdAt),
        ])}
      />
    </>
  );
}
