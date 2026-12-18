import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { DATABASE_URL } from "./env.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/** Grants the admin role the way an operator does (see docs/launch-checklist.md). */
export function bootstrapAdmin(email: string): void {
  execFileSync("pnpm", ["--silent", "bootstrap-admin", email, "--yes", "--operator", "e2e"], {
    cwd: root,
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL, ADMIN_EMAILS: email },
  });
}

/** Registers an OAuth client the way a client metadata fetch would store it. */
export async function seedOAuthClient(client: {
  clientId: string;
  name: string;
  redirectUris: string[];
  scopes: string[];
}): Promise<void> {
  const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 1 });
  try {
    await pool.query(
      `insert into oauth_client (id, client_id, name, redirect_uris, scopes)
       values ($1, $2, $3, $4, $5) on conflict do nothing`,
      [`e2e-${client.clientId}`, client.clientId, client.name, client.redirectUris, client.scopes],
    );
  } finally {
    await pool.end();
  }
}

/** Removes a user and everything that cascades from it, so a local re-run starts clean. */
export async function deleteUser(email: string): Promise<void> {
  const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 1 });
  try {
    await pool.query('delete from "user" where email = $1', [email]);
  } finally {
    await pool.end();
  }
}
