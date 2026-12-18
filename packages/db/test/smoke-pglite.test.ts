import { defineSmokeSuite } from "../smoke/suite";
import { createTestDb } from "../src/testing";

// Same checks as smoke/postgres.smoke.test.ts, run against in-memory PGlite.
// PGlite has a single connection, so the parallel-delivery test is skipped.
defineSmokeSuite(
  "smoke: PGlite",
  async () => {
    const t = await createTestDb();
    return {
      db: t.db as unknown as import("../src/client").AnyDatabase,
      close: t.close,
    };
  },
  false,
  false,
);
