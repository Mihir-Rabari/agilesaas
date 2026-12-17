import { z } from "zod";

export const DEAL_STAGES = ["lead", "qualified", "proposal", "won", "lost"] as const;
export type DealStage = (typeof DEAL_STAGES)[number];

export const contactInput = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().email().optional(),
  phone: z.string().max(50).optional(),
  company: z.string().max(200).optional(),
  notes: z.string().max(5000).optional(),
});
export type ContactInput = z.infer<typeof contactInput>;

export const dealInput = z.object({
  title: z.string().trim().min(1).max(200),
  contactId: z.string().optional(),
  amount: z.number().nonnegative().default(0),
  currency: z.string().length(3).default("INR"),
  stage: z.enum(DEAL_STAGES).default("lead"),
});
export type DealInput = z.input<typeof dealInput>;

export interface Contact {
  id: string;
  organizationId: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  notes: string | null;
  createdAt: Date;
}

export interface Deal {
  id: string;
  organizationId: string;
  contactId: string | null;
  title: string;
  /** Decimal string, for example "1500.00". */
  amount: string;
  currency: string;
  stage: string;
  createdAt: Date;
}

/** Implement this to back the CRM with another system (HubSpot, Salesforce, ...). */
export interface CrmService {
  createContact(orgId: string, input: ContactInput): Promise<Contact>;
  listContacts(orgId: string, opts?: { limit?: number; search?: string }): Promise<Contact[]>;
  getContact(orgId: string, id: string): Promise<Contact | null>;
  updateContact(orgId: string, id: string, input: Partial<ContactInput>): Promise<Contact | null>;
  deleteContact(orgId: string, id: string): Promise<boolean>;
  createDeal(orgId: string, input: DealInput): Promise<Deal>;
  listDeals(orgId: string, opts?: { stage?: DealStage }): Promise<Deal[]>;
  moveDeal(orgId: string, id: string, stage: DealStage): Promise<Deal | null>;
}
