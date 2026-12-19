import Link from "next/link";
import { listContent } from "@/lib/content";
import { buildMetadata } from "@/lib/seo";

export const metadata = buildMetadata({
  title: "Blog",
  description: "Product updates and engineering notes.",
  path: "/blog",
});

export default function BlogIndex() {
  const posts = listContent("blog");
  return (
    <div className="container max-w-3xl py-16">
      <h1 className="text-4xl font-bold">Blog</h1>
      <ul className="mt-8 space-y-8">
        {posts.map((p) => (
          <li key={p.slug}>
            <article>
              <h2 className="text-2xl font-semibold">
                <Link href={`/blog/${p.slug}`}>{p.title}</Link>
              </h2>
              <time dateTime={p.date} className="text-sm text-muted-foreground">
                {new Date(p.date).toLocaleDateString("en-US", { dateStyle: "long" })}
              </time>
              <p className="mt-2 text-muted-foreground">{p.description}</p>
            </article>
          </li>
        ))}
      </ul>
    </div>
  );
}
