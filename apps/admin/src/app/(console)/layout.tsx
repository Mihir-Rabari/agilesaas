import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SignOutButton } from "@/components/sign-out-button";
import { getAdminEnv } from "@/lib/env";
import { decideAccess } from "@/lib/guard";
import { getAuth } from "@/lib/server";

export const dynamic = "force-dynamic";

const nav = [
  { href: "/", label: "Overview" },
  { href: "/users", label: "Users" },
  { href: "/organizations", label: "Organizations" },
  { href: "/subscriptions", label: "Subscriptions" },
  { href: "/crm", label: "CRM" },
  { href: "/audit-log", label: "Audit log" },
  { href: "/feature-flags", label: "Feature flags" },
];

/**
 * Layout-level guard. Pages call requireAdmin() as well because layouts do not re-run
 * on every client navigation, and pages must never rely on the layout alone.
 */
export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const user = session.user as typeof session.user & { twoFactorEnabled?: boolean | null };
  const decision = decideAccess(user, getAdminEnv().policy);
  if (decision === "forbidden") redirect("/access-denied");
  if (decision === "mfa_required") redirect("/mfa-required");
  return (
    <div className="flex min-h-screen">
      <aside className="w-56 border-r p-4">
        <p className="mb-6 font-semibold">AgileSaaS Admin</p>
        <nav aria-label="Admin" className="flex flex-col gap-2 text-sm">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="rounded px-2 py-1 hover:bg-accent">
              {n.label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="flex-1">
        <header className="flex h-14 items-center justify-between border-b px-6">
          <span className="text-sm text-muted-foreground">{session.user.email}</span>
          <SignOutButton />
        </header>
        <main className="space-y-4 p-6">{children}</main>
      </div>
    </div>
  );
}
