import { schema, type AnyDatabase } from "@agilesaas/db";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

const { ledgerAccounts, ledgerEntries, ledgerLines } = schema;

export const ACCOUNT_TYPES = ["asset", "liability", "equity", "revenue", "expense"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

const minor = z.number().int().nonnegative();

export const postingInput = z.object({
  memo: z.string().min(1).max(500),
  currency: z.string().length(3).default("INR"),
  reference: z.string().max(200).optional(),
  lines: z
    .array(
      z.object({
        /** Account code, unique per organization. */
        account: z.string().min(1),
        debit: minor.default(0),
        credit: minor.default(0),
      }),
    )
    .min(2),
});
export type PostingInput = z.input<typeof postingInput>;

/** Throws unless debits equal credits and each line has exactly one positive side. */
export function assertBalanced(lines: { debit: number; credit: number }[]): void {
  let debit = 0;
  let credit = 0;
  for (const l of lines) {
    if (l.debit > 0 === l.credit > 0) {
      throw new Error("Each line needs exactly one of debit or credit above zero");
    }
    debit += l.debit;
    credit += l.credit;
  }
  if (debit !== credit) throw new Error(`Entry does not balance: debit ${debit}, credit ${credit}`);
}

/** Walks the cause chain for a unique violation (SQLSTATE 23505) on the reversal_of index. */
export function isReversalConflict(err: unknown): boolean {
  for (
    let e = err as Record<string, unknown> | undefined, i = 0;
    e && i < 5;
    i++, e = e.cause as never
  ) {
    if (
      e.code === "23505" &&
      (e.constraint === "ledger_entries_reversal_of_idx" ||
        e.constraint_name === "ledger_entries_reversal_of_idx")
    )
      return true;
  }
  return false;
}

export interface TrialBalanceRow {
  code: string;
  name: string;
  type: AccountType;
  debit: number;
  credit: number;
  /** Signed by normal side: positive for the account's usual direction. */
  balance: number;
}

/** Append-only double-entry ledger. Entries are never edited, reverse them instead. */
export class LedgerService {
  constructor(private db: AnyDatabase) {}

  async createAccount(orgId: string, code: string, name: string, type: AccountType) {
    if (!ACCOUNT_TYPES.includes(type)) throw new Error(`Unknown account type ${type}`);
    const [row] = await this.db
      .insert(ledgerAccounts)
      .values({ organizationId: orgId, code, name, type })
      .returning();
    return row!;
  }

  /** Create the account when the organization does not have it yet. Safe under concurrency. */
  async ensureAccount(
    orgId: string,
    code: string,
    name: string,
    type: AccountType,
    db: AnyDatabase = this.db,
  ) {
    await db
      .insert(ledgerAccounts)
      .values({ organizationId: orgId, code, name, type })
      .onConflictDoNothing();
  }

  /** Post a balanced entry atomically. */
  async post(orgId: string, input: PostingInput) {
    return this.db.transaction((tx) => this.postIn(tx as unknown as AnyDatabase, orgId, input));
  }

  /**
   * Post inside a caller-owned transaction, so the entry commits or rolls back together with
   * the caller's other writes.
   */
  postWithin(tx: AnyDatabase, orgId: string, input: PostingInput) {
    return this.postIn(tx, orgId, input);
  }

  private async postIn(tx: AnyDatabase, orgId: string, input: PostingInput, reversalOf?: string) {
    const data = postingInput.parse(input);
    assertBalanced(data.lines);
    const codes = [...new Set(data.lines.map((l) => l.account))];
    const accounts = await tx
      .select()
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.organizationId, orgId), inArray(ledgerAccounts.code, codes)));
    const byCode = new Map(accounts.map((a) => [a.code, a.id]));
    for (const c of codes) if (!byCode.has(c)) throw new Error(`Unknown account ${c}`);
    const [entry] = await tx
      .insert(ledgerEntries)
      .values({
        organizationId: orgId,
        memo: data.memo,
        currency: data.currency,
        reference: data.reference,
        reversalOf,
      })
      .returning();
    await tx.insert(ledgerLines).values(
      data.lines.map((l) => ({
        entryId: entry!.id,
        accountId: byCode.get(l.account)!,
        debit: l.debit,
        credit: l.credit,
      })),
    );
    return entry!;
  }

  /**
   * Reverse an entry by posting the opposite sides. An entry can be reversed once: a second
   * call throws. The unique index on `reversal_of` backs this up when two calls race.
   */
  async reverse(orgId: string, entryId: string) {
    return this.db.transaction(async (rawTx) => {
      const tx = rawTx as unknown as AnyDatabase;
      const [entry] = await tx
        .select()
        .from(ledgerEntries)
        .where(and(eq(ledgerEntries.organizationId, orgId), eq(ledgerEntries.id, entryId)));
      if (!entry) throw new Error("Unknown entry");
      const [already] = await tx
        .select({ id: ledgerEntries.id })
        .from(ledgerEntries)
        .where(eq(ledgerEntries.reversalOf, entryId));
      if (already) throw new Error("Entry is already reversed");
      const lines = await tx
        .select({
          code: ledgerAccounts.code,
          debit: ledgerLines.debit,
          credit: ledgerLines.credit,
        })
        .from(ledgerLines)
        .innerJoin(ledgerAccounts, eq(ledgerLines.accountId, ledgerAccounts.id))
        .where(eq(ledgerLines.entryId, entryId));
      try {
        return await this.postIn(
          tx,
          orgId,
          {
            memo: `Reversal of: ${entry.memo}`,
            currency: entry.currency,
            reference: entry.id,
            lines: lines.map((l) => ({ account: l.code, debit: l.credit, credit: l.debit })),
          },
          entry.id,
        );
      } catch (err) {
        if (isReversalConflict(err)) {
          throw new Error("Entry is already reversed", { cause: err });
        }
        throw err;
      }
    });
  }

  /** Balances for one currency (default INR). Amounts in different currencies never mix. */
  async trialBalance(orgId: string, currency = "INR"): Promise<TrialBalanceRow[]> {
    const rows = await this.db
      .select({
        code: ledgerAccounts.code,
        name: ledgerAccounts.name,
        type: ledgerAccounts.type,
        debit: sql<number>`coalesce(sum(${ledgerLines.debit}) filter (where ${ledgerEntries.currency} = ${currency}), 0)::float8`,
        credit: sql<number>`coalesce(sum(${ledgerLines.credit}) filter (where ${ledgerEntries.currency} = ${currency}), 0)::float8`,
      })
      .from(ledgerAccounts)
      .leftJoin(ledgerLines, eq(ledgerLines.accountId, ledgerAccounts.id))
      .leftJoin(ledgerEntries, eq(ledgerEntries.id, ledgerLines.entryId))
      .where(eq(ledgerAccounts.organizationId, orgId))
      .groupBy(ledgerAccounts.id)
      .orderBy(ledgerAccounts.code);
    return rows.map((r) => {
      const type = r.type as AccountType;
      const debitNormal = type === "asset" || type === "expense";
      return {
        ...r,
        type,
        balance: debitNormal ? r.debit - r.credit : r.credit - r.debit,
      };
    });
  }

  /** True when debits equal credits within every currency the organization has posted in. */
  async isBalanced(orgId: string): Promise<boolean> {
    const rows = await this.db
      .select({
        currency: ledgerEntries.currency,
        debit: sql<number>`coalesce(sum(${ledgerLines.debit}), 0)::float8`,
        credit: sql<number>`coalesce(sum(${ledgerLines.credit}), 0)::float8`,
      })
      .from(ledgerEntries)
      .innerJoin(ledgerLines, eq(ledgerLines.entryId, ledgerEntries.id))
      .where(eq(ledgerEntries.organizationId, orgId))
      .groupBy(ledgerEntries.currency);
    return rows.every((r) => r.debit === r.credit);
  }
}
