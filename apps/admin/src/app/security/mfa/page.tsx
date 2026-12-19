import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { MfaEnroll } from "@/components/mfa-enroll";
import { loadFreshAdminUser } from "@/lib/fresh-user";
import { getAdminEnv } from "@/lib/env";
import { decideAccess } from "@/lib/guard";
import { getAuth, getDb } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Two-factor setup" };

/**
 * Enrollment must be reachable before MFA exists, so this page applies the allowlist and
 * verified email checks but not the MFA requirement (that would loop back to /mfa-required).
 */
export default async function MfaPage() {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const user = await loadFreshAdminUser(getDb().db, session.user);
  const policy = { ...getAdminEnv().policy, requireMfa: false };
  if (decideAccess(user, policy) !== "ok") redirect("/access-denied");
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">Two-factor authentication</h1>
      <MfaEnroll enabled={Boolean(user.twoFactorEnabled)} />
    </main>
  );
}
