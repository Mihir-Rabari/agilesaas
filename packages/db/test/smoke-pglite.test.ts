import { defineSmokeSuite } from "../smoke/suite";
import { createTestDb } from "../src/testing";

// Same checks as smoke/postgres.smoke.test.ts, run against in-memory PGlite.
defineSmokeSuite("smoke: PGlite", async () => {
  const t = await createTestDb();
  return {
    db: t.db as unknown as import("../src/client").AnyDatabase,
    close: t.close,
    concurrent: false,
  };
});
