import { createDb } from "../src/client";
import { defineSmokeSuite } from "./suite";

const url = process.env.DATABASE_URL;

// Skipped unless DATABASE_URL points at a migrated Postgres (see .github/workflows/smoke.yml).
defineSmokeSuite(
  "smoke: real Postgres",
  async () => {
    const handle = createDb(url!, { max: 5 });
    return { db: handle.db, close: handle.close, concurrent: true };
  },
  !url,
);
