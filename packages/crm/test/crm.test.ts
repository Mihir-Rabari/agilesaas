import { createTestDb } from "@agilesaas/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DrizzleCrm } from "../src";

let t: Awaited<ReturnType<typeof createTestDb>>;
let crm: DrizzleCrm;
let otherOrg: string;

beforeAll(async () => {
  t = await createTestDb();
  crm = new DrizzleCrm(t.db);
  otherOrg = crypto.randomUUID();
  await t.client.query(`insert into organization (id, name, slug) values ($1, 'Other', $1)`, [
    otherOrg,
  ]);
}, 30_000);
afterAll(() => t.close());

describe("DrizzleCrm", () => {
  it("creates, searches, updates and deletes contacts", async () => {
    const c = await crm.createContact(t.orgId, { name: "Asha Rao", email: "asha@example.com" });
    expect(c.id).toBeTruthy();
    expect((await crm.listContacts(t.orgId, { search: "asha" })).map((x) => x.id)).toEqual([c.id]);
    expect(await crm.listContacts(t.orgId, { search: "%" })).toEqual([]);
    expect((await crm.updateContact(t.orgId, c.id, { company: "Acme" }))?.company).toBe("Acme");
    expect(await crm.deleteContact(t.orgId, c.id)).toBe(true);
    expect(await crm.getContact(t.orgId, c.id)).toBeNull();
  });

  it("isolates organizations", async () => {
    const c = await crm.createContact(t.orgId, { name: "Private" });
    expect(await crm.getContact(otherOrg, c.id)).toBeNull();
    expect(await crm.deleteContact(otherOrg, c.id)).toBe(false);
    await expect(crm.createDeal(otherOrg, { title: "x", contactId: c.id })).rejects.toThrow(
      /not found/,
    );
  });

  it("manages deals through stages", async () => {
    const d = await crm.createDeal(t.orgId, { title: "Big deal", amount: 1500 });
    expect(d.amount).toBe("1500.00");
    expect(d.stage).toBe("lead");
    expect((await crm.moveDeal(t.orgId, d.id, "won"))?.stage).toBe("won");
    expect((await crm.listDeals(t.orgId, { stage: "won" })).length).toBe(1);
    expect(await crm.moveDeal(otherOrg, d.id, "lost")).toBeNull();
  });

  it("validates input", async () => {
    await expect(crm.createContact(t.orgId, { name: " " })).rejects.toThrow();
  });
});
