import { headers } from "next/headers";
import Link from "next/link";
import { Card, CardDescription, CardHeader, CardTitle } from "@agilesaas/ui";
import { getSession } from "@/lib/server";

export const dynamic = "force-dynamic";

const cards = [
  { href: "/dashboard/chat", title: "AI chat", text: "Talk to your assistant." },
  { href: "/dashboard/billing", title: "Billing", text: "Choose or change your plan." },
  { href: "/dashboard/connections", title: "Connections", text: "Link third-party apps." },
];

export default async function DashboardHome() {
  const session = await getSession(await headers());
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Welcome, {session?.user.name}</h1>
      <div className="grid gap-4 md:grid-cols-3">
        {cards.map((c) => (
          <Link key={c.href} href={c.href}>
            <Card className="h-full hover:bg-accent">
              <CardHeader>
                <CardTitle className="text-lg">{c.title}</CardTitle>
                <CardDescription>{c.text}</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
