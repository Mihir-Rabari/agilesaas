import { buildMetadata } from "@/lib/seo";
import { site } from "@/lib/site";

export const metadata = buildMetadata({
  title: "About",
  description: `About ${site.name} and why we build an open SaaS framework.`,
  path: "/about",
});

export default function AboutPage() {
  return (
    <div className="container max-w-3xl py-16">
      <h1 className="text-4xl font-bold">About {site.name}</h1>
      <p className="mt-4 text-muted-foreground">
        {site.name} exists to remove repeated work. Authentication, billing, AI, a CRM and an admin
        console are the same problems in every product. We solve them once, with security and
        operability in mind, so you can focus on your customers.
      </p>
      <h2 className="mt-10 text-2xl font-semibold">Principles</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5">
        <li>Every integration sits behind an interface, so vendors can be swapped.</li>
        <li>Configuration is validated at startup and fails fast.</li>
        <li>Secure defaults first, then convenience.</li>
      </ul>
    </div>
  );
}
