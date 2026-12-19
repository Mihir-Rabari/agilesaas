import { listContent } from "./content";
import { absoluteUrl, site } from "./site";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildRss(): string {
  const items = listContent("blog")
    .map(
      (p) => `    <item>
      <title>${esc(p.title)}</title>
      <link>${esc(absoluteUrl(`/blog/${p.slug}`))}</link>
      <guid isPermaLink="true">${esc(absoluteUrl(`/blog/${p.slug}`))}</guid>
      <pubDate>${new Date(p.date).toUTCString()}</pubDate>
      <description>${esc(p.description)}</description>
    </item>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(site.name)} Blog</title>
    <link>${esc(absoluteUrl("/blog"))}</link>
    <description>${esc(site.description)}</description>
    <atom:link href="${esc(absoluteUrl("/feed.xml"))}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
}
