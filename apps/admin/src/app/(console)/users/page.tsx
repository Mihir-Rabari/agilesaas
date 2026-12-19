import { schema } from "@agilesaas/db";
import { desc } from "drizzle-orm";
import { DataTable, fmtDate } from "@/components/data-table";
import { getDb, requireAdmin } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Users" };

export default async function UsersPage() {
  await requireAdmin("users");
  const rows = await getDb()
    .db.select()
    .from(schema.user)
    .orderBy(desc(schema.user.createdAt))
    .limit(200);
  return (
    <>
      <h1 className="text-2xl font-bold">Users</h1>
      <DataTable
        columns={["Name", "Email", "Verified", "2FA", "Created"]}
        rows={rows.map((u) => [
          u.name,
          u.email,
          u.emailVerified ? "yes" : "no",
          u.twoFactorEnabled ? "yes" : "no",
          fmtDate(u.createdAt),
        ])}
      />
    </>
  );
}
