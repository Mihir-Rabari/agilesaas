import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as schema from "./schema";

const migrationsDir = fileURLToPath(new URL("../drizzle/", import.meta.url));

/** In-memory Postgres (PGlite) with all migrations applied. For tests only. */
export async function createTestDb() {
  const client = new PGlite();
  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const f of files) {
    await client.exec(
      readFileSync(migrationsDir + f, "utf8").replaceAll("--> statement-breakpoint", ""),
    );
  }
  const db = drizzle(client, { schema });
  const orgId = crypto.randomUUID();
  await db.insert(schema.organization).values({ id: orgId, name: "Test Org", slug: orgId });
  return { db, client, orgId, close: () => client.close() };
}
