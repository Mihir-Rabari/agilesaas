import { userInfo } from "node:os";
import { bootstrapAdmin } from "../src/bootstrap-admin";
import { createDb } from "../src/client";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const email = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--operator");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
if (!email) {
  throw new Error("Usage: pnpm bootstrap-admin <email> [--yes] [--operator <name>]");
}

const target = new URL(url);
console.log(`Target database: ${target.hostname}${target.pathname}`);
const operator = option("--operator") ?? process.env.BOOTSTRAP_OPERATOR ?? userInfo().username;
const confirmed = flag("--yes");

const handle = createDb(url, { max: 1 });
try {
  const r = await bootstrapAdmin(handle.db, email, (process.env.ADMIN_EMAILS ?? "").split(","), {
    operator,
    dryRun: !confirmed,
  });
  console.log(
    `Account: ${r.name} <${r.email}>, id ${r.userId}, created ${r.createdAt.toISOString()}`,
  );
  if (!confirmed) {
    console.log(
      "Dry run, nothing changed. Check that this account and database are the intended ones, then run again with --yes.",
    );
  } else {
    console.log(
      r.alreadyVerified && r.alreadyAdmin
        ? `${r.email} was already verified and has the admin role`
        : `${r.email} verified and granted the admin role by ${operator}`,
    );
  }
  if (!r.allowlisted) {
    console.warn(
      `Warning: ${r.email} is not in ADMIN_EMAILS (as seen by this shell). Add it to the admin app environment, or access stays denied.`,
    );
  }
} finally {
  await handle.close();
}
