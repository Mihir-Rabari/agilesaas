import { bootstrapAdmin } from "../src/bootstrap-admin";
import { createDb } from "../src/client";

const url = process.env.DATABASE_URL;
const email = process.argv[2];
if (!url) throw new Error("DATABASE_URL is required");
if (!email) throw new Error("Usage: pnpm bootstrap-admin <email>");

const handle = createDb(url, { max: 1 });
try {
  const r = await bootstrapAdmin(handle.db, email, (process.env.ADMIN_EMAILS ?? "").split(","));
  console.log(
    r.alreadyVerified ? `${r.email} was already verified` : `${r.email} marked as verified`,
  );
  if (!r.allowlisted) {
    console.warn(
      `Warning: ${r.email} is not in ADMIN_EMAILS (as seen by this shell). Add it to the admin app environment, or access stays denied.`,
    );
  }
} finally {
  await handle.close();
}
