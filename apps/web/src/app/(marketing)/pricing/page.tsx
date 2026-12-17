import Link from "next/link";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@agilesaas/ui";
import { JsonLd } from "@/components/json-ld";
import { faqs, formatPrice, plans } from "@/lib/marketing";
import { buildMetadata, faqLd, productLd } from "@/lib/seo";

export const metadata = buildMetadata({
  title: "Pricing",
  description: "Simple monthly plans for every stage of your SaaS.",
  path: "/pricing",
});

export default function PricingPage() {
  return (
    <div className="container py-16">
      <JsonLd data={[productLd(plans), faqLd(faqs)]} />
      <h1 className="text-4xl font-bold">Pricing</h1>
      <p className="mt-3 text-muted-foreground">Prices in INR, billed monthly.</p>
      <div className="mt-10 grid gap-6 md:grid-cols-3">
        {plans.map((p) => (
          <Card key={p.id}>
            <CardHeader>
              <CardTitle>{p.name}</CardTitle>
              <CardDescription>{p.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">
                {formatPrice(p)}
                <span className="text-sm font-normal text-muted-foreground"> / {p.interval}</span>
              </p>
              <ul className="mt-4 list-disc space-y-1 pl-5 text-sm">
                {p.highlights.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </CardContent>
            <CardFooter>
              <Button asChild className="w-full">
                <Link href={`/sign-up?plan=${p.id}`}>Choose {p.name}</Link>
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  );
}
