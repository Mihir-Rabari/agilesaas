import type { MetadataRoute } from "next";
import { listContent } from "@/lib/content";
import { absoluteUrl } from "@/lib/site";

const STATIC_PATHS = ["/", "/features", "/pricing", "/about", "/contact", "/blog", "/docs"];

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    ...STATIC_PATHS.map((p) => ({
      url: absoluteUrl(p),
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: p === "/" ? 1 : 0.7,
    })),
    ...listContent("blog").map((post) => ({
      url: absoluteUrl(`/blog/${post.slug}`),
      lastModified: new Date(post.date),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...listContent("docs").map((doc) => ({
      url: absoluteUrl(`/docs/${doc.slug}`),
      lastModified: new Date(doc.date),
      changeFrequency: "monthly" as const,
      priority: 0.5,
    })),
  ];
}
