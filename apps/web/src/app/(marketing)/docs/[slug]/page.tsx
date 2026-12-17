import { notFound } from "next/navigation";
import { Mdx } from "@/components/mdx";
import { getContent, listContent } from "@/lib/content";
import { buildMetadata } from "@/lib/seo";

type Params = { slug: string };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return listContent("docs").map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }) {
  const doc = getContent("docs", (await params).slug);
  if (!doc) return {};
  return buildMetadata({
    title: doc.title,
    description: doc.description,
    path: `/docs/${doc.slug}`,
  });
}

export default async function DocPage({ params }: { params: Promise<Params> }) {
  const doc = getContent("docs", (await params).slug);
  if (!doc) notFound();
  return (
    <article className="container max-w-3xl py-16">
      <h1 className="text-4xl font-bold">{doc.title}</h1>
      <div className="mt-8">
        <Mdx source={doc.body} />
      </div>
    </article>
  );
}
