import { schema, type AnyDatabase } from "@agilesaas/db";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import {
  DEAL_STAGES,
  contactInput,
  dealInput,
  type Contact,
  type ContactInput,
  type CrmService,
  type Deal,
  type DealInput,
  type DealStage,
} from "./types";

const { crmContacts, crmDeals } = schema;

/** Built-in DB-backed CRM. Every query is scoped by organization id. */
export class DrizzleCrm implements CrmService {
  constructor(private db: AnyDatabase) {}

  async createContact(orgId: string, input: ContactInput): Promise<Contact> {
    const data = contactInput.parse(input);
    const [row] = await this.db
      .insert(crmContacts)
      .values({ ...data, organizationId: orgId })
      .returning();
    return row!;
  }

  listContacts(orgId: string, opts: { limit?: number; search?: string } = {}): Promise<Contact[]> {
    const search = opts.search?.trim();
    const where = search
      ? and(
          eq(crmContacts.organizationId, orgId),
          or(
            ilike(crmContacts.name, `%${escapeLike(search)}%`),
            ilike(crmContacts.email, `%${escapeLike(search)}%`),
          ),
        )
      : eq(crmContacts.organizationId, orgId);
    return this.db
      .select()
      .from(crmContacts)
      .where(where)
      .orderBy(desc(crmContacts.createdAt))
      .limit(Math.min(opts.limit ?? 50, 200));
  }

  async getContact(orgId: string, id: string): Promise<Contact | null> {
    const [row] = await this.db
      .select()
      .from(crmContacts)
      .where(and(eq(crmContacts.organizationId, orgId), eq(crmContacts.id, id)));
    return row ?? null;
  }

  async updateContact(
    orgId: string,
    id: string,
    input: Partial<ContactInput>,
  ): Promise<Contact | null> {
    const data = contactInput.partial().parse(input);
    if (Object.keys(data).length === 0) return this.getContact(orgId, id);
    const [row] = await this.db
      .update(crmContacts)
      .set(data)
      .where(and(eq(crmContacts.organizationId, orgId), eq(crmContacts.id, id)))
      .returning();
    return row ?? null;
  }

  async deleteContact(orgId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(crmContacts)
      .where(and(eq(crmContacts.organizationId, orgId), eq(crmContacts.id, id)))
      .returning({ id: crmContacts.id });
    return rows.length > 0;
  }

  async createDeal(orgId: string, input: DealInput): Promise<Deal> {
    const data = dealInput.parse(input);
    if (data.contactId && !(await this.getContact(orgId, data.contactId))) {
      throw new Error("Contact not found in this organization");
    }
    const [row] = await this.db
      .insert(crmDeals)
      .values({ ...data, amount: data.amount.toFixed(2), organizationId: orgId })
      .returning();
    return row!;
  }

  listDeals(orgId: string, opts: { stage?: DealStage } = {}): Promise<Deal[]> {
    const where = opts.stage
      ? and(eq(crmDeals.organizationId, orgId), eq(crmDeals.stage, opts.stage))
      : eq(crmDeals.organizationId, orgId);
    return this.db.select().from(crmDeals).where(where).orderBy(desc(crmDeals.createdAt));
  }

  async moveDeal(orgId: string, id: string, stage: DealStage): Promise<Deal | null> {
    if (!DEAL_STAGES.includes(stage)) throw new Error(`Invalid stage: ${stage}`);
    const [row] = await this.db
      .update(crmDeals)
      .set({ stage })
      .where(and(eq(crmDeals.organizationId, orgId), eq(crmDeals.id, id)))
      .returning();
    return row ?? null;
  }
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}
