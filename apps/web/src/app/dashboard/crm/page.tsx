import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { DEAL_STAGES, DrizzleCrm } from "@agilesaas/crm";
import {
  Badge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@agilesaas/ui";
import { CrmContactForm } from "@/components/crm-contact-form";
import { DealStageSelect } from "@/components/deal-stage-select";
import { WRITE_ROLES, hasRole, resolveOrg } from "@/lib/org-auth";
import { getDb } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "CRM" };

export default async function CrmPage() {
  const ctx = await resolveOrg(await headers());
  if (!ctx || ctx === "forbidden") notFound();
  const canWrite = hasRole(ctx.role, WRITE_ROLES);
  const crm = new DrizzleCrm(getDb().db);
  const [contacts, deals] = await Promise.all([
    crm.listContacts(ctx.orgId),
    crm.listDeals(ctx.orgId),
  ]);

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">CRM</h1>
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Contacts</h2>
        <CrmContactForm />
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Company</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {contacts.map((c) => (
              <TableRow key={c.id}>
                <TableCell>{c.name}</TableCell>
                <TableCell>{c.email ?? ""}</TableCell>
                <TableCell>{c.company ?? ""}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Deals</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Title</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Stage</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {deals.map((d) => (
              <TableRow key={d.id}>
                <TableCell>{d.title}</TableCell>
                <TableCell>
                  {d.currency} {d.amount}
                </TableCell>
                <TableCell>
                  {canWrite ? (
                    <DealStageSelect id={d.id} stage={d.stage} stages={DEAL_STAGES} />
                  ) : (
                    <Badge>{d.stage}</Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
