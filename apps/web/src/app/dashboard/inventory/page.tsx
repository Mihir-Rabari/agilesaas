import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { InventoryService } from "@agilesaas/erp";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@agilesaas/ui";
import { InventoryAdjust, InventoryForm } from "@/components/inventory-form";
import { WRITE_ROLES, hasRole, resolveOrg } from "@/lib/org-auth";
import { getDb } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Inventory" };

export default async function InventoryPage() {
  const ctx = await resolveOrg(await headers());
  if (!ctx || ctx === "forbidden") notFound();
  const canWrite = hasRole(ctx.role, WRITE_ROLES);
  const items = await new InventoryService(getDb().db).list(ctx.orgId);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Inventory</h1>
      {canWrite && <InventoryForm />}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>SKU</TableHead>
            <TableHead>Name</TableHead>
            <TableHead>Quantity</TableHead>
            {canWrite && <TableHead>Adjust</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((i) => (
            <TableRow key={i.id}>
              <TableCell>{i.sku}</TableCell>
              <TableCell>{i.name}</TableCell>
              <TableCell>{i.quantity}</TableCell>
              {canWrite && (
                <TableCell>
                  <InventoryAdjust sku={i.sku} />
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
