import { createDb } from "../src/client";
import { defineSmokeSuite } from "./suite";

const url = process.env.DATABASE_URL;
// When a separate owner URL is set, DATABASE_URL is the non-owner app role and the role checks run.
const appRole = !!process.env.MIGRATION_DATABASE_URL && process.env.MIGRATION_DATABASE_URL !== url;

// Skipped unless DATABASE_URL points at a migrated Postgres (see .github/workflows/smoke.yml).
defineSmokeSuite(
  "smoke: real Postgres",
  async () => {
    const handle = createDb(url!, { max: 5 });
    return { db: handle.db, close: handle.close };
  },
  !url,
  true,
  appRole,
);
