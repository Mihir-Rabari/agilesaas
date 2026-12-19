import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { InvoiceService } from "@agilesaas/erp";
import {
  Badge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@agilesaas/ui";
import { InvoiceForm } from "@/components/invoice-form";
import { InvoiceActions } from "@/components/invoice-actions";
import { WRITE_ROLES, hasRole, resolveOrg } from "@/lib/org-auth";
import { getDb } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invoices" };

export default async function InvoicesPage() {
  const ctx = await resolveOrg(await headers());
  if (!ctx || ctx === "forbidden") notFound();
  const canWrite = hasRole(ctx.role, WRITE_ROLES);
  const invoices = await new InvoiceService(getDb().db).list(ctx.orgId);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Invoices</h1>
      <InvoiceForm />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Number</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Tax</TableHead>
            <TableHead>Total</TableHead>
            <TableHead>Paid</TableHead>
            <TableHead>Outstanding</TableHead>
            <TableHead>PDF</TableHead>
            {canWrite && <TableHead>Actions</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {invoices.map((i) => (
            <TableRow key={i.id}>
              <TableCell>{i.number}</TableCell>
              <TableCell>
                <Badge>{i.status}</Badge>
              </TableCell>
              <TableCell>
                {i.currency} {i.taxTotal}
              </TableCell>
              <TableCell>
                {i.currency} {i.total}
              </TableCell>
              <TableCell>
                {i.currency} {i.paid}
              </TableCell>
              <TableCell>
                {i.currency} {i.outstanding}
              </TableCell>
              <TableCell>
                <a className="underline" href={`/api/erp/invoices/${i.id}/pdf`}>
                  Download
                </a>
              </TableCell>
              {canWrite && (
                <TableCell>
                  <InvoiceActions id={i.id} status={i.status} />
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
