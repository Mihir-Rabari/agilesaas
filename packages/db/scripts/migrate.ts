import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";
import { createDb } from "../src/client";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");

const handle = createDb(url, { max: 1 });
try {
  await migrate(handle.db, {
    migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)),
  });
  console.log("migrations applied");
} finally {
  await handle.close();
}
