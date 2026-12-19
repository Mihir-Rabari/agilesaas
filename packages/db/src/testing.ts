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
  const seed = () =>
    db.insert(schema.organization).values({ id: orgId, name: "Test Org", slug: orgId });
  await seed();
  return {
    db,
    client,
    orgId,
    /**
     * Empties every table and re-creates the seed organization with the same id. Lets a test file
     * boot one PGlite instance in beforeAll and reset between tests instead of booting one per test.
     */
    reset: async () => {
      const tables = await client.query<{ tablename: string }>(
        `select tablename from pg_tables where schemaname = 'public'`,
      );
      const list = tables.rows.map((r) => `"${r.tablename}"`).join(", ");
      if (list) await client.exec(`truncate ${list} restart identity cascade`);
      await seed();
    },
    close: () => client.close(),
  };
}
