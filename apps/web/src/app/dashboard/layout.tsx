import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SignOutButton } from "@/components/sign-out-button";
import { getSession } from "@/lib/server";
import { site } from "@/lib/site";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

const nav = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/chat", label: "AI chat" },
  { href: "/dashboard/billing", label: "Billing" },
  { href: "/dashboard/connections", label: "Connections" },
  { href: "/dashboard/crm", label: "CRM" },
  { href: "/dashboard/invoices", label: "Invoices" },
  { href: "/dashboard/inventory", label: "Inventory" },
];

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const session = await getSession(await headers());
  if (!session) redirect("/sign-in?next=/dashboard");
  return (
    <div className="flex min-h-screen">
      <aside className="w-56 border-r p-4">
        <p className="mb-6 font-semibold">{site.name}</p>
        <nav aria-label="Dashboard" className="flex flex-col gap-2 text-sm">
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
        <main className="p-6">{children}</main>
      </div>
    </div>
  );
}
