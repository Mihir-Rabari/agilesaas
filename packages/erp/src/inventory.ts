import { schema, type AnyDatabase } from "@agilesaas/db";
import { and, eq, gte, sql } from "drizzle-orm";

const { erpInventoryItems } = schema;

/** SCAFFOLD: SKU quantities only. No warehouses, lots or movements ledger. */
export class InventoryService {
  constructor(private db: AnyDatabase) {}

  async upsertItem(orgId: string, sku: string, name: string) {
    const [row] = await this.db
      .insert(erpInventoryItems)
      .values({ organizationId: orgId, sku, name })
      .onConflictDoUpdate({
        target: [erpInventoryItems.organizationId, erpInventoryItems.sku],
        set: { name },
      })
      .returning();
    return row!;
  }

  /** Atomically adjust stock. Rejects adjustments that would make quantity negative. */
  async adjust(orgId: string, sku: string, delta: number) {
    if (!Number.isInteger(delta)) throw new Error("delta must be an integer");
    const where = and(
      eq(erpInventoryItems.organizationId, orgId),
      eq(erpInventoryItems.sku, sku),
      gte(sql`${erpInventoryItems.quantity} + ${delta}`, 0),
    );
    const [row] = await this.db
      .update(erpInventoryItems)
      .set({ quantity: sql`${erpInventoryItems.quantity} + ${delta}` })
      .where(where)
      .returning();
    if (!row) throw new Error("Unknown SKU or insufficient stock");
    return row;
  }

  list(orgId: string) {
    return this.db
      .select()
      .from(erpInventoryItems)
      .where(eq(erpInventoryItems.organizationId, orgId));
  }
}
