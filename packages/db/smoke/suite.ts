import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyBillingEvent } from "../src/billing";
import { CHAT_DAILY_LIMITS, consumeChatQuota } from "../src/chat-quota";
import type { AnyDatabase } from "../src/client";
import { payments, webhookEvents } from "../src/schema";

export interface SmokeTarget {
  db: AnyDatabase;
  close(): Promise<void>;
}

const uid = () => crypto.randomUUID();

async function rows<T>(db: AnyDatabase, q: ReturnType<typeof sql>): Promise<T[]> {
  const res = (await db.execute(q)) as unknown as { rows: T[] };
  return res.rows;
}

async function count(db: AnyDatabase, table: string, col: string, value: string) {
  const r = await rows<{ n: number }>(
    db,
    sql`select count(*)::int as n from ${sql.identifier(table)} where ${sql.identifier(col)} = ${value}`,
  );
  return r[0]!.n;
}

async function seedOrg(db: AnyDatabase) {
  const orgId = uid();
  const accDebit = uid();
  const accCredit = uid();
  await db.execute(
    sql`insert into organization (id, name, slug) values (${orgId}, 'Smoke Org', ${orgId})`,
  );
  await db.execute(sql`insert into ledger_accounts (id, organization_id, code, name, type)
    values (${accDebit}, ${orgId}, '1000', 'Cash', 'asset'), (${accCredit}, ${orgId}, '4000', 'Sales', 'revenue')`);
  return { orgId, accDebit, accCredit };
}

async function postEntry(
  db: AnyDatabase,
  s: { orgId: string; accDebit: string; accCredit: string },
  credit = 100,
) {
  const entryId = uid();
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`insert into ledger_entries (id, organization_id, memo) values (${entryId}, ${s.orgId}, 'smoke')`,
    );
    await tx.execute(sql`insert into ledger_lines (id, entry_id, account_id, debit, credit)
      values (${uid()}, ${entryId}, ${s.accDebit}, 100, 0), (${uid()}, ${entryId}, ${s.accCredit}, 0, ${credit})`);
  });
  return entryId;
}

/** Behaviour checks that need real database semantics (triggers, FK cascades, claims). */
export function defineSmokeSuite(
  name: string,
  open: () => Promise<SmokeTarget>,
  skip = false,
  /** Set false for single-connection drivers such as PGlite to skip the parallel tests. */
  concurrent = true,
) {
  describe.skipIf(skip)(name, () => {
    let t: SmokeTarget;
    beforeAll(async () => {
      t = await open();
    });
    afterAll(async () => {
      await t?.close();
    });

    describe("ledger triggers (0004)", () => {
      it("accepts a balanced entry", async () => {
        const s = await seedOrg(t.db);
        const entryId = await postEntry(t.db, s);
        expect(await count(t.db, "ledger_lines", "entry_id", entryId)).toBe(2);
      });

      it("rejects an unbalanced entry at commit", async () => {
        const s = await seedOrg(t.db);
        await expect(postEntry(t.db, s, 50)).rejects.toThrow();
        expect(await count(t.db, "ledger_entries", "organization_id", s.orgId)).toBe(0);
      });

      it("blocks UPDATE and DELETE on ledger rows", async () => {
        const s = await seedOrg(t.db);
        const entryId = await postEntry(t.db, s);
        await expect(
          t.db.execute(sql`update ledger_entries set memo = 'x' where id = ${entryId}`),
        ).rejects.toThrow();
        await expect(
          t.db.execute(sql`update ledger_lines set debit = 1 where entry_id = ${entryId}`),
        ).rejects.toThrow();
        await expect(
          t.db.execute(sql`delete from ledger_lines where entry_id = ${entryId}`),
        ).rejects.toThrow();
        await expect(
          t.db.execute(sql`delete from ledger_entries where id = ${entryId}`),
        ).rejects.toThrow();
        expect(await count(t.db, "ledger_lines", "entry_id", entryId)).toBe(2);
      });
    });

    describe("webhook replay protection", () => {
      const event = {
        type: "payment.captured" as const,
        rawType: "payment.captured",
        paymentId: "",
        orderId: "",
        amountMinor: 49900,
        currency: "INR",
        notes: {},
      };

      it("claims an event once and treats the replay as a no-op", async () => {
        const eventId = `evt_${uid()}`;
        const payload = { ...event, paymentId: `pay_${uid()}`, orderId: `order_${uid()}` };
        expect(await applyBillingEvent(t.db, eventId, payload)).toEqual({ duplicate: false });
        expect(await applyBillingEvent(t.db, eventId, payload)).toEqual({ duplicate: true });
        expect(
          await t.db.select().from(webhookEvents).where(eq(webhookEvents.id, eventId)),
        ).toHaveLength(1);
        expect(
          await t.db
            .select()
            .from(payments)
            .where(eq(payments.providerPaymentId, payload.paymentId)),
        ).toHaveLength(1);
      });

      it.skipIf(!concurrent)("lets only one of two parallel deliveries win", async () => {
        const eventId = `evt_${uid()}`;
        const payload = { ...event, paymentId: `pay_${uid()}`, orderId: `order_${uid()}` };
        const results = await Promise.all([
          applyBillingEvent(t.db, eventId, payload),
          applyBillingEvent(t.db, eventId, payload),
        ]);
        expect(results.filter((r) => !r.duplicate)).toHaveLength(1);
        expect(
          await t.db
            .select()
            .from(payments)
            .where(eq(payments.providerPaymentId, payload.paymentId)),
        ).toHaveLength(1);
      });
    });

    describe("chat quota", () => {
      it.skipIf(!concurrent)("never lets parallel requests pass the daily limit", async () => {
        const userId = uid();
        await t.db.execute(
          sql`insert into "user" (id, name, email) values (${userId}, 'Q', ${userId + "@example.com"})`,
        );
        const limit = CHAT_DAILY_LIMITS.free!;
        const results = await Promise.all(
          Array.from({ length: limit + 5 }, () => consumeChatQuota(t.db, userId)),
        );
        expect(results.filter((r) => r.allowed)).toHaveLength(limit);
      });
    });

    describe("cascades", () => {
      it("deleting an organization removes its ledger (0004, 0007)", async () => {
        const s = await seedOrg(t.db);
        const entryId = await postEntry(t.db, s);
        await t.db.execute(sql`delete from organization where id = ${s.orgId}`);
        expect(await count(t.db, "ledger_accounts", "organization_id", s.orgId)).toBe(0);
        expect(await count(t.db, "ledger_entries", "organization_id", s.orgId)).toBe(0);
        expect(await count(t.db, "ledger_lines", "entry_id", entryId)).toBe(0);
      });

      it("deleting an account cascades to its lines only when the entry is gone (0007)", async () => {
        const s = await seedOrg(t.db);
        const entryId = await postEntry(t.db, s);
        // Direct account delete is still blocked by the append-only line trigger.
        await expect(
          t.db.execute(sql`delete from ledger_accounts where id = ${s.accDebit}`),
        ).rejects.toThrow();
        expect(await count(t.db, "ledger_lines", "entry_id", entryId)).toBe(2);
        await t.db.execute(sql`delete from organization where id = ${s.orgId}`);
        expect(await count(t.db, "ledger_lines", "account_id", s.accDebit)).toBe(0);
      });

      it("deleting a user removes OAuth tokens and consent (0008)", async () => {
        const userId = uid();
        const clientId = `client_${uid()}`;
        await t.db.execute(
          sql`insert into "user" (id, name, email) values (${userId}, 'Smoke', ${`${userId}@example.com`})`,
        );
        await t.db.execute(
          sql`insert into oauth_client (id, client_id, redirect_uris) values (${uid()}, ${clientId}, ${"{https://example.com/cb}"}::text[])`,
        );
        const refreshId = uid();
        await t.db
          .execute(sql`insert into oauth_refresh_token (id, token, client_id, user_id, scopes)
          values (${refreshId}, ${uid()}, ${clientId}, ${userId}, ${"{tools:read}"}::text[])`);
        await t.db
          .execute(sql`insert into oauth_access_token (id, token, client_id, user_id, scopes, refresh_id)
          values (${uid()}, ${uid()}, ${clientId}, ${userId}, ${"{tools:read}"}::text[], ${refreshId})`);
        await t.db.execute(sql`insert into oauth_consent (id, client_id, user_id, scopes)
          values (${uid()}, ${clientId}, ${userId}, ${"{tools:read}"}::text[])`);

        await t.db.execute(sql`delete from "user" where id = ${userId}`);

        expect(await count(t.db, "oauth_refresh_token", "client_id", clientId)).toBe(0);
        expect(await count(t.db, "oauth_access_token", "client_id", clientId)).toBe(0);
        expect(await count(t.db, "oauth_consent", "client_id", clientId)).toBe(0);
      });
    });
  });
}
