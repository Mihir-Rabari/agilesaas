import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

export interface DbHandle {
  db: Database;
  pool: pg.Pool;
  close(): Promise<void>;
}

export function createDb(connectionString: string, opts: { max?: number } = {}): DbHandle {
  const pool = new pg.Pool({ connectionString, max: opts.max ?? 10 });
  const db = drizzle(pool, { schema });
  return { db, pool, close: () => pool.end() };
}

/** Readiness check helper for packages/observability. */
export async function pingDb(handle: DbHandle): Promise<boolean> {
  await handle.pool.query("select 1");
  return true;
}

/** Driver-agnostic database type. Works with node-postgres in prod and PGlite in tests. */
export type AnyDatabase = PgDatabase<PgQueryResultHKT, typeof schema>;
