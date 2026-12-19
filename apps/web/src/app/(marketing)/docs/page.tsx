import Link from "next/link";
import { listContent } from "@/lib/content";
import { buildMetadata } from "@/lib/seo";

export const metadata = buildMetadata({
  title: "Documentation",
  description: "Guides for setting up, configuring and deploying AgileSaaS.",
  path: "/docs",
});

export default function DocsIndex() {
  const docs = listContent("docs");
  return (
    <div className="container max-w-3xl py-16">
      <h1 className="text-4xl font-bold">Documentation</h1>
      <ul className="mt-8 space-y-4">
        {docs.map((d) => (
          <li key={d.slug}>
            <h2 className="text-xl font-semibold">
              <Link href={`/docs/${d.slug}`}>{d.title}</Link>
            </h2>
            <p className="text-muted-foreground">{d.description}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
