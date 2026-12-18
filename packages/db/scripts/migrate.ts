import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";
import { ensureAppRole } from "../src/app-role";
import { createDb } from "../src/client";

// Runs as the table owner. The apps connect with DATABASE_URL as a different, non-owner role.
const url = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error("MIGRATION_DATABASE_URL or DATABASE_URL is required");

const handle = createDb(url, { max: 1 });
try {
  await migrate(handle.db, {
    migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)),
  });
  console.log("migrations applied");

  const role = process.env.APP_DB_ROLE;
  if (role) {
    await ensureAppRole(handle.db, { role, password: process.env.APP_DB_PASSWORD });
    console.log(`app role ${role} configured`);
  }
} finally {
  await handle.close();
}
