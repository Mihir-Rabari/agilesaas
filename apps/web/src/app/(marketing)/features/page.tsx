import { Card, CardContent, CardDescription, CardHeader } from "@agilesaas/ui";
import { features } from "@/lib/marketing";
import { buildMetadata } from "@/lib/seo";

export const metadata = buildMetadata({
  title: "Features",
  description:
    "Authentication, billing, AI agents, CRM, admin console and security in one framework.",
  path: "/features",
});

export default function FeaturesPage() {
  return (
    <div className="container py-16">
      <h1 className="text-4xl font-bold">Features</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground">
        Every module sits behind an interface and is switched on by configuration.
      </p>
      <div className="mt-10 grid gap-4 md:grid-cols-2">
        {features.map((f) => (
          <Card key={f.title}>
            <CardHeader>
              <h2 className="text-xl font-semibold leading-none">{f.title}</h2>
              <CardDescription>{f.description}</CardDescription>
            </CardHeader>
            <CardContent />
          </Card>
        ))}
      </div>
    </div>
  );
}
