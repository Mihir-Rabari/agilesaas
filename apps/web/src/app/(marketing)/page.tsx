import Link from "next/link";
import { Button, Card, CardDescription, CardHeader, CardTitle } from "@agilesaas/ui";
import { JsonLd } from "@/components/json-ld";
import { faqs, features } from "@/lib/marketing";
import { buildMetadata, faqLd } from "@/lib/seo";
import { site } from "@/lib/site";

export const metadata = buildMetadata({ path: "/" });

export default function HomePage() {
  return (
    <>
      <JsonLd data={faqLd(faqs)} />
      <section className="container py-24 text-center">
        <h1 className="mx-auto max-w-3xl text-4xl font-bold tracking-tight sm:text-6xl">
          {site.tagline}
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">{site.description}</p>
        <div className="mt-10 flex justify-center gap-4">
          <Button asChild size="lg">
            <Link href="/sign-up">Start free</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/docs">Read the docs</Link>
          </Button>
        </div>
      </section>
      <section className="container pb-16" aria-labelledby="features-heading">
        <h2 id="features-heading" className="mb-8 text-3xl font-semibold">
          Everything a SaaS needs
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <Card key={f.title}>
              <CardHeader>
                <CardTitle className="text-lg">{f.title}</CardTitle>
                <CardDescription>{f.description}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </section>
      <section className="container pb-24" aria-labelledby="faq-heading">
        <h2 id="faq-heading" className="mb-8 text-3xl font-semibold">
          Frequently asked questions
        </h2>
        <div className="space-y-6">
          {faqs.map((q) => (
            <div key={q.question}>
              <h3 className="font-semibold">{q.question}</h3>
              <p className="mt-1 text-muted-foreground">{q.answer}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
