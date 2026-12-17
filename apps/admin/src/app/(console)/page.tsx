import { schema } from "@agilesaas/db";
import { Card, CardDescription, CardHeader, CardTitle } from "@agilesaas/ui";
import { count } from "drizzle-orm";
import { getDb, requireAdmin } from "@/lib/server";

export const dynamic = "force-dynamic";

export default async function Overview() {
  await requireAdmin("overview");
  const { db } = getDb();
  const [users, orgs, subs, contacts] = await Promise.all([
    db.select({ n: count() }).from(schema.user),
    db.select({ n: count() }).from(schema.organization),
    db.select({ n: count() }).from(schema.subscriptions),
    db.select({ n: count() }).from(schema.crmContacts),
  ]);
  const stats = [
    { label: "Users", value: users[0]?.n ?? 0 },
    { label: "Organizations", value: orgs[0]?.n ?? 0 },
    { label: "Subscriptions", value: subs[0]?.n ?? 0 },
    { label: "CRM contacts", value: contacts[0]?.n ?? 0 },
  ];
  return (
    <>
      <h1 className="text-2xl font-bold">Overview</h1>
      <div className="grid gap-4 md:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardHeader>
              <CardDescription>{s.label}</CardDescription>
              <CardTitle className="text-3xl">{s.value}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>
    </>
  );
}
