import { listContent } from "./content";
import { features, faqs, plans, formatPrice } from "./marketing";
import { absoluteUrl, site } from "./site";

/** Short index for AI crawlers, following the llms.txt convention. */
export function buildLlmsTxt(): string {
  const blog = listContent("blog");
  const docs = listContent("docs");
  const lines = [
    `# ${site.name}`,
    "",
    `> ${site.description}`,
    "",
    "## Pages",
    `- [Features](${absoluteUrl("/features")}): ${features.length} product capabilities`,
    `- [Pricing](${absoluteUrl("/pricing")}): plans and prices`,
    `- [About](${absoluteUrl("/about")}): who we are`,
    `- [Contact](${absoluteUrl("/contact")}): how to reach us`,
    "",
    "## Docs",
    ...docs.map((d) => `- [${d.title}](${absoluteUrl(`/docs/${d.slug}`)}): ${d.description}`),
    "",
    "## Blog",
    ...blog.map((p) => `- [${p.title}](${absoluteUrl(`/blog/${p.slug}`)}): ${p.description}`),
    "",
    "## Optional",
    `- [Full text](${absoluteUrl("/llms-full.txt")})`,
    "",
  ];
  return lines.join("\n");
}

/** Full text of key pages in one document. */
export function buildLlmsFullTxt(): string {
  const parts: string[] = [`# ${site.name}`, "", `> ${site.description}`, ""];
  parts.push("## Features", "");
  for (const f of features) parts.push(`### ${f.title}`, f.description, "");
  parts.push("## Pricing", "");
  for (const p of plans) {
    parts.push(`### ${p.name}: ${formatPrice(p)} per ${p.interval}`, p.description);
    parts.push(...p.highlights.map((h) => `- ${h}`), "");
  }
  parts.push("## FAQ", "");
  for (const q of faqs) parts.push(`### ${q.question}`, q.answer, "");
  for (const d of listContent("docs")) parts.push(`## Docs: ${d.title}`, "", d.body.trim(), "");
  for (const p of listContent("blog")) parts.push(`## Blog: ${p.title}`, "", p.body.trim(), "");
  return parts.join("\n");
}
