import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { Mdx } from "@/components/mdx";
import { getContent, listContent } from "@/lib/content";
import { articleLd, buildMetadata } from "@/lib/seo";

type Params = { slug: string };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return listContent("blog").map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }) {
  const post = getContent("blog", (await params).slug);
  if (!post) return {};
  return buildMetadata({
    title: post.title,
    description: post.description,
    path: `/blog/${post.slug}`,
    type: "article",
    publishedTime: post.date,
  });
}

export default async function BlogPost({ params }: { params: Promise<Params> }) {
  const post = getContent("blog", (await params).slug);
  if (!post) notFound();
  return (
    <article className="container max-w-3xl py-16">
      <JsonLd data={articleLd(post, `/blog/${post.slug}`)} />
      <h1 className="text-4xl font-bold">{post.title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        By {post.author} on{" "}
        <time dateTime={post.date}>
          {new Date(post.date).toLocaleDateString("en-US", { dateStyle: "long" })}
        </time>
      </p>
      <div className="mt-8">
        <Mdx source={post.body} />
      </div>
    </article>
  );
}
