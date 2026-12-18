import { sql } from "drizzle-orm";
import type { AnyDatabase } from "./client";

const ROLE_NAME = /^[a-z_][a-z0-9_]{0,62}$/;

/** Tables whose rows must never be updated by the application, even before the trigger fires. */
const APPEND_ONLY_TABLES = ["ledger_entries", "ledger_lines"];

/**
 * Creates (or updates) the non-owner role the applications connect as, and grants it plain
 * data access. Run by the migrator (table owner) after migrations. Idempotent.
 *
 * The role owns nothing, so it cannot ALTER or DROP tables, DISABLE TRIGGER, or create objects
 * in the public schema. That keeps the ledger triggers in force against a compromised app.
 * Role names and passwords are quoted by Postgres `format` (%I, %L), never concatenated.
 */
export async function ensureAppRole(
  db: AnyDatabase,
  opts: { role: string; password?: string },
): Promise<void> {
  const { role, password } = opts;
  if (!ROLE_NAME.test(role)) throw new Error("APP_DB_ROLE must match [a-z_][a-z0-9_]* (max 63)");

  const run = async (q: ReturnType<typeof sql>) => {
    const res = (await db.execute(q)) as unknown as { rows: { stmt: string }[] };
    for (const r of res.rows) await db.execute(sql.raw(r.stmt));
  };

  const exists = (await db.execute(
    sql`select 1 as one from pg_roles where rolname = ${role}`,
  )) as unknown as {
    rows: unknown[];
  };
  if (exists.rows.length === 0) {
    if (!password) throw new Error("APP_DB_PASSWORD is required to create the app role");
    await run(
      sql`select format('create role %I login password %L', ${role}::text, ${password}::text) as stmt`,
    );
  } else if (password) {
    await run(
      sql`select format('alter role %I with login password %L', ${role}::text, ${password}::text) as stmt`,
    );
  }

  await run(
    sql`select format('alter role %I nosuperuser nocreatedb nocreaterole noinherit', ${role}::text) as stmt`,
  );
  await run(
    sql`select format('grant connect on database %I to %I', current_database(), ${role}::text) as stmt`,
  );
  await db.execute(sql`revoke create on schema public from public`);
  await run(sql`select format('revoke create on schema public from %I', ${role}::text) as stmt`);
  await run(sql`select format('grant usage on schema public to %I', ${role}::text) as stmt`);
  await run(
    sql`select format('grant select, insert, update, delete on all tables in schema public to %I', ${role}::text) as stmt`,
  );
  await run(
    sql`select format('grant usage, select on all sequences in schema public to %I', ${role}::text) as stmt`,
  );
  await run(
    sql`select format('alter default privileges in schema public grant select, insert, update, delete on tables to %I', ${role}::text) as stmt`,
  );
  await run(
    sql`select format('alter default privileges in schema public grant usage, select on sequences to %I', ${role}::text) as stmt`,
  );
  for (const table of APPEND_ONLY_TABLES) {
    await run(
      sql`select format('revoke update on %I.%I from %I', 'public', ${table}::text, ${role}::text) as stmt`,
    );
  }
}
